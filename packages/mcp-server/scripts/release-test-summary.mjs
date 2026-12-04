// Node's test runner defaults to different reporters depending on the version
// and whether stdout is a terminal.
export function parseTestSummary(output) {
  const pass = /^(?:ℹ|#) pass (\d+)\r?$/m.exec(output)?.[1];
  const fail = /^(?:ℹ|#) fail (\d+)\r?$/m.exec(output)?.[1];
  if (pass === undefined || fail === undefined) {
    throw new Error("couldn't find the node --test summary in npm test output");
  }
  return { pass, fail };
}
