// Görsel denetim: seçili limanlarda ekran görüntüsü + büyük harita.
// Kullanım: npm run build && node e2e/shots.mjs [lizbon,venedik,...]   → e2e/out/shot-*.png
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { BASE, ROOT, launchBrowser, sleep, startServer } from './harness.mjs';

const OUT = path.join(ROOT, 'e2e', 'out');
mkdirSync(OUT, { recursive: true });
const ids = (process.argv[2] ?? 'cezayir,venedik,istanbul,malta').split(',');
const mobile = process.argv.includes('--mobile');

const server = await startServer();
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (mobile) await page.setViewport({ width: 915, height: 412, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, isLandscape: true });
  else await page.setViewport({ width: 1600, height: 900 });
  await page.goto(`${BASE}/?debug&seed=3&autostart`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.game?.mode === 'playing', { timeout: 20000 });
  await page.evaluate(() => window.game.endTutorial?.());
  for (const id of ids) {
    const info = await page.evaluate((id) => {
      const g = window.game;
      const p = g.portSpawn(id);
      g.player.kin.x = p.x;
      g.player.kin.z = p.z;
      g.player.kin.heading = p.heading + Math.PI; // kasabaya bak
      g.player.kin.speed = 0;
      g.port.portLock = id;
      if (g.portMenu.isOpen) g.portMenu.close();
      g.player.savePrev();
      g.cam.snapTo(p.x, p.z, g.player.kin.heading);
      g.land.update(p.x, p.z, true);
      g.towns.update(p.x, p.z, true);
      const info = g.renderer.info.render;
      return { tris: info.triangles, calls: info.calls, chunks: g.land.loaded, landTris: g.land.triangles, towns: g.towns.count };
    }, id);
    await sleep(900);
    const r = await page.evaluate(() => ({ tris: window.game.renderer.info.render.triangles, calls: window.game.renderer.info.render.calls }));
    console.log(id, JSON.stringify({ ...info, ...r }));
    await page.screenshot({ path: path.join(OUT, `shot-${id}${mobile ? '-m' : ''}.png`) });
  }
  await page.evaluate(() => {
    const g = window.game;
    g.ps.discovered = g.islands.map((i) => i.id);
    g.mode = 'map';
    g.bigMap.show(g.mapData(true));
  });
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, `shot-map${mobile ? '-m' : ''}.png`) });
  console.log(errors.length ? `HATALAR: ${errors.slice(0, 5).join(' | ')}` : 'konsol temiz');
} finally {
  await browser.close();
  server.stop();
}
