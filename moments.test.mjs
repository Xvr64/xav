import test from 'node:test';
import assert from 'node:assert/strict';
import { MOMENTS, MOMENT_DEFAULTS, parseMoments } from './moments.ts';
import { OCEAN_EFFECT_DEFAULTS, parseOceanEffects } from './oceanExperiments.ts';

const on = (search) => MOMENTS.filter((m) => parseMoments(search)[m]);

test('no parameter, an empty one or a typo leaves the shipped moments', () => {
  for (const search of ['', '?moments=', '?moments=brech', '?ocean=none']) assert.deepEqual(parseMoments(search), MOMENT_DEFAULTS, search);
});

test('a plain list is exactly what is on; signed names adjust the defaults', () => {
  assert.deepEqual(on('?moments=none'), []);
  assert.deepEqual(on('?moments=off'), []);
  assert.deepEqual(on('?moments=all'), [...MOMENTS]);
  assert.deepEqual(on('?moments=breach'), ['breach']);
  assert.deepEqual(on('?moments=Skin, instrument'), ['skin', 'instrument']);
  assert.deepEqual(on('?moments=-breach'), MOMENTS.filter((m) => m !== 'breach' && MOMENT_DEFAULTS[m]));
});

test('a plus sign typed in the address adds to the defaults', () => {
  assert.deepEqual(parseMoments('?moments=+breach', { ...MOMENT_DEFAULTS, breach: false, instrument: false }), { ...MOMENT_DEFAULTS, breach: true, instrument: false });
  assert.deepEqual(parseOceanEffects('?ocean=+flow'), { ...OCEAN_EFFECT_DEFAULTS, flow: true });
});

test('the two switches read the same address without touching each other', () => {
  const search = '?ocean=-wake&moments=breach';
  assert.deepEqual(parseOceanEffects(search), { ...OCEAN_EFFECT_DEFAULTS, wake: false });
  assert.deepEqual(on(search), ['breach']);
});
