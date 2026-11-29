import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight } from "../src/lib/preflight.js";

function canvas(w, h, paint) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = paint(x, y); const i = (y * w + x) * 4;
    if (c) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; }
  }
  return { width: w, height: h, data };
}

test("a bold centred circle passes every measurable check", () => {
  const r = preflight(canvas(256, 256, (x, y) => ((x - 128) ** 2 + (y - 128) ** 2 < 90 ** 2 ? [16, 60, 120] : null)));
  assert.equal(r.passed, r.total, JSON.stringify(r.checks, null, 1));
});

test("hairline detail fails the 16 px check", () => {
  const r = preflight(canvas(256, 256, (x, y) => (x % 16 === 0 && y > 20 && y < 236 && x > 20 && x < 236 ? [0, 0, 0] : null)));
  assert.equal(r.checks.find((c) => c.id === "favicon").pass, false);
});

test("pale yellow mark fails contrast on white and passes on black only", () => {
  const r = preflight(canvas(128, 128, (x, y) => (x > 30 && x < 98 && y > 30 && y < 98 ? [255, 250, 200] : null)));
  assert.equal(r.checks.find((c) => c.id === "contrast").pass, true);
  assert.match(r.checks.find((c) => c.id === "contrast").detail, /1\.\d:1 on white/);
});

test("off-centre weight fails balance", () => {
  const r = preflight(canvas(200, 200, (x, y) => ((x > 10 && x < 60 && y > 10 && y < 190) || (y > 170 && y < 190 && x > 10 && x < 190) ? [0, 0, 0] : null)));
  assert.equal(r.checks.find((c) => c.id === "balance").pass, false);
});

test("empty image reports an error instead of guessing", () => {
  assert.equal(preflight(canvas(32, 32, () => null)).ok, false);
});
