/**
 * UNDER THE SKIN (Work): hold on the whale and a lens opens where you hold. The glyphs close up into
 * the body they are engraved from, and at its heart the body gives way to the wire and the spine it
 * is really made of. Drag, and it travels.
 *
 * Nothing in it is an illustration. It is the same mesh, skin and pose as the whale around it on the
 * same frame (whaleLensShader.ts), so the outline runs through the lens without a step.
 *
 * It has no loop and no canvas: it joins the whales' crew (whaleCrew.ts) and, while it is open, adds
 * one small picture of the animal and stands in for the composite. Shut, the whales draw exactly as
 * if it were not there. Whose gesture it is and how it moves is decided in whaleLensGate.ts.
 *
 *   mouse     over the animal a pinhole; press and it opens, drag and it follows, let go and it shuts
 *   finger    a tap opens it there and sends it from snout to tail; a sideways drag steers it, also after a rest
 *             on the animal, which opens it; up or down is always the page's
 *   keyboard  the chapter's hidden control opens it, Left and Right move it, Escape shuts it
 *   nobody    until it is first used it passes along the whale by itself, now and then
 *
 * On an upright phone or tablet the copy leaves the animal one stretch of open water, so the nearer
 * whale swims into it for as long as the chapter is on, and swims on when it is left.
 */
import * as THREE from 'three';
import { ambientCamera } from './ambientWhaleScene';
import type { MomentScene } from './momentHost';
import { registerFilm } from './moments';
import { gestureClaims, type GestureEvent } from './magneticCVState';
import { READING_ZONES_EVENT, fixedCopy, readingZones, whaleStage } from './oceanDirection';
import { isOpenWaterClick } from './sonarPing';
import { PART_FLIPPER_L, PART_FLIPPER_R, EYE_S, PART_FLUKE, SPINE_NODES, type V3, bottomAt, buildWhaleGeometry, eyeY, halfWidthAt, topAt } from './whale3dAnatomy';
import { orientWhale, qRotate, skinFrames, skinVertex, vNorm } from './whale3dPose';
import { QUAD_VS, SKIN_GLSL, WHALE_FS, WHALE_VS, compositeShader, glyphIndex, type WhaleAsciiRenderer, type WhaleLensLayer, type WhaleState } from './whale3dRenderer';
import { whaleCrew, type WhaleCrew, type WhaleFrame } from './whaleCrew';
import { openWater } from './whaleEye';
import { HOLD_MS, SPINE, besideWords, clearRun, clearStretch, createTouchGate, createTurn, drift, eyeSeen, gapTo, holdOn, lengthIn, newBody, newEye, newLens, openRegion, roomAt, sizeLens, spineAt, stepEye, stepLens, stepLift, swim, wayAt, type Eye, type Lens } from './whaleLensGate';
import { LENS_COPY, SPARKS, SPARK_FRAGMENT, SPARK_VERTEX, SPINE_FRAGMENT, WIRE_FRAGMENT, WIRE_FROM, lensComposite, meshLines, spineQuads, spineVertex, wireVertex } from './whaleLensShader';

const NARROW = 768;
/** Up to here an upright screen is a tablet's. */
const TABLET = 1024;
/** The lens, CSS px: held, wandering by itself, the pinhole under a mouse, the still one. */
const FULL = { wide: 150, narrow: 84 };
const ALONE = { wide: 90, narrow: 64 };
const PINHOLE = 28;
const lensRadius = (s: { wide: number; narrow: number }) => (innerWidth < NARROW ? s.narrow : s.wide);
const STILL_R = { wide: 120, narrow: 84 };
/** Water between a gesture and the nearest copy, so a selection begun beside a line stays one (px). */
const BESIDE = 22;
/** How far above a finger it opens, clear of the hand. */
const LIFT = 72;
/** Room round the lens in its picture: the ragged edge, and half a cell. */
const MARGIN = 26;

type Box = { left: number; top: number; width: number; height: number };

// ---- What it draws ------------------------------------------------------------------------------

