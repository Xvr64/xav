import * as THREE from 'three';
import { memoryWater } from './profileMemoryTimeline';
import { WHALE_LOOK, WhaleAsciiRenderer, type WhaleState } from './whale3dRenderer';
import { ambientWhalesLive, globeZone, onWhalePassageRefresh, readingZones, whaleDirection, whalePassage, whaleSpinesStage, whaleStage, whaleStretches, whaleStrength, smallPrintStrength, GLOBE_CAPTION_COPY_WIDTH, SMALL_PRINT_MAX_HEIGHT } from './oceanDirection';
import { LANE_PROBES, LANE_SHIFT_MAX, ambientCamera, laneShiftRate, newTravel, noteScrollIntent, projectedBounds, sampleAmbientWhale, sideLanesFit, stepTravel, type AmbientComposition } from './ambientWhaleScene';
import { samplePassageWhales } from './whalePassageScene';
import { seaFilm, seaY } from './seaFilm';
import { crewWantsFullRate, crewWantsOverlay, whaleCrew, type WhaleFrame } from './whaleCrew';
import { qFromBasis, qRotate, scull, skinFrames, type Quat } from './whale3dPose';
import { EYE_S, SPINE_NODES, eyeY, halfWidthAt, type V3 } from './whale3dAnatomy';
import { createWhaleEyes, eyePortrait, swimmingEye } from './whaleEye';
import { passage } from './magneticCVState';
import { globeScrollGeometry, inkMixFromAbyss } from './abyssPalette';
import { waterShade } from './terminalMotion';
import { creation, arrivalOffset, easeRange, WHALES_ARRIVE_AT, CAMERA_SETTLE_AT, WHALE_FADE_SPAN } from './creationTimeline';
import { arrival } from './journeyEntry';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** A finite number, or the fallback: one bad frame (a zero-height viewport) must never poison eased state. */
const finite = (x: number, fallback: number) => (Number.isFinite(x) ? x : fallback);

