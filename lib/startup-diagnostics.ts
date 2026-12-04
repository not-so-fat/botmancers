// NOT-752: core-log lines written once when the core starts, so the owner
// sees a misconfiguration before the first message fails on it:
//
//   - which Codex executable this core runs (lib/codex-binary), or that
//     none was found;
//   - every Agent whose new-session workspace (its default workspace, or its
//     single selected workspace, with a leading ~ expanded) does not exist or
//     is not a directory, with the full path.
//
// Read-only: nothing is created or changed. The lines go to the core log
// only; no caller-facing view ever names a workspace path.
import fs from 'fs';
import { directLaunchWorkspace } from './agent-registration';
import { CHATGPT_APP_CODEX, CODEX_BIN_ENV, describeCodexSource, isExecutableFile, resolveCodexBinary } from './codex-binary';
import type { Bot } from './db';

type WorkspaceRow = Pick<Bot, 'id' | 'name'> & { session_scope_kind?: string | null; session_scope_items?: string | null; default_workspace?: string | null };

export function workspaceDiagnostics(rows: WorkspaceRow[], homeDir?: string): string[] {
  const lines: string[] = [];
  for (const row of rows) {
    const workspace = directLaunchWorkspace({
      session_scope_kind: row.session_scope_kind ?? null,
      session_scope_items: row.session_scope_items ?? null,
      default_workspace: row.default_workspace ?? null,
    }, homeDir);
    if (!workspace) continue;
    let problem: string | null = null;
    try {
      if (!fs.statSync(workspace).isDirectory()) problem = 'is not a directory';
    } catch {
      problem = 'does not exist';
    }
    if (problem) lines.push(`Agent default workspace ${problem}: agent=${row.id} name=${JSON.stringify(row.name)} path=${workspace}`);
  }
  return lines;
}

export function codexDiagnostic(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  const binary = resolveCodexBinary({ env, platform });
  if (binary.source === 'unresolved') {
    return `Codex executable: not found (checked ${CODEX_BIN_ENV}, codex on PATH${platform === 'darwin' ? `, ${CHATGPT_APP_CODEX}` : ''}); Codex Agents are unavailable until one is installed.`;
  }
  const usable = !binary.path.includes('/') || isExecutableFile(binary.path) ? '' : ' (not an executable file)';
  return `Codex executable: ${binary.path} (${describeCodexSource(binary.source)})${usable}`;
}

export function logStartupDiagnostics(rows: WorkspaceRow[], log: (line: string) => void = line => console.error(line)): void {
  log(codexDiagnostic());
  for (const line of workspaceDiagnostics(rows)) log(line);
}
