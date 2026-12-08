// Renders public/icon.svg to the PNG icons the PWA manifest needs.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const pub = join(import.meta.dirname, "..", "public");
const svg = readFileSync(join(pub, "icon.svg"), "utf8");

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function render(size, file, { maskable = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  // Maskable icons need a full-bleed background with the art in the safe zone.
  const inner = maskable
    ? `<div style="width:${size}px;height:${size}px;background:#1E3A8A;display:grid;place-items:center">
         <div style="width:${size * 0.8}px;height:${size * 0.8}px">${svg}</div></div>`
    : `<div style="width:${size}px;height:${size}px">${svg}</div>`;
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:100%;height:100%;display:block}</style>${inner}`);
  writeFileSync(join(pub, file), await page.screenshot({ omitBackground: !maskable }));
}
await render(192, "icon-192.png");
await render(512, "icon-512.png");
await render(512, "icon-maskable-512.png", { maskable: true });
await render(180, "apple-touch-icon.png", { maskable: true });
await browser.close();
console.log("icons written");
