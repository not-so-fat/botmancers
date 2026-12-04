// NOT-752: the coding-agent executables the core runs, as the CLI reports
// them. Codex resolution is an exact copy of the core's lib/codex-binary.ts
// (the package cannot import the app's lib/); the root runtime-capacity test
// proves both pick the same executable from the same environment:
//
//   1. BOTMANCERS_CODEX_BIN, when set;
//   2. an executable `codex` on PATH;
//   3. on macOS only, the executable Codex CLI bundled inside ChatGPT.app;
//   4. otherwise plain `codex` (not found).
//
// Only BOTMANCERS_CODEX_BIN and PATH are read; no other environment value is
// reported.
import { accessSync, statSync, constants as fsConstants } from 'node:fs';
import { delimiter, join } from 'node:path';

export const CODEX_BIN_ENV = 'BOTMANCERS_CODEX_BIN';
export const CHATGPT_APP_CODEX = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';

// The provider executable overrides the core honors (named in core.env).
export const PROVIDER_BIN_OVERRIDES: readonly { env: string; provider: string; fallback: string }[] = [
  { env: 'BOTMANCERS_CLAUDE_BIN', provider: 'Claude Code', fallback: 'claude on PATH' },
  { env: CODEX_BIN_ENV, provider: 'Codex', fallback: 'codex on PATH, then on macOS the ChatGPT.app bundle' },
  { env: 'BOTMANCERS_MUSE_BIN', provider: 'Muse', fallback: 'muse on PATH' },
];

export type CodexBinarySource = 'override' | 'path' | 'chatgpt_app' | 'unresolved';

export interface CodexBinary {
  path: string;
  source: CodexBinarySource;
}

export interface ResolveCodexOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  chatgptAppPath?: string;
}

export function isExecutableFile(file: string): boolean {
  try {
    accessSync(file, fsConstants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function onPath(command: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string | null {
  const exts = platform === 'win32' ? (env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = join(dir, command + ext);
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

// One status line: the executable the core will start, and where it came from.
export function codexStatusLine(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform, chatgptAppPath?: string): string {
  const binary = resolveCodexBinary({ env, platform, chatgptAppPath });
  if (binary.source === 'unresolved') {
    return `not found (set ${CODEX_BIN_ENV} in core.env, or install codex on PATH${platform === 'darwin' ? ' or ChatGPT.app' : ''})`;
  }
  const from = binary.source === 'override' ? `from ${CODEX_BIN_ENV}` : binary.source === 'path' ? 'from PATH' : 'bundled with ChatGPT.app';
  const broken = binary.path.includes('/') && !isExecutableFile(binary.path) ? '; NOT an executable file' : '';
  return `${binary.path} (${from}${broken})`;
}
