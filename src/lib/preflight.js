// Crest Check preflight: measurable checks a logo should pass before it ships.
// Input is raw RGBA pixels ({ width, height, data }), so it runs the same in the
// Forge Custom UI (canvas) and in Node tests. Nothing here is AI: every number is
// computed from the pixels, so a reviewer can trust and reproduce it.

const lum = (r, g, b) => {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export const contrast = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

// Foreground mask: opaque pixels that differ from the background.
export function mask(img) {
  const { width: w, height: h, data: d } = img;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]]);
  const transparentBg = corners.every((c) => c[3] < 16);
  const bg = corners[0];
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3];
    if (transparentBg) m[i] = a >= 128 ? 1 : 0;
    else {
      const dist = Math.abs(d[i * 4] - bg[0]) + Math.abs(d[i * 4 + 1] - bg[1]) + Math.abs(d[i * 4 + 2] - bg[2]);
      m[i] = a >= 128 && dist > 48 ? 1 : 0;
    }
  }
  return { m, w, h, transparentBg, bg };
}

function bbox({ m, w, h }) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// Resample the mask inside its bounding box onto an n x n square (box filter).
export function resample({ m, w }, box, n) {
  const side = Math.max(box.w, box.h);
  const ox = box.x0 - (side - box.w) / 2, oy = box.y0 - (side - box.h) / 2;
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    const xa = ox + (i * side) / n, xb = ox + ((i + 1) * side) / n;
    const ya = oy + (j * side) / n, yb = oy + ((j + 1) * side) / n;
    for (let y = Math.floor(ya); y < Math.ceil(yb); y++) for (let x = Math.floor(xa); x < Math.ceil(xb); x++) {
      c++;
      if (x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1) s += m[y * w + x];
    }
    out[j * n + i] = c ? s / c : 0;
  }
  return out;
}

// How much of the shape survives at favicon size: threshold at n px, scale back up,
// compare with the 64 px silhouette (intersection over union).
export function smallSizeIoU(mk, box, n) {
  const ref = resample(mk, box, 64), small = resample(mk, box, n);
  let inter = 0, uni = 0;
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    const a = ref[j * 64 + i] >= 0.5 ? 1 : 0;
    const b = small[Math.floor((j * n) / 64) * n + Math.floor((i * n) / 64)] >= 0.5 ? 1 : 0;
    inter += a & b; uni += a | b;
  }
  return uni ? inter / uni : 0;
}

function palette(img, mk) {
  const counts = new Map();
  let total = 0;
  for (let i = 0; i < mk.m.length; i++) if (mk.m[i]) {
    const k = ((img.data[i * 4] >> 4) << 8) | ((img.data[i * 4 + 1] >> 4) << 4) | (img.data[i * 4 + 2] >> 4);
    counts.set(k, (counts.get(k) || 0) + 1); total++;
  }
  const major = [...counts.entries()].filter(([, c]) => c / total >= 0.02).sort((a, b) => b[1] - a[1]);
  return major.map(([k, c]) => ({
    rgb: [((k >> 8) & 15) * 17, ((k >> 4) & 15) * 17, (k & 15) * 17],
    share: c / total,
  }));
}

export function preflight(img) {
  const mk = mask(img);
  const box = bbox(mk);
  if (!box) return { ok: false, error: "No visible mark found (image is empty or one flat colour)." };
  const pal = palette(img, mk);
  const main = pal[0]?.rgb || [0, 0, 0];
  const L = lum(...main);
  const onWhite = contrast(L, 1), onBlack = contrast(L, 0);
  const iou16 = smallSizeIoU(mk, box, 16), iou32 = smallSizeIoU(mk, box, 32);
  let sx = 0, sy = 0, n = 0;
  for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) if (mk.m[y * mk.w + x]) { sx += x; sy += y; n++; }
  const cx = (sx / n - box.x0) / box.w - 0.5, cy = (sy / n - box.y0) / box.h - 0.5;
  const checks = [
    { id: "background", label: "Transparent background", pass: mk.transparentBg,
      detail: mk.transparentBg ? "Background is transparent." : "Background is a solid colour. Ship a transparent PNG or SVG too." },
    { id: "colours", label: "Three colours or fewer", pass: pal.length <= 3,
      detail: `${pal.length} main colour${pal.length === 1 ? "" : "s"} (each at least 2% of the mark).` },
    { id: "contrast", label: "Readable on light or dark", pass: Math.max(onWhite, onBlack) >= 3,
      detail: `Main colour contrast ${onWhite.toFixed(1)}:1 on white, ${onBlack.toFixed(1)}:1 on black (3:1 needed for graphics, WCAG 1.4.11).` },
    { id: "favicon", label: "Holds its shape at 16 px", pass: iou16 >= 0.7,
      detail: `${Math.round(iou16 * 100)}% of the silhouette survives at 16 px, ${Math.round(iou32 * 100)}% at 32 px (70% needed).` },
    { id: "balance", label: "Visually balanced", pass: Math.abs(cx) <= 0.12 && Math.abs(cy) <= 0.12,
      detail: `Visual weight sits ${Math.round(Math.abs(cx) * 100)}% ${cx < 0 ? "left" : "right"} and ${Math.round(Math.abs(cy) * 100)}% ${cy < 0 ? "up" : "down"} of centre.` },
    { id: "aspect", label: "Fits a square avatar", pass: Math.max(box.w, box.h) / Math.min(box.w, box.h) <= 2.5,
      detail: `Mark is ${box.w} x ${box.h} px (ratio ${(Math.max(box.w, box.h) / Math.min(box.w, box.h)).toFixed(2)}).` },
  ];
  return {
    ok: true,
    size: { width: img.width, height: img.height },
    box, palette: pal.map((p) => ({ hex: "#" + p.rgb.map((c) => c.toString(16).padStart(2, "0")).join(""), share: Math.round(p.share * 100) })),
    checks,
    passed: checks.filter((c) => c.pass).length,
    total: checks.length,
  };
}

// The human half: the symbol check. Machines can't judge what a shape suggests,
// so a named reviewer must look at each view and sign off.
export const SYMBOL_VIEWS = [
  { id: "upright", label: "Upright, full colour" },
  { id: "silhouette", label: "Solid silhouette" },
  { id: "rot180", label: "Upside down" },
  { id: "mirror", label: "Mirrored" },
  { id: "rot90", label: "Turned 90 degrees" },
  { id: "tiny", label: "16 px, as a browser tab" },
];
export const SYMBOL_QUESTION =
  "In any view, could the mark be read as a gesture, body part, weapon, hate symbol, religious or political sign, or another company's logo?";
