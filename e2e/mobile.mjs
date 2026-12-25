// Mobil uçtan uca test: Android telefon öykünmesi (yatay), gerçek dokunma olaylarıyla oynanış.
// Kullanım: npm run build && node e2e/mobile.mjs   (ekran görüntüleri e2e/out/mobile-*.png)
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { BASE, ROOT, launchBrowser, sleep, startServer } from './harness.mjs';

const OUT = path.join(ROOT, 'e2e', 'out');
mkdirSync(OUT, { recursive: true });

const PHONE = { width: 915, height: 412, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, isLandscape: true };
const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

let failed = 0;
const check = (ok, name, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) failed++;
};

const server = await startServer();
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setUserAgent(UA);
  await page.setViewport(PHONE);
  await page.goto(`${BASE}/?debug&seed=7`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game, { timeout: 15000 });

  const center = async (sel) => {
    const r = await page.$eval(sel, (e) => {
      const b = e.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height };
    });
    return r;
  };
  const tapSel = async (sel) => {
    const c = await center(sel);
    await page.touchscreen.tap(c.x, c.y);
  };

  check(await page.evaluate(() => document.body.classList.contains('is-touch')), 'dokunmatik algılandı');
  check(await page.evaluate(() => window.game.settings.quality.shadows === false), 'mobilde gölge varsayılan kapalı');
  const pr = await page.evaluate(() => window.game.renderer.getPixelRatio());
  check(pr * pr * PHONE_W() <= 1.05e6, 'piksel bütçesi ≤ ~1 MP', `oran ${pr.toFixed(2)}`);
  function PHONE_W() {
    return 915 * 412;
  }

  // Yeni oyun: dokunarak
  const newBtn = await page.$$eval('.menu-panel .btn', (bs) => bs.findIndex((b) => b.textContent === 'Yeni Oyun'));
  const btns = await page.$$('.menu-panel .btn');
  const nb = await btns[newBtn].boundingBox();
  await page.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2);
  await page.waitForFunction(() => window.game.mode === 'playing', { timeout: 5000 });
  await sleep(400);
  check(await page.evaluate(() => !document.querySelector('.touch').hidden), 'dokunmatik kontroller görünür');
  await page.screenshot({ path: path.join(OUT, 'mobile-play.png') });

  // Yelken +
  const sail0 = await page.evaluate(() => window.game.player.kin.sail);
  await tapSel('.touch-sail .touch-btn:last-child');
  await sleep(150);
  await tapSel('.touch-sail .touch-btn:last-child');
  await sleep(150);
  const sail1 = await page.evaluate(() => window.game.player.kin.sail);
  check(sail1 > sail0, 'Yelken + yelkeni açar', `${sail0} → ${sail1}`);

  // Dümen: kaydırıcıyı sola sürükle ve tut
  const h0 = await page.evaluate(() => window.game.player.kin.heading);
  const st = await center('.touch-steer');
  const cdp = await page.createCDPSession();
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await touch('touchStart', [{ x: st.x, y: st.y, id: 1 }]);
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', [{ x: st.x - i * 12, y: st.y, id: 1 }]);
    await sleep(16);
  }
  const axis = await page.evaluate(() => window.game.input.steerAxis);
  check(axis > 0.8, 'dümen sola sürüklenince eksen +', `eksen ${axis?.toFixed(2)}`);
  // Dümen tutulurken aynı anda sağ bordayı ateşle (çoklu dokunma)
  const fireR = await center('.touch-btn.fire:nth-of-type(3)');
  const shots0 = await page.evaluate(() => window.game.shotsFired);
  await touch('touchMove', [
    { x: st.x - 72, y: st.y, id: 1 },
    { x: fireR.x, y: fireR.y, id: 2 },
  ]);
  await touch('touchStart', [
    { x: st.x - 72, y: st.y, id: 1 },
    { x: fireR.x, y: fireR.y, id: 2 },
  ]);
  await sleep(300);
  await touch('touchEnd', [{ x: st.x - 72, y: st.y, id: 1 }]);
  await sleep(1500);
  await touch('touchEnd', []);
  const h1 = await page.evaluate(() => window.game.player.kin.heading);
  const shots1 = await page.evaluate(() => window.game.shotsFired);
  check(Math.abs(h1 - h0) > 0.05, 'dümenle gemi döner', `Δ ${(h1 - h0).toFixed(2)} rad`);
  check(shots1 > shots0, 'dümen tutulurken borda ateşi (çoklu dokunma)', `${shots0} → ${shots1}`);
  check(await page.evaluate(() => window.game.input.steerAxis === 0), 'bırakınca dümen ortalanır');
  await page.screenshot({ path: path.join(OUT, 'mobile-fire.png') });

  // Harita aç / dokunarak kapat
  await tapSel('.touch-top .touch-btn:last-child');
  await sleep(200);
  check(await page.evaluate(() => window.game.mode === 'map'), 'Harita düğmesi haritayı açar');
  await page.screenshot({ path: path.join(OUT, 'mobile-map.png') });
  await page.touchscreen.tap(20, 20);
  await sleep(200);
  check(await page.evaluate(() => window.game.mode === 'playing'), 'haritaya dokununca kapanır');

  // Duraklat
  await tapSel('.touch-top .touch-btn:first-child');
  await sleep(200);
  check(await page.evaluate(() => window.game.mode === 'paused'), 'Ⅱ düğmesi duraklatır');
  check(await page.evaluate(() => document.querySelector('.touch').hidden), 'menüde dokunmatik kontroller gizli');
  await page.screenshot({ path: path.join(OUT, 'mobile-pause.png') });
  await page.evaluate(() => window.game.resume());

  // Liman menüsü telefonda sığıyor mu
  await page.evaluate(() => window.game.port.open(window.game.islands.find((i) => i.services.market)));
  await sleep(300);
  const fits = await page.$eval('.port-panel', (p) => {
    const r = p.getBoundingClientRect();
    return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1;
  });
  check(fits, 'liman menüsü ekrana sığar');
  // Sekmeler ve "Denize Açıl" dar ekranda da görünür ve panelin içinde kalır
  const chrome = await page.evaluate(() => {
    const p = document.querySelector('.port-panel').getBoundingClientRect();
    const tabs = [...document.querySelectorAll('.port-panel .tab')].map((t) => t.getBoundingClientRect());
    const foot = document.querySelector('.port-foot .btn').getBoundingClientRect();
    return { tabH: Math.min(...tabs.map((r) => r.height)), lastTab: Math.max(...tabs.map((r) => r.right)) <= p.right, foot: foot.bottom <= p.bottom && foot.height > 20 };
  });
  check(chrome.tabH >= 24 && chrome.lastTab && chrome.foot, 'liman sekmeleri ve Denize Açıl düğmesi tam görünür', JSON.stringify(chrome));
  await page.screenshot({ path: path.join(OUT, 'mobile-port.png') });
  await page.evaluate(() => window.game.portMenu.close());

  // Dikey: yan çevir uyarısı ve duraklama
  await page.setViewport({ ...PHONE, width: 412, height: 915, isLandscape: false });
  await sleep(400);
  check(await page.$eval('.rotate-hint', (e) => getComputedStyle(e).display !== 'none'), 'dikeyde "yan çevir" uyarısı');
  check(await page.evaluate(() => window.game.mode !== 'playing'), 'dikeyde oyun durur');
  await page.screenshot({ path: path.join(OUT, 'mobile-portrait.png') });

  check(errors.length === 0, 'konsolda hata yok', errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  server.stop();
}
console.log(failed ? `\n${failed} kontrol BAŞARISIZ` : '\nTüm mobil kontroller geçti');
process.exit(failed ? 1 : 0);
