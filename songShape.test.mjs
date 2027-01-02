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
test('a whale turns toward the song, never further than it can look, and never changes sides', () => {
  const free = orientWhale([1, 0, 0], [0, 1, 0]), up = [0.3, 0.95, 0.1];
  assert.ok(angle(nose(lookToward(free, up, 1, null).quaternion), up.map((v) => v / Math.hypot(...up))) < 0.02);
  assert.ok(angle(nose(lookToward(free, [-1, 0.1, 0], 1, null).quaternion), nose(free)) < MOST + 0.01);
  assert.ok(angle(nose(lookToward(free, up, 0, null).quaternion), nose(free)) < 1e-3);
  // Swimming on while it listens, it passes the opposite direction: no jump
  let axis = null, last = null;
  for (let i = 0; i <= 200; i++) {
    const a = Math.PI * (0.8 + 0.4 * (i / 200)), q = lookToward(orientWhale([Math.cos(a), 0, Math.sin(a)], [0, 1, 0]), [1, 0.2, 0], 1, axis);
    axis = q.axis;
    if (last) assert.ok(angle(nose(q.quaternion), last) < 0.08, `frame ${i}`);
    last = nose(q.quaternion);
  }
});
