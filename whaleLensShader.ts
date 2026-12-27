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
 *   r the body's tone, g the wire, b the spine and its nodes, a the body's coverage.
 */
import { SPINE_NODES, buildWhaleGeometry } from './whale3dAnatomy.ts';

/** The lofts of the whale's mesh in their order there: rings of `around` vertices, then its apices. */
export const LOFTS = [
  { rings: 116, around: 56, apices: 2, ring: 4, meridian: 4 },
  { rings: 10, around: 10, apices: 1, ring: 4, meridian: 5 },
  { rings: 30, around: 14, apices: 1, ring: 4, meridian: 7 },
  { rings: 30, around: 14, apices: 1, ring: 4, meridian: 7 },
  { rings: 49, around: 12, apices: 2, ring: 4, meridian: 3 }
] as const;

/**
 * The wire: pairs of vertices of the whale's own mesh, every nth ring and every nth meridian of each
 * loft, all of them edges of its triangles. Drawn whole the mesh is a grey mist at this size, so the
 * first `far` indices are the lines of a small animal and the rest are those between them, for one
 * large enough on screen to hold them.
 */
export function meshLines(): { index: Uint32Array; far: number } {
  const coarse: number[] = [], fine: number[] = [];
  let base = 0;
  for (const { rings, around, apices, ring, meridian } of LOFTS) {
    const half = ring / 2, between = meridian % 2 ? meridian : meridian / 2;
    for (let i = 0; i < rings; i += half)
      for (let j = 0; j < around; j++) (i % ring ? fine : coarse).push(base + i * around + j, base + i * around + ((j + 1) % around));
    for (let j = 0; j < around; j += between)
      for (let i = 0; i < rings - 1; i++) (j % meridian ? fine : coarse).push(base + i * around + j, base + (i + 1) * around + j);
    base += rings * around + apices;
  }
  if (base !== buildWhaleGeometry().vertexCount) throw Error('the whale has other lofts than its wire');
  return { index: new Uint32Array([...coarse, ...fine]), far: coarse.length };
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
out vec4 outPicture;
void main() { outPicture = vec4(0.0, mix(0.26, 1.0, smoothstep(-0.25, 0.3, vFront)), 0.0, 0.0); }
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
out vec4 outPicture;
void main() {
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
 * the glyph grid: denser glyphs, then the cell filled, then the pixels of the body, and at the heart
 * the wire. Nothing fades into anything else and nothing is magnified, so the outline that enters
 * the lens as glyphs leaves it in the same place as skin.
 */
export const lensComposite = (glyph: (ch: string) => number) => ({
  head: /* glsl */ `
uniform sampler2D uPicture;
uniform sampler2D uEyes;          // the G-buffer's mask: its iris
uniform vec4 uLens;               // centre (from the top left) and radius, device px; the wire's share of it
uniform vec2 uPictureAt;          // the picture's lower left corner on the canvas, device px
uniform vec2 uCanvasSize;
uniform float uPx;                // device px in a CSS px
uniform vec4 uCopy[${LENS_COPY}]; // left, top, right, bottom of the lines near the lens, device px
uniform int uCopies;
const vec3 DEEP = vec3(20.0, 34.0, 84.0) / 255.0;
const vec3 PALE = vec3(150.0, 196.0, 224.0) / 255.0;
const vec3 WIRE = vec3(154.0, 188.0, 212.0) / 255.0;
const vec3 BONE = vec3(244.0, 248.0, 252.0) / 255.0;
// Behind a line of copy the body keeps its modelling in the lowest part of its range, so that
// nothing there is lighter than (49, 70, 115): 4.5:1 for the page's dimmest ink
const float QUIET = 0.22;
float cellHash(vec2 p, float k) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + k) * 43758.5453); }
// The palest skin is kept for what the light really catches; the belly is a tone below it
vec3 skinTone(float tone, float share) {
  float t = clamp((tone - 0.08) / 0.92, 0.0, 1.0);
  return mix(DEEP, PALE, t * mix(0.62, 1.0, t) * share);
}
// ... wire, spine, iris and glyphs together
const float QUIETEST = 0.046;
vec4 hush(vec4 o, float copy) {
  float light = dot(pow(o.rgb, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722));
  return vec4(o.rgb * mix(1.0, min(1.0, pow(QUIETEST / max(light, 1e-4), 0.4545)), copy), o.a);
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
    copy = max(copy, 1.0 - smoothstep(1.0, 12.0, length(out2) / uPx));
  }
  ivec2 at = ivec2(floor(gl_FragCoord.xy - uPictureAt));
  vec4 p = texelFetch(uPicture, at, 0);
  float tone = p.r / max(p.a, 0.01);

  // The body rises out of the dark: no bright edge draws a circle on the water
  float share = mix(1.0, QUIET, copy);
  float ring = (1.0 - d) / 0.24;
  if (ring < 1.0) {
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

  vec3 col = skinTone(tone, share);
  float a = p.a;
  float heart = 0.6 * uLens.w;
  bool wire = d < heart;
  if (wire) a *= mix(0.25, 0.94, copy);
  o = vec4(col * a, a);
  // The iris keeps its amber, over the skin and through the wire
  float iris = smoothstep(0.3, 0.7, textureLod(uEyes, vec2(fc.x, uCanvasH - fc.y) / uCanvasSize, 0.0).g) * p.a * (wire ? 0.7 : 0.92);
  if (iris > 0.02) o = mix(o, vec4(mix(vec3(0.34, 0.17, 0.05), vec3(1.0, 0.78, 0.42), smoothstep(0.35, 1.05, tone)) * mix(1.0, 0.36, copy), 1.0), iris);
  if (wire) {
    float w = p.g * mix(0.62, 0.24, copy);
    o = o * (1.0 - w) + vec4(WIRE * w, w);
    float s = p.b * mix(1.0, 0.24, copy);
    o = o * (1.0 - s) + vec4(BONE * s, s);
  }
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
