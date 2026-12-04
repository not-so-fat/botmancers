// NOT-518: the core server's lifecycle hook (Next calls register() once when
// the server process starts). Runs the Slack relay's native Socket Mode
// transport in this process (lib/slack-runtime: started now, stopped on
// SIGTERM/SIGINT without reconnecting). Slack stays off unless both Slack
// tokens and a valid session-shares.json are present.
// NOT-519: and the expired-share sweeper (lib/session-share-owner): once at
// start, then every minute.
// NOT-545: and the session-catalog sync loop
// (lib/session-sync-refresh): once at start, then every
// BOTMANCERS_SESSION_SYNC_INTERVAL_MS (0 disables).
// NOT-752: and one-time core-log diagnostics (lib/startup-diagnostics): the
// Codex executable in use and any Agent default workspace that is missing.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { runSlackInServer } = await import('./lib/slack-runtime');
  runSlackInServer();
  const { runShareSweeperInServer } = await import('./lib/session-share-owner');
  runShareSweeperInServer();
  const { runSessionSyncInServer } = await import('./lib/session-sync-refresh');
  runSessionSyncInServer();
  try {
    const [{ logStartupDiagnostics }, { bots }] = await Promise.all([import('./lib/startup-diagnostics'), import('./lib/db')]);
    logStartupDiagnostics(bots.getAll());
  } catch (error) {
    console.error('Startup diagnostics failed:', (error as Error).message);
  }
}
