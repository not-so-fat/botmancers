# NOT-1188 — botmancers CI time and coverage audit

2026-12-24 · Audit only: no workflow, production-code, or settings changes.
HEAD audited: `c2364effb1860c742afa48f53ab32e1553246f37` (botmancers 0.11.2).
Baseline source: 2026-12-15 brief
(`~/leaders/personal/briefs/2026-12-15-ci-bloat-research-result.md`), sample
[PR run 47309617596](https://github.com/not-so-fat/botmancers/actions/runs/47309617596)
3m59s including queue, [main run 47310301910](https://github.com/not-so-fat/botmancers/actions/runs/47310301910)
4m21s including queue, release dry run 125s on the PR sample.
Owner for every follow-up below: Yusuke Muraoka (package author; no CODEOWNERS).

## Verdict

Retain the current PR/main gate composition as the baseline. It already
implements most of the 2026-12-03 GHA budget baseline (`b09d4d5`, #184):
draft-skip via a cheap `changes` job that always lets the required
`release-check` report (fail-closed), per-ref cancellation of superseded
PR/main runs (manual dispatches isolated), `timeout-minutes` on every job,
and lockfile-keyed npm caching in `ci.yml`. Two narrow, audited follow-ups
are justified and proposed below (F1 duplicate app build, F2 `release.yml`
cache). One larger candidate from the brief (gating the canary installs to
packaging edits, F3) is **not** recommended without an owner decision on
its path filter. Moving the whole dry run off PRs (brief candidate) is
**not** justified: the package test suite runs only inside the dry run in
CI, so that would drop package coverage from every PR.

## Fresh samples: attempted, unavailable in this environment

The task asked to refresh PR and main samples first. This session has no
network (sandbox `none`), no `gh` executable, and the deck's GitHub MCP
service is disconnected (`missing required Authorization header`). Queue
time therefore cannot be re-measured or split from job time here; the
2026-12-15 totals above (both include queue) remain the latest linked
evidence. The decomposition below is a controlled local experiment on a
clean `git archive` copy of HEAD, so the equivalent-job comparison is
local-measured components vs. the brief's CI totals, clearly labelled.

## Local experiment (measured here, modeled where noted)

Environment caveats: Node 22.23.5 locally vs Node 24 in CI; installs ran
`--offline` against a warm 1.5G npm cache (CI uses `setup-node` cache plus
`npm ci`, which still reinstalls); loopback `listen()` is denied (EPERM)
in the sandbox, so suites that bind ports fail fast here that pass on
GitHub runners. Absolute numbers will differ on CI; component shares are
the usable signal.

| Component (per `ci.yml` ready run) | Local measured | Notes |
| --- | --- | --- |
| Root `npm ci` (402 pkgs) | 11–15s (offline, warm cache) | second install in `release.yml` jobs repeats this |
| Package `npm ci` (3 pkgs) | 0.5–0.7s | typescript + @types/node only |
| `tsc` package build | 2.0s | runs twice per CI run (see F1) |
| `build:app` (Next standalone, 2449 files / 40.5 MiB) | 27.1s | runs **twice** per CI run; three times across `release.yml` |
| Root suites (`node tests/run.js`, serial) | 117.9s for 75 suites | 69 pass here; 6 fail fast on sandbox loopback (below) |
| Package suites (`node --test test/*.test.mjs`) | 38.2s, 126 tests | 97 pass here; 29 need loopback/registry and fail fast locally |
| `check:skill` | 0.2s | |
| `release:check` cheap steps + publish dry-run + pack | seconds-scale locally; pack/publish exit silently under sandbox npm 10 | modeled inside the 125s CI dry-run figure |
| Canary installs (exact tarball ×2 smokes) | not measurable here (loopback + npm pack blocked) | modeled remainder of the 125s dry run |

Modeled ready-run job time (local CPU, no queue): installs ≈16s, root
suites ≈118s, skill 0.2s, release step ≈125–150s of which the duplicated
`build:app`+`tsc` is ≈29s and the modeled canaries/pack/publish remainder
is ≈25–50s. The brief's 3m59s sample total (queue included) is consistent
with a faster CI runner; do not read the local absolute sum as a CI
prediction. Shares: root suites and the release step dominate; installs
are already minor on the PR path thanks to the cache.

### Before / after for the proposed follow-ups (modeled, not applied)

| Job | Before (linked sample / local model) | After F1+F2 (modeled) | Saving |
| --- | --- | --- | --- |
| PR/main `release-check` | [3m59s incl. queue](https://github.com/not-so-fat/botmancers/actions/runs/47309617596); dry run 125s | same job minus one `build:app`+`tsc` | ≈29s local (≈22% of the 125s dry run) |
| Tag `release.yml` `check` | two cold installs (no cache), `build:app` ×2 | cache both lockfiles; one `build:app` | ≈10–40s install (warm-cache model) + ≈29s build |
| Tag `release.yml` `publish` | two cold installs, `build:app` again | cache both lockfiles | ≈10–40s install (model) |

## Workflow inventory

| Workflow | Triggers | Jobs | Timeouts | Concurrency | npm cache |
| --- | --- | --- | --- | --- | --- |
| `ci.yml` | push `main`, PR opened/synchronize/reopened/ready_for_review, manual dispatch | `changes` (path filter, fail-closed, draft/docs-only → stable skip) → `release-check` (2 installs, root `npm test`, `check:skill`, build + build:app + release dry run) | 5m / 25m | per workflow+ref, cancel superseded PR/push; dispatch isolated by run_id | yes, keyed by root + package lockfiles |
| `release.yml` | push tag `v*` only | `check` (2 installs, build + build:app + `release:check --tag`) → `publish` (2 installs, rebuild tarball, OIDC publish + GitHub Release) | 25m / 25m | per tag ref, `cancel-in-progress: false` (release runs preserved) | **none** (F2) |

`actionlint` passes on both files at HEAD. There is no lint or root
typecheck step in CI: package types are covered by the `tsc` build inside
the release step, root app types only as part of `next build`.

## Packaging and tag safeguards (verified in `release.yml` + `release.mjs`)

Strong; the duplication F1/F2 remove does not weaken any of these:

- Tag must equal `v<package.json version>`; CHANGELOG entry and every
  README `npx botmancers@x` pin must equal the version; built CLI
  `--version` must match (release.mjs `version consistency`).
- Clean-tree required unless `--allow-dirty`; packaged `app/BUILD_INFO.json`
  must match HEAD commit, version, and a non-dirty build.
- Locked toolchain: package lockfile committed, exact devDependency pins,
  installed versions match the lock, every entry has sha512 integrity and
  a `registry.npmjs.org` URL; workflow text is asserted to use `npm ci`
  (never `npm install` for build tools) at root and in the package.
- Publish path is pinned by asserts: publish only via
  `scripts/release-publish-ci.mjs --tag …latest`, `needs: check`,
  `environment: npm`, `id-token: write`, and no `NODE_AUTH_TOKEN`, no
  `--otp`, no `registry-url`, no `secrets.*` anywhere in the workflow.
- Trusted publishing (OIDC, no stored credential); already-published
  versions skip the npm publish but still ensure the GitHub Release;
  other registry errors fail closed. `publish` rebuilds the tarball from
  the tagged commit instead of consuming the `check` job's artifacts —
  deliberate reproducibility, at the cost of the repeated installs/build.
- Note for F2: because `release.mjs` regex-asserts on workflow text, a
  cache addition must be re-checked against those asserts (adding
  `cache:`/`cache-dependency-path:` does not trip any current pattern).

## Test inventory

| Suite set | Count | Runs in CI via | Skips / exclusions |
| --- | --- | --- | --- |
| Root deterministic (`tests/test-*.js`, ~4,418 assert lines) | 79 files; 75 run by `npm test` | `npm test` (`tests/run.js`, serial, fail-fast, prints per-suite seconds) | 4 excluded by design: `test-import.js`, `test-import-marketplace-ui.js` (need dev server), `test-acceptance-steps-1-7.js` (live-server walkthrough), `test-grok-handoff.js` (release-time pack/install + loopback MCP) |
| Package (`packages/mcp-server/test/*.test.mjs`, node:test) | 11 files, 110 `test()` declarations, 126 TAP tests locally, 0 skipped locally | only inside `release:check` (`npm test` in the package = build + build:app + node --test) | `product-real.test.mjs` self-skips when `app/` is unbuilt (runs in CI: built first); three permission tests self-skip as root (CI runner is non-root, so they run) |
| Skill check | 1 | `check:skill` step in `ci.yml` only (not in `release.yml`) | — |
| Manual/live (tests/README.md) | 9 `proof:*` browser checks, `smoke:direct`, provider/Slack smokes | never in CI | need real server, browsers, CLIs, or tokens |

Slowest root suites locally (serial seconds; CI prints the same numbers
in its logs — F4 extracts them): `test-bot-definition` 19.8s,
`test-slack-transport` 12.2s (sandbox loopback timeout; passes-by-design
on a runner with ports), `test-acceptance-harness` 7.2s,
`test-agent-registration` 5.0s, `test-agent-loop-extras` 4.6s,
`test-command-runs` 4.5s, `test-cursor-session-provider` 4.3s,
`test-claude-session-provider` 4.1s, `test-acceptance-engine` 3.5s,
`test-dispatcher` 3.4s. Sandbox-blocked here (fail-fast `fetch failed` /
fake-Slack anchor timeout, all loopback): `test-agent-exchanges`,
`test-exchange-ui`, `test-session-catalog`, `test-session-list-paging`,
`test-session-usage`, `test-slack-transport`.

There is **no coverage tooling**: no `c8`/`nyc`/jest/vitest config, no
`--experimental-test-coverage`, no coverage step in either workflow.
Coverage is asserted by suite/test counts only.

## Coverage risks

1. **Package suite is single-homed in the dry run.** Any future move of
   the dry run off PRs silently drops 126 package tests from PR feedback
   (root `npm test` does not run them). F3 must split steps, not move the
   whole gate.
2. **Duplicated build hides a freshness assert.** `release.mjs` already
   asserts the packaged app was built from HEAD (`BUILD_INFO`) before its
   `tests` step rebuilds everything via package `npm test`. The rebuild
   is pure duplication when the assert passes (F1) — but a naive dedupe
   that drops the assert would lose the stale-app guard; keep the assert.
3. **Self-skipping product test.** `product-real` reports green-by-skip
   for any local run that did not build `app/` first. CI ordering
   protects it; local/PR-template copy should not claim it ran unchecked.
4. **Slowest suites are unprofiled on CI timings.** `test-bot-definition`
   (19.8s local) and the fake-Slack transport suite have no per-case
   timing evidence from Actions available in this audit; both exceed the
   ≤10s integration-case guidance locally and need fixture profiling
   (owner, seven days per playbook) once F4 confirms CI-side times.
5. **Excluded suites are honor-system manual.** The four `npm test`
   exclusions plus nine browser `proof:*` checks never run automatically;
   the grok-handoff pack/install scenario overlaps the canary smokes and
   would be the first thing to rot. No owner/expiry is recorded per
   exclusion in `tests/README.md` beyond the reason column.

## Against the shared CI targets (2026-12-15 brief / playbook)

- Ready ≤4m incl. ≤60s setup: sample 3m59s is **at** the edge; installs
  modeled ≈16s local warm-cache — within setup budget. Queue share of
  the 3m59s is unknown here (see above) and is the first thing F4's
  sample refresh should split out.
- Merge ≤15m, main verification ≤1m: not met and **retained deliberately**
  — the brief keeps the full main check until trusted verification
  (Dealer merge-validation pilot: orchard/agent-box/agent-dealer, P0)
  proves it can reject stale results. botmancers main currently re-runs
  the identical gate; replacing it before that pilot lands would trade a
  known 4m21s for an unproven shortcut. Existing follow-up: the brief's
  pilot itself; no botmancers-specific follow-up ticket was found in-repo.
- Draft ≤30s hosted decision: met by design (`changes` job timeout 5m,
  no checkout; draft PRs skip both jobs and report the stable check).

## Existing follow-ups (checked before proposing new work)

- `b09d4d5` (#184, 2026-12-03) already landed the CI baseline in `ci.yml`
  and explicitly left `release.yml` unchanged — F2 is the deferred half
  of that same baseline, not new work.
- Brief leftovers: adopt the shared CI playbook + daily exception check;
  review/queue the candidate repo audits (this ticket is the botmancers
  P1 candidate). "No tickets filed" per the brief, so F1–F3 below are
  new filings for the owner to approve, after confirming in Linear/GitHub
  (not queryable from this sandbox) that no duplicate exists.
- `docs/PUBLISHING.md` manual fallback (`publish:packages`) is unchanged
  and unaffected by F1/F2.

## Proposed follow-ups (not implemented — audit only)

- **F1 (justified, small): stop rebuilding the app inside the release
  tests step.** In `release.mjs` the `tests` step runs package `npm test`
  (build + build:app + node --test) although CI already built both and
  the preceding `packaged app build` step asserts freshness vs HEAD.
  Run `node --test` directly there (keep the 8-minute `runLogged`
  timeout and TAP summary assert). Modeled saving ≈29s local per
  `ci.yml` run and per `release.yml` check job (≈22% of the 125s dry
  run). Risk: low; the tag path executes the identical code path, and
  the freshness assert remains the guard. Owner: Yusuke Muraoka.
- **F2 (justified, trivial): give `release.yml` the same lockfile-keyed
  `setup-node` cache as `ci.yml`** in both jobs. Modeled saving
  ≈10–40s per job on cold runners; zero safeguard impact (verify the
  `release.mjs` workflow-text asserts still pass). Owner: Yusuke Muraoka.
- **F3 (owner decision, not recommended yet): gate only the canary
  installs + publish dry-run** to packaging paths on PR/main (always on
  tag). Modeled saving ≈25–50s per ordinary PR run. Risk: the path
  filter must cover `app/`, `lib/`, `public/`, `scripts/build-app.mjs`,
  both lockfiles, `next.config.ts`, and the workflows — effectively the
  existing `changes` code patterns — or a tarball-content regression
  (missing launcher/native binding) slips to tag time. Decide after F4
  gives queue-separated samples.
- **F4 (cheap, do first): refresh PR/main samples from a networked
  environment** and extract per-suite seconds + queue/setup splits from
  the Actions logs (`tests/run.js` already prints them). This converts
  every modeled number above into linked before/after evidence and
  confirms whether `test-bot-definition` / `test-slack-transport` need
  the playbook's seven-day fixture-profiling rule.

## Method and limits

Static inventory of `.github/workflows/{ci,release}.yml`,
`packages/mcp-server/scripts/release.mjs`, both `package.json` files, and
`tests/run.js`/`tests/README.md` at HEAD; `actionlint` clean. Local
timings from a clean `git archive` copy in `$TMPDIR` with offline
installs (the sandbox-protected `.envrc` in the worktree breaks
Turbopack there; the archive copy avoids it). Sandbox limits hit:
loopback `listen()` EPERM (6 root suites + 29 package tests fail fast),
npm pack/publish silent exit under npm 10 (canaries modeled, not
measured), no GitHub/Linear access (deck GitHub MCP unauthorized).
No workflow was edited, no CI run was triggered, nothing was merged.