class LensPicture implements WhaleLensLayer {
  open = false;
  readonly composite: THREE.ShaderMaterial;
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { count: 2, samples: 4, depthBuffer: true, type: THREE.UnsignedByteType });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly quads = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly parts: { group: THREE.Group; whale: number; within: boolean }[] = [];
  private readonly spineSize = new THREE.Vector2();
  private readonly pictureSide = { value: 1 };
  private readonly copy = Array.from({ length: LENS_COPY }, () => new THREE.Vector4());
  private readonly sparks: THREE.Points;
  private readonly sparkData = new Float32Array(SPARKS * 4);
  private readonly wire = new THREE.BufferGeometry();
  private readonly upto: readonly number[];
  private readonly spine = new THREE.BufferGeometry();
  private readonly buffer = new THREE.Vector2();
  private linked: 'no' | 'linking' | 'yes' = 'no';
  private restores = 0;
  private lens = { x: 0, y: 0, r: 0, wire: 0, there: 1 };
  private readonly eyes = [new THREE.Vector3(), new THREE.Vector3()];
  private room = 1;
  /** CSS px to a world unit, one unit from the camera. */
  private unit = 1;

  constructor(private readonly ascii: WhaleAsciiRenderer) {
    const { whales, composite } = ascii.bodies;
    const words = lensComposite(glyphIndex);
    this.composite = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: QUAD_VS, fragmentShader: compositeShader(words),
      transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      depthTest: false, depthWrite: false,
      // The very same values as the composite it stands in for, and its own
      uniforms: {
        ...composite.uniforms,
        uPicture: { value: this.target.textures[0] }, uEyes: { value: this.target.textures[1] },
        uLens: { value: new THREE.Vector4() }, uPictureAt: { value: new THREE.Vector2() },
        uPx: { value: 1 }, uCopy: { value: this.copy }, uCopies: { value: 0 }, uLines: { value: 0 }, uThere: { value: 1 }, uEyeIn: { value: [new THREE.Vector3(), new THREE.Vector3()] }
      }
    });
    for (const t of this.target.textures) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; }
    this.target.scissorTest = true;

    const skin = whales[0].mesh.geometry;
    for (const name of ['position', 'normal', 'aSpine', 'aInfo']) this.wire.setAttribute(name, skin.getAttribute(name));
    const lines = meshLines();
    this.wire.setIndex(new THREE.BufferAttribute(lines.index, 1));
    this.upto = lines.upto;
    const { node, corner, index } = spineQuads();
    this.spine.setAttribute('aNode', new THREE.BufferAttribute(node, 2));
    this.spine.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    this.spine.setIndex(new THREE.BufferAttribute(index, 1));
    // The wire and the spine write their own channel and leave the others: the largest value stays
    const over = { glslVersion: THREE.GLSL3, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false } as const;
    whales.forEach(({ material }, i) => {
      const u = material.uniforms;
      const group = new THREE.Group();
      const add = (mesh: THREE.Object3D) => { mesh.frustumCulled = false; group.add(mesh); };
      add(new THREE.Mesh(skin, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: WHALE_VS, fragmentShader: WHALE_FS, defines: { LENS_TONE: '' }, side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: u })));
      const own = { uSkin: u.uSkin, uPivotL: u.uPivotL, uPivotR: u.uPivotR, uPivotF: u.uPivotF, uSkinRow: u.uSkinRow };
      const wire = new THREE.LineSegments(this.wire, new THREE.ShaderMaterial({ ...over, vertexShader: wireVertex(SKIN_GLSL), fragmentShader: WIRE_FRAGMENT, uniforms: own }));
      wire.onBeforeRender = () => {
        const { mesh } = whales[i], long = (mesh.scale.x * this.unit) / Math.max(0.2, this.camera.position.z - mesh.position.z);
        let k = WIRE_FROM.length - 1;
        while (long < WIRE_FROM[k]) k--;
        this.wire.setDrawRange(0, this.upto[k]);
      };
      add(wire);
      add(new THREE.Mesh(this.spine, new THREE.ShaderMaterial({ ...over, side: THREE.DoubleSide, vertexShader: spineVertex(SKIN_GLSL), fragmentShader: SPINE_FRAGMENT, uniforms: { ...own, uPicture: this.pictureSide, uSize: { value: this.spineSize } } })));
      this.scene.add(group);
      this.parts.push({ group, whale: i, within: true });
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composite);
    quad.frustumCulled = false;
    this.quads.add(quad);
    const points = new THREE.BufferGeometry();
    points.setAttribute('aSpark', new THREE.BufferAttribute(this.sparkData, 4).setUsage(THREE.DynamicDrawUsage));
    points.setDrawRange(0, SPARKS);
    this.sparks = new THREE.Points(points, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      depthTest: false, depthWrite: false, uniforms: { uAtlas: { value: null }, uTile: { value: new THREE.Vector3() }, uView: { value: new THREE.Vector3(1, 1, 1) } }
    }));
    this.sparks.frustumCulled = false;
  }

  /**
   * Its programs start linking when the visitor arrives and are ready before the first hold, and
   * again after a restored context. The first frame they are, the composite stands in once with the
   * lens shut (the same pixels): whatever a driver keeps for a program's first use is paid there.
   */
  ready(): boolean {
    const r = this.ascii.renderer;
    if (this.restores !== this.ascii.restores) { this.restores = this.ascii.restores; this.linked = 'no'; }
    if (this.linked === 'yes') return true;
    if (this.linked === 'no') {
      this.linked = 'linking';
      r.setRenderTarget(this.target);
      r.compile(this.scene, this.camera);
      r.setRenderTarget(null);
      r.compile(this.quads, this.quadCamera);
      r.compile(this.sparks, this.quadCamera);
      this.open = false;
      return false;
    }
    const done = (o: THREE.Object3D & { material?: THREE.Material }) =>
      !o.material || (r.properties.get(o.material) as { currentProgram?: { isReady(): boolean } }).currentProgram?.isReady() === true;
    let all = true;
    for (const root of [this.scene, this.quads, this.sparks]) root.traverse((o) => { if (!done(o)) all = false; });
    if (!all) return false;
    this.linked = 'yes';
    this.lens.r = 0;
    this.open = true;
    return false;
  }

  /** The lens for this frame. `room` is the widest it opens here: its picture is made once for that. */
  show(lens: Lens, eyes: readonly Eye[], room: number, lines: readonly Box[], fixed: readonly Box[], within: (whale: number) => boolean) {
    this.lens.x = lens.x; this.lens.y = lens.y; this.lens.r = lens.r; this.lens.wire = lens.wire; this.lens.there = lens.there;
    // An eye out of sight is far from every cell
    eyes.forEach((e, i) => { const seen = Number.isFinite(e[0] + e[1]); this.eyes[i].set(seen ? (e[0] + e[2]) / 2 : -1e5, seen ? (e[1] + e[3]) / 2 : -1e5, seen ? lens.eyes[i].there : 0); });
    this.room = room;
    this.open = lens.r >= 1;
    if (!this.open) return;
    for (const p of this.parts) p.within = within(p.whale);
    const px = this.ascii.size.dpr;
    let n = 0;
    const near = (list: readonly Box[], most: number) => {
      for (const b of list) {
        const dx = Math.max(b.left - lens.x, 0, lens.x - b.left - b.width), dy = Math.max(b.top - lens.y, 0, lens.y - b.top - b.height);
        if (n < most && Math.hypot(dx, dy) < lens.r + MARGIN * 2) this.copy[n++].set(b.left * px, b.top * px, (b.left + b.width) * px, (b.top + b.height) * px);
      }
      return n;
    };
    // Room is kept for the furniture: the Menu's word, the depth gauge
    this.composite.uniforms.uLines.value = near(lines, LENS_COPY - 3);
    this.composite.uniforms.uCopies.value = near(fixed, LENS_COPY);
  }

  draw() {
    const { ascii, camera, target } = this, r = ascii.renderer, u = this.composite.uniforms;
    const { height, dpr } = ascii.size, { x, y, r: radius, wire } = this.lens;
    u.uLens.value.set(x * dpr, y * dpr, radius * dpr, wire);
    u.uThere.value = this.lens.there;
    this.eyes.forEach((e, i) => u.uEyeIn.value[i].set(e.x * dpr, e.y * dpr, e.z));
    u.uPx.value = dpr;
    if (radius < 1) return;
    const side = Math.ceil((this.room + MARGIN) * dpr) * 2;
    if (target.width !== side) target.setSize(side, side);
    r.getDrawingBufferSize(this.buffer);
    const W = this.buffer.x, H = this.buffer.y, tall = Math.round(height * dpr);
    const left = Math.round(x * dpr - side / 2), low = Math.round(tall - y * dpr - side / 2);
    u.uPictureAt.value.set(left, low);
    // The whales' own camera, cut down to the lens: pixel for pixel what the canvas would show there
    camera.position.copy(ascii.camera.position);
    camera.quaternion.copy(ascii.camera.quaternion);
    const m = camera.projectionMatrix.copy(ascii.camera.projectionMatrix).elements;
    const sx = W / side, sy = H / side, tx = (W - 2 * left) / side - 1, ty = (H - 2 * low) / side - 1;
    for (let c = 0; c < 4; c++) { m[c * 4] = m[c * 4] * sx + m[c * 4 + 3] * tx; m[c * 4 + 1] = m[c * 4 + 1] * sy + m[c * 4 + 3] * ty; }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.unit = height / (2 * Math.tan((ascii.camera.fov * Math.PI) / 360));
    this.pictureSide.value = side;
    this.spineSize.set(0.7 * dpr, 1.6 * dpr);
    const { whales } = ascii.bodies;
    for (const { group, whale, within } of this.parts) {
      const { mesh } = whales[whale];
      group.visible = mesh.visible && within;
      group.position.copy(mesh.position); group.quaternion.copy(mesh.quaternion); group.scale.copy(mesh.scale);
    }
    const reach = Math.min(side / 2, Math.ceil((radius + MARGIN) * dpr));
    target.scissor.set(side / 2 - reach, side / 2 - reach, reach * 2, reach * 2);
    r.setRenderTarget(target);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.render(this.scene, camera);
  }

  /** The plankton at the rim: `light(i, out)` places each one, or false when all are out. */
  flash(light: ((i: number, out: Float32Array, at: number) => void) | null) {
    const { overlay } = this.ascii;
    if (!light) { if (this.sparks.parent) overlay.remove(this.sparks); return; }
    for (let i = 0; i < SPARKS; i++) light(i, this.sparkData, i * 4);
    this.sparks.geometry.getAttribute('aSpark').needsUpdate = true;
    const g = this.ascii.glyphs, u = (this.sparks.material as THREE.ShaderMaterial).uniforms, { width, height, dpr } = this.ascii.size;
    u.uAtlas.value = g.texture;
    u.uTile.value.set(g.tileW, g.tileH, g.cols);
    u.uView.value.set(width, height, dpr);
    if (!this.sparks.parent) overlay.add(this.sparks);
  }

  dispose() {
    this.flash(null);
    this.target.dispose();
    this.wire.dispose();
    this.spine.dispose();
    this.sparks.geometry.dispose();
    for (const root of [this.scene, this.quads, this.sparks]) root.traverse((o) => { ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose(); });
  }
}

