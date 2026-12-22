// Scene analysis: reads a small copy of the frame and turns it into framing, zoom and filter advice.
// Pure logic, no react-native imports, so it runs under `bun test`.

export type FilterId = "tabiiy" | "iliq" | "sovuq" | "jonli" | "kontrast" | "oqqora" | "yorqin";

export const filterNames: Record<FilterId, string> = {
  tabiiy: "Tabiiy",
  iliq: "Iliq",
  sovuq: "Sovuq",
  jonli: "Jonli",
  kontrast: "Kontrast",
  oqqora: "Oq-qora",
  yorqin: "Yorqin",
};

export interface SceneStats {
  /** Average brightness, 0–255. */
  brightness: number;
  /** Spread of brightness, 0–128. */
  contrast: number;
  /** Average colour strength, 0–1. */
  saturation: number;
  /** Red minus blue, -1 (cold) to 1 (warm). */
  warmth: number;
  /** Share of blown-out pixels, 0–1. */
  highlights: number;
  /** Whether the middle is much darker than the edges. */
  backlit: boolean;
}

export interface Advice {
  /** Where the main subject sits now, 0–1 from the top-left; null when nothing stands out. */
  subject: { x: number; y: number } | null;
  /** Where it should sit. */
  target: { x: number; y: number };
  /** -1 left / up, 1 right / down, 0 hold. The way to turn the camera. */
  turn: { x: -1 | 0 | 1; y: -1 | 0 | 1 };
  aimed: boolean;
  aimText: string;
  /** Multiply the current zoom by this. */
  zoomFactor: number;
  filter: FilterId;
  filterReason: string;
  lightText: string | null;
  /** 30–100. */
  score: number;
  stats: SceneStats;
}

const THIRDS = [
  { x: 1 / 3, y: 1 / 3 },
  { x: 2 / 3, y: 1 / 3 },
  { x: 1 / 3, y: 2 / 3 },
  { x: 2 / 3, y: 2 / 3 },
];
const AIM_TOLERANCE = 0.07;

export function pickFilter(s: SceneStats): { filter: FilterId; reason: string } {
  if (s.brightness < 70) return { filter: "yorqin", reason: "Sahna qorong‘i" };
  if (s.saturation < 0.08 && s.contrast > 55) return { filter: "oqqora", reason: "Rang kam, soya-yorug‘ kuchli" };
  if (s.warmth < -0.05) return { filter: "iliq", reason: "Sahna sovuq tusda" };
  if (s.warmth > 0.2) return { filter: "sovuq", reason: "Sahna juda sariq tusda" };
  if (s.contrast < 38) return { filter: "kontrast", reason: "Rasm xira chiqmoqda" };
  if (s.saturation < 0.22) return { filter: "jonli", reason: "Ranglar so‘lg‘in" };
  return { filter: "tabiiy", reason: "Yorug‘lik va ranglar joyida" };
}

export function zoomFactorFor(spread: number): number {
  if (spread < 0.14) return 3;
  if (spread < 0.19) return 2;
  if (spread < 0.24) return 1.5;
  // The subject overflows the frame: pull back when zoomed in.
  if (spread > 0.36) return 0.5;
  return 1;
}

function aimText(x: -1 | 0 | 1, y: -1 | 0 | 1): string {
  const h = x === 1 ? "o‘ngga" : x === -1 ? "chapga" : "";
  const v = y === 1 ? "pastga" : y === -1 ? "yuqoriga" : "";
  if (h && v) return `Kamerani ${h} va ${v} buring`;
  if (h) return `Kamerani ${h} buring`;
  if (v) return `Kamerani ${v} buring`;
  return "Kadr joyida — shunday ushlang";
}

