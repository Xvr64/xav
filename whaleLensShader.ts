/**
 * UNDER THE SKIN, what is drawn: the shaders of the lens (whaleLens.ts) and the lines of its wire.
 * No three.js here, so the lines can be checked in Node against the mesh they claim to be.
 *
 * Everything the lens shows is the whale that is already there. Its body is the same surface shader
 * the glyphs are engraved from, stopped one step earlier (LENS_TONE in whale3dRenderer.ts). Its wire
 * is the mesh's own edges and its spine is the skin texture's own nodes, moved by the same skinning
 * (SKIN_GLSL) on the same frame.
 *
 * The picture has one channel per thing, so one small target holds them all:
 *   r the body's tone, g the wire, b the spine and its nodes, a the body's coverage;
 * and a second one of the eye: r its iris, g the opening of the lids, b its one light, a its pupil.
 */
import { SPINE_NODES, buildWhaleGeometry } from './whale3dAnatomy.ts';

/**
 * The lofts of the whale's mesh in their order there: rings of `around` vertices, then its apices.
 * `steps`: every nth ring and every nth meridian that is drawn, for an animal larger and larger on screen.
 */
export const LOFTS = [
  { rings: 116, around: 56, apices: 2, steps: [[4, 4], [2, 2], [1, 1]] },
  { rings: 10, around: 10, apices: 1, steps: [[4, 5], [2, 5], [1, 5]] },
  { rings: 30, around: 14, apices: 1, steps: [[4, 7], [2, 7], [1, 7]] },
  { rings: 30, around: 14, apices: 1, steps: [[4, 7], [2, 7], [1, 7]] },
  { rings: 49, around: 12, apices: 2, steps: [[4, 3], [2, 3], [1, 3]] }
] as const;
/** The length on screen (CSS px) from which each finer wire is drawn: on the torso its lines are then some 12 to 24 px apart. */
export const WIRE_FROM = [0, 700, 1000] as const;

/**
 * The wire: pairs of vertices of the whale's own mesh, all of them edges of its triangles. Drawn
 * whole the mesh is a grey mist on a small animal, so the lines are sorted: the first `upto[k]`
 * indices are those of the kth step, and each step only adds the lines between the last one's.
 */
export function meshLines(): { index: Uint32Array; upto: number[] } {
  const index: number[] = [], upto: number[] = [];
  for (let k = 0; k < WIRE_FROM.length; k++) {
    let base = 0;
    for (const { rings, around, apices, steps } of LOFTS) {
      const [ring, meridian] = steps[k], [ring0, meridian0] = k ? steps[k - 1] : [Infinity, Infinity];
      const had = (n: number, step: number) => step < Infinity && n % step === 0;
      for (let i = 0; i < rings; i += ring)
        if (!had(i, ring0)) for (let j = 0; j < around; j++) index.push(base + i * around + j, base + i * around + ((j + 1) % around));
      for (let j = 0; j < around; j += meridian)
        if (!had(j, meridian0)) for (let i = 0; i < rings - 1; i++) index.push(base + i * around + j, base + (i + 1) * around + j);
      base += rings * around + apices;
    }
    if (base !== buildWhaleGeometry().vertexCount) throw Error('the whale has other lofts than its wire');
    upto.push(index.length);
  }
  return { index: new Uint32Array(index), upto };
}

/**
 * The spine as flat quads: a stroke from each node to the next, then a point on every node.
 * `node` holds the two nodes a corner lies between (the same twice for a point), `corner` its place.
 */