// ---- Where the animal is ------------------------------------------------------------------------

/** Three vertices along each flipper and from tip to tip of the flukes, found once in the mesh. */
let limbs: number[] | null = null;
function limbVertices(): number[] {
  if (limbs) return limbs;
  const g = buildWhaleGeometry();
  const first = (part: number) => { let v = 0; while (g.info[v * 4] !== part) v++; return v; };
  const at = (part: number, around: number, rings: number[]) => rings.map((k) => first(part) + k * around + Math.floor(around / 4));
  return (limbs = [...at(PART_FLIPPER_L, 14, [2, 14, 26]), ...at(PART_FLIPPER_R, 14, [2, 14, 26]), ...at(PART_FLUKE, 12, [4, 24, 44])]);
}
/** Rings of a flipper from near its root to its tip, and the vertices of each on its two edges. */
const RINGS = [2, 6, 10, 14, 18, 22, 26, 29], EDGES = [0, 7];
let flippers: { left: number; right: number } | null = null;
function flipperVertices() {
  if (flippers) return flippers;
  const g = buildWhaleGeometry(), first = (part: number) => { let v = 0; while (g.info[v * 4] !== part) v++; return v; };
  const [l, r] = [first(PART_FLIPPER_L), first(PART_FLIPPER_R)];
  return (flippers = g.rest[l * 3] > 0 ? { left: l, right: r } : { left: r, right: l });
}
const point = new THREE.Vector3(), turn = new THREE.Quaternion();
/** One whale as it is about to be drawn, in CSS px (whaleLensGate.ts, Body), and the eye on the flank it shows. Returns how well that eye can be seen (eyeSeen), past the flipper too with `past`. */
function measure(body: Float32Array, eye: Eye, w: WhaleState, f: WhaleFrame, half: number, past: boolean): number {
  if (!w?.visible) { body.fill(NaN); eye.fill(NaN); return 1; }
  const cam = f.ascii.camera, g = buildWhaleGeometry(), frames = skinFrames(w.articulation);
  const unit = f.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
  turn.set(...w.quaternion);
  const see = (x: number, y: number, z: number): number => {
    point.set(x, y, z).multiplyScalar(w.scale).applyQuaternion(turn);
    point.x += w.position[0]; point.y += w.position[1]; point.z += w.position[2];
    const depth = Math.max(0.2, -point.applyMatrix4(cam.matrixWorldInverse).z);
    point.applyMatrix4(cam.projectionMatrix);
    point.x = ((point.x + 1) * f.width) / 2;
    point.y = ((1 - point.y) * f.height) / 2;
    return (w.scale * unit) / depth;
  };
  const put = (n: number, x: number, y: number, z: number, half: number) => {
    const long = see(x, y, z);
    body[n * 3] = point.x;
    body[n * 3 + 1] = point.y;
    body[n * 3 + 2] = half * long;
  };
  for (let n = 0; n < SPINE; n++) {
    const s = n / (SPINE_NODES - 1);
    put(n, frames.p[n * 4], frames.p[n * 4 + 1], frames.p[n * 4 + 2], (halfWidthAt(s) + (topAt(s) + bottomAt(s)) / 2) / 2);
  }
  limbVertices().forEach((v, k) => { const p = skinVertex(frames, g, v); put(SPINE + k, p[0], p[1], p[2], k < 6 ? 0.026 : 0.03); });
  const at = EYE_S * (SPINE_NODES - 1), n = Math.floor(at), t = at - n, { p, q } = frames;
  const side = qRotate(w.quaternion, [1, 0, 0])[2] > 0 ? 1 : -1, flank = side * halfWidthAt(EYE_S) * 0.96;
  const bone: [number, number, number, number] = [q[n * 4], q[n * 4 + 1], q[n * 4 + 2], q[n * 4 + 3]];
  const eyeAt: V3 = [0, 0, 0];
  // Its corners along the body, its lids across it
  [[-1, 0], [1, 0], [0, 0.4], [0, -0.35]].forEach(([along, up], k) => {
    const out = qRotate(bone, [flank, eyeY() + up * half, along * half]);
    const [x, y, z] = [0, 1, 2].map((i) => p[n * 4 + i] + (p[n * 4 + 4 + i] - p[n * 4 + i]) * t + out[i]);
    see(x, y, z);
    for (const [i, v] of [x, y, z].entries()) eyeAt[i] = (k ? eyeAt[i] : 0) + v / 4;
    eye[k * 2] = point.x; eye[k * 2 + 1] = point.y;
  });
  const out = qRotate(w.quaternion, qRotate(bone, [side, 0, 0]));
  point.set(...w.position).negate().add(cam.position).normalize();
  const square = out[0] * point.x + out[1] * point.y + out[2] * point.z;
  if (!past) return square;
  // The flipper of the same flank, where it is nearer than the eye: its two edges, root to tip and back
  const { left, right } = flipperVertices(), from = side > 0 ? left : right, near = see(...eyeAt), edges: [number, number][][] = [[], []];
  for (const ring of RINGS) EDGES.forEach((j, i) => { if (see(...(skinVertex(frames, g, from + ring * 14 + j) as V3)) >= near) edges[i].push([point.x, point.y]); });
  return eyeSeen(square, gapTo(eye, [...edges[0], ...edges[1].reverse()]));
}

