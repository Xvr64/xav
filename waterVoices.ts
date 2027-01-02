/**
 * THE WATER'S VOICES. Three for the instrument at Interests (oceanInstrument.ts): a drum, the page's
 * own tick with a note in it, a whale far off; the calls of the Languages (whaleSong.ts); the ship
 * over Experience (shipPassage.ts). They play through the page's one sound engine and its
 * one switch (decodeAudio.ts), and load with the first of those chapters: nobody else needs them.
 */
import { guestVoices, soundingEngine } from './decodeAudio';

/** Notes of the water sounding or about to at once; extra ones are dropped, never stacked. */
export const MAX_WATER_VOICES = 8;
/** And of those, the long calls: they must leave room for the rhythm. */
const MAX_CALLS = 3;
/** Everything the water plays comes through water: it takes the edge off, and more of it from the low voices. */
const WATER_CUTOFF: Record<WaterVoice, number> = { drum: 640, click: 3200, call: 1500 };
/** How long each rings, seconds. */
const WATER_LENGTH: Record<WaterVoice, number> = { drum: 0.42, click: 0.09, call: 1.5 };

export type WaterVoice = 'drum' | 'click' | 'call';
const waterNotes = new Set<{ kind: WaterVoice | 'song' | 'ship'; stop(): void }>();

/**
 * The sound's own clock, or null while nothing can be heard: `time` is where the audio graph is,
 * `lag` how much later what it plays reaches the ear.
 */
export function soundClock(): { time: number; lag: number } | null {
  const e = soundingEngine();
  if (!e) return null;
  return { time: e.ctx.currentTime, lag: Math.min(0.3, e.ctx.outputLatency || e.ctx.baseLatency || 0) };
}

/** Keeps a note until it ends, so that it can be taken back at any time before. */
function hold(kind: WaterVoice | 'song' | 'ship', ctx: AudioContext, sources: AudioScheduledSourceNode[], nodes: AudioNode[], out: GainNode) {
  let left = sources.length;
  const note = {
    kind,
    stop() {
      if (!waterNotes.delete(note)) return;
      // Let go in a hundredth of a second: silence at once, without a click of its own
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, 0.004);
      for (const s of sources) { try { s.stop(now + 0.03); } catch { /* it has already ended */ } }
    }
  };
  for (const s of sources) s.onended = () => {
    s.disconnect();
    if (--left > 0) return;
    waterNotes.delete(note);
    for (const n of nodes) n.disconnect();
  };
  waterNotes.add(note);
}

/**
 * One note of the water at `at` on that clock (a moment ahead; at once if that has just passed).
 * Through the same master as the keyboard ticks, so the one sound switch governs it; every note is
 * kept until it ends, so that switch, a hidden tab or leaving the chapter can take it back.
 */
export function playWaterVoice(kind: WaterVoice, freq: number, at: number, level = 1): boolean {
  const e = soundingEngine();
  if (!e || waterNotes.size >= MAX_WATER_VOICES) return false;
  if (kind === 'call' && [...waterNotes].filter((n) => n.kind === 'call').length >= MAX_CALLS) return false;
  const { ctx } = e;
  const start = Math.max(ctx.currentTime, at), end = start + WATER_LENGTH[kind];
  const water = ctx.createBiquadFilter();
  water.type = 'lowpass';
  water.frequency.value = WATER_CUTOFF[kind];
  water.Q.value = 0.6;
  const out = ctx.createGain();
  water.connect(out).connect(e.master);
  const sources: AudioScheduledSourceNode[] = [];
  const tone = (type: OscillatorType, peak: number, attack: number, pitch: (p: AudioParam) => void) => {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    pitch(osc.frequency);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak * level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(water);
    osc.start(start);
    osc.stop(end + 0.02);
    sources.push(osc);
  };
  if (kind === 'drum') {
    // A skin struck under water: the note falls into place, and its octave is what a phone can play
    const fall = (to: number) => (p: AudioParam) => { p.setValueAtTime(to * 2.4, start); p.exponentialRampToValueAtTime(to, start + 0.07); };
    tone('sine', 1.7, 0.004, fall(freq));
    tone('triangle', 0.55, 0.004, fall(freq * 2));
  } else if (kind === 'click') {
    // The page's own keyboard tick, with a note in it
    const tick = ctx.createBufferSource(), soft = ctx.createGain();
    tick.buffer = e.buffers[Math.round(freq) % e.buffers.length];
    soft.gain.value = 0.5 * level;
    tick.connect(soft).connect(water);
    tick.start(start);
    sources.push(tick);
    tone('triangle', 0.42, 0.003, (p) => p.setValueAtTime(freq, start));
  } else {
    // A whale far off: it rises into the note, holds it, and lets it sink
    const bend = (k: number) => (p: AudioParam) => {
      p.setValueAtTime(freq * k * 0.9, start);
      p.exponentialRampToValueAtTime(freq * k * 1.012, start + 0.24);
      p.exponentialRampToValueAtTime(freq * k, start + 0.6);
      p.exponentialRampToValueAtTime(freq * k * 0.86, end);
    };
    tone('sine', 0.55, 0.14, bend(1));
    tone('sine', 0.13, 0.2, bend(2.004));
  }
  hold(kind, ctx, sources, [water, out], out);
  return true;
}

