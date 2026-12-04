// NOT-752: which `codex` executable Botmancers runs. One choice, shared by
// the session runtime (./codex-session-provider), the capacity reader
// (./capacity/codex), and reported by `botmancers status` (the CLI keeps an
// identical copy in packages/mcp-server/src/provider-binaries.ts; the root
// tests prove the two agree):
//
//   1. BOTMANCERS_CODEX_BIN, when set (an explicit choice always wins, even
//      when it is wrong: its startup failure is then reported, not hidden);
//   2. an executable `codex` on PATH;
//   3. on macOS only, the Codex CLI bundled inside ChatGPT.app, when that
//      file is executable;
//   4. otherwise plain `codex` (the normal fallback: spawning it fails with
//      ENOENT, reported as binary_missing).
//
// Resolution is cheap (a few stat calls) and is repeated on every runtime
// start, so installing Codex later is picked up without a restart.
import fs from 'fs';
import path from 'path';

export const CODEX_BIN_ENV = 'BOTMANCERS_CODEX_BIN';
export const CHATGPT_APP_CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';

export type CodexBinarySource = 'override' | 'path' | 'chatgpt_app' | 'unresolved';

export interface CodexBinary {
  // What to spawn: an absolute path, or the bare name `codex` when unresolved.
  path: string;
  source: CodexBinarySource;
}

export interface ResolveCodexOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  // Test seam: the ChatGPT.app bundle location.
  chatgptAppPath?: string;
}

export function isExecutableFile(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function onPath(command: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string | null {
  const exts = platform === 'win32' ? (env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

export function resolveCodexBinary(options: ResolveCodexOptions = {}): CodexBinary {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const override = (env[CODEX_BIN_ENV] ?? '').trim();
  if (override) return { path: override, source: 'override' };
  const found = onPath('codex', env, platform);
  if (found) return { path: found, source: 'path' };
  const bundle = options.chatgptAppPath ?? CHATGPT_APP_CODEX;
  if (platform === 'darwin' && isExecutableFile(bundle)) return { path: bundle, source: 'chatgpt_app' };
  return { path: 'codex', source: 'unresolved' };
}

// Plain-language description of where the executable came from.
export function describeCodexSource(source: CodexBinarySource): string {
  switch (source) {
    case 'override': return `from ${CODEX_BIN_ENV}`;
    case 'path': return 'from PATH';
    case 'chatgpt_app': return 'bundled with ChatGPT.app';
    default: return 'not found';
  }
}
