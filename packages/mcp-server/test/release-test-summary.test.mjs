import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTestSummary } from '../scripts/release-test-summary.mjs';

test('reads pass and fail totals from the spec reporter', () => {
  const output = '✔ example\nℹ tests 12\nℹ pass 12\nℹ fail 0\n';
  assert.deepEqual(parseTestSummary(output), { pass: '12', fail: '0' });
});

test('reads pass and fail totals from the TAP reporter', () => {
  const output = 'TAP version 13\r\n# tests 12\r\n# pass 10\r\n# fail 2\r\n';
  assert.deepEqual(parseTestSummary(output), { pass: '10', fail: '2' });
});

test('rejects an incomplete summary', () => {
  assert.throws(() => parseTestSummary('# pass 12\n'), /couldn't find the node --test summary/);
});