/**
 * A greeting as a whale would call it (Languages): each syllable is one call, bent the way the voice
 * bends in it. `said` is what whaleSong.ts draws, so the eye and the ear are given the same line:
 * `[from, to, pitch…]`, the times 0 … 1 of `length` seconds, the pitches evenly spaced, 0 low … 1 high.
 */
export function playSong(said: readonly { from: number; to: number; pitch: Float32Array; loud: Float32Array }[], delay: number, length: number): boolean {
  const e = soundingEngine();
  if (!e) return false;
  const { ctx } = e, water = ctx.createBiquadFilter(), out = ctx.createGain(), sources: AudioScheduledSourceNode[] = [];
  water.type = 'lowpass';
  water.frequency.value = 1700;
  water.Q.value = 0.5;
  water.connect(out).connect(e.master);
  for (const s of said) {
    const start = ctx.currentTime + delay + s.from * length, lasts = (s.to - s.from) * length;
    for (const [k, level] of [[1, 0.9], [2.003, 0.3], [3.01, 0.1]]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.setValueCurveAtTime(s.pitch.map((p) => 150 * k * 2 ** (1.6 * p)), start, lasts);
      gain.gain.value = 0;
      gain.gain.setValueCurveAtTime(s.loud.map((v) => v * level), start, lasts);
      osc.connect(gain).connect(water);
      osc.start(start);
      osc.stop(start + lasts + 0.02);
      sources.push(osc);
    }
  }
  hold('song', ctx, sources, [water, out], out);
  return true;
}

/**
 * The ship heard from under it (Experience): the blades of its screw beating in a low rumble, which
 * comes up, goes over and is lost. `since` is how far into its passage it is (seconds), when the
 * sound is turned on while it goes by.
 */
export function playShip(since: number): boolean {
  const e = soundingEngine();
  if (!e) return false;
  const { ctx } = e, now = ctx.currentTime, water = ctx.createBiquadFilter(), blades = ctx.createGain(), passing = ctx.createGain(), out = ctx.createGain();
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0, brown = 0; i < data.length; i++) { brown = (brown + (Math.random() - 0.5) * 0.12) * 0.985; data[i] = brown; }
  const rumble = ctx.createBufferSource(), hum = ctx.createOscillator(), beat = ctx.createOscillator(), depth = ctx.createGain();
  rumble.buffer = noise;
  rumble.loop = true;
  hum.type = 'triangle';
  hum.frequency.value = 62;
  beat.frequency.value = 3.4;
  depth.gain.value = 0.38;
  blades.gain.value = 0.6;
  beat.connect(depth).connect(blades.gain);
  water.type = 'lowpass';
  water.frequency.value = 260;
  const low = ctx.createGain();
  low.gain.value = 0.35;
  rumble.connect(blades);
  hum.connect(low).connect(blades);
  blades.connect(water).connect(passing).connect(out).connect(e.master);
  // Loudest as the screw goes over. On a gain of its own: `out` is what silences it at once, and a browser may
  // refuse that on a gain whose curve is still running
  const at = (s: number) => Math.exp(-(((s - 4.9) / 2.3) ** 2));
  const left = Math.max(0.1, 9 - since);
  passing.gain.value = 0;
  passing.gain.setValueCurveAtTime(Float32Array.from({ length: 24 }, (_, i) => 1.5 * at(since + (left * i) / 23) * Math.min(1, i / 2) * Math.min(1, (23 - i) / 2)), now, left);
  const sources = [rumble, hum, beat];
  for (const s of sources) { s.start(now); s.stop(now + left + 0.05); }
  hold('ship', ctx, sources, [water, blades, passing, out, depth, low], out);
  return true;
}

/** Take back every note of the water, playing or still to come. */
export function stopWaterVoices() {
  for (const note of [...waterNotes]) note.stop();
}
// The sound going off, a hidden page and a closed engine take the notes back too
guestVoices.stop = stopWaterVoices;
