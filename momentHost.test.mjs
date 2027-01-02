import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createMagneticGestureMachine, apart, chapter, gestureClaimed, gestureClaims, publishChapter } from './magneticCVState.ts';

// The production host with its moments stubbed: when each one's code is asked for, started and ended
const compiled = ts.transpileModule(fs.readFileSync(new URL('./momentHost.ts', import.meta.url), 'utf8')
  .replace(/import\('\.\/(\w+)'\)/g, "fetchMoment('$1')"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

function host(on = { skin: true, breach: true, instrument: true }, magneticCV = true, broken = false) {
  const asked = [], scenes = [];
  const exports = {};
  publishChapter(null, false, null);
  vm.runInNewContext(compiled, {
    exports, Promise, console: { error() {} }, Element: FakeElement,
    fetchMoment: async (name) => {
      asked.push(name);
      return { arrive: (h) => { if (broken) throw new Error('arriving'); const s = { name, left: 0, hold: false, h, leave() { s.left++; }, holding: () => s.hold }; scenes.push(s); return s; } };
    },
    require: (name) => name === './moments' ? { moments: on } : { apart, chapter, gestureClaims, magneticCV }
  });
  const stop = exports.mountMoments();
  return { asked, scenes, stop, momentScene: exports.momentScene, momentPlays: exports.momentPlays };
}
class FakeElement { constructor(moment) { this.dataset = { momentKeys: moment }; } closest() { return this; } }
const settle = () => new Promise((r) => setImmediate(r));

test('a moment is fetched on the way to its chapter, starts at rest there and ends on leaving', async () => {
  const h = host();
  publishChapter('journey', true, null);
  await settle();
  assert.deepEqual(h.asked, [], 'nothing before the chapters that need it');
  publishChapter('interests', false, 'contact');
  await settle();
  assert.ok(h.asked.includes('breach'));
  assert.equal(h.scenes.length, 0, 'not before the landing');
  publishChapter('contact', true, null);
  await settle();
  assert.deepEqual(h.scenes.map((s) => s.name), ['breach']);
  publishChapter('contact', false, 'interests');
  assert.equal(h.scenes[0].left, 1);
  assert.equal(h.momentScene('breach'), null);
  h.stop();
});

test('a late load never starts a chapter already left, and a holding moment leaves when it lets go', async () => {
  const h = host();
  publishChapter('contact', true, null);
  publishChapter('interests', true, null);
  await settle();
  assert.deepEqual(h.scenes.map((s) => s.name), ['oceanInstrument']);
  publishChapter('contact', true, null);
  await settle();
  const breach = h.scenes.at(-1);
  breach.hold = true;
  publishChapter('journey', true, null);
  assert.equal(breach.left, 0, 'the breach lands on the cover before it leaves');
  breach.hold = false;
  breach.h.changed();
  assert.equal(breach.left, 1);
  h.stop();
  assert.equal(chapter.listeners.size, 0);
});

test('with every moment off, or without the Magnetic CV, nothing listens and nothing is fetched', async () => {
  for (const h of [host({ skin: false, breach: false, instrument: false }), host(undefined, false)]) {
    assert.equal(chapter.listeners.size, 0);
    publishChapter('contact', true, null);
    await settle();
    assert.deepEqual(h.asked, []);
    h.stop();
  }
});

test('the first claim that answers has the gesture; none leaves it to the page', () => {
  const seen = [];
  const a = () => { seen.push('a'); return false; }, b = () => { seen.push('b'); return true; }, c = () => { seen.push('c'); return true; };
  assert.equal(gestureClaimed({}), false);
  [a, b, c].forEach((fn) => gestureClaims.add(fn));
  assert.equal(gestureClaimed({}), true);
  assert.deepEqual(seen, ['a', 'b']);
  gestureClaims.clear();
});

test("a control's key is the moment's only when the moment uses it", async () => {
  const h = host();
  publishChapter('interests', true, null);
  await settle();
  const press = (key) => gestureClaimed({ type: 'keydown', key, target: new FakeElement('instrument') });
  assert.equal(press('ArrowUp'), false, 'no key handler: the chapter controller gets it');
  h.scenes[0].key = (e) => e.key === 'ArrowLeft';
  assert.equal(press('ArrowLeft'), true);
  assert.equal(press('ArrowUp'), false);
  h.stop();
  assert.equal(gestureClaims.size, 0);
});

test('a moment that throws never stops the page', async (t) => {
  t.mock.method(console, 'error', () => {});
  const h = host();
  publishChapter('contact', true, null);
  await settle();
  h.scenes[0].leave = () => { throw new Error('leaving'); };
  assert.doesNotThrow(() => publishChapter('contact', false, 'interests'));
  assert.equal(h.momentScene('breach'), null);
  const bad = () => { throw new Error('listener'); };
  chapter.listeners.add(bad);
  assert.doesNotThrow(() => publishChapter('interests', true, null));
  chapter.listeners.delete(bad);
  gestureClaims.add(bad);
  assert.equal(gestureClaimed({ type: 'wheel' }), false);
  gestureClaims.delete(bad);
  h.stop();
});

test('the tail of a claimed wheel stream drains: letting go of it changes no chapter', () => {
  const stream = (claimedPackets) => {
    const machine = createMagneticGestureMachine();
    let snaps = 0;
    for (let i = 0; i < 60; i++) {
      const now = 1000 + i * 16, delta = Math.max(3, 60 - i * 1.2);
      if (i < claimedPackets) { machine.noteExternalWheel(delta, now); continue; }
      const action = machine.feedWheel(delta, now, () => ({ room: 0, hasTarget: true }));
      if (action.kind === 'snap') { snaps++; machine.beginTransition(action.dir, now); }
    }
    return snaps;
  };
  assert.equal(stream(0), 1, 'unclaimed, the same stream changes one chapter');
  assert.equal(stream(15), 0);
});

test('a moment that cannot start offers no control', async () => {
  const h = host(undefined, true, true);
  assert.equal(h.momentPlays('breach'), true);
  publishChapter('contact', true, null);
  await settle(); await settle();
  assert.equal(h.momentScene('breach'), null);
  assert.equal(h.momentPlays('breach'), false);
  h.stop();
});