/** `tiltDeg` is how far the phone leans off level, when known. */
export function analyzeFrame(rgba: Uint8Array, width: number, height: number, tiltDeg = 0): Advice {
  const n = width * height;
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  let sumL = 0;
  let sumS = 0;
  let sumR = 0;
  let sumB = 0;
  let hot = 0;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    lum[i] = l;
    sat[i] = max === 0 ? 0 : (max - min) / max;
    sumL += l;
    sumS += sat[i];
    sumR += r;
    sumB += b;
    if (l > 245) hot++;
  }
  const meanL = sumL / n;
  const meanS = sumS / n;

  let varL = 0;
  let centerL = 0;
  let centerN = 0;
  let edgeL = 0;
  let edgeN = 0;
  const sal = new Float32Array(n);
  let salSum = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const d = lum[i] - meanL;
      varL += d * d;
      const fx = x / width;
      const fy = y / height;
      if (fx > 0.3 && fx < 0.7 && fy > 0.3 && fy < 0.7) {
        centerL += lum[i];
        centerN++;
      } else if (fx < 0.15 || fx > 0.85 || fy < 0.15 || fy > 0.85) {
        edgeL += lum[i];
        edgeN++;
      }
      const gx = x + 1 < width ? Math.abs(lum[i + 1] - lum[i]) : 0;
      const gy = y + 1 < height ? Math.abs(lum[i + width] - lum[i]) : 0;
      sal[i] = Math.abs(d) / 255 + 0.6 * Math.abs(sat[i] - meanS) + (gx + gy) / 255;
      salSum += sal[i];
    }
  }
  const contrast = Math.sqrt(varL / n);
  const backlit = centerN > 0 && edgeN > 0 && edgeL / edgeN - centerL / centerN > 55;
  const stats: SceneStats = {
    brightness: meanL,
    contrast,
    saturation: meanS,
    warmth: (sumR - sumB) / n / 255,
    highlights: hot / n,
    backlit,
  };

  // Only what stands out from the scene's average pulls the subject's position.
  const floor = (salSum / n) * 1.15;
  let w = 0;
  let cx = 0;
  let cy = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = sal[y * width + x] - floor;
      if (v <= 0) continue;
      w += v;
      cx += v * ((x + 0.5) / width);
      cy += v * ((y + 0.5) / height);
    }
  }
  const hasSubject = w / n > 0.004;
  let subject: Advice["subject"] = null;
  let spread = 1;
  if (hasSubject) {
    cx /= w;
    cy /= w;
    let vx = 0;
    let vy = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = sal[y * width + x] - floor;
        if (v <= 0) continue;
        vx += v * ((x + 0.5) / width - cx) ** 2;
        vy += v * ((y + 0.5) / height - cy) ** 2;
      }
    }
    spread = Math.sqrt((vx + vy) / w);
    subject = { x: cx, y: cy };
  }

  // A subject that fills the frame belongs in the middle; a smaller one on the nearest third.
  let target = { x: 0.5, y: 0.5 };
  if (subject && spread < 0.3) {
    let best = Infinity;
    for (const p of THIRDS) {
      const d = (p.x - subject.x) ** 2 + (p.y - subject.y) ** 2;
      if (d < best) {
        best = d;
        target = p;
      }
    }
  }
  const dx = subject ? subject.x - target.x : 0;
  const dy = subject ? subject.y - target.y : 0;
  const turn = {
    x: (dx > AIM_TOLERANCE ? 1 : dx < -AIM_TOLERANCE ? -1 : 0) as -1 | 0 | 1,
    y: (dy > AIM_TOLERANCE ? 1 : dy < -AIM_TOLERANCE ? -1 : 0) as -1 | 0 | 1,
  };
  const aimed = subject !== null && turn.x === 0 && turn.y === 0;

  let lightText: string | null = null;
  if (meanL < 55) lightText = "Yorug‘lik kam — yorug‘roq joyga o‘ting";
  else if (stats.highlights > 0.3) lightText = "Juda yorug‘ — quyoshga orqa o‘girib oling";
  else if (backlit) lightText = "Yorug‘lik orqadan tushyapti — obyektni yorug‘likka qarating";

  const { filter, reason } = pickFilter(stats);
  const zoomFactor = subject ? zoomFactorFor(spread) : 1;

  let score = 100;
  score -= Math.min(35, Math.hypot(dx, dy) * 120);
  if (!subject) score -= 25;
  if (lightText) score -= 20;
  if (zoomFactor > 1) score -= 10;
  score -= Math.min(15, Math.abs(tiltDeg) * 2);

  return {
    subject,
    target,
    turn,
    aimed,
    aimText: subject ? aimText(turn.x, turn.y) : "Asosiy obyektni kadrga oling",
    zoomFactor,
    filter,
    filterReason: reason,
    lightText,
    score: Math.max(30, Math.round(score)),
    stats,
  };
}

/** The zoom to use next, in ×, from the current zoom and the advice. */
export function nextZoom(current: number, factor: number): number {
  return Math.min(5, Math.max(1, Math.round(current * factor * 2) / 2));
}
