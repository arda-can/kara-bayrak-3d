// Uçtan uca test altyapısı: üretim derlemesini `vite preview` ile sunar, gerçek Chrome'da sürer.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PORT = Number(process.env.E2E_PORT ?? 4173);
export const BASE = `http://127.0.0.1:${PORT}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    `${process.env.LOCALAPPDATA ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('Chrome bulunamadı. CHROME_PATH ortam değişkenini ayarla.');
  return found;
}

/** Üretim derlemesini (dist/) sunar. Önce `npm run build` çalışmış olmalı. */
export async function startServer() {
  if (!existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist/ yok. Önce `npm run build` çalıştır.');
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const t0 = Date.now();
  for (;;) {
    try {
      const r = await fetch(BASE + '/');
      if (r.ok) break;
    } catch {
      /* henüz hazır değil */
    }
    if (child.exitCode !== null) throw new Error(`Sunucu başlamadı:\n${log}`);
    if (Date.now() - t0 > 20000) throw new Error(`Sunucu zaman aşımı:\n${log}`);
    await sleep(150);
  }
  return { stop: () => child.kill() };
}

export async function launchBrowser() {
  const software = process.env.E2E_SOFTWARE === '1';
  const args = ['--window-size=1600,900', '--ignore-gpu-blocklist', '--no-first-run'];
  if (software) args.push('--enable-unsafe-swiftshader', '--use-angle=swiftshader');
  else if (process.platform === 'win32') args.push('--use-angle=d3d11');
  return puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    args,
    defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
  });
}

/** Her senaryo temiz bir sayfada çalışır; konsol hataları toplanır. */
export async function newPage(browser) {
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  // Odak taklidi: otomatik duraklatma kendiliğinden tetiklenmesin (test onu bilerek tetikler)
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  return { page, problems };
}

export const ev = (page, fn, ...args) => page.evaluate(fn, ...args);

/** Oyun saatinin (timeSec) `sec` saniye ilerlemesini bekler. */
export async function waitSim(page, sec, timeoutMs = 120000) {
  const t0 = await ev(page, () => window.game.timeSec);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await sleep(80);
    if ((await ev(page, () => window.game.timeSec)) - t0 >= sec) return;
  }
  throw new Error(`waitSim(${sec}) zaman aşımı`);
}

export const clickText = (page, selector, text) =>
  ev(
    page,
    (selector, text) => {
      const el = [...document.querySelectorAll(selector)].find((b) => b.textContent.includes(text));
      if (!el) throw new Error(`Bulunamadı: ${selector} "${text}"`);
      el.click();
    },
    selector,
    text,
  );

/**
 * Hata ayıklama açık sayfayı yükler ve temiz kayıtla ana menüye getirir.
 * light: düşük çözünürlük, gölgesiz. Oyun mantığını sınayan senaryolar ekran kartını yormasın, aynı anda koşabilsin.
 */
export async function openFresh(page, { clear = true, light = false } = {}) {
  if (clear) {
    // Kayıt, aynı kökenin hafif bir sayfasında silinir: oyun iki kez yüklenmez
    await page.goto(`${BASE}/gizlilik.html`, { waitUntil: 'load' });
    await ev(page, (light) => {
      localStorage.clear();
      if (light) localStorage.setItem('karaBayrak.settings', JSON.stringify({ quality: { resolution: 50, shadows: false } }));
    }, light);
  }
  await page.goto(`${BASE}/?debug`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'), { timeout: 30000 });
}

/** Ana menüden Yeni Oyun başlatır; istenirse öğreticiyi atlar. */
export async function startNewGame(page, { skipTutorial = true } = {}) {
  await clickText(page, '.menu-panel .btn', 'Yeni Oyun');
  await page.waitForFunction(() => window.game.mode === 'playing', { timeout: 10000 });
  if (skipTutorial) {
    await ev(page, () => {
      const b = [...document.querySelectorAll('.tutorial-skip')][0];
      if (b) b.click();
    });
  }
  // Sınama düzeni: doğal gemileri kaldır, doğmayı durdur, rüzgârı sabitle
  await ev(page, () => {
    const g = window.game;
    for (const e of g.enemies) g.removeShip(e);
    g.enemies = [];
    g.spawnTimer = 1e9;
    g.wind.dir = 0;
    g.wind.target = 0;
    g.wind.timer = 1e9;
  });
}
