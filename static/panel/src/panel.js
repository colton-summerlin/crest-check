import { invoke, requestJira, view } from "@forge/bridge";
import { preflight, SYMBOL_VIEWS, SYMBOL_QUESTION } from "../../../src/lib/preflight.js";

const app = document.getElementById("app");
const IMG = /\.(png|jpe?g|svg|webp|gif)$/i;
let ctx, stored, files = [], current = null, note = "";

const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function loadImage(att) {
  const res = await requestJira(`/rest/api/3/attachment/content/${att.id}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const img = new Image();
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
  return img;
}

function pixels(img, max = 512) {
  const s = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * s));
  c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * s));
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}

function drawView(canvas, img, id) {
  const n = id === "tiny" ? 16 : 160;
  canvas.width = n; canvas.height = n;
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = id !== "tiny";
  g.save(); g.translate(n / 2, n / 2);
  if (id === "rot180") g.rotate(Math.PI);
  if (id === "rot90") g.rotate(Math.PI / 2);
  if (id === "mirror") g.scale(-1, 1);
  const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, s = (n * 0.86) / Math.max(w, hh);
  g.drawImage(img, (-w * s) / 2, (-hh * s) / 2, w * s, hh * s);
  g.restore();
  if (id === "silhouette") { g.globalCompositeOperation = "source-in"; g.fillStyle = "#172b4d"; g.fillRect(0, 0, n, n); }
  if (id === "tiny") canvas.style.imageRendering = "pixelated";
}

function render() {
  if (!files.length) { app.innerHTML = `<p class="muted">Attach a logo (PNG, JPG, SVG or WebP) to this issue, then reopen Crest Check.</p>`; return; }
  const f = current && stored?.files?.[current.id];
  let html = `<div class="row"><select id="pick">${files.map((a) => `<option value="${a.id}" ${current?.id === a.id ? "selected" : ""}>${h(a.filename)}</option>`).join("")}</select>
    <button class="primary" id="run">Run preflight</button></div>`;
  if (f) {
    const r = f.result;
    html += `<h3>${r.passed} of ${r.total} measured checks passed</h3><ul class="checks">${r.checks.map((c) => `<li class="${c.pass ? "pass" : "fail"}"><b>${h(c.label)}</b><br><span class="muted">${h(c.detail)}</span></li>`).join("")}</ul>
      <p>Palette: ${r.palette.map((p) => `<span class="swatch" style="background:${p.hex}"></span>${p.hex} (${p.share}%)`).join("  ")}</p>
      <h3>Symbol check (human sign-off)</h3><p>${h(SYMBOL_QUESTION)}</p>
      <div class="views">${SYMBOL_VIEWS.map((v) => `<figure><canvas data-view="${v.id}"></canvas><figcaption><label><input type="checkbox" class="seen" value="${v.id}" ${f.signoff ? "checked disabled" : ""}> ${h(v.label)}</label></figcaption></figure>`).join("")}</div>`;
    html += f.signoff
      ? `<p class="${f.signoff.concern ? "warn" : "signed"}">Signed off ${new Date(f.signoff.at).toLocaleString()}${f.signoff.concern ? `, concern: ${h(f.signoff.concern)}` : ": no unintended symbol seen."}</p>${note ? `<p class="warn small">${h(note)}</p>` : ""}`
      : `<p><input id="concern" placeholder="Concern (leave empty if none)" style="width:100%;padding:6px"></p><button id="sign" disabled>Sign off symbol check</button> <span class="muted">Tick every view first.</span>`;
  }
  app.innerHTML = html;
  document.getElementById("pick").onchange = (e) => { current = files.find((a) => a.id === e.target.value); render(); };
  document.getElementById("run").onclick = run;
  if (f) {
    loadImage(current).then((img) => document.querySelectorAll("canvas[data-view]").forEach((c) => drawView(c, img, c.dataset.view)));
    const boxes = [...document.querySelectorAll(".seen")], sign = document.getElementById("sign");
    if (sign) {
      boxes.forEach((b) => (b.onchange = () => (sign.disabled = !boxes.every((x) => x.checked))));
      sign.onclick = async () => {
        sign.disabled = true;
        const r = await invoke("signOff", { attachmentId: current.id, views: boxes.map((b) => b.value), concern: document.getElementById("concern").value.trim() });
        stored = r;
        note = r && r.commentPosted === false
          ? "Signed off and saved, but the summary comment could not be posted to this issue."
          : "";
        render();
      };
    }
  }
}

async function run() {
  app.querySelector("#run").textContent = "Measuring...";
  const img = await loadImage(current);
  const result = preflight(pixels(img));
  if (!result.ok) { app.insertAdjacentHTML("beforeend", `<p class="warn">${h(result.error)}</p>`); return; }
  stored = await invoke("savePreflight", { attachmentId: current.id, name: current.filename, result });
  note = "";
  render();
}

(async () => {
  ctx = await view.getContext();
  const key = ctx.extension.issue.key;
  const res = await requestJira(`/rest/api/3/issue/${key}?fields=attachment`);
  files = ((await res.json()).fields.attachment || []).filter((a) => IMG.test(a.filename) || /^image\//.test(a.mimeType));
  current = files[0] || null;
  try { stored = await invoke("load"); } catch (e) { stored = null; }
  render();
})().catch((e) => {
  app.innerHTML = `<p class="warn">Crest Check could not load: ${h(e && e.message ? e.message : e)}</p>`;
});
