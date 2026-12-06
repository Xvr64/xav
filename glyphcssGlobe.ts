/**
 * Land dot-matrix for the journey globe, unpacked from the pre-baked binary
 * `/data/land-dots.bin` (derived from the ETOPO1 0.5° relief grid at 0.9° arc spacing).
 *
 * Binary layout (little-endian):
 *   Uint32[4]: magic (0x4C444F54 = "LDOT"), n0 (lowland), n1 (upland), n2 (mountain)
 *   Int16[(n0 + n1 + n2) * 3]: unit sphere vectors quantized to [-32767, 32767]
 */
export interface LandDots {
  /** x, y, z unit vectors, 3 floats per dot */
  readonly xyz: Float32Array;
  /** [start, end) dot index of each relief band */
  readonly bands: readonly [number, number, number, number];
}

const MAGIC = 0x4c444f54;
let cachedLandDots: Promise<LandDots> | null = null;

export function loadLandDots(url = '/data/land-dots.bin'): Promise<LandDots> {
  if (cachedLandDots) return cachedLandDots;
  cachedLandDots = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
      return res.arrayBuffer();
    })
    .then((buffer) => {
      if (buffer.byteLength < 16) throw new Error('Invalid land-dots binary header');
      const header = new Uint32Array(buffer, 0, 4);
      if (header[0] !== MAGIC) throw new Error('Unexpected land-dots binary magic');
      const n0 = header[1];
      const n1 = header[2];
      const n2 = header[3];
      const totalDots = n0 + n1 + n2;
      const expectedBytes = 16 + totalDots * 3 * 2;
      if (buffer.byteLength < expectedBytes) throw new Error('Truncated land-dots binary');
      const packed = new Int16Array(buffer, 16, totalDots * 3);
      const xyz = new Float32Array(totalDots * 3);
      for (let i = 0; i < packed.length; i++) {
        xyz[i] = packed[i] / 32767;
      }
      return { xyz, bands: [0, n0, n0 + n1, totalDots] as const };
    })
    .catch((err) => {
      cachedLandDots = null;
      throw err;
    });
  return cachedLandDots;
}
