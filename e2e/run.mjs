// `npm run e2e`: üretim derlemesinde kritik senaryolar. Çıkış kodu 0 = hepsi geçti.
import { BASE, clickText, ev, launchBrowser, newPage, openFresh as openFull, sleep, startNewGame, startServer, waitSim } from './harness.mjs';

/** Mantık senaryoları hafif çizimle koşar; tam kaliteyi 'yeni oyun' ve 'kalite ayarları' senaryoları sınar (openFull). */
const openFresh = (page, o) => openFull(page, { light: true, ...o });

const arg = process.argv[2]; // örn: `npm run e2e -- tab`
// Sıra numaraları: `npm run e2e -- #0,3,7` (paralel koşucu yükü süreye göre dağıtmak için kullanır)
const picks = arg?.startsWith('#') ? new Set(arg.slice(1).split(',').map(Number)) : null;
const only = picks ? undefined : arg;
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

const scenarios = [];
const scenario = (name, fn) => scenarios.push({ name, fn });

// ------------------------------------------------------------------ senaryolar

scenario('üretim kapısı: hata ayıklama kapalı', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.waitForSelector('.menu-panel .btn', { timeout: 30000 });
  // Not: <div id="game"> elemanı tarayıcıda window.game olarak çözülür; oyun nesnesi olup olmadığına bakıyoruz.
  check('oyun nesnesi (window.game) üretimde açık değil', await ev(page, () => typeof window.game?.step !== 'function'));
  await page.keyboard.press('F1');
  await sleep(200);
  check('F1 paneli üretimde yok', await ev(page, () => document.querySelector('.debug') === null));
  check('ana menü: Yeni Oyun var, kayıt yokken Devam Et kapalı', await ev(page, () => {
    const b = [...document.querySelectorAll('.menu-panel .btn')];
    return b.some((x) => x.textContent === 'Yeni Oyun') && b.find((x) => x.textContent === 'Devam Et').disabled;
  }));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('yeni oyun ve temel kontroller', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFull(page);
  await startNewGame(page, { skipTutorial: false });
  check('oyun başladı, başlangıç altını 100', await ev(page, () => window.game.mode === 'playing' && window.game.ps.gold === 100));
  check('öğretici 1. adımda ("Yelkeni aç")', await ev(page, () => document.querySelector('.tutorial-title')?.textContent === 'Yelkeni aç'));
  // Rüzgâr arkadan essin (doğma yönü artık kıyıya göre değişiyor)
  await ev(page, () => {
    const w = window.game.wind;
    w.dir = w.target = window.game.player.kin.heading;
    w.timer = 999;
  });
  // Basışlar kare başına bir kez okunur: ilk basışın işlendiğini bekleyip ikincisini gönder
  await page.keyboard.press('KeyW');
  await page.waitForFunction(() => window.game.player.kin.sail >= 1, { timeout: 5000 });
  await page.keyboard.press('KeyW');
  await page.waitForFunction(() => window.game.player.kin.sail >= 2, { timeout: 5000 });
  await waitSim(page, 5);
  const s = await ev(page, () => ({ ...window.game.player.kin, max: window.game.player.handling.maxSpeed }));
  check('W W: tam yelken, hız azami hıza yaklaşır', s.sail === 2 && s.speed > s.max * 0.9, `hız ${s.speed.toFixed(1)}/${s.max.toFixed(1)}`);
  const h0 = await ev(page, () => window.game.player.kin.heading);
  await page.keyboard.down('KeyA');
  await waitSim(page, 1);
  await page.keyboard.up('KeyA');
  const h1 = await ev(page, () => window.game.player.kin.heading);
  const turned = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); // ±π sarmasına dayanıklı
  check('A iskeleye çevirir', turned > 0.3, `${h0.toFixed(2)} → ${h1.toFixed(2)}`);
  await waitSim(page, 0.5);
  const cam = await ev(page, () => ({ yaw: window.game.cam.yaw, ship: window.game.player.kin.heading }));
  check('kamera geminin yönünü izler', Math.abs(Math.atan2(Math.sin(cam.yaw - cam.ship), Math.cos(cam.yaw - cam.ship))) < 0.6);
  check('öğretici ilerledi', await ev(page, () => document.querySelector('.tutorial-title')?.textContent !== 'Yelkeni aç'));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('öğretici: atla ve kalıcılık', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page, { skipTutorial: false });
  check('panel görünür', await ev(page, () => !document.querySelector('.tutorial').hidden));
  await clickText(page, '.tutorial-skip', 'atla');
  check('atlayınca gizlenir', await ev(page, () => document.querySelector('.tutorial').hidden));
  check('tamamlandı bilgisi saklandı', await ev(page, () => localStorage.getItem('karaBayrak.tutorial') === 'done'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  await clickText(page, '.menu-panel .btn', 'Yeni Oyun');
  await sleep(150);
  // Kayıt var → onay ekranı
  await clickText(page, '.menu-panel .btn', 'Evet');
  await page.waitForFunction(() => window.game.mode === 'playing');
  await sleep(300);
  check('ikinci yeni oyunda öğretici çıkmaz', await ev(page, () => document.querySelector('.tutorial').hidden));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('liman: al, sat, geliştir, onar', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => {
    const g = window.game;
    const isl = g.islands.find((i) => i.id === 'cezayir');
    g.ps.gold = 5000;
    g.ps.hp = 40;
    g.player.hp = 40;
    g.portLock = null;
    g.player.teleport(isl.x + 18, isl.z + isl.radius + 40, 0);
  });
  await page.waitForFunction(() => window.game.mode === 'port', { timeout: 10000 });
  check('limana yavaş yanaşınca menü kendiliğinden açılır', true);
  const t1 = await ev(page, () => window.game.timeSec);
  await sleep(500);
  check('menü açıkken zaman akmaz', (await ev(page, () => window.game.timeSec)) === t1);
  const tabs = await ev(page, () => [...document.querySelectorAll('.tab')].map((t) => t.textContent).join(','));
  check('sekmeler: Pazar, Görevler, Tersane, Gemiler, Meyhane, Onarım, Atölye, Hazine', tabs === 'Pazar,Görevler,Tersane,Gemiler,Meyhane,Onarım,Atölye,Hazine', tabs);
  check('oyuncu metninde "Faz"/"ilerideki sürüm" yok', await ev(page, () => !/Faz \d|ilerideki sürüm/.test(document.querySelector('.port-panel').textContent)));

  await clickText(page, '.port-body .btn', 'Al 5');
  const bought = await ev(page, () => ({ units: Object.values(window.game.ps.cargo).reduce((a, b) => a + b, 0), gold: window.game.ps.gold }));
  check('satın alma ambarı doldurur, altını düşürür', bought.units === 5 && bought.gold < 5000, JSON.stringify(bought));
  await clickText(page, '.port-body .btn', 'Hepsini Sat');
  const sold = await ev(page, () => ({ units: Object.values(window.game.ps.cargo).reduce((a, b) => a + b, 0), gold: window.game.ps.gold }));
  check('satış ambarı boşaltır; aynı adada al-sat kâr bırakmaz', sold.units === 0 && sold.gold > bought.gold && sold.gold < 5000, JSON.stringify(sold));

  await clickText(page, '.tab', 'Tersane');
  const g0 = await ev(page, () => window.game.ps.gold);
  await ev(page, () => document.querySelector('.port-body .btn:not(:disabled)').click());
  const up = await ev(page, () => ({ levels: Object.values(window.game.ps.upgrades).reduce((a, b) => a + b, 0), gold: window.game.ps.gold }));
  check('geliştirme seviye ekler ve ücret keser', up.levels === 1 && up.gold < g0, JSON.stringify(up));

  await clickText(page, '.tab', 'Onarım');
  const before = await ev(page, () => window.game.ps.hp);
  await ev(page, () => document.querySelector('.repair .btn').click());
  const after = await ev(page, () => ({ hp: window.game.ps.hp, max: window.game.player.maxHp }));
  check('onarım canı doldurur', after.hp > before && after.hp === after.max, `${before} → ${after.hp}/${after.max}`);

  // Meyhane: ölen tayfanın yerine adam al
  await ev(page, () => { const g = window.game; g.ps.crew = 3; g.ps.gold = Math.max(g.ps.gold, 500); });
  await clickText(page, '.tab', 'Meyhane');
  await ev(page, () => [...document.querySelectorAll('.port-body .btn')].find((b) => b.textContent.startsWith('Kadroyu')).click());
  const crew = await ev(page, () => ({ crew: window.game.ps.crew, pl: window.game.player.crew, max: window.game.player.maxCrew }));
  check('meyhanede kadro doldurulur', crew.crew === crew.max && crew.pl === crew.max, JSON.stringify(crew));

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'playing');
  check('ESC limandan çıkarır', true);
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('gemi satın alma: şalupadan Büyük Kalyon\'a', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  const goPort = async (id) => {
    await ev(page, (id) => {
      const g = window.game;
      const isl = g.islands.find((i) => i.id === id);
      g.ps.gold = 400000;
      g.portLock = null;
      g.player.teleport(isl.x + 18, isl.z + isl.radius + 40, 0);
    }, id);
    await page.waitForFunction(() => window.game.mode === 'port', { timeout: 10000 });
  };
  // 1) Kızıl Liman: gerçek geliştirmelerle Brigantin al, geliştirmeler sıfırlanmalı
  await goPort('cezayir');
  await ev(page, () => { const g = window.game; g.ps.upgrades.hull = 3; g.ps.upgrades.sails = 2; });
  await clickText(page, '.tab', 'Gemiler');
  await ev(page, () => [...document.querySelectorAll('.port-body tbody tr')].find((r) => r.firstChild.textContent.startsWith('Brigantin ·')).querySelector('button').click());
  const br = await ev(page, () => ({ ship: window.game.ps.shipId, up: Object.values(window.game.ps.upgrades).reduce((a, b) => a + b, 0), hp: window.game.player.hp, max: window.game.player.maxHp }));
  check('Brigantin alındı, gerçek geliştirmeler sıfırlandı, tam can', br.ship === 'brigantine' && br.up === 0 && br.hp === br.max, JSON.stringify(br));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'playing');
  // 2) Fırtına Burnu: kalan gemiler
  await goPort('istanbul');
  const tabs = await ev(page, () => [...document.querySelectorAll('.tab')].map((t) => t.textContent).join(','));
  check('Fırtına Burnu: Gemiler sekmesi var', tabs.includes('Gemiler'), tabs);
  await clickText(page, '.tab', 'Gemiler');
  let prevLen = await ev(page, () => window.game.player.length);
  // Gerçek sıfırlama sınaması: önce geliştirme al, sonra gemi değiştir
  const names = ['Fırkateyn', 'Kalyon', 'Baştarda', 'Büyük Kalyon'];
  for (const name of names) {
    if (name === 'Baştarda') {
      // Kalyon'da ambar geliştirmesi 4 ve 150 yükle Baştarda (taban 110) alınamaz
      await ev(page, () => { const g = window.game; g.ps.upgrades.cargo = 4; g.ps.cargo.wine = 150; });
      await clickText(page, '.tab', 'Gemiler');
      const blocked = await ev(page, () => {
        const row = [...document.querySelectorAll('.port-body tbody tr')].find((r) => r.firstChild.textContent.startsWith('Baştarda ·'));
        return { btn: !!row.querySelector('button'), text: row.textContent };
      });
      check('yük sığmıyorsa Baştarda alınamaz (düğme yok, neden yazılı)', !blocked.btn && blocked.text.includes('Ambar sığmıyor'), blocked.text.slice(-60));
      const cur = await ev(page, () => [...document.querySelectorAll('.port-body tbody tr')].find((r) => r.firstChild.textContent.includes('şu an')).textContent);
      check('"şu an" satırı geliştirmeli ambarı gösterir (320)', cur.includes('320'), cur);
      await ev(page, () => { window.game.ps.cargo.wine = 60; });
      await clickText(page, '.tab', 'Gemiler');
    }
    await ev(page, () => { const g = window.game; g.ps.upgrades.hull = g.ps.upgrades.hull || 1; });
    await ev(page, (name) => {
      const row = [...document.querySelectorAll('.port-body tbody tr')].find((r) => r.firstChild.textContent.startsWith(name + ' ·'));
      row.querySelector('button').click();
    }, name);
    const s = await ev(page, () => ({ ship: window.game.ps.shipId, len: window.game.player.length, cannons: window.game.player.cannonsPerSide, hp: window.game.player.hp, max: window.game.player.maxHp }));
    check(`${name} alındı, gemi büyüdü`, s.len > prevLen && s.hp === s.max, JSON.stringify(s));
    prevLen = s.len;
    if (name === 'Fırkateyn') {
      const up = await ev(page, () => Object.values(window.game.ps.upgrades).reduce((a, b) => a + b, 0));
      check('gemi değişince gerçek geliştirmeler sıfırlandı', up === 0, `toplam seviye ${up}`);
    }
    await clickText(page, '.tab', 'Gemiler');
  }
  const f = await ev(page, () => ({ ship: window.game.ps.shipId, cannons: window.game.player.cannonsPerSide, upgrades: Object.values(window.game.ps.upgrades).reduce((a, b) => a + b, 0) }));
  check('en büyük gemi: Büyük Kalyon, 30 top/borda, geliştirmeler sıfır', f.ship === 'flagship' && f.cannons === 30 && f.upgrades === 0, JSON.stringify(f));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'playing');
  await ev(page, () => { window.game.player.kin.sail = 2; });
  await sleep(1500);
  await page.screenshot({ path: 'e2e/out/flagship.png' });
  await ev(page, () => { window.game.player.reload.port = 0; });
  await page.keyboard.down('KeyQ');
  await sleep(250);
  await page.keyboard.up('KeyQ');
  await sleep(300);
  check('Amiral Gemisi borda ateşi: 30 gülle', await ev(page, () => window.game.balls.length >= 30), String(await ev(page, () => window.game.balls.length)));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('ölüm: ceza ve yeniden doğma', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => {
    const g = window.game;
    g.ps.gold = 1000;
    g.ps.cargo.wine = 5;
    g.ps.lastPort = 'cezayir';
    g.player.teleport(900, 900, 1);
    g.player.hp = 0;
    g.die();
  });
  check('batarken mod "dead"', (await ev(page, () => window.game.mode)) === 'dead');
  const saved = await ev(page, () => JSON.parse(localStorage.getItem('karaBayrak.akdeniz.save')));
  check('ceza kayda hemen işlenir (sayfa yenileyerek kaçılamaz)', saved.player.gold === 700 && saved.player.cargo.wine === 0, `altın ${saved.player.gold}`);
  await page.waitForFunction(() => window.game.mode === 'playing', { timeout: 40000 });
  const re = await ev(page, () => {
    const g = window.game;
    const isl = g.islands.find((i) => i.id === 'cezayir');
    return { gold: g.ps.gold, wine: g.ps.cargo.wine, hp: g.player.hp, max: g.player.maxHp, d: Math.hypot(g.player.kin.x - isl.x, g.player.kin.z - isl.z), r: isl.radius, deaths: g.ps.stats.deaths };
  });
  check('altının %30u gitti, yük sıfır', re.gold === 700 && re.wine === 0, `altın ${re.gold}`);
  check('yarı canla yeniden doğdu', re.hp === Math.ceil(re.max / 2), `${re.hp}/${re.max}`);
  check('son limanda doğdu', re.d < re.r + 120, `uzaklık ${re.d.toFixed(0)}`);
  check('ölüm sayacı arttı', re.deaths === 1);
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('kayıt ve yükleme', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => {
    const g = window.game;
    g.ps.gold = 4321;
    g.ps.upgrades.sails = 2;
    g.ps.cargo.silk = 3;
    g.player.teleport(2000, 1800, 1.2); // Sicilya'nın güneyi, açık deniz
    g.save();
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  check('kayıt varken Devam Et açık', await ev(page, () => ![...document.querySelectorAll('.menu-panel .btn')].find((b) => b.textContent === 'Devam Et').disabled));
  await clickText(page, '.menu-panel .btn', 'Devam Et');
  await page.waitForFunction(() => window.game.mode === 'playing');
  const ld = await ev(page, () => {
    const g = window.game;
    return { gold: g.ps.gold, sails: g.ps.upgrades.sails, silk: g.ps.cargo.silk, x: Math.round(g.player.kin.x), z: Math.round(g.player.kin.z), speed: g.player.maxSpeed ?? g.player.handling.maxSpeed };
  });
  check('altın, geliştirme, yük ve konum geri yüklendi', ld.gold === 4321 && ld.sails === 2 && ld.silk === 3 && ld.x === 2000 && ld.z === 1800, JSON.stringify(ld));
  check('geliştirme gemiye yansıdı (hız > taban)', ld.speed > 42, `hız ${ld.speed.toFixed(1)}`);
  // Bozuk kayıt oyunu çökertmez. Önce menüye dön (yenilerken oyun kendini kaydeder), sonra kaydı boz.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  await ev(page, () => localStorage.setItem('karaBayrak.akdeniz.save', '{bozuk'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  check('bozuk kayıtta Devam Et kapalı, oyun açılır', await ev(page, () => [...document.querySelectorAll('.menu-panel .btn')].find((b) => b.textContent === 'Devam Et').disabled));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('sekme değişince duraklama (devamı oyuncu başlatır)', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await page.keyboard.press('KeyW');
  await sleep(100);
  await page.keyboard.press('KeyW');
  await waitSim(page, 1);

  const setHidden = (hidden) =>
    ev(page, (hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);

  await setHidden(true);
  await sleep(150);
  check('sekme gizlenince oyun duraklar', (await ev(page, () => window.game.mode)) === 'paused');
  check('duraklama menüsü ve nedeni görünür', await ev(page, () => !document.querySelector('.menu').hidden && document.querySelector('.menu-panel').textContent.includes('arka plana')));
  await setHidden(false);
  await sleep(150);
  check('sekmeye dönünce KENDİLİĞİNDEN devam etmez', (await ev(page, () => window.game.mode)) === 'paused');
  const t0 = await ev(page, () => window.game.timeSec);
  await sleep(600);
  check('duraklamada zaman akmaz', (await ev(page, () => window.game.timeSec)) === t0);
  await clickText(page, '.menu-panel .btn', 'Devam');
  await page.waitForFunction(() => window.game.mode === 'playing');
  await waitSim(page, 0.5);
  check('Devam\'a basınca oyun akar', (await ev(page, () => window.game.timeSec)) > t0);

  // Pencere odağı kaybı da aynı davranır
  await ev(page, () => window.dispatchEvent(new Event('blur')));
  await sleep(150);
  check('odak kaybında duraklar', (await ev(page, () => window.game.mode)) === 'paused');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'playing');
  check('ESC ile devam edilir', true);

  // Liman menüsündeyken (zaten durmuş) duraklama modunu bozmaz
  await ev(page, () => {
    const g = window.game;
    const isl = g.islands.find((i) => i.id === 'cezayir');
    g.portLock = null;
    g.player.teleport(isl.x + 18, isl.z + isl.radius + 40, 0);
  });
  await page.waitForFunction(() => window.game.mode === 'port');
  await ev(page, () => window.dispatchEvent(new Event('blur')));
  await sleep(150);
  check('liman menüsü blur ile bozulmaz', (await ev(page, () => window.game.mode)) === 'port');
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('kalite ayarları: çözünürlük ve gölge', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
  await openFull(page);
  const state = () => ev(page, () => ({ ratio: window.game.renderer.getPixelRatio(), shadow: window.game.sun.sun.castShadow, saved: JSON.parse(localStorage.getItem('karaBayrak.settings') ?? '{}').quality }));
  const openSettings = () => clickText(page, '.menu-panel .btn', 'Ayarlar');
  const s0 = await state();
  check('otomatik: 1920x1080 @2 ekranda piksel oranı bütçeye iner (~1,12)', Math.abs(s0.ratio - 1.12) < 0.02 && s0.shadow === true, `oran ${s0.ratio.toFixed(2)}`);
  await openSettings();
  // Ses: ilk gerçek dokunuşla açılır (tarayıcı kuralı), kaydırıcı çalışır (0 = kapalı)
  await page.mouse.click(4, 4);
  await sleep(200);
  const vol = await ev(page, () => {
    const input = document.querySelector('.setting input[type=range]');
    return { enabled: !!input && !input.disabled, running: window.game.sfx.running };
  });
  check('ses kaydırıcısı açık ve ses ilk tıklamadan sonra çalışıyor', vol.enabled && vol.running, JSON.stringify(vol));
  await clickText(page, '.choice-group .btn', '%50');
  const s1 = await state();
  check('%50: piksel oranı 1,0', Math.abs(s1.ratio - 1) < 0.01, `oran ${s1.ratio.toFixed(2)}`);
  await clickText(page, '.choice-group .btn', 'Kapalı');
  const s2 = await state();
  check('gölge kapatılınca ışık gölge üretmez', s2.shadow === false);
  check('ayar saklandı', s2.saved?.resolution === 50 && s2.saved?.shadows === false, JSON.stringify(s2.saved));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  const s3 = await state();
  check('yenileyince ayar korunur', Math.abs(s3.ratio - 1) < 0.01 && s3.shadow === false);
  await openSettings();
  await clickText(page, '.choice-group .btn', 'Otomatik');
  await clickText(page, '.choice-group .btn', 'Açık');
  const s4 = await state();
  check('otomatiğe ve gölge açığa dönülebilir', Math.abs(s4.ratio - 1.12) < 0.02 && s4.shadow === true);
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('savaş: ateş, teslim, borda, batırma', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => {
    const g = window.game;
    g.player.teleport(0, 1500, 0);
    g.debugSpawn('merchantSloop');
    const e = g.enemies.at(-1);
    e.handling.maxSpeed = 0;
    e.def = { ...e.def, behavior: 'retaliate' };
    window.__m = e;
    window.__place = () => {
      const k = g.player.kin;
      e.kin.x = k.x + Math.cos(k.heading) * 80;
      e.kin.z = k.z - Math.sin(k.heading) * 80;
      e.kin.heading = k.heading;
      e.kin.speed = 0;
      g.player.reload.port = 0;
    };
    window.__place();
  });
  const hp0 = await ev(page, () => window.__m.hp);
  await page.keyboard.down('KeyQ');
  await waitSim(page, 0.3);
  await page.keyboard.up('KeyQ');
  await waitSim(page, 1.8);
  const hp1 = await ev(page, () => window.__m.hp);
  check('iskele salvosu soldaki hedefe isabet eder', hp1 < hp0, `${hp0} → ${hp1}`);
  check('dolma süresi işliyor', await ev(page, () => window.game.player.reload.port > 0.5 && window.game.player.reload.starboard === 0));
  await ev(page, () => { window.__m.hp = 11; });
  await waitSim(page, 0.4);
  check('canı %20 altına inen gemi teslim olur', (await ev(page, () => window.__m.ai)) === 'surrendered');
  const loot = await ev(page, () => JSON.parse(JSON.stringify(window.__m.loot)));
  const gold0 = await ev(page, () => window.game.ps.gold);
  await ev(page, () => {
    const k = window.game.player.kin;
    window.__m.kin.x = k.x + Math.cos(k.heading) * 30;
    window.__m.kin.z = k.z - Math.sin(k.heading) * 30;
  });
  await waitSim(page, 0.3);
  check('borda ipucu görünür', await ev(page, () => document.querySelector('.hint').textContent.startsWith('F:')));
  await page.keyboard.press('KeyF');
  await waitSim(page, 0.3);
  // İlk yağma hikâyenin ilk bölümünü de bitirir: ganimete bölüm ödülü (250) eklenir
  const got = await ev(page, () => ({ gold: window.game.ps.gold, chapter: window.game.ps.quests.chapter }));
  check('F: ganimetin altını ve ilk bölümün ödülü alındı', got.gold === gold0 + loot.gold + 250 && got.chapter === 1, `+${loot.gold} +250, bölüm ${got.chapter}`);
  // Batırma
  await ev(page, () => {
    const g = window.game;
    g.debugSpawn('merchantSloop');
    const e = g.enemies.at(-1);
    e.handling.maxSpeed = 0;
    e.def = { ...e.def, behavior: 'retaliate' };
    e.hp = 5; // tek isabet yeter: salvonun gülleleri rastgele sapar, test bu rastgeleliğe bağlı kalmasın
    e.loot = { gold: 100, goods: {} };
    window.__m = e;
    const k = g.player.kin;
    e.kin.x = k.x + Math.cos(k.heading) * 80;
    e.kin.z = k.z - Math.sin(k.heading) * 80;
    e.kin.heading = k.heading;
    e.kin.speed = 0;
    e.rudder = 0;
    g.player.reload.port = 0;
  });
  await page.keyboard.down('KeyQ');
  await waitSim(page, 0.3);
  await page.keyboard.up('KeyQ');
  await waitSim(page, 1.8);
  const sunk = await ev(page, () => ({ ai: window.__m.ai, gold: window.game.crates.reduce((a, c) => a + c.loot.gold, 0) }));
  check('batırınca ganimetin yarısı sandığa kalır', sunk.ai === 'sinking' && sunk.gold === 50, JSON.stringify(sunk));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('ölüm geçişleri: tek ceza, ölüm anında liman açılmaz, batışta kapanış kaydı', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  // B1: aynı adımda iki ölümcül isabet = tek ceza
  const b1 = await ev(page, () => {
    const g = window.game;
    g.ps.gold = 1000;
    g.ps.lastPort = 'cezayir';
    g.player.teleport(2000, 2000, 0);
    g.player.hp = 1;
    g.ps.hp = 1;
    const k = g.player.kin;
    for (let i = 0; i < 2; i++) {
      g.balls.push({ x: k.x, y: 3, z: k.z, px: k.x, py: 3, pz: k.z, vx: 0, vy: 0, vz: 0, damage: 50, ammo: 'ball', fromPlayer: false, fired: true, delay: 0, dead: false, trailT: 1, savePrev() {}, syncView() {}, mesh: new (g.scene.constructor)() });
    }
    g.combat.stepBalls(1 / 60, true);
    return { gold: g.ps.gold, deaths: g.ps.stats.deaths, mode: g.mode };
  });
  check('iki eşzamanlı ölümcül isabet: tek ceza (700 altın, 1 ölüm)', b1.gold === 700 && b1.deaths === 1 && b1.mode === 'dead', JSON.stringify(b1));
  // B3: batarken sayfa kapanışı doğma konumunu ezmez
  await ev(page, () => window.dispatchEvent(new Event('beforeunload')));
  const sv = await ev(page, () => ({ ...JSON.parse(localStorage.getItem('karaBayrak.akdeniz.save')).pos, want: window.game.portSpawn('cezayir') }));
  check('batışta kapanış kaydı son liman konumunu yazar', Math.hypot(sv.x - sv.want.x, sv.z - sv.want.z) < 40, JSON.stringify(sv));
  await page.waitForFunction(() => window.game.mode === 'playing', { timeout: 40000 });
  // B2: ölümle aynı adımda liman bölgesindeyse liman açılmaz
  const b2 = await ev(page, () => {
    const g = window.game;
    const isl = g.islands.find((i) => i.id === 'cezayir');
    g.portLock = null;
    g.graceUntil = 0; // yeniden doğuş korumasını kaldır
    g.player.teleport(isl.x + 18, isl.z + isl.radius + 40, 0);
    g.player.kin.speed = 0;
    g.player.hp = 1;
    g.ps.hp = 1;
    const k = g.player.kin;
    g.balls.push({ x: k.x, y: 3, z: k.z, px: k.x, py: 3, pz: k.z, vx: 0, vy: 0, vz: 0, damage: 50, ammo: 'ball', fromPlayer: false, fired: true, delay: 0, dead: false, trailT: 1, savePrev() {}, syncView() {}, mesh: new (g.scene.constructor)() });
    g.step(1 / 60);
    return { mode: g.mode, portOpen: g.portMenu.isOpen };
  });
  check('ölümle aynı adımda limana girilmez (mod "dead", menü kapalı)', b2.mode === 'dead' && !b2.portOpen, JSON.stringify(b2));
  await page.waitForFunction(() => window.game.mode === 'playing', { timeout: 40000 });
  check('normal yeniden doğma yarım canla çalışır', await ev(page, () => window.game.player.hp > 0));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('oynanış kaydı: kapalıyken çalışmaz, açıkken sonuçları değiştirmez', async ({ browser }) => {
  // Aynı tohum, aynı betikli savaş; kayıt kapalı / açık. Tek eşzamanlı blokta koşar (döngü araya giremez).
  const play = async (telemetryOn) => {
    const { page, problems } = await newPage(browser);
    await page.goto(`${BASE}/?debug&seed=5`, { waitUntil: 'load' });
    await ev(page, () => localStorage.clear());
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'), { timeout: 30000 });
    if (telemetryOn) {
      await clickText(page, '.menu-panel .btn', 'Ayarlar');
      await ev(page, () => [...document.querySelectorAll('.setting.choice')].find((r) => r.textContent.includes('Oynanış kaydı')).querySelectorAll('.btn')[1].click());
      await clickText(page, '.menu-panel .btn', 'Geri');
    }
    await startNewGame(page);
    const sig = await ev(page, () => {
      const g = window.game;
      g.player.teleport(0, 1500, 0);
      g.debugSpawn('merchantSloop');
      const e = g.enemies.at(-1);
      const pl = g.player;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const t0 = g.timeSec; // betikten önce döngünün attığı adım sayısı koşuya göre değişebilir
      pl.kin.sail = 2;
      for (let i = 0; i < 4200 && g.mode !== 'port'; i++) {
        const k = pl.kin;
        const dx = e.kin.x - k.x;
        const dz = e.kin.z - k.z;
        const d = Math.hypot(dx, dz);
        const err = wrap(Math.atan2(dx, dz) - k.heading + (d < 130 ? -Math.PI / 2 : 0));
        g.input.down.delete('KeyA');
        g.input.down.delete('KeyD');
        if (err > 0.06) g.input.down.add('KeyA');
        else if (err < -0.06) g.input.down.add('KeyD');
        if (d < 230) { g.fire(pl, 'port', 0, true); g.fire(pl, 'starboard', 0, true); }
        g.step(1 / 60);
        if (g.mode === 'port') g.portMenu.close();
      }
      g.input.down.clear();
      const k = pl.kin;
      return {
        t: Math.round((g.timeSec - t0) * 1e6) / 1e6, gold: g.ps.gold, hp: pl.hp, x: k.x, z: k.z, heading: k.heading, shots: g.shotsFired,
        enemies: g.enemies.map((x) => [x.id, x.def.id, x.ai, Math.round(x.hp * 1000) / 1000, x.kin.x, x.kin.z]),
        cargo: JSON.stringify(g.ps.cargo), rng: g.rng(),
      };
    });
    const keys = await ev(page, () => Object.keys(localStorage).filter((k) => k.startsWith('karaBayrak.telemetry')));
    const tel = await ev(page, () => ({ enabled: window.game.telemetry.enabled, sessions: window.game.telemetry.sessions.length, play: window.game.telemetry.sessions[0]?.playSec ?? 0, attempts: window.game.telemetry.attemptCount }));
    check('konsol temiz', problems.length === 0, problems.join(' | '));
    return { page, sig, keys, tel };
  };

  const off = await play(false);
  check('varsayılan kapalı: kayıt anahtarı yok, oturum yok', !off.tel.enabled && off.keys.length === 0 && off.tel.sessions === 0, JSON.stringify({ k: off.keys, t: off.tel }));
  check('betik gerçekten savaştı (ateş edildi)', off.sig.shots > 0, `atış ${off.sig.shots}`);
  await off.page.close();

  const on = await play(true);
  check('kayıt açık: ayar saklandı, oturum ve süre var', on.tel.enabled && on.keys.includes('karaBayrak.telemetry.enabled') && on.tel.sessions >= 1 && on.tel.play > 10, JSON.stringify(on.tel));
  check('kayıt açıkken oyun sonucu birebir aynı (konum, altın, can, düşmanlar, rastgele sayı akışı)', JSON.stringify(on.sig) === JSON.stringify(off.sig), JSON.stringify(on.sig).slice(0, 160) + ' ≠ ' + JSON.stringify(off.sig).slice(0, 160));
  const att = await ev(on.page, () => {
    window.game.telemetry.endSession(); // açık denemeyi kapatır
    return window.game.telemetry.sessions.flatMap((s) => s.attempts).map((a) => [a.outcome, a.shots > 0, a.searchSec >= 0]);
  });
  check('açıkken en az bir deneme kaydedildi (sonuç + atış)', att.length >= 1 && att.some((a) => a[1]), JSON.stringify(att));

  // Arayüz: dışa aktarma ve iki adımlı silme
  await ev(on.page, () => window.game.pause());
  await clickText(on.page, '.menu-panel .btn', 'Ayarlar');
  const ui = await ev(on.page, () => {
    const txt = document.querySelector('.menu-panel').textContent;
    return { export: txt.includes('JSON olarak indir'), del: txt.includes('Kayıtları sil'), local: txt.includes('yalnızca bu cihazda') };
  });
  check('ayarlarda dışa aktarma, silme ve "yalnızca bu cihazda" notu var', ui.export && ui.del && ui.local, JSON.stringify(ui));
  const exp = await ev(on.page, () => JSON.parse(window.game.telemetry.exportJson()));
  check('dışa aktarılan JSON: sürüm, özet ve oturumlar', exp.version === 1 && Array.isArray(exp.summary) && exp.sessions.length >= 1 && typeof exp.sessions[0].ctx.shipId === 'string' && exp.sessions[0].ctx.gameVersion, `sürüm ${exp.version}`);
  await clickText(on.page, '.menu-panel .btn', 'Kayıtları sil');
  check('silme ilk basışta onay ister, hemen silmez', (await ev(on.page, () => window.game.telemetry.sessions.length)) >= 1);
  await clickText(on.page, '.menu-panel .btn', 'Emin misin');
  check('onaylayınca kayıtlar silinir', (await ev(on.page, () => ({ s: window.game.telemetry.sessions.length, k: localStorage.getItem('karaBayrak.telemetry') }))).k === null);
  await ev(on.page, () => [...document.querySelectorAll('.setting.choice')].find((r) => r.textContent.includes('Oynanış kaydı')).querySelectorAll('.btn')[0].click());
  check('kapatınca ayar anahtarı silinir', await ev(on.page, () => localStorage.getItem('karaBayrak.telemetry.enabled') === null && !window.game.telemetry.enabled));
  await on.page.close();
});

scenario('mühimmat ve barut', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => { window.game.ps.cargo.powder = 1; });
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => window.game.ps.ammo === 'chain', { timeout: 5000 });
  check('R mühimmatı değiştirir (zincirli gülle)', true);
  check('HUD mühimmatı gösterir', await ev(page, () => /Zincir/.test(document.querySelector('.crew-row .ammo')?.textContent ?? '')));
  await ev(page, () => window.game.combat.fire(window.game.player, 'port', 0, true));
  const a = await ev(page, () => ({ powder: window.game.ps.cargo.powder, chain: window.game.balls.filter((b) => b.ammo === 'chain').length }));
  check('zincirli salvo barut harcar', a.powder === 0 && a.chain > 0, JSON.stringify(a));
  await ev(page, () => { const p = window.game.player; p.reload.starboard = 0; window.game.combat.fire(p, 'starboard', 0, true); });
  check('barut bitince gülleye geçer', await ev(page, () => window.game.ps.ammo === 'ball'));
  await sleep(300);
  check('düz gülle seçiliyken gösterge barut yazmaz (gülle barut harcamaz)', await ev(page, () => { const t = document.querySelector('.crew-row .ammo').textContent; return /Gülle/.test(t) && !/Barut/.test(t); }));
  check('nam satırı görünür', await ev(page, () => /Nam 1/.test(document.querySelector('.hud .stars')?.textContent ?? '')));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('taraflar ve korsan grupları', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => { for (let i = 0; i < 6; i++) window.game.spawner.spawnRandomEnemy(300, 1500); });
  const owners = await ev(page, () => window.game.enemies.map((e) => ({ o: e.owner, n: e.name })));
  check('doğan gemilerin sahibi ve adı var', owners.length > 0 && owners.every((x) => x.o && x.n), JSON.stringify(owners.slice(0, 4)));
  // Bir Venedik gemisine ateş: ilişki düşer
  const r = await ev(page, () => {
    const g = window.game;
    const e = g.enemies[0];
    g.spawner.assignOwner(e, 'merchant', 'venice');
    const v0 = g.ps.rel.venice;
    g.deed(e, 'attack');
    return { v0, v1: g.ps.rel.venice, o: g.ps.rel.ottoman };
  });
  check('Venedik gemisine saldırı ilişkiyi düşürür', r.v1 < r.v0, JSON.stringify(r));
  // Cezayir meyhanesinde gruba katıl
  await ev(page, () => { const g = window.game; g.ps.nam = 5000; g.port.open(g.islands.find((i) => i.id === 'cezayir')); });
  await page.waitForFunction(() => window.game.mode === 'port');
  await clickText(page, '.tab', 'Meyhane');
  check('taraflar tablosu görünür', await ev(page, () => document.querySelectorAll('.rel-table tr').length >= 15));
  await clickText(page, '.port-body .btn', 'Cezayir Reisleri grubuna katıl');
  check('Cezayir Reislerine katılınır', await ev(page, () => window.game.ps.group === 'cezayirReis'));
  await page.keyboard.press('Escape');
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('kale bombardımanı ve akın', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  // Papalık ile kan davası: Ostia limanı kapalı, kale ateş eder
  await ev(page, () => {
    const g = window.game;
    g.ps.rel.papal = -80;
    const sp = g.portSpawn('ostia');
    g.player.teleport(sp.x, sp.z, sp.heading);
    g.land.update(sp.x, sp.z, true);
    g.towns.update(sp.x, sp.z, true);
    g.port.portLock = null;
    g.god = true;
  });
  await waitSim(page, 4);
  const fort = await ev(page, () => {
    const g = window.game;
    return { balls: g.coast.salvos, hint: document.querySelector('.hint')?.textContent, mode: g.mode };
  });
  check('düşman kale ateş açar', fort.balls > 0, JSON.stringify(fort));
  check('kapalı limana girilmez, akın önerilir', fort.mode === 'playing' && /Askerlerini gönder/.test(fort.hint ?? ''), fort.hint);
  // Bombardıman: kaleye gülle yağdır
  const sil = await ev(page, () => {
    const g = window.game;
    const f = g.coast.forts.find((x) => x.isl.id === 'ostia');
    for (let i = 0; i < 200 && f.hp > 0; i++) g.coast.ballHitLand(f.x, f.z, 10);
    return { hp: f.hp, silenced: g.coast.isSilenced(f), nam: g.ps.nam };
  });
  check('bombardıman kaleyi susturur', sil.silenced && sil.nam > 0, JSON.stringify(sil));
  const before = await ev(page, () => ({ gold: window.game.ps.gold, crew: window.game.player.crew }));
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.game.coast.raid !== null, { timeout: 5000 });
  const during = await ev(page, () => window.game.player.crew);
  check('askerler karaya çıkar (gemide tayfa azalır)', during < before.crew, `${before.crew} → ${during}`);
  await page.waitForFunction(() => window.game.coast.raid === null, { timeout: 30000 });
  const after = await ev(page, () => ({ gold: window.game.ps.gold, crew: window.game.player.crew, raided: window.game.ps.raids.raided.ostia }));
  check('akın biter, askerler döner ve kasaba yağmalandı sayılır', after.crew > during && after.raided !== undefined, JSON.stringify({ before, after }));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('haritadan seyir', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  const t0 = await ev(page, () => { const g = window.game; g.ps.discovered.push('istanbul'); g.ps.gold = 5000; return g.timeSec; });
  await page.keyboard.press('KeyM');
  await page.waitForFunction(() => window.game.mode === 'map');
  const started = await ev(page, () => window.game.bigMap.onPick('istanbul'));
  check('haritada limana dokununca seyir başlar', started && (await ev(page, () => window.game.mode)) === 'voyage');
  await sleep(1500);
  await page.screenshot({ path: 'e2e/out/voyage.png' });
  check('seyir ekranı görünür', await ev(page, () => !document.querySelector('.voyage').hidden && /İstanbul/.test(document.querySelector('.voyage h2').textContent)));
  await page.waitForFunction(() => window.game.mode !== 'voyage', { timeout: 20000 });
  const r = await ev(page, () => {
    const g = window.game;
    const i = g.islands.find((x) => x.id === 'istanbul');
    return { mode: g.mode, dt: g.timeSec, gold: g.ps.gold, d: Math.hypot(g.player.kin.x - i.x, g.player.kin.z - i.z), enemies: g.enemies.length };
  });
  check('zaman aktı ve kumanya ödendi', r.dt - t0 > 60 && r.gold < 5000, JSON.stringify(r));
  check('İstanbul\'a varıldı ya da yolda karşılaşma oldu', r.d < 250 || r.enemies > 0, JSON.stringify(r));
  const near = await ev(page, () => {
    const g = window.game;
    if (g.mode === 'port') g.portMenu.close();
    const k = g.player.kin;
    const i = [...g.islands].sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0];
    g.ps.discovered.push(i.id);
    return g.voyage.blocker(i);
  });
  check('çok yakın limana seyir yok', typeof near === 'string', String(near));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('hikâye, ilan tahtası ve kaptan defteri', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await page.waitForFunction(() => window.game.letters.visible, { timeout: 20000 });
  check('ilk mektup oyunu durdurmadan açılır', await ev(page, () => window.game.mode === 'playing' && /İlk Av/.test(document.querySelector('.letter').textContent)));
  await clickText(page, '.letter .btn', 'Anlaşıldı');
  await sleep(150);
  check('mektup kapanınca hedef göstergesi görünür', await ev(page, () => !document.querySelector('.tracker').hidden && /İlk Av/.test(document.querySelector('.tracker').textContent)));
  // İlan tahtası
  await ev(page, () => { const g = window.game; g.portLock = null; g.port.open(g.islands[0]); });
  await clickText(page, '.tab', 'Görevler');
  const n0 = await ev(page, () => document.querySelectorAll('.grid.quests .btn').length);
  await clickText(page, '.grid.quests .btn', 'Görevi al');
  const q = await ev(page, () => ({ n: window.game.ps.quests.contracts.length, kind: window.game.ps.quests.contracts[0].kind, left: document.querySelectorAll('.grid.quests').length, track: window.game.ps.quests.track }));
  check('ilan alınır, izlenir ve üstündeki görevlere geçer', n0 >= 3 && q.n === 1 && q.left === 2 && q.track !== 'story', JSON.stringify({ n0, ...q }));
  // Emanet: varış limanına girince ödeme
  const paid = await ev(page, () => {
    const g = window.game;
    g.portMenu.close();
    const c = g.ps.quests.contracts[0];
    if (c.kind !== 'mail') return null;
    const gold = g.ps.gold;
    g.port.open(g.islands.find((i) => i.id === c.to));
    const r = { got: g.ps.gold - gold, want: c.gold, left: g.ps.quests.contracts.length, done: g.ps.quests.done };
    g.portMenu.close();
    g.portLock = g.islands[0].id; // gemi hâlâ Cezayir'de: menü kendiliğinden yeniden açılmasın
    return r;
  });
  check('emanet varış limanında teslim olur ve ödenir', paid && paid.got === paid.want && paid.left === 0 && paid.done === 1, JSON.stringify(paid));
  // Defter
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(() => window.game.mode === 'journal', { timeout: 15000 });
  const t = await ev(page, () => window.game.timeSec);
  await sleep(300);
  check('J kaptan defterini açar ve oyun durur', await ev(page, (t) => window.game.timeSec === t && /Bölüm 1\/10/.test(document.querySelector('.journal').textContent), t));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'playing', { timeout: 15000 });
  check('ESC defteri kapatır', true);
  // Kayıttan sonra görevler durur
  await ev(page, () => { const g = window.game; g.ps.quests.chapter = 2; g.ps.relics.push('yelken'); g.save(); });
  const speed = await ev(page, () => window.game.stats.maxSpeed);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  await clickText(page, '.menu-panel .btn', 'Devam Et');
  const s = await ev(page, () => ({ ch: window.game.ps.quests.chapter, done: window.game.ps.quests.done, sp: window.game.stats.maxSpeed }));
  check('hikâye, görev sayısı ve yadigâr kayıtla geri gelir; Venedik bezi hızlandırır', s.ch === 2 && s.done === 1 && Math.abs(s.sp / speed - 1.05) < 1e-6, JSON.stringify(s));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('kelle avı: aranan korsan denizde belirir, batırınca ödenir', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  const c = await ev(page, () => {
    const g = window.game;
    g.portLock = null;
    g.port.open(g.islands[0]);
    [...document.querySelectorAll('.tab')].find((t) => t.textContent === 'Görevler').click();
    [...document.querySelectorAll('.grid.quests tr')].find((r) => /Kelle avı/.test(r.textContent)).querySelector('.btn').click();
    g.portMenu.close();
    g.portLock = g.islands[0].id;
    return g.ps.quests.contracts[0];
  });
  await ev(page, (c) => {
    const g = window.game;
    g.arriveAt(c.x + 600, c.z, 0);
    for (const e of g.enemies) g.removeShip(e);
    g.enemies = [];
    g.spawnTimer = 1e9;
  }, c);
  await page.waitForFunction((id) => window.game.enemies.some((e) => e.tag === id), { timeout: 15000 }, c.id);
  const s = await ev(page, (id) => { const e = window.game.enemies.find((x) => x.tag === id); return { name: e.name, n: window.game.enemies.length, miles: window.game.quests.trackerData().miles }; }, c.id);
  check('aranan korsan adıyla, bir tane doğar; gösterge onu izler', s.name === c.name && s.n === 1 && s.miles > 0 && s.miles < 80, JSON.stringify(s));
  const r = await ev(page, (id) => {
    const g = window.game;
    const gold = g.ps.gold;
    g.combat.sinkEnemy(g.enemies.find((e) => e.tag === id));
    return { got: g.ps.gold - gold, left: g.ps.quests.contracts.length, done: g.ps.quests.done };
  }, c.id);
  check('batırınca ödül ödenir ve görev biter', r.got === c.gold && r.left === 0 && r.done === 1, JSON.stringify({ ...r, want: c.gold }));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('hazine: harita, kazı ve yadigâr', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => { const g = window.game; g.ps.mapPieces = 3; });
  await page.waitForFunction(() => window.game.ps.treasure !== null, { timeout: 15000 });
  check('üç parça hazinenin yerini gösterir', await ev(page, () => window.game.ps.mapPieces === 0 && window.game.mapData(true).marks.some((m) => m.kind === 'treasure')));
  await ev(page, () => { const g = window.game; const t = g.ps.treasure; g.arriveAt(t.sx, t.sz, Math.atan2(t.x - t.sx, t.z - t.sz)); for (const e of g.enemies) g.removeShip(e); g.enemies = []; g.spawnTimer = 1e9; });
  await page.waitForFunction(() => window.game.port.questAction === 'Kaz', { timeout: 15000 });
  check('koyda kazma ipucu çıkar', await ev(page, () => /kaz/i.test(document.querySelector('.hint').textContent)));
  const g0 = await ev(page, () => window.game.ps.gold);
  await page.keyboard.press('KeyF');
  await waitSim(page, 0.2);
  // Süre sayfanın içinde ilerletilir: sonuç bilgisayarın hızına bağlı olmasın
  const run = (sec) => ev(page, (sec) => { for (let i = 0; i < sec * 60; i++) window.game.step(1 / 60); return { t: window.game.ps.treasure !== null, title: window.game.quests.trackerData().title }; }, sec);
  const mid = await run(2);
  check('kazı sürerken hazine henüz çıkmaz', mid.t && mid.title === 'Kazı sürüyor', JSON.stringify(mid));
  await run(6);
  const r = await ev(page, () => ({ t: window.game.ps.treasure, relics: window.game.ps.relics, gold: window.game.ps.gold, found: window.game.ps.treasuresFound }));
  check('hazineden altın ve yadigâr çıkar', r.t === null && r.found === 1 && r.relics.length === 1 && r.gold > g0 + 500, JSON.stringify(r));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('Preveze muharebesi: müttefikler, iki hat, zafer', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => {
    const g = window.game;
    g.ps.quests.chapter = 9;
    g.ps.quests.seen = 9;
    const s = g.quests.battleSpot();
    g.arriveAt(s.x, s.z, -Math.PI / 2);
    for (const e of g.enemies) g.removeShip(e);
    g.enemies = [];
  });
  await page.waitForFunction(() => window.game.port.questAction === 'Muharebe', { timeout: 15000 });
  await page.keyboard.press('KeyF');
  await waitSim(page, 0.5);
  const b = await ev(page, () => { const q = window.game.quests.battle; return q && { allies: q.allies.map((e) => e.name), foes: q.foes.length, wave: q.wave }; });
  check('F muharebeyi başlatır: iki reis yanında, üç düşman karşıda', b?.allies.length === 2 && b.foes === 3 && b.wave === 1, JSON.stringify(b));
  // Müttefikler ile düşmanlar birbirine ateş eder (oyuncu ölümsüz ve hareketsiz)
  await ev(page, () => { const g = window.game; g.god = true; for (let i = 0; i < 60 * 25; i++) g.step(1 / 60); });
  const mid = await ev(page, () => { const q = window.game.quests.battle; return { ally: q.allies.some((e) => e.hp < e.maxHp), foe: q.foes.some((e) => e.hp < e.maxHp), nam: window.game.ps.nam, sunk: window.game.ps.stats.sunk }; });
  check('müttefikler dövüşür; batırdıkları oyuncunun hanesine yazılmaz', mid.ally && mid.foe && mid.sunk === 0, JSON.stringify(mid));
  const end = await ev(page, () => {
    const g = window.game;
    const clear = () => { for (const e of g.quests.battle.foes) if (!e.sinking) g.combat.sinkEnemy(e); };
    clear();
    for (let i = 0; i < 60 * 7; i++) g.step(1 / 60);
    const wave2 = g.quests.battle && { wave: g.quests.battle.wave, names: g.quests.battle.foes.map((e) => e.name) };
    const gold = g.ps.gold;
    clear();
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    return { wave2, over: g.quests.battle === null, chapter: g.ps.quests.chapter, gold: g.ps.gold - gold, relic: g.ps.relics.includes('sancak') };
  });
  check('ikinci hatta Andrea Doria gelir', end.wave2?.wave === 2 && end.wave2.names.includes('Andrea Doria'), JSON.stringify(end.wave2));
  check('zafer hikâyeyi bitirir: 12.000 altın ve Barbaros\'un Sancağı', end.over && end.chapter === 10 && end.gold >= 12000 && end.relic, JSON.stringify(end));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('gece ve ses: ışıklar, müzik ayarı', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await sleep(200);
  const look = () => ev(page, () => { const g = window.game; return { sky: g.scene.background.getHex(), sun: g.sun.sun.intensity, day: document.querySelector('.day').textContent, lantern: g.player.lantern.visible }; });
  const day = await look();
  await ev(page, () => { window.game.timeSec = 180 * 0.82; });
  await sleep(250);
  const night = await look();
  check('gece gök kararır, fener yanar, saat simgesi ay olur', night.sky !== day.sky && night.sun < day.sun && !day.lantern && night.lantern && /🌙/.test(night.day) && /☀/.test(day.day), JSON.stringify({ day, night }));
  await page.keyboard.press('KeyW');
  await page.waitForFunction(() => window.game.sfx.running, { timeout: 15000 });
  await page.waitForFunction(() => window.game.soundscape.player && window.game.soundscape.player.bus.gain.value > 0.15, { timeout: 20000 });
  check('ilk tuştan sonra müzik başlar', true);
  await ev(page, () => { window.game.settings.music = 0; });
  await page.waitForFunction(() => window.game.soundscape.player.bus.gain.value < 0.02, { timeout: 20000 });
  check('müzik ayarı 0 iken susar', true);
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('hava: yağmur, fırtına, sis; fırtına sonrası enkaz', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => { const g = window.game; g.god = true; g.player.teleport(2000, 1800, 1.2); g.player.kin.sail = 0; });
  const at = async (t) => {
    await ev(page, (t) => { const g = window.game; g.timeSec = t; g.setWeatherNow(); for (const e of g.enemies) g.removeShip(e); g.enemies = []; g.spawnTimer = 1e9; }, t);
    await sleep(300);
    return ev(page, () => { const g = window.game; return { kind: g.weather.kind, rain: g.weather.rain, fogFar: g.fog.far, wave: g.weather.wave, icon: document.querySelector('.day').textContent, uiFits: (() => { const d = document.querySelector('.day'); return d.scrollWidth <= d.clientWidth + 1; })() }; });
  };
  const clear = await at(30);
  const rain = await at(450);
  const storm = await at(770);
  const fog = await at(1010);
  check('açık hava, yağmur, fırtına ve sis sırayla gelir', clear.kind === 'clear' && rain.kind === 'rain' && storm.kind === 'storm' && fog.kind === 'fog', [clear, rain, storm, fog].map((w) => w.kind).join(','));
  check('yağmur yağar, fırtınada dalga büyür, siste görüş düşer', rain.rain > 0.3 && storm.wave > clear.wave * 1.3 && fog.fogFar < clear.fogFar * 0.7, JSON.stringify({ rain: rain.rain, wave: storm.wave, fog: fog.fogFar, clear: clear.fogFar }));
  check('göstergede hava simgesi değişir ve sığar', new Set([clear.icon, rain.icon, storm.icon, fog.icon].map((s) => s.replace(/Gün \d+/, ''))).size === 4 && [clear, rain, storm, fog].every((w) => w.uiFits), [clear, rain, storm, fog].map((w) => w.icon).join(' | '));
  // Fırtına biter: enkazdan sandık ve sağ kalan çıkar, kurtarılan tayfaya katılır
  const wreck = await ev(page, () => {
    const g = window.game;
    g.timeSec = 770; g.setWeatherNow(); g.crates.length = 0;
    for (let i = 0; i < 60 * 130 && g.crates.length === 0; i++) { g.spawnTimer = 1e9; g.step(1 / 60); }
    const n = g.crates.length;
    const men = g.crates.filter((c) => c.rescue > 0);
    g.ps.crew = g.player.crew = 5;
    const c = men[0];
    if (c) { g.player.teleport(c.x, c.z, 0); for (let i = 0; i < 30; i++) g.step(1 / 60); }
    return { kind: g.weather.kind, n, men: men.length, crew: g.ps.crew };
  });
  check('fırtına sonrası enkaz çıkar, sağ kalan tayfaya katılır', wreck.n === 3 && wreck.men === 1 && wreck.crew === 8, JSON.stringify(wreck));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('filo: gemi katma, eşlik, dövüş, kayıt, satış', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  await ev(page, () => {
    const g = window.game;
    g.god = true;
    g.ps.nam = 90; // Nam 3
    g.ps.shipId = 'corvette'; g.ps.hp = 300; g.ps.crew = 45;
    g.createPlayerShip(2000, 1800, 1.2);
    g.arriveAt(2000, 1800, 1.2);
    g.spawnTimer = 1e9;
    for (const e of g.enemies) g.removeShip(e);
    g.enemies = [];
    g.debugSpawn('merchantSloop');
    const e = g.enemies.at(-1);
    e.handling.maxSpeed = 0; e.hp = 11; window.__m = e;
    window.__side = (o, d) => { const k = g.player.kin; o.kin.x = k.x + Math.cos(k.heading) * d; o.kin.z = k.z - Math.sin(k.heading) * d; o.kin.heading = k.heading; o.kin.speed = 0; };
    window.__side(e, 32);
    window.__run = (sec) => { for (let i = 0; i < sec * 60; i++) { g.spawnTimer = 1e9; g.step(1 / 60); } };
  });
  await waitSim(page, 0.4);
  const crew0 = await ev(page, () => window.game.ps.crew);
  await page.keyboard.press('KeyF');
  await waitSim(page, 0.4);
  const hint = await ev(page, () => document.querySelector('.hint').textContent);
  check('yağmadan sonra gemiyi filoya katma ipucu çıkar', /filo/i.test(hint), hint);
  await page.keyboard.press('KeyF');
  await waitSim(page, 0.3);
  const got = await ev(page, () => { const g = window.game; return { n: g.ps.fleet.length, sea: g.fleet.ships.length, ally: g.fleet.ships[0]?.ally, crew: g.ps.crew, men: g.ps.fleet[0]?.crew }; });
  check('ikinci F gemiyi filoya katar, leventler karşıya geçer', got.n === 1 && got.sea === 1 && got.ally && got.men > 0 && got.crew === crew0 - got.men, JSON.stringify({ crew0, ...got }));

  const follow = await ev(page, () => { const g = window.game; g.player.kin.sail = 2; window.__run(25); const e = g.fleet.ships[0].kin; const k = g.player.kin; return Math.hypot(e.x - k.x, e.z - k.z); });
  check('filo gemisi yol alan gemiyi izler', follow < 160, `${follow.toFixed(0)} birim`);

  // Kimseye saldırmayan tüccara dokunmaz; oyuncu vurunca o da ateş eder
  const fight = await ev(page, () => {
    const g = window.game;
    g.player.kin.sail = 0; window.__run(6);
    g.debugSpawn('merchantGalleon');
    const e = g.enemies.at(-1);
    e.handling.maxSpeed = 0; e.def = { ...e.def, damage: 0 }; window.__side(e, 130);
    const hp0 = e.hp; window.__run(15); const calm = e.hp;
    e.provoked = true; window.__run(25);
    const r = { hp0, calm, after: e.hp };
    g.removeShip(e); g.enemies = g.enemies.filter((x) => x !== e);
    return r;
  });
  check('filo yalnızca oyuncunun dövüştüğü gemiye ateş eder', fight.calm === fight.hp0 && fight.after < fight.calm, JSON.stringify(fight));

  await ev(page, () => { const g = window.game; g.ps.fleet[0].hp = Math.round(g.ps.fleet[0].maxHp / 2); g.fleet.ships[0].hp = g.ps.fleet[0].hp; g.save(); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'));
  await clickText(page, '.menu-panel .btn', 'Devam Et');
  await page.waitForFunction(() => window.game.mode === 'playing');
  const back = await ev(page, () => { const g = window.game; const e = g.fleet.ships[0]; const k = g.player.kin; return { n: g.ps.fleet.length, sea: g.fleet.ships.length, frac: e && e.hp / e.maxHp, d: e && Math.round(Math.hypot(e.kin.x - k.x, e.kin.z - k.z)) }; });
  check('kayıttan dönünce filo yanında ve yaralı', back.n === 1 && back.sea === 1 && Math.abs(back.frac - 0.5) < 0.03 && back.d < 150, JSON.stringify(back));

  // Liman: onar, iki dokunuşla sat
  await ev(page, () => { const g = window.game; g.ps.gold = 5000; g.portLock = null; g.port.open(g.islands.find((i) => i.id === 'cezayir')); });
  await clickText(page, '.tab', 'Filo');
  const press = (t) => ev(page, (t) => [...document.querySelectorAll('.port-body .fleet .btn')].find((b) => b.textContent.startsWith(t)).click(), t);
  await press('Onar');
  const fixed = await ev(page, () => { const g = window.game; return { full: g.ps.fleet[0].hp === g.ps.fleet[0].maxHp, gold: g.ps.gold, wide: ['.port-body', '.tabs'].every((q) => { const d = document.querySelector(q); return d.scrollWidth <= d.clientWidth + 1; }) }; });
  check('limanda filo gemisi onarılır; dokuz sekme ve tablo panele sığar', fixed.full && fixed.gold < 5000 && fixed.wide, JSON.stringify(fixed));
  await press('Sat');
  const once = await ev(page, () => window.game.ps.fleet.length);
  await press('Emin');
  const sold = await ev(page, () => ({ n: window.game.ps.fleet.length, gold: window.game.ps.gold }));
  check('satış onay ister, sonra altın verir', once === 1 && sold.n === 0 && sold.gold > fixed.gold, JSON.stringify(sold));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'playing');
  check('satılan gemi denizden kalkar', await ev(page, () => window.game.fleet.ships.length === 0 && !window.game.enemies.some((e) => e.fleetId)));
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

scenario('yavaş cihaz: çözünürlük kendini ayarlar; görüntü kopunca toparlanır', async ({ browser }) => {
  const { page, problems } = await newPage(browser);
  await openFresh(page);
  await startNewGame(page);
  const res = await ev(page, () => {
    const g = window.game;
    g.settings.quality.resolution = 'auto'; g.applyQuality(); // test sayfası sabit %50 ile açılır
    const r0 = g.renderer.getPixelRatio();
    g.adaptiveOn = true;
    for (let i = 0; i < 90; i++) g.adapt(1 / 15);
    const r1 = g.renderer.getPixelRatio();
    g.adaptiveOn = false;
    return { r0, r1, scale: g.adaptive.scale };
  });
  check('kare hızı düşünce çözünürlük iner', res.scale < 1 && Math.abs(res.r1 - res.r0 * res.scale) < 0.02, JSON.stringify(res));
  await ev(page, () => { window.__x = window.game.renderer.getContext().getExtension('WEBGL_lose_context'); window.__x.loseContext(); });
  await page.waitForFunction(() => !document.querySelector('.gfx-lost').hidden, { timeout: 5000 });
  const lost = await ev(page, () => ({ mode: window.game.mode, saved: !!localStorage.getItem('karaBayrak.akdeniz.save') }));
  check('görüntü kopunca oyun durur, kaydeder ve haber verir', lost.mode === 'paused' && lost.saved, JSON.stringify(lost));
  await ev(page, () => window.__x.restoreContext());
  await page.waitForFunction(() => document.querySelector('.gfx-lost').hidden, { timeout: 5000 });
  await clickText(page, '.menu-panel .btn', 'Devam');
  await waitSim(page, 0.3);
  // Beyaz ya da tek renk ekran değil: 8x8 küçültülmüş karede renkler birbirinden ayrılır
  const spread = await ev(page, () => { const g = window.game; g.renderer.render(g.scene, g.cam.camera); const t = document.createElement('canvas'); t.width = t.height = 8; const x = t.getContext('2d'); x.drawImage(g.renderer.domElement, 0, 0, 8, 8); const red = [...x.getImageData(0, 0, 8, 8).data].filter((_, i) => i % 4 === 0); return Math.max(...red) - Math.min(...red); });
  check('geri gelince sahne yine çizilir', spread > 30, `renk farkı ${spread}`);
  check('konsol temiz', problems.length === 0, problems.join(' | '));
  await page.close();
});

// ------------------------------------------------------------------ çalıştırıcı

const server = await startServer();
let browser;
try {
  browser = await launchBrowser();
  for (const [i, s] of scenarios.entries()) {
    if (only && !s.name.includes(only)) continue;
    if (picks && !picks.has(i)) continue;
    const t0 = Date.now();
    console.log(`\n● ${s.name}`);
    try {
      await s.fn({ browser });
    } catch (err) {
      check(`${s.name}: beklenmedik hata`, false, String(err?.message ?? err).split('\n')[0]);
    }
    console.log(`  @${i} ${((Date.now() - t0) / 1000).toFixed(1)}`);
  }
} finally {
  await browser?.close();
  server.stop();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) {
  console.log('Başarısız:\n' + failed.map((f) => `  - ${f.name}`).join('\n'));
  process.exit(1);
}
