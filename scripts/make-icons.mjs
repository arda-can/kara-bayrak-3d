// SVG simgeden PWA/Play PNG'leri üretir: node scripts/make-icons.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launchBrowser, ROOT } from '../e2e/harness.mjs';
const svg = readFileSync(path.join(ROOT, 'public/icons/icon.svg'), 'utf8');
const browser = await launchBrowser();
const page = await browser.newPage();
for (const [size, name, pad] of [[192, 'icon-192.png', 0], [512, 'icon-512.png', 0], [512, 'maskable-512.png', 0.1], [180, 'apple-touch-icon.png', 0]]) {
  await page.setViewport({ width: size, height: size });
  const inner = Math.round(size * (1 - pad * 2));
  await page.setContent(`<html><body style="margin:0;background:#0b2233;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</body></html>`);
  await page.screenshot({ path: path.join(ROOT, 'public/icons', name) });
}
await browser.close();
console.log('simgeler üretildi');
