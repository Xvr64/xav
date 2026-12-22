import { createCityGlow, createNightShade, nightOf, sunAt } from './globeNight';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { portfolioExperiments } from './portfolioExperiments';
import { createAsciiGlobePainter } from './asciiGlobePrototype';
import {
  captionInOpacity,
  captionLeavingAt,
  planCaptionHandoff,
  type CaptionHandoff,
  globeZoneRects,
  inlineTranslateY,
  observeGlobeSurface,
  type GlobeStageGeometry
} from './globeSurface';
import { loadLandDots, type LandDots } from './glyphcssGlobe';
import type { LocationItem } from './cvData';
import { abyssFromProgress, globeScrollGeometry, globeScrollProgress, lerpN } from './abyssPalette';
import { setGlobeZone } from './oceanDirection';
import { CINEMATIC_SPEED, mountCinematicScroll, type CinematicStops } from './cinematicScroll';
import { mountGlobeDiagnostics } from './globeDiagnostics';
import { navigateToSection } from './navigateSection';

const PlainText = ({ text }: { text: string }) => <>{text}</>;

export interface JourneyGlobeProps {
  locations: LocationItem[];
}

/**
 * Journey timeline shared by the camera, routes and overlays: alternating DWELLS (camera
 * rests on a city) and LEGS (camera travels to the next city). A leg's share of the scroll
 * grows gently with the years spent in the city it leaves, parsed from the existing `period`.
 */
export type JourneySeg = { kind: 'dwell' | 'leg'; i: number; start: number; end: number };
export function buildJourneyTimeline(locations: LocationItem[]): JourneySeg[] {
  const yearsIn = (loc: LocationItem): number => {
    const ys = (loc.period.match(/\d{4}/g) || []).map(Number);
    return ys.length >= 2 ? Math.max(1, ys[1] - ys[0]) : 1;
  };
  const raw: { kind: 'dwell' | 'leg'; i: number; w: number }[] = [];
  locations.forEach((loc, i) => {
    raw.push({ kind: 'dwell', i, w: 0.8 });
    if (i < locations.length - 1) raw.push({ kind: 'leg', i, w: 1 + yearsIn(loc) * 0.25 });
  });
  const total = raw.reduce((a, s) => a + s.w, 0);
  let acc = 0;
  return raw.map((s) => {
    const seg = { kind: s.kind, i: s.i, start: acc / total, end: (acc + s.w) / total };
    acc += s.w;
    return seg;
  });
}

// ---- Spherical geometry (unit vectors; no longitude wrap-around issues) -----
export type Vec3 = [number, number, number];
export const GEO_RAD = Math.PI / 180;
export const lonLatToVec = (lon: number, lat: number): Vec3 => [
  Math.cos(lat * GEO_RAD) * Math.cos(lon * GEO_RAD),
  Math.cos(lat * GEO_RAD) * Math.sin(lon * GEO_RAD),
  Math.sin(lat * GEO_RAD)
];
export const vecDot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vecNormalize = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** Great-circle interpolation between two unit vectors (always the short way round) */
export const vecSlerp = (a: Vec3, b: Vec3, t: number): Vec3 => {
  const omega = Math.acos(Math.max(-1, Math.min(1, vecDot(a, b))));
  if (omega < 1e-6) return a;
  const s = Math.sin(omega);
  const k1 = Math.sin((1 - t) * omega) / s;
  const k2 = Math.sin(t * omega) / s;
  return vecNormalize([k1 * a[0] + k2 * b[0], k1 * a[1] + k2 * b[1], k1 * a[2] + k2 * b[2]]);
};
/** Orthographic camera: local east / north on screen for a view direction */
export const cameraBasis = (view: Vec3): { east: Vec3; north: Vec3 } => {
  let east: Vec3 = [-view[1], view[0], 0];
  if (Math.hypot(east[0], east[1]) < 1e-6) east = [1, 0, 0];
  east = vecNormalize(east);
  return {
    east,
    north: [
      view[1] * east[2] - view[2] * east[1],
      view[2] * east[0] - view[0] * east[2],
      view[0] * east[1] - view[1] * east[0]
    ]
  };
};
/** Globe placement inside its pinned stage (before the camera's zoom) */
export const globeFrame = (W: number, H: number) => {
  const mobile = W < 768;
  return {
    cx: mobile ? W * 0.5 : W * 0.64,
    cy: mobile ? H * 0.34 : H * 0.47,
    baseR: mobile ? Math.min(W * 0.4, H * 0.26) : Math.min(W * 0.27, H * 0.39)
  };
};

/** Canvas label placement keeps nearby cities readable. */
export const JOURNEY_LABEL_OFFSETS: Record<string, { dx: number; dy: number; align: CanvasTextAlign }> = {
  doha: { dx: 13, dy: 17, align: 'left' },
  paris: { dx: 13, dy: -11, align: 'left' },
  jakarta: { dx: 13, dy: 18, align: 'left' },
  moscow: { dx: 13, dy: -11, align: 'left' },
  singapore: { dx: -13, dy: -11, align: 'right' },
  pau: { dx: -13, dy: 17, align: 'right' },
  bordeaux: { dx: -13, dy: -11, align: 'right' },
  shanghai: { dx: 13, dy: -11, align: 'left' }
};