export function spineQuads(): { node: Float32Array; corner: Float32Array; index: Uint16Array } {
  const node: number[] = [], corner: number[] = [], index: number[] = [];
  const quad = (a: number, b: number) => {
    const at = node.length / 2;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { node.push(a, b); corner.push(x, y); }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (let n = 0; n < SPINE_NODES - 1; n++) quad(n, n + 1);
  for (let n = 0; n < SPINE_NODES; n++) quad(n, n);
  return { node: new Float32Array(node), corner: new Float32Array(corner), index: new Uint16Array(index) };
}

export const wireVertex = (skin: string) => /* glsl */ `
${skin}
in float aSpine;
in vec4 aInfo;
uniform float uSkinRow;
out float vFront;
void main() {
  vec3 p; vec3 n; vec3 tg;
  skinWhale(aSpine, position, normal, aInfo.x, int(uSkinRow), p, n, tg);
  vec4 view = viewMatrix * modelMatrix * vec4(p, 1.0);
  vFront = dot(normalize(mat3(viewMatrix) * mat3(modelMatrix) * n), normalize(-view.xyz));
  gl_Position = projectionMatrix * view;
}
`;
/** The far side of the body is there too, as through glass: fainter, never hidden. */
export const WIRE_FRAGMENT = /* glsl */ `
precision highp float;
in float vFront;
layout(location = 0) out vec4 outPicture;
layout(location = 1) out vec4 outEye;
void main() { outEye = vec4(0.0); outPicture = vec4(0.0, mix(0.26, 1.0, smoothstep(-0.25, 0.3, vFront)), 0.0, 0.0); }
`;

export const spineVertex = (skin: string) => /* glsl */ `
${skin}
in vec2 aNode;
in vec2 aCorner;
uniform float uSkinRow;
uniform float uPicture;   // the picture's side, device px
uniform vec2 uSize;       // half the stroke, half a node's point, device px
out vec3 vDot;
void main() {
  int row = int(uSkinRow);
  vec4 a = projectionMatrix * viewMatrix * modelMatrix * vec4(skinTexel(int(aNode.x), row).xyz, 1.0);
  vec4 b = projectionMatrix * viewMatrix * modelMatrix * vec4(skinTexel(int(aNode.y), row).xyz, 1.0);
  bool point = aNode.x == aNode.y;
  vec2 along = b.xy / b.w - a.xy / a.w;
  along = point || dot(along, along) < 1e-12 ? vec2(1.0, 0.0) : normalize(along);
  vec4 at = aCorner.x < 0.0 ? a : b;
  float half_ = point ? uSize.y : uSize.x;
  vec2 off = point ? aCorner * half_ : vec2(-along.y, along.x) * aCorner.y * half_;
  vDot = vec3(aCorner * half_, point ? half_ : 0.0);
  gl_Position = vec4(at.xy + off * 2.0 / uPicture * at.w, 0.0, at.w);
}
`;
export const SPINE_FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vDot;
layout(location = 0) out vec4 outPicture;
layout(location = 1) out vec4 outEye;
void main() {
  outEye = vec4(0.0);
  // The nodes are round
  float ink = vDot.z > 0.0 ? clamp(vDot.z - length(vDot.xy) + 0.35, 0.0, 1.0) : 0.8;
  outPicture = vec4(0.0, 0.0, ink, 0.0);
}
`;

/** Lines of copy the lens can be near at once (more would not fit in it). */
export const LENS_COPY = 16;

/**
 * The composite's own words for the lens, read before main. `glyph` gives an atlas index.
 *
 * From the rim inward every character cell crosses over by itself, on a ragged edge that keeps to
 * the glyph grid: denser glyphs, then the cell filled, then the pixels of the body. The wire is
 * whole at the heart and runs on over the skin, thinning out before the rim, so there is no second
 * edge inside the first. Nothing is magnified: the outline that enters the lens as glyphs leaves it
 * in the same place as skin.
 */
export const lensComposite = (glyph: (ch: string) => number) => ({
  head: /* glsl */ `
uniform sampler2D uPicture;
uniform sampler2D uEyes;          // the picture's second one: the eye
uniform vec4 uLens;               // centre (from the top left) and radius, device px; the wire's share of it
uniform vec2 uPictureAt;          // the picture's lower left corner on the canvas, device px
uniform float uPx;                // device px in a CSS px
uniform vec4 uCopy[${LENS_COPY}]; // left, top, right, bottom of the lines near the lens, device px
uniform int uCopies;
uniform float uThere;             // how much of the lens is there
uniform vec3 uEyeIn[2];           // each whale's eye: its place from the top left, device px, and how much of it is there
uniform int uLines;               // the first of them are the chapter's own; the rest is the fixed furniture
const vec3 DEEP = vec3(20.0, 34.0, 84.0) / 255.0;
// The palest the skin gets, at the heart and at the rim: always below the wire and the spine
const vec3 PALE = vec3(92.0, 130.0, 170.0) / 255.0;
const vec3 RIM = vec3(70.0, 104.0, 146.0) / 255.0;
const vec3 WIRE = vec3(154.0, 188.0, 212.0) / 255.0;
const vec3 BONE = vec3(244.0, 248.0, 252.0) / 255.0;
const vec3 PUPIL = vec3(10.0, 16.0, 40.0) / 255.0;
// Behind a line of copy the body keeps its modelling in the lowest part of its range, so that
// nothing there is lighter than (49, 70, 115): 4.5:1 for the page's dimmest ink
const float QUIET = 0.38;
float cellHash(vec2 p, float k) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + k) * 43758.5453); }
// The palest skin is kept for what the light really catches; the belly is a tone below it
vec3 skinTone(float tone, float share, float out1) {
  float t = clamp((tone - 0.08) / 0.92, 0.0, 1.0);
  return mix(DEEP, mix(PALE, RIM, smoothstep(0.45, 0.95, out1)), t * mix(0.62, 1.0, t) * share);
}
// ... wire, spine, iris and glyphs together
const float QUIETEST = 0.046;
vec4 hush(vec4 o, float copy) {
  float light = dot(pow(o.rgb, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722));
  return vec4(o.rgb * mix(1.0, min(1.0, pow(QUIETEST / max(light, 1e-4), 0.4545)), copy), o.a);
}
// The character of a cell as the engraving has it (compositeShader), to come in over
vec4 character(vec2 fc, ivec2 cell, vec4 c, float gi) {
  if (c.g <= 0.0 || gi < 0.5) return vec4(0.0);
  vec2 local = floor(fc - vec2(cell) * uCell), tile = vec2(mod(gi, uAtlasCols), floor(gi / uAtlasCols));
  bool iris = c.a > 0.05 && c.a < 0.15;
  float ink = texelFetch(uAtlas, ivec2(tile * uTile + min(local, uTile - 1.0)), 0).a * min(1.0, c.g * uContrast) * uOpacity * (1.0 - uFarFade * c.b);
  ink = min(1.0, ink * (iris ? 1.0 + uIrisGain : 1.0));
  return vec4((iris ? mix(vec3(0.72, 0.42, 0.15), vec3(1.0, 0.83, 0.5), smoothstep(0.45, 1.0, c.g)) : mix(uInk, uInkFar, c.b)) * ink, ink);
}
bool lensPixel(vec2 fc, ivec2 cell, vec4 c, float gi, out vec4 o) {
  o = vec4(0.0);
  float radius = uLens.z;
  if (radius < 1.0 || distance(fc, uLens.xy) > radius + 2.0 * uCell.y) return false;
  // One decision for the whole cell, always the same for that cell
  vec2 mid = (vec2(cell) + 0.5) * uCell;
  float rag = (cellHash(vec2(cell), 0.0) * 2.0 - 1.0) * min(2.0 * uCell.x, 0.14 * radius);
  float d = (distance(mid, uLens.xy) + rag) / radius;
  if (d >= 1.0) return false;

  float copy = 0.0;
  for (int i = 0; i < uCopies; i++) {
    vec2 out2 = max(max(uCopy[i].xy - fc, fc - uCopy[i].zw), 0.0);
    copy = max(copy, 1.0 - smoothstep(1.0, i < uLines ? 12.0 : 41.0, length(out2) / uPx));
  }
  // As it goes, the cells go back to characters one by one, whatever they held
  if (cellHash(vec2(cell), 3.0) >= uThere) return false;
  ivec2 at = ivec2(floor(gl_FragCoord.xy - uPictureAt));
  // The eye is never cut: its cells are characters until all of it is in the lens, then it comes in as one
  bool eyed = false;
  vec2 low = vec2(vec2(cell).x * uCell.x, uCanvasH - (vec2(cell).y + 1.0) * uCell.y) - uPictureAt;
  for (int i = 0; i < 9; i++) if (texelFetch(uEyes, ivec2(low + uCell * vec2(i % 3, i / 3) * 0.5), 0).g > 0.02) eyed = true;
  float eyeIn = uEyeIn[distance(mid, uEyeIn[0].xy) <= distance(mid, uEyeIn[1].xy) ? 0 : 1].z;
  if (eyed && eyeIn <= 0.0) return false;
  vec4 p = texelFetch(uPicture, at, 0);
  float tone = p.r / max(p.a, 0.01);

  // The body rises out of the dark: no bright edge draws a circle on the water
  float share = mix(1.0, QUIET, copy);
  float ring = (1.0 - d) / 0.24;
  if (ring < 1.0 && !eyed) {
    // The rim: the drawing gathers, glyph by glyph, until the cells close
    float level = clamp((c.a - 0.2) / 0.6, 0.0, 1.0);
    bool line = c.a > 0.95;
    if (ring < 0.35 + 0.5 * cellHash(vec2(cell), 7.0) || line && ring < 0.85) {
      if (c.g <= 0.0 || gi < 0.5) return false;
      float dense = ring * 1.1 + 0.5 * level;
      float g = line || dense < 0.35 ? gi : dense < 0.6 ? ${glyph('+')}.0 : dense < 0.95 ? ${glyph('#')}.0 : ${glyph('@')}.0;
      vec2 local = floor(fc - vec2(cell) * uCell);
      vec2 tile = vec2(mod(g, uAtlasCols), floor(g / uAtlasCols));
      float ink = texelFetch(uAtlas, ivec2(tile * uTile + min(local, uTile - 1.0)), 0).a * mix(uOpacity, 1.0, smoothstep(0.0, 0.7, ring));
      vec3 col = mix(WIRE, mix(DEEP, PALE, QUIET), copy);
      o = hush(vec4(col * ink, ink), copy);
      return true;
    }
    // A closed cell has one tone, the body's own where the cell stands
    vec4 m = texelFetch(uPicture, ivec2(floor(vec2(mid.x, uCanvasH - mid.y) - uPictureAt)), 0);
    if (m.a > 0.5) tone = m.r / m.a;
    share *= mix(0.45, 1.0, smoothstep(0.2, 1.0, ring));
  }

  float away = distance(fc, uLens.xy) / radius;
  float open = max(uLens.w, 1e-3);
  float wire = uLens.w * (1.0 - smoothstep(0.55 * open, 0.85 * open, away));
  // Under the wire the skin turns to glass by the same measure
  float a = p.a * mix(1.0, mix(0.55, 0.94, copy), wire);
  o = vec4(skinTone(tone, share, away) * a, a);
  vec4 e = eyed ? texelFetch(uEyes, at, 0) : vec4(0.0);
  float w = p.g * wire * mix(0.74, 0.24, copy) * (1.0 - e.g);
  o = o * (1.0 - w) + vec4(WIRE * w, w);
  float s = p.b * wire * mix(1.0, 0.24, copy) * (1.0 - e.g);
  o = o * (1.0 - s) + vec4(BONE * s, s);
  if (e.g > 0.0) {
    // The eye is whole, in front of the wire: the ball in the shade of its lids, amber round a dark
    // pupil, one light on it
    vec4 part = clamp(e / e.g, 0.0, 1.0);
    vec3 eye = mix(DEEP * 0.8, mix(vec3(0.34, 0.19, 0.08), vec3(0.84, 0.58, 0.28), smoothstep(0.2, 1.15, tone)), part.r);
    eye = mix(mix(eye, PUPIL, part.a), BONE, part.b) * mix(1.0, 0.36, copy);
    o = mix(o, vec4(eye, 1.0), e.g);
  }
  if (eyed && eyeIn < 1.0) o = mix(character(fc, cell, c, gi), o, eyeIn);
  o = hush(o, copy);
  return true;
}
`,
  cell: /* glsl */ `
  if (lensPixel(fc, cell, c, gi, outColor)) return;