/** One context, geometry and atlas; two skinned meshes. */
export function mountAmbientWhales(host: HTMLElement): () => void {
  const canvas = document.createElement('canvas');
  canvas.className = 'absolute inset-0 w-full h-full block pointer-events-none';
  canvas.dataset.whaleRenderer = 'shared-3d';
  host.appendChild(canvas);
  let ascii: WhaleAsciiRenderer;
  try { ascii = new WhaleAsciiRenderer(canvas, { gbufferScale: innerWidth < 768 ? 0.5 : 0.65 }); }
  catch { canvas.remove(); return () => undefined; }
  let disposed = false;
  let raf = 0;
  let last = performance.now();
  let lastDraw = 0;
  let seconds = 0;
  let dirty = true;
  let frameCount = 0;
  let meanMs = 0;
  let quality = innerWidth < 768 ? 0.5 : 0.65;
  let viewKey = '';
  let whalesWarm = false;
  let current: WhaleState[] = [];
  let debugTime: number | null = null;
  let debugAngles: { whale: number; yaw: number; pitch: number; roll: number } | null = null;
  let forceReduced = false;
  let qa: { update(): void; destroy(): void } | undefined;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => motion.matches || forceReduced;
  const vw = () => Math.max(1, innerWidth || 1);
  const vh = () => Math.max(1, innerHeight || 1);
  // The whales look at the visitor; on the cover and on Contact one comes near (whaleEye.ts)
  const eyes = createWhaleEyes({
    stage: () => {
      if (creation.active || arrival.open || whalePassage.active) return null;
      if ((whaleStretches.get('contact')?.weight ?? 0) > 0.6 && (!passage.destination || passage.destination.id === 'contact')) return 'contact';
      return scrollY < vh() * 0.25 && !passage.destination ? 'cover' : null;
    },
    reduced
  });
  /** The eye's place on a whale's skin, in the world, on its left (-1) or right (1) flank. */
  const eyeOf = (w: WhaleState, flank = -1): V3 => {
    const f = skinFrames(w.articulation), at = EYE_S * (SPINE_NODES - 1), n = Math.floor(at), t = at - n;
    const spine = [0, 1, 2].map(k => f.p[n * 4 + k] + (f.p[n * 4 + 4 + k] - f.p[n * 4 + k]) * t);
    const side = qRotate([f.q[n * 4], f.q[n * 4 + 1], f.q[n * 4 + 2], f.q[n * 4 + 3]], [flank * halfWidthAt(EYE_S) * 0.96, eyeY(), 0]);
    const p = qRotate(w.quaternion, [0, 1, 2].map(k => (spine[k] + side[k]) * w.scale) as V3);
    return [p[0] + w.position[0], p[1] + w.position[1], p[2] + w.position[2]];
  };
  const avoid = [0, 0];
  const laneShift = [0, 0];
  /** Share of each torso's box covered by copy at the last composition (QA reads it). */
  const torsoCover = [0, 0];
  /** How much the whales lie over small print now, eased (smallPrintStrength). */
  let smallPrint = 0;
  let laneBias = true;
  const composition: AmbientComposition = { width: vw(), height: vh(), scroll: 0, weight: finite(whaleDirection.weight, 0), lanes: whaleDirection.lanes.map(l => ({ ...l })), surfaceY: whaleDirection.surfaceY, avoid, laneShift };
  /** Share of a screen box covered by reading text (line boxes, capped at 1). */
  const textCover = (rects: ReturnType<typeof readingZones.read>, x0: number, y0: number, x1: number, y1: number) => {
    let sum = 0;
    for (const r of rects) {
      const w = Math.min(x1, r.left + r.width) - Math.max(x0, r.left);
      const h = Math.min(y1, r.top + r.height) - Math.max(y0, r.top);
      if (w > 0 && h > 0) sum += w * h;
    }
    return Math.min(1, sum / Math.max(1, (x1 - x0) * (y1 - y0)));
  };
  /**
   * Composition: where a whale's torso (the densest engraving) has settled over a block of copy,
   * it drifts toward whichever side, above or below, holds less text. Eased, so it reads as the
   * animal choosing open water, never as a correction.
   *
   * In the deep CV chapters on a wide screen the copy fills the reading measure from the left
   * edge to the right column, and a torso drifting up or down only finds the next line. There the
   * whale's lane also moves sideways (laneShiftRate, ambientWhaleScene.ts), toward the side that
   * holds less copy, and holds wherever the torso has found open water; the animal swims after
   * its lane on its own heading. Everywhere else (the cover, the Globe, the Profile's framing,
   * phones) the lane eases back home.
   */
  const deepCopyLanes = () => {
    // Only the desktop layout leaves open water beside the CV copy (sideLanesFit, ambientWhaleScene.ts)
    if (!laneBias || !sideLanesFit(vw()) || composition.weight < 0.5 || memoryWater.framed) return false;
    const abyss = 1 - waterShade(scrollY, globeScrollGeometry.start, globeScrollGeometry.travel) / 255;
    return inkMixFromAbyss(abyss) > 0.5;
  };
  const composeAround = (dt: number) => {
    const rects = readingZones.read();
    const deep = deepCopyLanes();
    for (let i = 0; i < 2; i++) {
      const sp = ambientWhalesLive.spines[i];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let n = 10; n <= 30; n++) {
        const x = sp[n * 2], y = sp[n * 2 + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      let want = 0;
      let sideways = 0;
      torsoCover[i] = 0;
      if (x1 > x0 && rects.length) {
        const girth = 0.08 * ambientCamera(vw(), vh()).px;
        x0 = Math.max(0, x0 - girth); x1 = Math.min(vw(), x1 + girth);
        y0 -= girth; y1 += girth;
        if (x1 > x0 && y1 > 0 && y0 < vh()) {
          const shift = vh() * 0.3;
          const here = textCover(rects, x0, y0, x1, y1);
          torsoCover[i] = here;
          const up = textCover(rects, x0, y0 - shift, x1, y1 - shift);
          const down = textCover(rects, x0, y0 + shift, x1, y1 + shift);
          want = Math.max(-1, Math.min(1, (down - up) * 4)) * 0.07 * Math.min(1, here / 0.12);
          if (deep) {
            // The same box moved across the screen; a place it would mostly leave is not open water
            const width = x1 - x0;
            sideways = laneShiftRate(LANE_PROBES.map((p) => {
              const a = Math.max(0, x0 + p * vw()), b = Math.min(vw(), x1 + p * vw());
              return b - a < 0.6 * width ? NaN : textCover(rects, a, y0, b, y1);
            }));
          }
        }
      }
      avoid[i] = finite(avoid[i] + (want - avoid[i]) * (1 - Math.exp(-dt / 1.2)), 0);
      // Outside the deep chapters the lane eases home
      laneShift[i] = deep
        ? Math.max(-LANE_SHIFT_MAX, Math.min(LANE_SHIFT_MAX, finite(laneShift[i] + sideways * dt, 0)))
        : finite(laneShift[i] * Math.exp(-dt / 2.5), 0);
    }
  };
  /** Whether either body lies over a line of small print (spine nodes with the body's own girth). */
  const overSmallPrint = (): boolean => {
    const girth = 0.1 * ambientCamera(vw(), vh()).px;
    const touches = (left: number, top: number, width: number, height: number) => {
      for (const sp of ambientWhalesLive.spines) for (let n = 3; n <= 45; n += 3) {
        const x = sp[n * 2], y = sp[n * 2 + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        // Full girth through the torso, tapering toward the snout and the tail stock
        const r = girth * Math.min(1, (n + 4) / 14, (50 - n) / 20);
        const dx = Math.max(left - x, 0, x - left - width), dy = Math.max(top - y, 0, y - top - height);
        if (dx * dx + dy * dy < r * r) return true;
      }
      return false;
    };
    const caption = globeZone.rects[1];
    if (caption && touches(caption.left, caption.top, Math.min(caption.width, GLOBE_CAPTION_COPY_WIDTH), caption.height)) return true;
    for (const r of readingZones.read())
      if (r.field && r.height <= SMALL_PRINT_MAX_HEIGHT && r.top + r.height > 0 && r.top < vh() && touches(r.left, r.top, r.width, r.height)) return true;
    return false;
  };
  // The scroll's direction drives the whales' travel: + down, - up (smoothed, saturating)
  const travel = newTravel(0);
  let profileBlend = 0;
  const swimRotation = new THREE.Quaternion(), profileRotation = new THREE.Quaternion();
  const broadside = new THREE.Euler(0, 0, 0, 'ZXY');
  let lastScroll = scrollY;
  let lastCreationTime = creation.time;
  let scrollVel = 0;
  const resize = (w: number, h: number) => {
    // Render the glyph atlas sharply on phones. The geometry buffer is sized
    // independently in CSS pixels, so its sampling cost stays fixed.
    const dpr = Math.min(devicePixelRatio || 1, w < 768 ? 1.5 : 1.25);
    const key = `${w}:${h}:${dpr}`;
    if (key === viewKey) return false;
    viewKey = key;
    ascii.resize(w, h, dpr);
    ascii.setStyle({ mode: 'shape', cellW: 6, cellH: 10 });
    return true;
  };
  const publishSpines = () => {
    ascii.camera.updateMatrixWorld();
    const p = new THREE.Vector3();
    current.forEach((w, i) => {
      ambientWhalesLive.depths[i] = w.visible && Number.isFinite(w.position[2]) ? w.position[2] : 0;
      if (!w.visible) {
        ambientWhalesLive.spines[i].fill(NaN);
        return;
      }
      const frames = skinFrames(w.articulation);
      for (let n = 0; n < 48; n++) {
        const local = qRotate(w.quaternion, [frames.p[n * 4] * w.scale, frames.p[n * 4 + 1] * w.scale, frames.p[n * 4 + 2] * w.scale]);
        p.set(local[0] + w.position[0], local[1] + w.position[1], local[2] + w.position[2]).project(ascii.camera);
        ambientWhalesLive.spines[i][n * 2] = (p.x + 1) * innerWidth / 2;
        ambientWhalesLive.spines[i][n * 2 + 1] = (1 - p.y) * innerHeight / 2;
      }
    });
  };
  /** Advance the scroll signal and the whales' travel by one running frame. */
  const advanceTravel = (dt: number) => {
    const y = scrollY;
    if (whalePassage.active && whalePassage.blend >= 0.99) {
      lastScroll = y;
      scrollVel = 0;
      return;
    }
    // A jump (anchor link, restore) is not a swim: cap what one frame can contribute
    const dy = Math.max(-vh() * 0.25, Math.min(vh() * 0.25, finite(y - lastScroll, 0)));
    // Observe direction before velocity smoothing can conceal a reversal. Anchor jumps do not
    // trigger a maneuver.
    if (Math.abs(y - lastScroll) < vh() * 0.25) noteScrollIntent(travel, dy);
    lastScroll = y;
    const raw = dt > 0 ? dy / dt : 0;
    scrollVel = finite(scrollVel + (raw - scrollVel) * (1 - Math.exp(-dt / 0.12)), 0);
    // Even an unhurried reading scroll (a quarter viewport per second) visibly turns the whales;
    // about one viewport per second is a brisk scroll (signal near 0.9)
    composeAround(dt);
    smallPrint = finite(smallPrint + (Number(overSmallPrint()) - smallPrint) * (1 - Math.exp(-dt / 0.45)), 0);
    stepTravel(travel, Math.tanh(scrollVel / (vh() * 0.6)), dt, seconds, composition);
  };
  const drawAmbient = (dt: number) => {
    resize(vw(), vh());
    const ease = reduced() ? 1 : 1 - Math.exp(-dt * 1.3);
    composition.width = vw(); composition.height = vh();
    composition.weight = finite(composition.weight + (finite(whaleDirection.weight, 0) - composition.weight) * ease, 0);
    composition.lanes.forEach((l, i) => {
      const t = whaleDirection.lanes[i] ?? l;
      l.x = finite(l.x + (t.x - l.x) * ease, 0.5); l.y = finite(l.y + (t.y - l.y) * ease, 0.5);
    });
    composition.surfaceY = whaleDirection.surfaceY;
    // Debug seeks sample the pure paths; otherwise the whales hold their integrated heading
    const live = debugTime === null && !reduced() ? travel : undefined;
    // The opening: the arrival's speed quickens the swim itself, so the flukes power the approach
    if (creation.active) [0, 1].forEach(i => {
      const a = arrivalOffset(lastCreationTime, i, travel.fwd[i] ?? undefined), b = arrivalOffset(creation.time, i, travel.fwd[i] ?? undefined);
      travel.swim[i] += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * (creation.paused ? 0 : 0.25);
    });
    lastCreationTime = creation.time;
    current = [0, 1].map(i => ({ ...sampleAmbientWhale(i, debugTime ?? seconds, composition, live), dissolve: 0, visible: true }));
    if (creation.active) current.forEach((w, i) => {
      const offset = arrivalOffset(creation.time, i, travel.fwd[i] ?? undefined);
      w.position = w.position.map((v, axis) => v + offset[axis]) as V3;
      // One unseen draw (opacity 0) at the very start: the whales' shaders compile now, in the
      // dark, rather than freezing the frame on which they first appear at the waterline
      w.visible = creation.time >= WHALES_ARRIVE_AT || !whalesWarm;
    });
    whalesWarm = true;
    const frame = ambientCamera(vw(), vh());
    // A broadside of both living animals in the open water around the Profile
    // copy, at the size they swim at everywhere else. Keep the actual articulated
    // skin/fluke beat as the camera reframes.
    const framed = Number(memoryWater.framed);
    profileBlend += (framed - profileBlend) * (reduced() ? 1 : 1 - Math.exp(-dt * 5.5));
    if (profileBlend > 0.002) current.forEach((w, i) => {
      const narrow = vw() < 851;
      const t = seconds * 0.13 + i * 2.8;
      const x = (i ? (narrow ? 0.56 : 0.37) : (narrow ? 0.44 : 0.47)) + 0.04 * Math.sin(t);
      const y = (i ? (narrow ? 0.92 : 0.93) : (narrow ? 0.31 : 0.13)) + 0.022 * Math.cos(t);
      const depth = i ? -0.32 : -0.08;
      const perspective = (frame.z - depth) / frame.z;
      w.position = [
        mix(w.position[0], (x * 2 - 1) * frame.halfW * perspective, profileBlend),
        mix(w.position[1], (1 - y * 2) * frame.halfH * perspective, profileBlend),
        mix(w.position[2], depth, profileBlend)
      ];
      broadside.set(0.10 * Math.sin(t), (i ? 1.25 : -1.22) + 0.12 * Math.cos(t), (i ? -0.21 : 0.13) + 0.05 * Math.sin(t));
      w.quaternion = swimRotation.fromArray(w.quaternion).slerp(profileRotation.setFromEuler(broadside), profileBlend).toArray() as Quat;
    });
    const now = performance.now();
    const beside = eyes.step(now);
    // Between two beats the flippers scull and the head turns toward what it looks at. The film
    // of the open-water passage plays its own poses.
    const alive = reduced() ? 0 : 1 - Math.min(1, whalePassage.active ? whalePassage.blend * 2 : 0);
    if (alive > 0) current.forEach((w, i) => {
      const e = eyes.state(i);
      w.articulation = { ...scull(w.articulation, i, seconds, alive), headYaw: e.headYaw * alive, headPitch: e.headPitch * alive };
    });
    // On the cover and on Contact the nearer whale swims up beside the copy, its eye held near one
    // place on screen while the rest of the animal keeps breathing and beating around it
    const portrait = eyePortrait(eyes.stage(), vw(), vh());
    if (beside > 0) {
      const w = current[0];
      const t = seconds * 0.5;
      const still = reduced() ? 0 : 1;
      const depth = 0.12 + 0.05 * Math.sin(seconds * 0.23) * still, perspective = (frame.z - depth) / frame.z;
      const rise = portrait.rise + (0.045 * Math.sin(t) + 0.02 * Math.sin(t * 1.7 + 1)) * still;
      const c = Math.cos(rise), s = Math.sin(rise);
      // Facing left, its left side to the visitor, turned slightly toward them and never quite still
      const turn = 0.16 + 0.09 * Math.sin(seconds * 0.31 + 0.6) * still, ct = Math.cos(turn), st = Math.sin(turn);
      const nose: V3 = [-c * ct, s * ct, st], back: V3 = [s, c, 0];
      const right: V3 = [back[1] * -nose[2], nose[2] * back[0], back[0] * -nose[1] + back[1] * nose[0]];
      const pose = { ...w, quaternion: qFromBasis(right, back, [-nose[0], -nose[1], -nose[2]]), scale: (portrait.length / frame.px) * perspective, position: [0, 0, 0] as V3 };
      const eye = eyeOf(pose);
      const x = portrait.x + 0.009 * Math.sin(t * 0.8) * still, y = portrait.y + 0.012 * Math.cos(t) * still;
      pose.position = [(x * 2 - 1) * frame.halfW * perspective - eye[0], (1 - y * 2) * frame.halfH * perspective - eye[1], depth - eye[2]];
      w.position = w.position.map((v, axis) => mix(v, pose.position[axis], beside)) as V3;
      w.scale = mix(w.scale, pose.scale, beside);
      w.quaternion = swimRotation.fromArray(w.quaternion).slerp(profileRotation.fromArray(pose.quaternion), beside).toArray() as Quat;
      // It swims on from where it was looked at: the free swim is kept under the pose
      if (beside > 0.9 && still) {
        travel.position[0] = [w.position[0] - travel.side[0], w.position[1] - travel.drift[0], w.position[2] - travel.deep[0]];
        travel.fwd[0] = [...nose]; travel.up[0] = [...back]; travel.bank[0] = [0, 0];
        travel.att[0] = [Math.atan2(nose[0], -nose[2]), Math.asin(Math.max(-1, Math.min(1, nose[1]))), 0, 0];
      }
    }
    const passageActive = whalePassage.active && whalePassage.blend > 0.002;
    const passageSample = passageActive
      ? seaFilm.whales?.(seconds, vw(), vh()) ?? samplePassageWhales(whalePassage.progress, seconds, vw(), vh(), { mode: whalePassage.mode, reduced: reduced() })
      : null;
    if (passageSample) {
      const pb = reduced() ? 1 : whalePassage.blend;
      current.forEach((w, i) => {
        const pw = passageSample.whales[i];
        if (pb >= 0.99) {
          w.position = [...pw.position];
          w.quaternion = [...pw.quaternion];
          w.scale = pw.scale;
          w.articulation = pw.articulation;
          w.visible = pw.visible;
        } else {
          w.position = [
            mix(w.position[0], pw.position[0], pb),
            mix(w.position[1], pw.position[1], pb),
            mix(w.position[2], pw.position[2], pb)
          ];
          w.scale = mix(w.scale, pw.scale, pb);
          w.quaternion = swimRotation.fromArray(w.quaternion).slerp(profileRotation.fromArray(pw.quaternion), pb).toArray() as Quat;
          if (pb > 0.5) w.articulation = pw.articulation;
          w.visible = pw.visible;
        }
        if (!reduced() && pb >= 0.78) {
          travel.position[i] = [...pw.position];
          travel.fwd[i] = [...pw.fwd];
          travel.up[i] = [...pw.up];
          travel.bank[i] = [pw.bank, 0];
          travel.swim[i] = pw.swim;
          travel.speed[i] = pw.speed;
          travel.bend[i] = [...pw.bend];
          travel.tailBend[i] = [...pw.bend];
          travel.drift[i] = 0;
          travel.side[i] = 0;
          travel.deep[i] = 0;
          travel.di[i] = 0;
          travel.dv[i] = 0;
          travel.da[i] = 0;
          travel.s = 0;
          travel.sv = 0;
          travel.att[i] = [Math.atan2(pw.fwd[0], -pw.fwd[2]), Math.asin(Math.max(-1, Math.min(1, pw.fwd[1]))), 0, 0];
        }
      });
      ascii.setDepthBaseline(frame.z - 0.35, frame.z + 2.85);
    } else {
      ascii.clearDepthBaseline();
    }
    const cam = ascii.camera;
    // Slow lateral tracking and a breath of elevation
    const sway = reduced() ? 0 : 1;
    const tx = 0.05 * Math.sin((seconds * Math.PI * 2) / 97) * sway;
    const ty = 0.035 * Math.sin((seconds * Math.PI * 2) / 131 + 1) * sway;
    const position: V3 = [tx, ty, frame.z + (creation.active ? .8 * (1 - easeRange(creation.time, WHALES_ARRIVE_AT, CAMERA_SETTLE_AT)) : 0)];
    const target: V3 = [tx * 0.35, ty * 0.35, 0];
    cam.position.set(...position); cam.up.set(0, 1, 0); cam.lookAt(...target);
    cam.fov = frame.fov; cam.clearViewOffset();
    cam.updateProjectionMatrix();
    ascii.setOccluder([0, 0, 0], 0, 0);
    const abyss = 1 - waterShade(seaY(), globeScrollGeometry.start, globeScrollGeometry.travel) / 255;
    const ink = inkMixFromAbyss(abyss);
    const presence = reduced() ? (globeZone.rects.length ? 0.5 : 1) : whaleDirection.presence;
    const readingStrength = passageSample ? mix(whaleStrength(composition.weight, ink), 1, whalePassage.blend) : whaleStrength(composition.weight, ink);
    const passageOpacity = passageSample ? passageSample.globalOpacity : 1;
    const printStrength = passageSample ? 1 : smallPrintStrength(smallPrint, ink);
    const farFade = passageSample ? mix(WHALE_LOOK.farFade, 0.78, whalePassage.blend) : WHALE_LOOK.farFade;
    // Deep ocean blue on light water, a pale sea-glass on the abyss. Nothing masks or fills behind them: the glyphs are the whale.
    const near = WHALE_LOOK.ink, far = WHALE_LOOK.inkFar;
    const farAbyssR = passageSample ? mix(96, 62, whalePassage.blend) : 96;
    const farAbyssG = passageSample ? mix(134, 96, whalePassage.blend) : 134;
    const farAbyssB = passageSample ? mix(166, 134, whalePassage.blend) : 166;
    ascii.setStyle({ opacity: presence * readingStrength * printStrength * passageOpacity * (creation.active ? easeRange(creation.time, WHALES_ARRIVE_AT, WHALES_ARRIVE_AT + WHALE_FADE_SPAN) : 1), gamma: WHALE_LOOK.gamma, tone: WHALE_LOOK.tone, contrast: WHALE_LOOK.contrast, farFade, invert: ink > 0.5,
      ink: [mix(near[0], 154, ink), mix(near[1], 188, ink), mix(near[2], 212, ink)], inkFar: [mix(far[0], farAbyssR, ink), mix(far[1], farAbyssG, ink), mix(far[2], farAbyssB, ink)] });
    if (debugAngles) {
      const d = debugAngles;
      const qy = new THREE.Quaternion().setFromEuler(new THREE.Euler(d.pitch, d.yaw, d.roll, 'YXZ'));
      current[d.whale].quaternion = qy.toArray() as Quat;
    }
    current.forEach((w, i) => ascii.setWhale(i, w));
    ambientWhalesLive.presence = passageSample ? presence * passageOpacity : presence * (1 - memoryWater.consumed / 8);
    // Keep whales unbroken across the viewport (no localized rectangular cutouts behind text)
    ascii.setVeil(null);
    // The eye and the light are part of the engraving: they are set before it is drawn
    cam.updateMatrixWorld();
    let ex = 0, ey = 0;
    current.forEach((w, i) => {
      const tail = qRotate(w.quaternion, [0, 0, 1]), back = qRotate(w.quaternion, [0, 1, 0]), right = qRotate(w.quaternion, [1, 0, 0]);
      // The flank that faces the camera carries the eye the visitor sees
      const at = new THREE.Vector3(...eyeOf(w, right[2] > 0 ? 1 : -1)), length = w.scale * frame.px * frame.z / Math.max(0.2, frame.z - at.z);
      at.project(cam);
      const x = (at.x + 1) * vw() / 2, y = (1 - at.y) * vh() / 2;
      if (!i) { ex = x; ey = y; }
      const half = i ? swimmingEye(length) : mix(swimmingEye(length), portrait.half, beside);
      eyes.look(i, x, y, length * half, [tail[0], -tail[1]], [back[0], -back[1]], right[2], now, vw());
      ascii.setEye(i, eyes.state(i), half);
    });
    ascii.setIrisGain(0.5 + 1.1 * beside);
    ascii.setCaustics(reduced() ? 0 : 1 - ink, seconds);
    ascii.setGlow(1, ex, ey, portrait.length * portrait.half * 1.5, 0.42 * beside * eyes.state(0).open * ink);
    const reach = Math.min(210, vw() * 0.34);
    const lamp = eyes.light(ink > 0.5 && !whalePassage.active, ex, ey, portrait.length, reach, readingZones.read(), now);
    ascii.setLamp(lamp.x, lamp.y, lamp.amount, reach / frame.px);
    ascii.setGlow(0, lamp.x, lamp.y, reach * 0.9, 0.8 * lamp.amount);
    if (whaleCrew.size) {
      const crewFrame: WhaleFrame = { ascii, whales: current, seconds, dt, width: vw(), height: vh(), ink, reduced: reduced() };
      whaleCrew.forEach((member) => {
        try { member.step(crewFrame); } catch (error) { whaleCrew.delete(member); console.error('[moments]', error); }
      });
    }
    ascii.render(crewWantsOverlay(), true);
    publishSpines();
    if (reduced() && whalePassage.active) whaleSpinesStage.refresh?.();
  };
  const frame = (now: number) => {
    raf = 0;
    if (disposed || document.hidden || ascii.lost) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    // Gone while the Globe's stage is pinned or while Arrival / pre-waterline intro owns the screen
    const hiddenByJourney = !reduced() && whaleDirection.presence < 0.002;
    const hiddenByIntro = arrival.open || (creation.active && creation.time < 76 && whalesWarm);
    const consumed = memoryWater.consumed >= 8 && !memoryWater.transferring && !(whalePassage.active && whalePassage.progress > 0.06);
    const running = !reduced() && !hiddenByJourney && !hiddenByIntro && !consumed && debugTime === null;
    if (running) { seconds += dt; advanceTravel(dt); } else lastScroll = scrollY;
    // Scroll dirties the reading veil at display refresh rate. Sample it with the
    // next swim frame; during Wave 1 whale-to-ASCII flight, draw at full display cadence.
    const busy = seaFilm.active || crewWantsFullRate();
    const draw = running ? (memoryWater.transferring || busy || now - lastDraw >= 1000 / 30 - 0.8) : dirty;
    if (draw) {
      const start = performance.now();
      if (hiddenByJourney || hiddenByIntro || consumed) {
        ascii.clear(); ambientWhalesLive.presence = 0;
      } else if (ascii.programsReady()) drawAmbient(dt);
      else {
        // Still linking off the main thread: ask again next frame, the water stands alone meanwhile
        ambientWhalesLive.presence = 0;
        raf = requestAnimationFrame(frame);
        return;
      }
      // From the Globe on, the Profile is next: its memory current's program starts linking now,
      // off the main thread, rather than on the frame the Profile arrives (once; draws nothing)
      if (scrollY >= globeScrollGeometry.start) ascii.prepareMemoryCurrent();
      dirty = false; lastDraw = now; frameCount++;
      meanMs += (performance.now() - start - meanMs) * 0.06;
      // A moment's heavier frames must not leave the whales coarser for the rest of the visit
      if (busy) meanMs = Math.min(meanMs, 19);
      else if (frameCount % 90 === 0 && meanMs > 19 && quality > 0.36) { quality = Math.max(0.35, quality - 0.1); ascii.setResolution(quality); }
      qa?.update();
    }
    if (running) raf = requestAnimationFrame(frame);
  };
  const schedule = () => { dirty = true; if (!raf && !document.hidden && !disposed) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const visibility = () => { cancelAnimationFrame(raf); raf = 0; last = performance.now(); if (!document.hidden) schedule(); };
  const onMotion = () => { schedule(); };
  ascii.onContextLost = () => { canvas.style.visibility = 'hidden'; cancelAnimationFrame(raf); raf = 0; ambientWhalesLive.presence = 0; };
  const restored = () => { canvas.style.visibility = ''; viewKey = ''; schedule(); };
  canvas.addEventListener('webglcontextrestored', restored);
  window.addEventListener('scroll', schedule, { passive: true }); window.addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', visibility); motion.addEventListener('change', onMotion);
  whaleStage.refresh = schedule;
  memoryWater.refresh = schedule;
  const unsubPassage = onWhalePassageRefresh(schedule);
  arrival.listeners.add(schedule);
  creation.listeners.add(schedule);
  const ro = new ResizeObserver(schedule); ro.observe(document.body);
  document.fonts?.ready.then(() => { if (!disposed) { ascii.invalidateAtlas(); schedule(); } });
  if (import.meta.env?.DEV) {
    const win = window as unknown as Record<string, unknown>;
    const api = {
      seek: (t: number | null) => { debugTime = t; debugAngles = null; schedule(); },
      orient: (whale: number, yaw: number, pitch = 0, roll = 0) => { debugAngles = { whale: Math.max(0, Math.min(1, whale)), yaw, pitch, roll }; schedule(); },
      release: () => { debugAngles = null; debugTime = null; schedule(); },
      reduced: (value: boolean) => { forceReduced = value; onMotion(); },
      /** QA: the deep-CV side lanes on or off (off eases each lane back home), and where they are. */
      laneBias: (on: boolean) => { laneBias = on; return laneShift.map(s => Math.round(s * 1000) / 1000); },
      /** Advance the live whales by `sec` at 30 Hz under a fixed scroll signal (−1 up … 1 down). */
      simulate: (sec: number, signal: number) => {
        debugTime = null; debugAngles = null;
        for (let k = 0; k < Math.round(sec * 30); k++) {
          seconds += 1 / 30; composeAround(1 / 30); stepTravel(travel, signal, 1 / 30, seconds, composition);
          // Keep the projected spines current, so the composition sees where each whale now is
          if (k % 6 === 5) drawAmbient(1 / 30);
        }
        lastScroll = scrollY; scrollVel = 0;
        drawAmbient(1 / 30);
        return { s: travel.s, pitch: travel.fwd.map(f => (f ? Math.round(Math.asin(f[1]) * 573) / 10 : null)), drift: travel.drift.map(d => Math.round(d * 100) / 100), side: travel.side.map(d => Math.round(d * 100) / 100), avoid: avoid.map(a => Math.round(a * 1000) / 1000), laneShift: laneShift.map(s => Math.round(s * 1000) / 1000), torsoCover: torsoCover.map(c => Math.round(c * 1000) / 1000) };
      },
      /** Each whale's projected hull on screen (CSS px, flippers and flukes included). */
      bounds: () => current.map(w => {
        const [x0, x1, y0, y1] = projectedBounds(w, ambientCamera(vw(), vh()));
        return { left: Math.round((x0 + 1) * vw() / 2), right: Math.round((x1 + 1) * vw() / 2), top: Math.round((1 - y1) * vh() / 2), bottom: Math.round((1 - y0) * vh() / 2) };
      }),
      state: () => ({ seconds, current, frameCount, meanMs, quality, reduced: reduced(), contexts: 1, parent: canvas.parentElement?.dataset, presence: ambientWhalesLive.presence, travel, camera: ambientCamera(vw(), vh()) }),
      eye: () => eyes.state(0),
      renderer: ascii
    };
    win.__ambientWhales = api;
    if (new URLSearchParams(location.search).has('whaleqa')) import('./ambientWhaleQA').then(({ mountWhaleQA }) => {
      if (!disposed) { qa = mountWhaleQA(api); qa.update(); }
    });
  }
  schedule();
  return () => {
    disposed = true; cancelAnimationFrame(raf); ro.disconnect();
    qa?.destroy();
    window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule);
    document.removeEventListener('visibilitychange', visibility); motion.removeEventListener('change', onMotion);
    canvas.removeEventListener('webglcontextrestored', restored);
    if (whaleStage.refresh === schedule) whaleStage.refresh = null;
    if (memoryWater.refresh === schedule) memoryWater.refresh = null;
    unsubPassage();
    arrival.listeners.delete(schedule);
    creation.listeners.delete(schedule);
    ascii.dispose(); canvas.remove(); eyes.destroy();
    ambientWhalesLive.presence = 0;
    if (import.meta.env?.DEV) { delete window.__ambientWhales; }
  };
}