// ---- On a phone, the whale in open water ----------------------------------------------------------

/**
 * Its place there: where its film taps it, how far in from the water's near end its snout is held, how little it heads down,
 * how far its head is turned toward the visitor, how its back leans, and the water left between the
 * lens and the words above. It lies nearly level, as near as fills the water, with its own strokes
 * and a slow drift.
 */
const LIFT_POSE = { tapped: 20, snout: 0.09, pitch: -0.03, yaw: 0.2, lean: -0.3, above: 8 };
/** The stretch of the spine its height is taken from, and that height for a length of one. */
const TORSO = [4, 22] as const, THICK = 0.243;
/**
 * The nearer whale's way up and back. It outlasts the chapter by the second it takes to give the
 * animal back, and a visitor who returns meanwhile finds it where it is.
 */
const lift = (() => {
  let water: Box | null = null, top = 0, scroll = 0, wanted = false, cut = false, amount = 0, clock = 0;
  const turning = createTurn();
  const crew: WhaleCrew = {
    overlay: false,
    fullRate: false,
    step({ ascii, whales, seconds, width, height, reduced }: WhaleFrame) {
      const now = performance.now(), dt = Math.max(0, (now - clock) / 1000);
      clock = now;
      const w = whales[0], want = wanted && !!water;
      // Its water moves with the page; once the page is on its way elsewhere the whale swims off from where it is
      if (wanted) scroll = scrollY;
      if (!w?.visible || !water) { if (!wanted || !water) amount = 0; if (!wanted) whaleCrew.delete(crew); return; }
      const camera = ambientCamera(width, height), p = LIFT_POSE, sway = reduced ? 0 : 1;
      const pitch = p.pitch + 0.035 * Math.sin(seconds * 0.41) * sway, yaw = p.yaw + 0.05 * Math.sin(seconds * 0.29 + 1) * sway;
      const nose: V3 = vNorm([-Math.cos(pitch) * Math.cos(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)]);
      const there = orientWhale(nose, [-Math.sin(pitch), Math.cos(pitch), p.lean]);
      const apart = turning.set(w.quaternion, there, amount);
      // Long unseen on its way back, it is back
      amount = reduced || cut ? Number(want) : stepLift(amount, want ? Math.min(0.25, dt) : dt, want, apart);
      if (!wanted && amount <= 0) { whaleCrew.delete(crew); return; }
      const k = swim(amount);
      if (k <= 0) return;
      const long = lengthIn(water, camera.px * w.scale, THICK), far = (camera.px * w.scale) / long, z = camera.z * (1 - far);
      const spine = skinFrames(w.articulation).p;
      const node = (n: number): V3 => qRotate(there, [spine[n * 4], spine[n * 4 + 1], spine[n * 4 + 2]]);
      const snout = node(1), reach = snout.map((v) => v * w.scale);
      // From its snout to the middle of its torso, the highest and the lowest line of it (lengths, down)
      let high = Infinity, low = -Infinity;
      for (let n = TORSO[0]; n <= TORSO[1]; n++) { const s = n / (SPINE_NODES - 1), d = snout[1] - node(n)[1]; high = Math.min(high, d - topAt(s)); low = Math.max(low, d + bottomAt(s)); }
      const middle = Math.max(water.height / 2, lensRadius(FULL) + p.above);
      const x = water.left + water.width * p.snout + 6 * (1 + Math.sin(seconds * 0.37)) * sway, rest = water.top + middle - ((high + low) / 2) * long;
      // A page the browser has moved (to a control it gives the focus) does not take it off the screen
      const y = Math.max(Math.min(150, rest), Math.min(Math.max(height - 150, rest), rest + top - scroll)) + 5 * Math.cos(seconds * 0.53) * sway;
      const at: V3 = [((x / width) * 2 - 1) * camera.halfW * far - reach[0], (1 - (y / height) * 2) * camera.halfH * far - reach[1], z - reach[2]];
      w.position = w.position.map((v, i) => v + (at[i] - v) * k) as V3;
      w.quaternion = turning.at(k);
      ascii.setWhale(0, w);
    }
  };
  return {
    /** The water kept for it on this screen (reads the layout: on arrival and on resize only). */
    up() {
      top = scroll = scrollY;
      const was = water;
      water = innerWidth < TABLET ? openRegion([...readingZones.read(), ...fixedCopy.rects], innerWidth, innerHeight, lensRadius(FULL)) : null;
      if (!water && was) amount = 0;
      if (!wanted) clock = performance.now();
      wanted = true;
      whaleCrew.add(crew);
    },
    down() { wanted = false; cut = false; },
    /** A film seeks: the whale is there, not on its way. */
    cut(on: boolean) { cut = on; },
    /** The water it holds now, once the whale has as good as arrived. None while the page has been moved out from under it. */
    water: (): Box | null => {
      const moved = top - scrollY;
      return water && swim(amount) > 0.9 && moved < 8 && water.top + moved > 0 ? { ...water, top: water.top + moved } : null;
    },
    coming: () => !!water && swim(amount) <= 0.9,
    /** This page leaves it none. */
    none: () => innerWidth < TABLET && !water
  };
})();