`
});

/** The plankton the lens wakes as it closes: a few glyphs of the whales' own atlas, each with its light. */
export const SPARKS = 14;
export const SPARK_VERTEX = /* glsl */ `
in vec4 aSpark;           // x, y from the top left (CSS px), strength, glyph
uniform vec3 uView;       // width, height (CSS px), device px in a CSS px
flat out vec2 vSpark;
void main() {
  vSpark = aSpark.zw;
  gl_Position = vec4(aSpark.x / uView.x * 2.0 - 1.0, 1.0 - aSpark.y / uView.y * 2.0, 0.0, 1.0);
  gl_PointSize = aSpark.z > 0.0 ? 26.0 * uView.z : 0.0;
}
`;
export const SPARK_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uTile;       // tile width and height, atlas columns
flat in vec2 vSpark;
out vec4 outColor;
uniform vec3 uView;
void main() {
  if (vSpark.x <= 0.0) discard;
  vec2 off = (gl_PointCoord - 0.5) * 26.0 * uView.z;
  float halo = max(0.0, 1.0 - length(off) / (13.0 * uView.z));
  vec2 local = floor(off + uTile.xy * 0.5);
  float ink = 0.0;
  if (all(greaterThanEqual(local, vec2(0.0))) && all(lessThan(local, uTile.xy))) {
    vec2 tile = vec2(mod(vSpark.y, uTile.z), floor(vSpark.y / uTile.z));
    ink = texelFetch(uAtlas, ivec2(tile * uTile.xy + local), 0).a;
  }
  float a = max(ink, 0.34 * halo * halo) * vSpark.x;
  outColor = vec4(vec3(176.0, 244.0, 255.0) / 255.0 * a, a);
}
`;
