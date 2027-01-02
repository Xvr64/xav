import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST, lookToward, saidAt, songOf } from './songShape.ts';
import { CV_DATA } from './cvData.ts';
import { orientWhale, qRotate, vDot } from './whale3dPose.ts';

test('every language of the CV has a greeting, its syllables in order and inside the water it is drawn in', () => {
  for (const { id } of CV_DATA.languages) {
    const song = songOf(id);
    assert.ok(song.length >= 2, id);
    let end = 0;
    for (const s of song) {
      assert.ok(s.from >= end && s.to > s.from && s.to <= 1, id);
      end = s.to;
      for (const p of s.pitch) assert.ok(p >= 0 && p <= 1, `${id} ${p}`);
      assert.ok(s.loud[0] === 0 && s.loud.at(-1) < 1e-3, 'each syllable comes and goes');
    }
  }
  assert.deepEqual(songOf('xx'), []);
});

test('the voice bends the way the greeting is said', () => {
  const at = (id, u) => saidAt(songOf(id), u)?.pitch;
  assert.ok(at('en', 0.95) < at('en', 0.4), 'Hello falls');
  assert.ok(at('fr', 0.95) > at('fr', 0.1), 'Bonjour rises');
  assert.ok(at('zh', 0.4) > at('zh', 0.02) + 0.4 && at('zh', 0.75) < at('zh', 0.52), 'nǐ rises, hǎo dips');
  assert.equal(saidAt(songOf('zh'), 0.46), null, 'a breath between the two');
});

const nose = (q) => qRotate(q, [0, 0, -1]);
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, vDot(a, b))));
test('a whale turns toward the song, and never further than it can look', () => {
  const free = orientWhale([1, 0, 0], [0, 1, 0]), up = [0.3, 0.95, 0.1];
  assert.ok(angle(nose(lookToward(free, up, 1)), up.map((v) => v / Math.hypot(...up))) < 0.02);
  for (let a = 0; a < 6.3; a += 0.05) assert.ok(angle(nose(lookToward(free, [Math.cos(a), 0.1, Math.sin(a)], 1)), nose(free)) < MOST + 0.01);
  assert.ok(angle(nose(lookToward(free, up, 0)), nose(free)) < 1e-3);
  assert.ok(angle(nose(lookToward(free, [-1, 0, 0], 1)), nose(free)) < 0.01, 'straight behind it, it swims on');
});

test('a listening whale never throws itself round, wherever the song is and however it swims', () => {
  // All the way round, level and nearly so: past the song, and past the way straight away from it
  const step = 0.006;
  for (const lift of [0, 0.002, 0.01, 0.05, 0.2, 0.6]) for (const way of [1, -1]) {
    let last = null;
    for (let a = 0; a < 2 * Math.PI; a += step) {
      const now = nose(lookToward(orientWhale([Math.cos(a * way), 0, Math.sin(a * way)], [0, 1, 0]), [1, lift, 0], 1));
      if (last) assert.ok(angle(now, last) < 4 * step, `${lift} at ${a}: ${angle(now, last)}`);
      last = now;
    }
  }
});
