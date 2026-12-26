import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAttachmentSummaryChars,
  computeStyleReflectionInputChars,
  computeTaskMaxTokens,
  computeWebFetchMaxChars,
  parseContextTokens,
} from '../src/lib/agent/token-budget';

test('Token budget scales output tokens and fetch/attachment limits from configured contextLength', () => {
  assert.equal(parseContextTokens('32K'), 32768);
  assert.equal(parseContextTokens('128K'), 131072);
  assert.equal(parseContextTokens('1024K'), 1048576);

  // Output token budgets reserve CoT headroom while staying within gateway ceiling (16384)
  assert.equal(computeTaskMaxTokens(32768, 'chat'), 8192);
  assert.equal(computeTaskMaxTokens(131072, 'chat'), 16384);
  assert.equal(computeTaskMaxTokens(1048576, 'chat'), 16384);

  assert.equal(computeTaskMaxTokens(32768, 'inline-edit', 100), 4096);
  assert.equal(computeTaskMaxTokens(131072, 'inline-edit', 1000), 6000);
  assert.equal(computeTaskMaxTokens(1048576, 'inline-edit', 2000), 8192);

  assert.equal(computeTaskMaxTokens(32768, 'style-reflection'), 4096);
  assert.equal(computeTaskMaxTokens(131072, 'style-reflection'), 8192);
  assert.equal(computeTaskMaxTokens(1048576, 'ping'), 1024);

  // Web fetch, attachment & style reflection input limits scale cleanly
  assert.equal(computeWebFetchMaxChars(32768), 16_000);
  assert.equal(computeWebFetchMaxChars(65536), 24_000);
  assert.equal(computeWebFetchMaxChars(131072), 40_000);
  assert.equal(computeWebFetchMaxChars(262144), 60_000);
  assert.equal(computeWebFetchMaxChars(1048576), 80_000);

  assert.equal(computeAttachmentSummaryChars(32768), 4_000);
  assert.equal(computeAttachmentSummaryChars(131072), 12_000);
  assert.equal(computeStyleReflectionInputChars(32768), 3_000);
  assert.equal(computeStyleReflectionInputChars(131072), 8_000);
});
