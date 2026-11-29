import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("static/panel/build", { recursive: true });
for (const f of ["index.html", "panel.css", "icon.svg"]) cpSync(`static/panel/src/${f}`, `static/panel/build/${f}`);
await build({ entryPoints: ["static/panel/src/panel.js"], bundle: true, minify: true, format: "iife", outfile: "static/panel/build/panel.js", target: "es2020" });
console.log("built static/panel/build");