/**
 * JourneyGlobe — a clean orthographic globe drawn on one transparent canvas.
 *
 * A single scroll-progress value p ∈ [0, 1] (the pinned runway around the stage) is the
 * only source of truth. It deterministically yields the camera (great-circle position +
 * zoom), the route drawing, the destination markers, the active city, the dates, the
 * description and the timeline. Rendering happens on demand (one frame per scroll /
 * resize change). The cinematic controller drives that scroll using elapsed playback time.
 */
export const JourneyGlobe: React.FC<JourneyGlobeProps> = React.memo(({ locations }) => {
  const [activeId, setActiveId] = useState<string>(() => locations[0]?.id || 'doha');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const captionRef = useRef<HTMLDivElement | null>(null);
  const scrollHintRef = useRef<HTMLDivElement | null>(null);
  const cinematicPlayingRef = useRef(false);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const goToCityRef = useRef<(id: string) => void>((id) => setActiveId(id));
  const requestRenderRef = useRef<() => void>(() => {});
  const segs = useMemo(() => buildJourneyTimeline(locations), [locations]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const domCtx = canvas.getContext('2d', { alpha: true });
    if (!domCtx) return;

    // Offscreen drawing buffer disconnected from Document so font/text ops never trigger Blink style recalcs
    const offCanvas = document.createElement('canvas');
    const ctx = offCanvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const diagnostics = mountGlobeDiagnostics(stage);
    const paintAscii = (import.meta as any).env?.DEV && portfolioExperiments.asciiGlobe ? createAsciiGlobePainter() : null;

    let prefersReduced =
      typeof window !== 'undefined' &&
      !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let disposed = false;

    // Pre-measured city label widths (zero ctx.measureText calls during scroll)
    const activeLabelWidths = new Float32Array(locations.length);
    const inactiveLabelWidths = new Float32Array(locations.length);
    const measureCityLabels = () => {
      ctx.save();
      ctx.font = '14px "IBM Plex Mono", monospace';
      for (let i = 0; i < locations.length; i++) {
        activeLabelWidths[i] = ctx.measureText(locations[i].city.toUpperCase()).width;
      }
      ctx.font = '11.5px "IBM Plex Mono", monospace';
      for (let i = 0; i < locations.length; i++) {
        inactiveLabelWidths[i] = ctx.measureText(locations[i].city).width;
      }
      ctx.restore();
    };
    measureCityLabels();

    // ---- Static geometry -----------------------------------------------------
    const cityVecs = locations.map((l) => lonLatToVec(l.lon, l.lat));
    const legCount = locations.length - 1;
    const ROUTE_SAMPLES = 96;
    const routes: Vec3[][] = [];
    const legAngleDeg: number[] = [];
    for (let i = 0; i < legCount; i++) {
      const pts: Vec3[] = [];
      for (let k = 0; k <= ROUTE_SAMPLES; k++) pts.push(vecSlerp(cityVecs[i], cityVecs[i + 1], k / ROUTE_SAMPLES));
      routes.push(pts);
      legAngleDeg.push(Math.acos(Math.max(-1, Math.min(1, vecDot(cityVecs[i], cityVecs[i + 1])))) / GEO_RAD);
    }
    // Faint graticule every 30°
    const graticule: Vec3[][] = [];
    for (let lon = -180; lon < 180; lon += 30) {
      const line: Vec3[] = [];
      for (let lat = -80; lat <= 80; lat += 4) line.push(lonLatToVec(lon, lat));
      graticule.push(line);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const line: Vec3[] = [];
      for (let lon = -180; lon <= 180; lon += 4) line.push(lonLatToVec(lon, lat));
      graticule.push(line);
    }
    const overviewVec = vecNormalize(
      cityVecs.reduce<Vec3>((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]], [0, 0, 0])
    );

    let land: LandDots | null = null;
    let dotBuckets: [Float32Array, Float32Array, Float32Array, Float32Array] | null = null;
    /** The same, for the dots on the night's side of the Earth */
    let nightBuckets: [Float32Array, Float32Array, Float32Array, Float32Array] | null = null;
    const paintNight = createNightShade();
    const cityGlow = createCityGlow();
    const DOT_BUCKET_ALPHAS = [0.13, 0.34, 0.56, 0.78] as const;
    loadLandDots()
      .then((dots) => {
        if (disposed) return;
        land = dots;
        const maxPerBand = Math.max(64, Math.ceil(dots.xyz.length / 3));
        dotBuckets = [
          new Float32Array(maxPerBand * 3),
          new Float32Array(maxPerBand * 3),
          new Float32Array(maxPerBand * 3),
          new Float32Array(maxPerBand * 3)
        ];
        nightBuckets = [
          new Float32Array(maxPerBand * 3),
          new Float32Array(maxPerBand * 3),
          new Float32Array(maxPerBand * 3),
          new Float32Array(maxPerBand * 3)
        ];
        requestRender();
      })
      .catch(() => {
        /* the globe still renders (sphere, graticule, route, markers) without land dots */
      });

    // ---- Journey state from the single progress value -----------------------
    type JourneyState = {
      p: number;
      routeFrac: number[];
      reveal: number[];
      active: number;
      cam: Vec3;
      zoom: number;
      tracing: number; // index of the leg currently being drawn, or -1
    };
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const stateAt = (p: number): JourneyState => {
      const pc = Math.max(0, Math.min(1, p));
      let seg = segs[segs.length - 1];
      for (const s of segs) {
        if (pc <= s.end) {
          seg = s;
          break;
        }
      }
      const local = seg.end > seg.start ? Math.max(0, Math.min(1, (pc - seg.start) / (seg.end - seg.start))) : 1;
      const routeFrac = routes.map((_, j) => {
        if (seg.kind === 'dwell') return j < seg.i ? 1 : 0;
        if (j < seg.i) return 1;
        if (j > seg.i) return 0;
        return Math.min(1, local * 1.25); // the route draws slightly ahead of the camera
      });
      const reveal = locations.map((_, k) =>
        k === 0 ? 1 : Math.max(0, Math.min(1, (routeFrac[k - 1] - 0.9) / 0.1))
      );
      if (seg.kind === 'dwell') {
        return { p: pc, routeFrac, reveal, active: seg.i, cam: cityVecs[seg.i], zoom: 1.08, tracing: -1 };
      }
      const pull = Math.sin(Math.PI * local) * Math.min(1, legAngleDeg[seg.i] / 80);
      return {
        p: pc,
        routeFrac,
        reveal,
        active: local < 0.55 ? seg.i : seg.i + 1,
        cam: vecSlerp(cityVecs[seg.i], cityVecs[seg.i + 1], smooth(local)),
        zoom: 1.08 - 0.24 * pull, // pull back on long legs so both ends stay in frame
        tracing: routeFrac[seg.i] < 1 ? seg.i : -1
      };
    };
    const reducedState = (): JourneyState => ({
      p: 1,
      routeFrac: routes.map(() => 1),
      reveal: locations.map(() => 1),
      active: Math.max(0, locations.findIndex((l) => l.id === activeIdRef.current)),
      cam: overviewVec,
      zoom: 0.92,
      tracing: -1
    });

    // ---- Cached geometry (zero forced layout / getComputedStyle during scroll) ----
    const runway = stage.closest('[data-journey-runway]') as HTMLElement | null;
    const pinned = runway?.firstElementChild as HTMLElement | null;
    let runwayDocTop = 0;
    let runwayTravel = 1;
    let stickyTop = 0;
    let globeInView = true;
    // Stage + caption layout for the ocean's calm zones (publishZone), refreshed with resize()
    const zoneGeometry: GlobeStageGeometry = {
      runwayDocTop: 0,
      travel: 0,
      stickyTop: 0,
      stageInPinned: 0,
      stageLeft: 0,
      viewH: 1,
      caption: null
    };

    // ---- Canvas sizing ---------------------------------------------------------
    let W = 0;
    let H = 0;
    let dpr = 1;
    const resize = () => {
      const sy = window.scrollY;
      const rect = stage.getBoundingClientRect();
      W = Math.max(1, rect.width);
      H = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const zg = zoneGeometry;
      zg.stageLeft = rect.left;
      zg.viewH = window.innerHeight || H;
      if (runway && pinned) {
        const rr = runway.getBoundingClientRect();
        const pr = pinned.getBoundingClientRect();
        runwayDocTop = rr.top + sy;
        runwayTravel = Math.max(1, rr.height - pr.height);
        stickyTop = parseFloat(getComputedStyle(pinned).top) || 0;
        globeScrollGeometry.start = runwayDocTop - stickyTop;
        globeScrollGeometry.travel = runwayTravel;
        zg.runwayDocTop = runwayDocTop;
        zg.travel = runwayTravel;
        zg.stickyTop = stickyTop;
        zg.stageInPinned = rect.top - pr.top;
      } else {
        zg.runwayDocTop = rect.top + sy;
        zg.travel = 0;
        zg.stickyTop = 0;
        zg.stageInPinned = 0;
      }
      const cr = captionRef.current?.getBoundingClientRect();
      zg.caption = cr && cr.width > 0
        ? { dx: cr.left - rect.left, dy: cr.top - rect.top, width: cr.width, height: cr.height }
        : null;
    };

    const measureProgress = (): number => {
      return globeScrollProgress();
    };

    const drawOrderBuf = locations.map((_, k) => k);

    // ---- Drawing -----------------------------------------------------------------
    const draw = (st: JourneyState) => {
      // Keep the previous frame through resize/observer callbacks. Reallocate only
      // when needed, in the same task that paints and blits its replacement.
      const pw = Math.max(1, Math.round(W * dpr));
      const ph = Math.max(1, Math.round(H * dpr));
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      if (offCanvas.width !== pw) offCanvas.width = pw;
      if (offCanvas.height !== ph) offCanvas.height = ph;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const { cx, cy, baseR } = globeFrame(W, H);
      const R = baseR * st.zoom;

      // Camera basis (orthographic): view direction + local east/north on screen
      const view = st.cam;
      const { east, north } = cameraBasis(view);
      const px = (v: Vec3) => cx + R * vecDot(v, east);
      const py = (v: Vec3) => cy - R * vecDot(v, north);

      // Keep globe labels legible on the same descent as the surrounding page.
      const nt = abyssFromProgress(measureProgress());
      const mc = (l: number[], d: number[]) =>
        `rgba(${Math.round(lerpN(l[0], d[0], nt))}, ${Math.round(lerpN(l[1], d[1], nt))}, ${Math.round(lerpN(l[2], d[2], nt))}, ${lerpN(l[3] ?? 1, d[3] ?? 1, nt).toFixed(3)})`;

      // Night falls with the water (globeNight.ts): how deep in it a point of the Earth is
      const sun = sunAt(nt);
      const nightAt = (v: Vec3) => nightOf(vecDot(v, sun));

      if (paintAscii) {
        paintAscii(ctx, land, { cx, cy, radius: R, mobile: W < 768, view, east, north },
          mc([31, 59, 87], [200, 218, 240]));
      } else {
        // Sphere: soft sea-glass disc (separates the globe from the whales) + hairline limb
        const ocean = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
        ocean.addColorStop(0, mc([226, 242, 250, 0.92], [134, 170, 226, 0.6]));
        ocean.addColorStop(1, mc([198, 226, 244, 0.92], [96, 132, 204, 0.66]));
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fillStyle = ocean;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = mc([31, 59, 87, 0.22], [200, 218, 240, 0.32]);
        const shade = paintNight(vecDot(sun, east), vecDot(sun, north), vecDot(sun, view));
        if (shade) {
          ctx.save();
          ctx.clip();
          ctx.drawImage(shade, cx - R, cy - R, R * 2, R * 2);
          ctx.restore();
        }
        ctx.stroke();

        // Graticule (front hemisphere only, batched into 1 stroke call)
        ctx.lineWidth = 0.6;
        ctx.strokeStyle = mc([31, 59, 87, 0.08], [12, 26, 64, 0.12]);
        ctx.beginPath();
        for (const line of graticule) {
          let pen = false;
          for (const v of line) {
            if (vecDot(v, view) > 0) {
              if (pen) ctx.lineTo(px(v), py(v));
              else ctx.moveTo(px(v), py(v));
              pen = true;
            } else pen = false;
          }
        }
        ctx.stroke();

        // Land: fine dot-matrix batched into 4 alpha buckets per relief band (<=12 fill calls instead of ~2,000)
        if (land && dotBuckets && nightBuckets) {
          const { xyz, bands } = land;
          const ex = east[0], ey = east[1], ez = east[2];
          const nx = north[0], ny = north[1], nz = north[2];
          const vx = view[0], vy = view[1], vz = view[2];
          const dotScale = Math.max(0.75, Math.min(1.6, R / 300));
          const bandColors = [
            mc([76, 100, 124], [30, 52, 104]),
            mc([52, 74, 98], [18, 38, 86]),
            mc([32, 50, 72], [8, 22, 62])
          ];
          const nightColors = ['rgb(112, 146, 214)', 'rgb(134, 166, 226)', 'rgb(160, 188, 238)'];
          const bCounts = [0, 0, 0, 0];
          const nCounts = [0, 0, 0, 0];
          for (let b = 0; b < 3; b++) {
            ctx.fillStyle = bandColors[b];
            bCounts[0] = 0;
            bCounts[1] = 0;
            bCounts[2] = 0;
            bCounts[3] = 0;
            nCounts.fill(0);
            for (let d = bands[b]; d < bands[b + 1]; d++) {
              const o = d * 3;
              const x = xyz[o], y = xyz[o + 1], z = xyz[o + 2];
              const depth = x * vx + y * vy + z * vz;
              if (depth <= 0.14) continue;
              const sx = cx + R * (x * ex + y * ey + z * ez);
              const sy = cy - R * (x * nx + y * ny + z * nz);
              const s = (0.75 + depth * 1.0) * dotScale;
              const limb = Math.min(1, (depth - 0.14) / 0.3);
              // The land thins out toward dusk and comes back pale on the other side of it
              const night = nightOf(x * sun[0] + y * sun[1] + z * sun[2]);
              const dark = night > 0.45;
              const alpha = (0.2 + depth * 0.65) * limb * (dark ? 0.2 + (night - 0.45) * 1.2 : 1 - night * 1.3);
              const tIdx = Math.min(3, (alpha * 4.5) | 0);
              const counts = dark ? nCounts : bCounts;
              const pos = counts[tIdx] * 3;
              const arr = (dark ? nightBuckets : dotBuckets)[tIdx];
              arr[pos] = sx - s * 0.5;
              arr[pos + 1] = sy - s * 0.5;
              arr[pos + 2] = s;
              counts[tIdx]++;
            }
            for (let t = 0; t < 8; t++) {
              const cnt = t < 4 ? bCounts[t] : nCounts[t - 4];
              if (cnt === 0) continue;
              if (t >= 4) ctx.fillStyle = nightColors[b];
              ctx.globalAlpha = DOT_BUCKET_ALPHAS[t % 4];
              ctx.beginPath();
              const arr = t < 4 ? dotBuckets[t] : nightBuckets[t - 4];
              for (let m = 0; m < cnt; m++) {
                const p = m * 3;
                const s = arr[p + 2];
                ctx.rect(arr[p], arr[p + 1], s, s);
              }
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        }

      }

      // Routes: completed legs a quiet hairline, the current leg slightly stronger
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      let head: { x: number; y: number; dark: boolean } | null = null;
      for (let j = 0; j < routes.length; j++) {
        const f = st.routeFrac[j];
        if (f <= 0) continue;
        const pts = routes[j];
        const end = f * ROUTE_SAMPLES;
        const whole = Math.floor(end);
        const isCurrent = j === st.tracing;
        ctx.lineWidth = isCurrent ? 1.8 : 1.3;
        const ink = (dark: boolean) => dark
          ? (isCurrent ? 'rgba(236, 244, 255, 0.95)' : 'rgba(176, 204, 248, 0.72)')
          : isCurrent ? mc([22, 38, 51, 0.85], [6, 16, 44, 0.9]) : mc([31, 59, 87, 0.55], [12, 30, 72, 0.6]);
        let dark = nightAt(pts[0]) > 0.45;
        ctx.beginPath();
        let pen = false;
        let last: { x: number; y: number } | null = null;
        for (let k = 0; k <= whole; k++) {
          const v = pts[k];
          if (vecDot(v, view) > 0) {
            const x = px(v), y = py(v);
            // Crossing the edge of the night: this stretch is inked, the next begins where it ends
            const now = nightAt(v) > 0.45;
            if (now !== dark) {
              if (pen) ctx.lineTo(x, y);
              ctx.strokeStyle = ink(dark);
              ctx.stroke();
              ctx.beginPath();
              if (pen) ctx.moveTo(x, y);
              dark = now;
            }
            if (pen) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
            pen = true;
            last = { x, y };
          } else pen = false;
        }
        const frac = end - whole;
        if (frac > 0 && whole < ROUTE_SAMPLES) {
          const v = vecSlerp(pts[whole], pts[whole + 1], frac);
          if (vecDot(v, view) > 0 && pen) {
            const x = px(v), y = py(v);
            ctx.lineTo(x, y);
            last = { x, y };
          }
        }
        ctx.strokeStyle = ink(dark);
        ctx.stroke();
        if (isCurrent && last) head = { ...last, dark };
      }

      if (head) {
        ctx.beginPath();
        ctx.arc(head.x, head.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = head.dark ? 'rgb(255, 240, 208)' : mc([22, 38, 51], [6, 16, 44]);
        ctx.fill();
      }

      // Destination markers: future = faint ring, reached = solid, active = solid + ring
      const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
      for (let i = 0; i < locations.length; i++) drawOrderBuf[i] = i;
      drawOrderBuf.sort((a, b) => (a === st.active ? 1 : b === st.active ? -1 : 0));
      for (let oi = 0; oi < drawOrderBuf.length; oi++) {
        const k = drawOrderBuf[oi];
        const v = cityVecs[k];
        const depth = vecDot(v, view);
        if (depth <= 0.02) continue;
        const x = px(v);
        const y = py(v);
        const rv = st.reveal[k];
        const isActive = k === st.active && rv > 0.5;
        // Reached cities light up as the night gets to them
        const night = nightAt(v);
        const dark = night > 0.45;
        const lit = Math.max(0, Math.min(1, (night - 0.3) / 0.5)) * rv;
        if (rv <= 0.01) {
          ctx.beginPath();
          ctx.arc(x, y, 2.4, 0, Math.PI * 2);
          ctx.strokeStyle = dark ? 'rgba(176, 204, 248, 0.5)' : mc([31, 59, 87, 0.35], [12, 30, 72, 0.45]);
          ctx.lineWidth = 1;
          ctx.stroke();
          continue;
        }
        if (lit > 0.01) {
          const g = (isActive ? 34 : 22) * (0.7 + 0.3 * lit);
          ctx.globalAlpha = lit * Math.min(1, depth * 4);
          ctx.drawImage(cityGlow, x - g, y - g, g * 2, g * 2);
          ctx.globalAlpha = 1;
        }
        if (isActive) {
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.strokeStyle = dark ? 'rgba(255, 232, 190, 0.6)' : mc([22, 38, 51, 0.45], [6, 16, 44, 0.55]);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.globalAlpha = 0.35 + 0.65 * rv;
        ctx.beginPath();
        ctx.arc(x, y, (isActive ? 4.5 : 3.4) * (1 - 0.35 * lit), 0, Math.PI * 2);
        ctx.fillStyle = dark ? 'rgb(255, 243, 216)' : mc([22, 38, 51], [6, 16, 44]);
        ctx.fill();
        if (!dark) {
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = mc([240, 248, 253, 0.95], [200, 218, 240, 0.9]);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Label (reached cities only), with collision avoidance — active wins
        if (rv < 0.5) continue;
        const off = JOURNEY_LABEL_OFFSETS[locations[k].id] || { dx: 13, dy: -11, align: 'left' as CanvasTextAlign };
        ctx.font = isActive ? '14px "IBM Plex Mono", monospace' : '11.5px "IBM Plex Mono", monospace';
        const label = isActive ? locations[k].city.toUpperCase() : locations[k].city;
        const tw = isActive ? activeLabelWidths[k] : inactiveLabelWidths[k];
        let align: CanvasTextAlign = off.align;
        if (align === 'left' && x + off.dx + tw > W - 6) align = 'right';
        else if (align === 'right' && x + off.dx - tw < 6) align = 'left';
        const dx = align === off.align ? off.dx : -off.dx;
        const lx = x + dx;
        const ly = y + off.dy;
        const box = {
          x0: align === 'right' ? lx - tw - 3 : lx - 3,
          x1: align === 'right' ? lx + 3 : lx + tw + 3,
          y0: ly - 14,
          y1: ly + 6
        };
        if (!isActive && placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
        placed.push(box);
        ctx.textAlign = align;
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = 4;
        ctx.strokeStyle = dark ? 'rgba(14, 26, 74, 0.8)' : mc([232, 245, 252, 0.92], [150, 182, 230, 0.88]);
        ctx.strokeText(label, lx, ly);
        ctx.fillStyle = dark ? (isActive ? 'rgb(255, 250, 238)' : 'rgb(214, 228, 250)') : isActive ? mc([22, 38, 51], [4, 12, 36]) : mc([43, 53, 59], [12, 26, 62]);
        ctx.fillText(label, lx, ly);
      }
      blit();
    };
    // Single 1:1 device-pixel blit to DOM canvas (zero DOM style/font access)
    const blit = () => {
      ctx.globalAlpha = 1;
      domCtx.setTransform(1, 0, 0, 1, 0, 0);
      domCtx.clearRect(0, 0, canvas.width, canvas.height);
      domCtx.drawImage(offCanvas, 0, 0);
    };

    // ---- Apply one state everywhere (canvas + imperative DOM + React milestone) ----
    const cityStopEls: HTMLElement[][] = locations.map((loc) =>
      Array.from(stage.querySelectorAll<HTMLElement>(`[data-journey-city="${loc.id}"]`))
    );
    const lastCityOpacities = new Float32Array(locations.length).fill(-1);
    let lastActive = Math.max(0, locations.findIndex((l) => l.id === activeIdRef.current));

    const isStageActive = () => {
      if (globeScrollGeometry.controlledY !== null || cinematicPlayingRef.current) return true;
      if (globeInView) return true;
      const g0 = globeScrollGeometry.start;
      if (!Number.isFinite(g0)) return true;
      const sy = window.scrollY;
      const vh = window.innerHeight || H || 844;
      return sy + vh >= g0 - 260 && sy <= g0 + runwayTravel + 260;
    };

    let frameCount = 0;
    const apply = (st: JourneyState) => {
      const drawStart = diagnostics ? performance.now() : 0;
      draw(st);
      frameCount += 1;
      diagnostics?.render(
        st.p,
        st.active,
        performance.now() - drawStart,
        locations[st.active]?.id,
        frameCount,
        isStageActive() && !globeInView
      );
      if (progressFillRef.current) progressFillRef.current.style.transform = `scaleX(${st.p.toFixed(4)})`;
      for (let idx = 0; idx < cityStopEls.length; idx++) {
        const op = 0.4 + st.reveal[idx] * 0.6;
        if (Math.abs(op - lastCityOpacities[idx]) > 0.008) {
          lastCityOpacities[idx] = op;
          const opStr = op.toFixed(3);
          const els = cityStopEls[idx];
          for (let j = 0; j < els.length; j++) els[j].style.opacity = opStr;
        }
      }
      if (!prefersReduced && st.active !== lastActive) {
        lastActive = st.active;
        setActiveId(locations[st.active].id);
      }
    };

    // While the stage is on screen, its disc and caption are calm zones for the ocean layers
    // (fluid, whales, jellyfish), so nothing swims across the globe or the city name.
    // Positions come from the cached stage geometry and the scroll position: no layout reads.
    const publishZone = (st: JourneyState, y: number) => {
      const { cx, cy, baseR } = globeFrame(W, H);
      // A Magnetic CV slide moves the pinned chapter with an inline translate (no layout read)
      const slide = inlineTranslateY(pinned?.style.translate);
      setGlobeZone(globeZoneRects(zoneGeometry, y, H, { cx, cy, r: baseR * st.zoom }, slide));
    };

    let raf = 0;
    const frame = () => {
      raf = 0;
      // Read the scroll position once, before this frame writes anything
      const y = globeScrollGeometry.controlledY ?? window.scrollY;
      const st = prefersReduced ? reducedState() : stateAt(measureProgress());
      apply(st);
      publishZone(st, y);
      syncScrollHint(y);
    };
    const requestRender = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onScroll = () => {
      if (isStageActive() && !raf) raf = requestAnimationFrame(frame);
    };
    requestRenderRef.current = requestRender;

    const globeIo =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                globeInView = entry.isIntersecting;
              }
              if (!globeInView) setGlobeZone([]);
              if (globeInView) {
                resize();
                requestRender();
              }
            },
            { rootMargin: '260px 0px 260px 0px', threshold: 0 }
          )
        : null;
    if (globeIo) globeIo.observe(runway || stage);

    // Choreography knots for each city and the final release. Knot 0 is Doha at g0,
    // where the globe rests and waits for the visitor to explore.
    const cinematicStops = (): CinematicStops | null => {
      const g0 = globeScrollGeometry.start;
      if (prefersReduced || !runway || !pinned || runwayTravel <= 1 || !Number.isFinite(g0)) return null;
      const y: number[] = [g0];
      const dur: number[] = [];
      const earth = 0;
      segs.forEach((seg) => {
        if (seg.kind !== 'dwell' || seg.i === 0) return;
        y.push(g0 + ((seg.start + seg.end) / 2) * runwayTravel);
        dur.push(0.75 * (2.1 + 0.9 * Math.min(1, legAngleDeg[seg.i - 1] / 80)));
      });
      // The last city's dwell ends where the stage releases into the following section
      y.push(g0 + runwayTravel);
      dur.push(1.4 * 0.75);
      // Scale every phase equally, including city holds and the final release.
      return { y, dur: dur.map(seconds => seconds / CINEMATIC_SPEED), earth };
    };
    const syncScrollHint = (scrollY?: number) => {
      const hintEl = scrollHintRef.current;
      if (!hintEl) return;
      const st = cinematicStops();
      const y = globeScrollGeometry.controlledY ?? scrollY ?? window.scrollY;
      const isAtDohaWaiting =
        !prefersReduced &&
        !cinematicPlayingRef.current &&
        st !== null &&
        Math.abs(y - st.y[st.earth]) <= 6;
      hintEl.classList.toggle('globe-scroll-hint--visible', isAtDohaWaiting);
    };
    const cinematic = mountCinematicScroll(cinematicStops, (y, playing = false) => {
      const wasPlaying = globeScrollGeometry.playing;
      globeScrollGeometry.controlledY = y;
      globeScrollGeometry.playing = playing;
      if (wasPlaying && !playing && y !== null && y >= globeScrollGeometry.start + globeScrollGeometry.travel - 4) {
        globeScrollGeometry.shanghaiReachedAt = performance.now();
      }
      cinematicPlayingRef.current = playing;
      syncScrollHint();
      // Stage/controller ownership drives rendering too: an asynchronous/stale IntersectionObserver result
      // must never suspend the Globe while ready, playing, draining, or near the runway.
      if (playing || isStageActive()) requestRender();
    }, diagnostics ? sample => diagnostics.controller(sample, globeScrollProgress()) : undefined);
    globeScrollGeometry.release = () => cinematic.skip();
    globeScrollGeometry.requestRender = requestRender;
    // Travel to a city = glide to that city's checkpoint
    goToCityRef.current = (id: string) => {
      const idx = locations.findIndex((l) => l.id === id);
      if (idx < 0) return;
      if (prefersReduced) {
        setActiveId(id);
        return;
      }
      const st = cinematicStops();
      if (!st) return;
      cinematic.goTo(idx);
    };

    const onResize = () => {
      resize();
      cinematic.refresh();
      requestRender();
    };
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = () => {
      prefersReduced = motionQuery.matches;
      onResize();
    };
    motionQuery.addEventListener('change', onMotionChange);
    resize();
    requestRender();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    const stopSurface = observeGlobeSurface(stage, onResize, [captionRef.current]);
    // Labels use the editorial web fonts: re-measure & redraw once they are ready
    document.fonts?.ready
      .then(() => {
        if (!disposed) {
          measureCityLabels();
          onResize();
        }
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      cinematic.destroy();
      diagnostics?.destroy();
      stopSurface();
      globeScrollGeometry.controlledY = null;
      globeScrollGeometry.playing = false;
      globeScrollGeometry.shanghaiReachedAt = -Infinity;
      globeScrollGeometry.release = null;
      globeScrollGeometry.requestRender = null;
      cinematicPlayingRef.current = false;
      motionQuery.removeEventListener('change', onMotionChange);
      if (globeIo) globeIo.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
      setGlobeZone([]);
      requestRenderRef.current = () => {};
      goToCityRef.current = (id) => setActiveId(id);
    };
  }, [locations, segs]);

  // Reduced motion: the active city changes by selection only — redraw the static view
  useEffect(() => {
    requestRenderRef.current();
  }, [activeId]);

  const activeIdx = Math.max(0, locations.findIndex((l) => l.id === activeId));

  // City change = a sequenced hand-off (planCaptionHandoff): the leaving caption fades out over
  // CAPTION_OUT_MS while the arriving one holds its unchanged entrance (.globe-caption-in) until the
  // leaving one is faint, so two cities never overprint and the caption is never blank. Reduced
  // motion swaps instantly. Animations (like the entrance) take precedence over inline styles.
  const captionEntrance = useRef<number[]>([]); // when each caption's entrance curve was at 0
  const captionFades = useRef<({ anim: Animation; start: number; plan: CaptionHandoff } | null)[]>([]);
  const shownIdxRef = useRef(-1);
  useLayoutEffect(() => {
    const prev = shownIdxRef.current;
    shownIdxRef.current = activeIdx;
    const now = performance.now();
    const kids = captionRef.current?.children;
    const next = kids?.[activeIdx] as HTMLElement | undefined;
    // How visible both captions are right now (a quick reversal can catch either mid-way)
    const fading = captionFades.current[activeIdx];
    const arriving = fading ? captionLeavingAt(fading.plan, now - fading.start) : 0;
    fading?.anim.cancel();
    captionFades.current[activeIdx] = null;
    const entered = captionEntrance.current[prev];
    const leaving = prev < 0 ? 0 : entered === undefined ? 1 : captionInOpacity(now - entered);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prev < 0 || prev === activeIdx || reduced || !next || typeof next.animate !== 'function') {
      if (next) next.style.animationDelay = '';
      captionEntrance.current[activeIdx] = now;
      return;
    }
    const plan = planCaptionHandoff(leaving, arriving);
    next.style.animationDelay = `${plan.arriveDelayMs.toFixed(1)}ms`;
    captionEntrance.current[activeIdx] = now + plan.arriveDelayMs;
    const el = kids?.[prev] as HTMLElement | undefined;
    if (!el || !plan.leave) return;
    const lift = `translate3d(0, ${(6 * (1 - leaving)).toFixed(2)}px, 0)`;
    captionFades.current[prev]?.anim.cancel();
    const anim = el.animate(
      plan.leave.frames.map((f) => ({
        offset: f.offset,
        opacity: f.opacity,
        easing: f.easing ?? 'linear',
        visibility: 'visible',
        transform: lift
      })),
      { duration: plan.leave.duration }
    );
    captionFades.current[prev] = { anim, start: now, plan };
  }, [activeIdx]);

  return (
    <div ref={stageRef} className="relative w-full max-w-full h-full overflow-hidden">
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 w-full max-w-full h-full block" />

      {/* Current destination — captions pre-mounted in a grid stack (zero DOM childList mutations on city change) */}
      <div
        ref={captionRef}
        className="globe-caption grid items-center absolute left-0 right-0 bottom-24 md:right-auto md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:w-[min(30vw,460px)]"
        aria-live="polite"
      >
        {locations.map((city, cIdx) => {
          const isCityActive = cIdx === activeIdx;
          return (
            <div
              key={city.id}
              aria-hidden={!isCityActive}
              style={{
                visibility: isCityActive ? 'visible' : 'hidden',
                pointerEvents: isCityActive ? 'auto' : 'none'
              }}
              className={`col-start-1 row-start-1 ${isCityActive ? 'globe-caption-in' : 'opacity-0'}`}
            >
              {/* The caption speaks the page's roles: index and facts in the metadata voice, the
                  city in the display voice (it is this stretch's title) */}
              <p className="meta">
                <PlainText text={`${String(cIdx + 1).padStart(2, '0')} / ${String(locations.length).padStart(2, '0')}`} />
              </p>
              <h3 className="globe-city mt-2 text-[#162633]">
                <PlainText text={city.city} />
              </h3>
              {city.country && city.country !== city.city && (
                <p className="meta mt-3">
                  <PlainText text={city.country} />
                </p>
              )}
              <p className="globe-period meta mt-1 text-[#162633]">
                <PlainText text={city.period} />
              </p>

              {cIdx === 0 && (
                <div
                  ref={scrollHintRef}
                  className="globe-scroll-hint"
                  data-globe-scroll-hint
                  aria-hidden="true"
                >
                  <span className="globe-scroll-hint-text">Scroll once to explore</span>
                  <div className="globe-scroll-hint-line" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="globe-skip-btn meta hit-44"
        onClick={() => navigateToSection('introduction')}
      >
        Skip journey <span aria-hidden="true">↓</span>
      </button>
    </div>
  );
});
