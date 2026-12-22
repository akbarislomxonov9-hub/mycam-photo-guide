import { expect, test } from "bun:test";

import { analyzeFrame, nextZoom, pickFilter, zoomFactorFor, type SceneStats } from "./analyze";

const W = 48;
const H = 64;

/** A flat scene with one square "subject" at (cx, cy), `size` wide as a share of the frame. */
function scene(bg: [number, number, number], fg: [number, number, number], cx: number, cy: number, size: number) {
  const px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inside = Math.abs(x / W - cx) < size / 2 && Math.abs(y / H - cy) < size / 2;
      const c = inside ? fg : bg;
      px.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
    }
  }
  return px;
}

const base: SceneStats = { brightness: 130, contrast: 60, saturation: 0.35, warmth: 0.05, highlights: 0, backlit: false };

test("a subject on a third needs no turn", () => {
  const a = analyzeFrame(scene([120, 130, 120], [230, 60, 60], 1 / 3, 1 / 3, 0.2), W, H);
  expect(a.aimed).toBe(true);
  expect(a.aimText).toBe("Kadr joyida — shunday ushlang");
});

test("a subject too far right and low turns the camera right and down", () => {
  const a = analyzeFrame(scene([120, 130, 120], [230, 60, 60], 0.88, 0.88, 0.16), W, H);
  expect(a.turn).toEqual({ x: 1, y: 1 });
  expect(a.aimText).toBe("Kamerani o‘ngga va pastga buring");
});

test("a subject too far left turns the camera left", () => {
  const a = analyzeFrame(scene([120, 130, 120], [230, 60, 60], 0.12, 1 / 3, 0.16), W, H);
  expect(a.turn).toEqual({ x: -1, y: 0 });
});

test("an empty scene asks for a subject", () => {
  const a = analyzeFrame(scene([120, 120, 120], [120, 120, 120], 0.5, 0.5, 0.2), W, H);
  expect(a.subject).toBeNull();
  expect(a.aimText).toBe("Asosiy obyektni kadrga oling");
});

test("a small subject asks for more zoom than a large one", () => {
  const small = analyzeFrame(scene([120, 130, 120], [230, 60, 60], 0.5, 0.5, 0.1), W, H);
  const large = analyzeFrame(scene([120, 130, 120], [230, 60, 60], 0.5, 0.5, 0.8), W, H);
  expect(small.zoomFactor).toBeGreaterThan(1);
  expect(large.zoomFactor).toBeLessThanOrEqual(1);
  expect(zoomFactorFor(0.1)).toBe(3);
  expect(zoomFactorFor(0.3)).toBe(1);
});

test("zoom stays between 1× and 5×", () => {
  expect(nextZoom(1, 2)).toBe(2);
  expect(nextZoom(3, 3)).toBe(5);
  expect(nextZoom(1, 1)).toBe(1);
  expect(nextZoom(1, 0.5)).toBe(1);
  expect(nextZoom(3, 0.5)).toBe(1.5);
});

test("filters follow the scene", () => {
  expect(pickFilter({ ...base, brightness: 40 }).filter).toBe("yorqin");
  expect(pickFilter({ ...base, warmth: -0.12 }).filter).toBe("iliq");
  expect(pickFilter({ ...base, warmth: 0.3 }).filter).toBe("sovuq");
  expect(pickFilter({ ...base, saturation: 0.04, contrast: 70 }).filter).toBe("oqqora");
  expect(pickFilter({ ...base, contrast: 20 }).filter).toBe("kontrast");
  expect(pickFilter({ ...base, saturation: 0.15 }).filter).toBe("jonli");
  expect(pickFilter(base).filter).toBe("tabiiy");
});

test("a dark scene warns about light and scores lower", () => {
  const dark = analyzeFrame(scene([20, 20, 22], [70, 40, 40], 1 / 3, 1 / 3, 0.2), W, H);
  const good = analyzeFrame(scene([120, 130, 120], [230, 60, 60], 1 / 3, 1 / 3, 0.2), W, H);
  expect(dark.lightText).toBe("Yorug‘lik kam — yorug‘roq joyga o‘ting");
  expect(dark.score).toBeLessThan(good.score);
});