// ---- The moment -----------------------------------------------------------------------------------

type Mode = 'shut' | 'pin' | 'hold' | 'roam' | 'idle' | 'keys' | 'film';
/** Someone has opened it: from then on it waits to be asked. */
let used = false;

export function arrive(_host: { changed(): void }): MomentScene {
  const bodies = [newBody(), newBody()], eyes = [newEye(), newEye()], facing = [1, 1];
  let lens = newLens();
  let mode: Mode = 'shut', whale = 0, node = 24, radius = 0, lag = 0.07;
  /** A new place too far to glide to: it shuts here first, then opens there. */
  let moving = false;
  /** Opened by a hand, not by itself. */
  let asked = false;
  /** The way it takes by itself, and how long it has been on it. */
  let way: [number, number] = [0, 0], along = 0, lasts = 1, from = 0, first = 0;
  let idleIn = 1.2, clock = performance.now(), gone = false, leaveTimer = 0, restTimer = 0;
  let mouse: { x: number; y: number; target: EventTarget | null; at: number } | null = null;
  const hand = { x: 0, y: 0, lift: 0 };
  const finger = createTouchGate();
  /** The press this mousedown began, so it does not also begin a selection. */
  let pressed = false;
  const spark = { on: false, age: 0, x: 0, y: 0, r: 0 };
  let picture: LensPicture | null = null;
  let filmAt: number | null = null, filmWay: { whale: number; way: [number, number] } | null = null;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  const narrow = () => innerWidth < NARROW;
  const wake = () => whaleStage.refresh?.();
  const clear = (x: number, y: number) => Math.min(openWater(readingZones.read(), x, y, BESIDE), openWater(fixedCopy.rects, x, y, BESIDE));
  /** The console, an intro, a preview is open over the page: everything there is its own. */
  const covered = () => !!document.querySelector('[aria-modal="true"]');
  /** The whale under a point, if a gesture there can be the lens's. */
  const under = (x: number, y: number, target: EventTarget | null, reach = 0): number => {
    if (covered() || !isOpenWaterClick(target, getSelection()?.toString() ?? '') || clear(x, y) < 0.99) return -1;
    let best = -1, off = reach + 1e-3;
    bodies.forEach((b, i) => { const h = holdOn(b, x, y); if (h && h.off < off) { off = h.off; best = i; } });
    return best;
  };

  const words = (): Box[] => [...readingZones.read(), ...fixedCopy.rects];
  /** Nobody steers it and the page has no open water: it keeps clear of every word, as small as that takes. */
  let clearOnly = false;
  /** The tap found no stretch to travel: it opens there and shuts again. */
  let spot: { x: number; y: number } | null = null;
  const keepClear = () => { if (clearOnly && lens.r > 0) lens.r = Math.min(lens.r, roomAt(words(), lens.x, lens.y)); };

  const enter = (next: Mode, r: number) => {
    // In a hand it opens fully, from the size it has
    if (clearOnly && (next === 'hold' || next === 'keys' || next === 'pin')) { clearOnly = false; lens.to = lens.r; }
    if (next === 'roam' || next === 'idle' || next === 'film') clearOnly = lift.none();
    if (next !== 'shut') spot = null;
    mode = next; radius = r; along = 0;
    moving = lens.r > 1 && next !== 'shut';
    if (next !== 'shut') asked = next !== 'idle';
    wake();
  };
  const shut = (over?: number) => {
    if (mode === 'shut' && !(over && lens.r > 0)) return;
    if (mode !== 'pin' && mode !== 'shut' && lens.r > 40 && !motion.matches && !gone) Object.assign(spark, { on: true, age: 0, x: lens.x, y: lens.y, r: lens.r });
    sizeLens(lens, 0, over ?? (mode === 'pin' ? 0.24 : undefined));
    moving = false;
    enter('shut', 0);
    idleIn = 14;
  };
  /** At once, with nothing left on the water: a hidden tab, a lost context. */
  const drop = () => {
    clearTimeout(restTimer);
    finger.cancel();
    pressed = false;
    lens = newLens();
    spark.on = false;
    crew.overlay = crew.fullRate = false;
    picture?.flash(null);
    if (picture) picture.open = false;
    if (mode !== 'shut') enter('shut', 0);
    idleIn = 14;
  };

  /** Where the middle of a lens going by itself may be in the water kept for it: all of it on screen, or nearly. */
  const within = (kept: Box | null): Box | null => {
    if (!kept) return null;
    const aside = Math.min(lensRadius(FULL), kept.width * 0.2);
    return { ...kept, left: kept.left + aside, width: kept.width - aside * 2 };
  };
  /** The whale with the most of itself in open water, and the stretch it shows. */
  const widest = (inside: number, water: number): { whale: number; way: [number, number] } | null => {
    let best: { whale: number; way: [number, number] } | null = null, most = 0;
    const copy = words(), kept = lift.water();
    bodies.forEach((b, i) => {
      // Come up for it, the nearer whale is the one to look into, all of it that lies in its water
      if (kept && i) return;
      if (lift.none()) {
        const s = clearStretch(b, copy, innerWidth, innerHeight, lensRadius(FULL));
        if (s && s.open > most) { most = s.open; best = { whale: i, way: s.way }; }
        return;
      }
      const run = clearRun(b, copy, innerWidth, innerHeight, kept ? 16 : inside, kept ? 0 : water, within(kept));
      if (!run) return;
      // Its area clear of the copy, so the nearer animal wins with less of its length
      let open = 0;
      for (let n = run[0]; n < run[1]; n++) { const p = spineAt(b, n), q = spineAt(b, n + 1); open += b[n * 3 + 2] * Math.hypot(q.x - p.x, q.y - p.y) * openWater(copy, p.x, p.y, 60); }
      if (open > most) { most = open; best = { whale: i, way: run }; }
    });
    return best;
  };
  /** Along `run`, from its first node to its second; a short one is taken slowly rather than quickly. */
  const travel = (next: 'roam' | 'idle', on: number, run: [number, number], r: number, whole: number, at = run[0]) => {
    whale = on; way = run;
    lasts = Math.max(4.5, (whole * Math.abs(run[1] - run[0])) / 36);
    // Asked for at a place, it opens there and swims to its start before it sets out
    from = at; first = at === run[0] ? 0 : 0.5 + (whole * Math.abs(at - run[0])) / 72;
    enter(next, r);
  };

  const takeHand = (x: number, y: number, lift: number) => {
    used = true;
    hand.x = x; hand.y = y; hand.lift = lift;
    const near = mode === 'pin' || mode === 'hold';
    enter('hold', lensRadius(FULL));
    if (near) moving = false;
  };

  // ---- The frame ----
  const step = (f: WhaleFrame) => {
    const now = performance.now();
    const dt = Math.min(0.25, Math.max(0, (now - clock) / 1000));
    clock = now;
    const layer = (picture = (f.ascii.lens as LensPicture | null) ?? new LensPicture(f.ascii));
    f.ascii.lens = layer;
    if (!layer.ready()) { if (lens.r > 0) drop(); if (f.reduced) requestAnimationFrame(wake); return; }
    const upright = innerWidth < TABLET;
    bodies.forEach((b, i) => {
      const seen = measure(b, eyes[i], f.whales[i], f, f.ascii.bodies.whales[i].material.uniforms.uEyeAt.value.z, upright && (lens.r > 0 || mode === 'film'));
      facing[i] = upright ? seen : 1;
    });

    if (mode === 'film') playFilm(layer);
    else {
      if (f.reduced && (mode === 'idle' || mode === 'pin' || mode === 'roam' || mode === 'hold')) drop();
      if (!f.reduced && !gone) unasked(dt);
      const to = place(dt);
      const still = f.reduced ? 9 : 0;
      if (moving && Math.hypot(to.x - lens.x, to.y - lens.y) > lens.r + radius * 0.5) {
        sizeLens(lens, 0, 0.18);
        stepLens(lens, still || dt, lens.x, lens.y, 0);
        if (lens.r <= 0) moving = false;
      } else {
        moving = false;
        if (mode !== 'shut') sizeLens(lens, radius, mode === 'idle' ? 0.8 : undefined);
        stepLens(lens, still || dt, to.x, to.y, lag);
      }
      keepClear();
      stepEyes(still || dt);
      if (spark.on) { spark.age += dt; if (spark.age > 1.1) spark.on = false; }
    }
    show(layer);
    // Only what a hand is moving needs every frame of the display; a phone keeps to the whales' own
    const live = mode === 'hold' || mode === 'keys' || (mode === 'pin' && !!mouse && now - mouse.at < 240) || (asked && !clearOnly && lens.r > 0 && lens.r !== lens.to);
    crew.fullRate = live && !narrow() && !f.reduced;
    if (gone && lens.r <= 0) { crew.overlay = false; end(); }
  };
  const stepEyes = (dt: number) => { stepEye(lens, dt, 0, eyes[0], facing[0]); stepEye(lens, dt, 1, eyes[1], facing[1]); };
  const show = (layer: LensPicture) => {
    layer.show(lens, eyes, Math.max(lensRadius(FULL), lensRadius(STILL_R)), readingZones.read(), fixedCopy.rects,
      // The other whale is not drawn for a lens it is nowhere near
      (i) => (holdOn(bodies[i], lens.x, lens.y)?.off ?? Infinity) < lens.r + 70);
    layer.flash(spark.on ? light : null);
    crew.overlay = spark.on;
  };

  /** What begins without being asked: the pinhole under a mouse, and the lens passing by itself. */
  const unasked = (dt: number) => {
    if (mode === 'idle' && covered()) { shut(); return; }
    // What was let go shuts wholly, and its plankton goes out, before anything opens again
    if (mode === 'shut' && (lens.r > 0 || spark.on)) return;
    if (mode === 'pin' || mode === 'shut' || mode === 'idle') {
      const on = mouse ? under(mouse.x, mouse.y, mouse.target) : -1;
      if (on >= 0) { if (mode !== 'pin') { whale = on; enter('pin', PINHOLE); } whale = on; return; }
      if (mode === 'pin') { shut(); return; }
    }
    if (mode !== 'shut' || used) return;
    idleIn -= dt;
    if (idleIn > 0 || lift.coming() || covered()) return;
    const best = widest(lensRadius(ALONE) * 0.55, lensRadius(ALONE));
    // Nothing to see just now: look again shortly
    if (!best || best.way[1] - best.way[0] < (lift.none() ? 2 : 4)) { idleIn = 1.5; return; }
    travel('idle', best.whale, [best.way[1], best.way[0]], lensRadius(ALONE), 7);
  };

  /** Going by itself in the water kept for it, it leaves the words above that water alone. */
  const below = (p: { x: number; y: number }, r: number) => {
    const kept = whale === 0 || mode === 'film' ? lift.water() : null;
    return kept ? { x: p.x, y: Math.max(p.y, kept.top + Math.min(kept.height / 2, r + LIFT_POSE.above / 2)) } : p;
  };
  /** Along the spine and past the eye, or beside the words where the page has no open water. */
  const lane = (on: number, n: number) => (clearOnly ? besideWords(bodies[on], n, words()) : wayAt(bodies[on], n, eyes[on], EYE_S * (SPINE - 1)));
  /** The animal swims on under the words: the ends of the way go with the stretch that is clear now. */
  const follow = (dt: number) => {
    const now = clearStretch(bodies[whale], words(), innerWidth, innerHeight, radius, node)?.way;
    if (!now || roomAt(words(), lens.x, lens.y) < 20) { if (along > 0.5) shut(); return; }
    const to = mode === 'idle' ? [now[1], now[0]] : now;
    way = way.map((n, i) => n + Math.max(-8 * dt, Math.min(8 * dt, to[i] - n))) as [number, number];
  };
  const place = (dt: number): { x: number; y: number } => {
    lag = 0.07;
    if (mode === 'pin' && mouse) return { x: mouse.x, y: mouse.y };
    if (mode === 'hold') {
      const at = [0, 1].map((i) => holdOn(bodies[i], hand.x, hand.y - hand.lift));
      // It stays with its animal until the hand is clearly on the other
      if ((at[1 - whale]?.off ?? Infinity) + 24 < (at[whale]?.off ?? Infinity)) whale = 1 - whale;
      const h = at[whale];
      if (!h) { shut(); return lens; }
      node = h.node;
      return h;
    }
    if (mode === 'roam' || mode === 'idle') {
      along += dt;
      if (spot) { if (along > 1.3) shut(); return spot ?? lens; }
      if (clearOnly) follow(dt);
      lag = 0.12;
      const t = along - 0.25;
      node = t < first ? from + (way[0] - from) * drift(t / first) : way[0] + (way[1] - way[0]) * drift((t - first) / lasts);
      if (t > first + lasts + 0.15) shut(mode === 'idle' ? 0.8 : undefined);
    } else if (mode === 'keys') lag = 0.14;
    else return lens;
    const p = below(mode === 'keys' ? spineAt(bodies[whale], node) : lane(whale, node), radius);
    if (!Number.isFinite(p.x + p.y)) { shut(); return lens; }
    return p;
  };

  /** Fourteen small lives at the rim, woken as it lets go of the water. */
  const light = (i: number, out: Float32Array, at: number) => {
    const a = i * 2.39996 + 0.4, h = (k: number) => { const v = Math.sin((i + 1) * k) * 43758.5453; return v - Math.floor(v); };
    const age = spark.age - 0.22 * h(12.9), life = 0.42 + 0.42 * h(78.2);
    const far = spark.r * (0.9 + 0.2 * h(37.7)) + 16 * (1 - Math.exp(-Math.max(0, age) * 3));
    const x = spark.x + Math.cos(a) * far, y = spark.y + Math.sin(a) * far;
    const glow = age <= 0 || age >= life ? 0 : Math.min(1, age / 0.09) * (1 - age / life) ** 1.4;
    out[at] = x; out[at + 1] = y;
    out[at + 2] = glow * clear(x, y);
    out[at + 3] = glyphIndex(h(5.1) < 0.4 ? '+' : h(5.1) < 0.7 ? '*' : ':');
  };

  // ---- The hand ----
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    mouse = { x: e.clientX, y: e.clientY, target: e.target, at: performance.now() };
    if (pressed) { hand.x = e.clientX; hand.y = e.clientY; }
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || motion.matches || !picture) return;
    const on = under(e.clientX, e.clientY, e.target, 6);
    if (on < 0) return;
    pressed = true; whale = on;
    takeHand(e.clientX, e.clientY, 0);
  };
  // The page's own handling of a press (a selection, a dragged image) begins at mousedown
  const onMouseDown = (e: MouseEvent) => { if (pressed && e.button === 0) e.preventDefault(); };
  const letGo = () => { if (pressed || mode === 'hold') { pressed = false; if (mode === 'hold') shut(); } };
  const onUp = (e: PointerEvent) => { if (e.pointerType === 'mouse') letGo(); };
  const onOut = (e: PointerEvent) => { if (!e.relatedTarget && e.pointerType === 'mouse') mouse = null; };
  const onHide = () => { if (document.hidden) drop(); };
  const onFocus = (e: FocusEvent) => { if (mode === 'keys' && !(e.relatedTarget instanceof Element && e.relatedTarget.closest('[data-moment-keys="skin"]'))) shut(); };

  /** Asked before the chapter controller (gestureClaims): true only once the finger is the lens's. */
  const claim = (e: GestureEvent): boolean => {
    if (!('touches' in e)) return false;
    const t = e.touches[0];
    if (e.type === 'touchstart') {
      clearTimeout(restTimer);
      const free = !motion.matches && !!picture && !covered() && e.touches.length === 1 && isOpenWaterClick(e.target, getSelection()?.toString() ?? '');
      const on = free ? under(t.clientX, t.clientY, e.target, 10) : -1;
      if (finger.down(t.clientX, t.clientY, performance.now(), on >= 0 || (free && mode === 'roam')) === 'wait') {
        hand.x = t.clientX; hand.y = t.clientY;
        if (on >= 0) {
          if (mode !== 'roam') whale = on;
          restTimer = window.setTimeout(() => { if (finger.rest(performance.now())) takeHand(hand.x, hand.y, LIFT); }, HOLD_MS);
        }
      } else if (e.touches.length > 1) letGo();
      return false;
    }
    if (e.type === 'touchmove') {
      const was = finger.verdict, now = finger.move(t.clientX, t.clientY);
      if (now !== was) clearTimeout(restTimer);
      if (now !== 'lens') { if (now === 'page' && was === 'rest') letGo(); return false; }
      if (was !== 'lens') {
        // The page is already scrolling under it: too late to be the lens's
        if (!e.cancelable) { finger.cancel(); letGo(); return false; }
        takeHand(t.clientX, t.clientY, LIFT);
      }
      hand.x = t.clientX; hand.y = t.clientY;
      return true;
    }
    if (e.touches.length) return false;
    clearTimeout(restTimer);
    if (e.type === 'touchcancel') { finger.cancel(); letGo(); return false; }
    const end = finger.up();
    if (end === 'lens') { letGo(); return true; }
    if (end === 'tap') tap();
    return false;
  };
  const tap = () => {
    if (mode === 'roam') { shut(); return; }
    const h = holdOn(bodies[whale], hand.x, hand.y);
    if (lift.none()) {
      const s = clearStretch(bodies[whale], words(), innerWidth, innerHeight, lensRadius(FULL));
      used = true;
      if (s) travel('roam', whale, s.way, lensRadius(FULL), 6, h ? Math.max(s.way[0], Math.min(s.way[1], h.node)) : s.way[0]);
      else {
        // The finger is clear of the words by more than the smallest lens (`under`); the skin beside it may not be
        const at = { x: hand.x, y: hand.y };
        enter('roam', Math.min(lensRadius(FULL) / 2, roomAt(words(), at.x, at.y)));
        spot = at;
      }
      return;
    }
    const kept = whale === 0 ? lift.water() : null;
    const run = clearRun(bodies[whale], [], innerWidth, innerHeight, kept ? 16 : lensRadius(FULL) * 0.3, 0, within(kept));
    if (!run) return;
    used = true;
    travel('roam', whale, run, lensRadius(FULL), 6, h ? Math.max(run[0], Math.min(run[1], h.node)) : run[0]);
  };

  // ---- The control ----
  /** The nearest part worth looking into: the torso, in open water if there is any. */
  const torso = (): boolean => {
    let best = -Infinity;
    const water = within(lift.water());
    bodies.forEach((b, i) => {
      if (water && i) return;
      for (let n = 8; n <= 40; n++) {
        const { x, y } = spineAt(b, n);
        if (!(x > 30 && x < innerWidth - 30 && y > 30 && y < innerHeight - 30) || (water && (x < water.left || x > water.left + water.width))) continue;
        const worth = openWater(readingZones.read(), x, y, lensRadius(STILL_R)) * 2 - Math.abs(n - 20) / 20;
        if (worth > best) { best = worth; whale = i; node = n; }
      }
    });
    return best > -Infinity;
  };
  const press = () => {
    if (mode === 'keys') { shut(); return; }
    if (!picture || covered() || !torso()) return;
    used = true;
    enter('keys', motion.matches ? lensRadius(STILL_R) : lensRadius(FULL));
  };
  const key = (e: KeyboardEvent): boolean => {
    if (mode !== 'keys') return false;
    if (e.key === 'Escape') { shut(); return true; }
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.ctrlKey || e.metaKey || e.altKey) return false;
    // Right is right on screen, whichever way the animal swims
    const b = bodies[whale], ahead = spineAt(b, Math.min(SPINE - 1, node + 6)), behind = spineAt(b, Math.max(0, node - 6));
    const by = (e.key === 'ArrowRight' ? 1 : -1) * (ahead.x >= behind.x ? 1 : -1) * 2.5;
    const next = spineAt(b, Math.max(3, Math.min(SPINE - 5, node + by)));
    // To the edge of the screen and no further
    if (next.x > 20 && next.x < innerWidth - 20 && next.y > 20 && next.y < innerHeight - 20) node = Math.max(3, Math.min(SPINE - 5, node + by));
    wake();
    return true;
  };

  // ---- Its film (development), on the real easing: a pinhole, a press, along the body, and let go;
  // on a phone a tap where the animal is clearest, to the snout, and back toward the tail ----
  const HELD = 5, FILM = 6.4;
  const playFilm = (layer: LensPicture) => {
    // Beside the words the stretch goes with the whale, which swims on between one look and the next
    filmWay = (clearOnly || !filmWay ? widest(lensRadius(FULL) * 0.45, 0) : null) ?? filmWay;
    lens = newLens();
    spark.on = false;
    if (!filmWay || filmAt === null) { show(layer); return; }
    const [head, tail] = filmWay.way, body = bodies[filmWay.whale];
    const t0 = narrow() ? 0.15 : 0.6;
    // In its open water, the middle of the animal; else where it is clearest
    let tapped = lift.water() ? Math.min(tail, LIFT_POSE.tapped) : tail, most = lift.water() ? Infinity : -1;
    for (let n = head; n <= tail; n++) { const { x, y } = spineAt(body, n), c = openWater(readingZones.read(), x, y, 60); if (c > most) { most = c; tapped = n; } }
    let held = lensRadius(FULL);
    for (let t = 0; t <= filmAt; t += 1 / 60) {
      const u = drift((t - t0 - 0.5) / (HELD - t0 - 0.7));
      const p = below(lane(filmWay.whale, !narrow() ? tail + (head - tail) * u : t < 2 ? tapped + (head - tapped) * drift((t - 0.9) / 1.1) : head + (tail - head) * drift((t - 2) / 2.8)), lensRadius(FULL));
      if (t < HELD) sizeLens(lens, t < t0 ? (narrow() ? 0 : PINHOLE) : lensRadius(FULL)); else sizeLens(lens, 0);
      stepLens(lens, 1 / 60, t < HELD ? p.x : lens.x, t < HELD ? p.y : lens.y, 0.07);
      keepClear();
      if (clearOnly && t < HELD) held = lens.r;
      stepEyes(1 / 60);
    }
    if (filmAt > HELD) Object.assign(spark, { on: true, age: filmAt - HELD, x: lens.x, y: lens.y, r: held });
  };
  const film = {
    chapter: 'work', duration: FILM,
    seek(seconds: number | null) {
      if (seconds === null) { filmAt = null; filmWay = null; lift.cut(false); drop(); return; }
      if (mode !== 'film') { lift.cut(true); enter('film', lensRadius(FULL)); }
      filmAt = seconds;
      wake();
    },
    /** For the checks in a real page. */
    state: () => ({ mode, whale, node, used, x: lens.x, y: lens.y, r: lens.r, wire: lens.wire, there: lens.there, eye: lens.eyes[whale === 1 ? 1 : 0].there, eyesIn: lens.eyes.map((e) => e.there), eyes: eyes.map((e) => Array.from(e)), facing: [...facing], water: lift.water(), sparks: spark.on, fullRate: crew.fullRate, overlay: crew.overlay, open: picture?.open ?? false, ready: !!picture, crew: whaleCrew.size, bodies: bodies.map((b) => Array.from(b)) })
  };
  const unfilm = registerFilm('skin', film);

  const crew: WhaleCrew = { step, overlay: false, fullRate: false };
  const end = () => {
    clearTimeout(leaveTimer);
    whaleCrew.delete(crew);
    crew.overlay = crew.fullRate = false;
    if (picture) { picture.flash(null); picture.open = false; }
    wake();
  };
  const life = new AbortController(), on = { signal: life.signal }, quiet = { signal: life.signal, passive: true };
  addEventListener('pointermove', onMove, quiet);
  addEventListener('pointerdown', onDown, quiet);
  addEventListener('mousedown', onMouseDown, on);
  addEventListener('pointerup', onUp, quiet);
  addEventListener('pointercancel', onUp, quiet);
  addEventListener('blur', letGo, on);
  addEventListener('contextmenu', letGo, quiet);
  addEventListener('pagehide', drop, on);
  document.addEventListener('pointerout', onOut, quiet);
  document.addEventListener('visibilitychange', onHide, on);
  document.addEventListener('focusout', onFocus, on);
  motion.addEventListener('change', drop, on);
  addEventListener('resize', lift.up, on);
  // On another screen the words are found a moment after it, and the water is where they are not
  addEventListener(READING_ZONES_EVENT, lift.up, on);
  gestureClaims.add(claim);
  // The whale is in its place before the lens looks for it
  lift.up();
  whaleCrew.add(crew);
  wake();

  return {
    press, key,
    leave() {
      life.abort();
      gestureClaims.delete(claim);
      clearTimeout(restTimer);
      finger.cancel();
      pressed = false;
      unfilm();
      lift.down();
      gone = true;
      spark.on = false;
      if (lens.r <= 0 || motion.matches) { end(); return; }
      // The chapter is already moving: it shuts on the way, and is gone whatever the whales do
      shut(0.22);
      leaveTimer = window.setTimeout(end, 600);
    }
  };
}
