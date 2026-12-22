import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_DECODE_MS, NATIVE_HOLD_MS, NATIVE_STAGGER_MS, nativeLettersSet } from './nativeScript.ts';
import { CV_DATA } from './cvData.ts';

test('the English letters set in order, none early, all by the end', () => {
  assert.equal(nativeLettersSet(0, 7), 0);
  assert.equal(nativeLettersSet(NATIVE_DECODE_MS, 7), 7);
  let last = 0;
  for (let ms = 0; ms <= NATIVE_DECODE_MS; ms += 10) { const n = nativeLettersSet(ms, 16); assert.ok(n >= last && n <= 16); last = n; }
});
test('the detour is short: every name is in English within two seconds of landing', () => {
  assert.ok(NATIVE_HOLD_MS + 2 * NATIVE_STAGGER_MS + NATIVE_DECODE_MS < 2000);
});
test('only languages written in another script have one, spelled in it', () => {
  const own = CV_DATA.languages.filter(l => l.native);
  assert.deepEqual(own.map(l => [l.id, l.native.text]), [['ar', 'العربية'], ['ru', 'Русский'], ['zh', '中文']]);
});
