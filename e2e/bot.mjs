// `npm run bot`: gerçek oyunda yağmacı botu oynatır; ekonomi simülatörünün ölçülmemiş varsayımlarını
// (arama süresi, savaş süresi, hasar, ganimet değeri, ölüm) ölçer. Çıktı: e2e/out/bot-raw.json
// Sabit tohum (?seed=N) ve hızlandırılmış sabit adımla (g.step) çalışır; dünya gerçek doğma sistemidir.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BASE, ROOT, ev, launchBrowser, newPage, startServer, sleep } from './harness.mjs';

const MINUTES = Number(process.env.BOT_MINUTES ?? 20);
const SEEDS = (process.env.BOT_SEEDS ?? '1,2,3').split(',').map(Number);
/** BOT_SHIP=flagship gibi: bot bu gemiyle (geliştirmesiz, tam tayfa, 2000 altınla) başlar. */
const SHIP = process.env.BOT_SHIP ?? '';

async function runSeed(browser, seed) {
  const { page, problems } = await newPage(browser);
  await page.goto(`${BASE}/?debug&seed=${seed}`, { waitUntil: 'load' });
  await ev(page, () => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'), { timeout: 30000 });
  await ev(page, () => [...document.querySelectorAll('.menu-panel .btn')].find((b) => b.textContent === 'Yeni Oyun').click());
  await page.waitForFunction(() => window.game.mode === 'playing');
  await ev(page, () => document.querySelector('.tutorial-skip')?.click());
  if (SHIP) {
    await ev(page, (id) => {
      const g = window.game;
      const k = g.player.kin;
      g.ps.shipId = id;
      g.ps.hp = 1e9;
      g.ps.crew = 1e6;
      g.ps.gold = 2000;
      g.scene.remove(g.player.view.root);
      g.createPlayerShip(k.x, k.z, k.heading);
      g.ps.hp = g.player.hp = g.player.maxHp;
      g.ps.crew = g.player.crew;
    }, SHIP);
  }

  const out = await ev(
    page,
    async (minutes) => {
      const g = window.game;
      const dt = 1 / 60;
      const kizil = g.islands.find((i) => i.id === 'cezayir');
      const price = (good) => (kizil.prices[good] ?? 10) * 0.85;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const goods = Object.keys(g.ps.cargo);
      const cargoValue = () => goods.reduce((s, k) => s + g.ps.cargo[k] * price(k), 0);

      const raids = [];
      const trace = [];
      const causes = [];
      const process_trace = true;
      let deaths = 0;
      let wasDead = false;
      let target = null;
      let raidStart = g.timeSec; // arama başlangıcı
      let firstShot = null;
      let hp0 = g.player.hp;
      let wpIdx = 0;
      let wpAt = g.timeSec;
      let repairHp = 0;
      const total = minutes * 60;
      const startT = g.timeSec;

      let fled = 0;
      let fought = 0;
      let speedSum = 0;
      let speedN = 0;
      let spentRepair = 0;
      let spentCrew = 0;
      // Temkinli oyuncu: yağmadan sonra limana uğramış gibi yükü satar, onarır, tayfa alır (parası ödenir)
      const resupply = () => {
        const pl = g.player;
        const hpCost = Math.ceil(Math.max(0, pl.maxHp - pl.hp)) * 2;
        const fix = Math.min(hpCost, g.ps.gold);
        g.ps.gold -= fix; spentRepair += fix;
        pl.hp = Math.min(pl.maxHp, pl.hp + fix / 2); g.ps.hp = pl.hp;
        const need = Math.max(0, pl.maxCrew - pl.crew);
        const men = Math.min(need, Math.floor(g.ps.gold / 6));
        g.ps.gold -= men * 6; spentCrew += men * 6;
        pl.crew += men; g.ps.crew = pl.crew;
      };
      // Tehlike: yakında bize saldıran silahlı gemi
      const threat = () => {
        const k = g.player.kin;
        let best = null, bd = 700;
        for (const e of g.enemies) {
          if (e.sinking || e.def.damage <= 0 || e.ai !== 'attack') continue;
          const d = Math.hypot(e.kin.x - k.x, e.kin.z - k.z);
          if (d < bd) { bd = d; best = e; }
        }
        return best;
      };
      let fleeing = false;
      const spd = [];
      const tier = () => (g.player.cannonsPerSide >= 6 ? 'safe' : 'weak');
      const pickTarget = () => {
        const k = g.player.kin;
        let best = null;
        let bd = 2400;
        for (const e of g.enemies) {
          if (e.faction !== 'merchant' || e.sinking || e.ai === 'released' || e.ai === 'surrendered' && e.plundered) continue;
          if (e.def.damage * e.def.cannonsPerSide > 10 && tier() === 'weak') continue; // şalupa ağır silahlı tüccara saldırmaz (2 küçük toplu tartana olur)
          const d = Math.hypot(e.kin.x - k.x, e.kin.z - k.z);
          if (d < bd) { bd = d; best = e; }
        }
        return best;
      };

      const steer = (desired) => {
        const k = g.player.kin;
        const err = wrap(desired - k.heading);
        g.input.down.delete('KeyA');
        g.input.down.delete('KeyD');
        if (err > 0.06) g.input.down.add('KeyA');
        else if (err < -0.06) g.input.down.add('KeyD');
      };

      for (let i = 0; i < total * 60; i++) {
        if (g.mode === 'port') g.portMenu.close();
        if (g.mode === 'dead') {
          if (!wasDead) { deaths++; wasDead = true; const near = g.enemies.filter((e) => e.def.damage > 0 && !e.sinking).sort((a, b) => Math.hypot(a.kin.x - g.player.kin.x, a.kin.z - g.player.kin.z) - Math.hypot(b.kin.x - g.player.kin.x, b.kin.z - g.player.kin.z))[0]; causes.push(near ? `${near.def.id}/${near.owner}/${near.behavior} hız ${near.handling.maxSpeed.toFixed(0)} vs ${g.player.handling.maxSpeed.toFixed(0)} t=${Math.round(g.timeSec - startT)} rel=${Math.round(g.ps.rel[near.owner] ?? 0)} son8sn hız=${spd.slice(-8).join(',')} kaçıyor=${fleeing} hedefim=${near === target} kale=${g.coast.forts.filter((f) => f.provoked).map((f) => f.isl.id).join('+') || '-'}` : 'bilinmiyor'); target = null; firstShot = null; }
          g.step(dt);
          continue;
        }
        if (wasDead) { wasDead = false; raidStart = g.timeSec; hp0 = g.player.hp; resupply(); }
        const pl = g.player;
        const k = pl.kin;
        if (i % 60 === 0) spd.push(Math.round(k.speed) + (fleeing ? 'k' : ''));
        if (k.sail > 0) { speedSum += k.speed; speedN++; }

        // Kaç: bize saldıran ve hedefimiz olmayan silahlı gemi varsa (ya da can/tayfa azsa)
        const th = threat();
        const weakNow = pl.hp < pl.maxHp * 0.45 || pl.crew < pl.maxCrew * 0.5;
        // Gerçek oyuncu gibi: saldıran gemi çok zayıfsa (canımızın 1/3'ünden az, topumuzun yarısından az) kaçmayız, döner savaşırız
        const outgun = th && !weakNow && pl.hp > th.hp * 3 && pl.cannonsPerSide >= th.cannonsPerSide * 2;
        if (th && outgun && target !== th) { target = th; firstShot = null; fought++; }
        if (th && !outgun && (th !== target || weakNow)) {
          if (!fleeing) { fled++; fleeing = true; }
          target = null; firstShot = null;
          // Açık denize kaç: tehditten uzaklaşan yönler arasında kıyıya çarpmayan ve rüzgârı iyi olanı seç
          const away = Math.atan2(k.x - th.kin.x, k.z - th.kin.z);
          let bestH = away, bestS = -1e9;
          for (let a = -1.6; a <= 1.6; a += 0.2) {
            const h = away + a;
            let clear = 0;
            for (let r = 40; r <= 600; r += 40) { if (!window.isWater(k.x + Math.sin(h) * r, k.z + Math.cos(h) * r, 20)) break; clear = r; }
            const wm = 1 - Math.abs(wrap(h - g.wind.dir)) / Math.PI * 0.65;
            const sc = clear * 1.0 + wm * 300 - Math.abs(a) * 60;
            if (sc > bestS) { bestS = sc; bestH = h; }
          }
          steer(bestH);
          k.sail = 2;
          g.step(dt);
          if (i % 600 === 599) await new Promise((r) => setTimeout(r));
          continue;
        }
        if (fleeing) { fleeing = false; resupply(); }

        // Hedef seçimi / geçerlilik
        if (target && (target.sinking || target.plundered || !g.enemies.includes(target) || Math.hypot(target.kin.x - k.x, target.kin.z - k.z) > 1800)) {
          if (target.sinking && firstShot !== null) {
            raids.push({ outcome: 'sunk', find: firstShot - raidStart, fight: g.timeSec - firstShot, dmg: Math.max(0, hp0 - pl.hp), value: 0 });
            raidStart = g.timeSec; firstShot = null; hp0 = pl.hp;
          }
          target = null;
        }
        if (!target) { target = pickTarget(); if (!target) { firstShot = null; } }

        if (!target) {
          // Dolaş: ticaret rotası üstünde adadan adaya
          // Yakındaki limanlar arasında dolaş (kara üstünden geçen uzak rotalar yok)
          const nearIsl = [...g.islands].sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z)).slice(1, 5);
          if (g.timeSec - wpAt > 150) { wpIdx = (wpIdx + 1) % nearIsl.length; wpAt = g.timeSec; }
          const w = nearIsl[wpIdx % nearIsl.length];
          steer(Math.atan2(w.x - k.x, w.z - k.z));
          k.sail = 2;
        } else {
          const dx = target.kin.x - k.x;
          const dz = target.kin.z - k.z;
          const d = Math.hypot(dx, dz);
          // Önden nişan: hedefin gideceği yere yönel
          const tv = target.kin.speed;
          const lt = d / Math.max(20, k.speed);
          const ax = dx + Math.sin(target.kin.heading) * tv * lt;
          const az = dz + Math.cos(target.kin.heading) * tv * lt;
          const brgDirect = Math.atan2(dx, dz);
          const brg = target.ai === 'surrendered' ? brgDirect : Math.atan2(ax, az);
          if (target.ai === 'surrendered') {
            steer(brg);
            k.sail = d > 80 ? 2 : 1;
            if (g.port.boardTarget === target) {
              const gold0 = g.ps.gold;
              const v0 = cargoValue();
              g.board(target);
              const value = g.ps.gold - gold0 + (cargoValue() - v0);
              raids.push({ outcome: 'boarded', find: (firstShot ?? g.timeSec) - raidStart, fight: g.timeSec - (firstShot ?? g.timeSec), dmg: Math.max(0, hp0 - pl.hp), value });
              // Simülatörle aynı: yükü sat, onar
              for (const gd of goods) { g.ps.gold += Math.round(g.ps.cargo[gd] * price(gd)); g.ps.cargo[gd] = 0; }
              resupply();
              raidStart = g.timeSec; firstShot = null; hp0 = pl.hp; target = null;
            }
          } else {
            // Bordayı hedefe çevir: hedef iskele (sol) tarafta kalsın
            const aimSide = wrap(brg - k.heading) >= 0 ? 1 : -1; // +: hedef solda
            // Toplar doluyken bordayı çevir, dolarken kovala
            const ready = pl.reload.port <= 0 || pl.reload.starboard <= 0;
            steer(d > 160 || !ready ? brg : brg - aimSide * (Math.PI / 2));
            k.sail = d > 110 || target.ai === 'flee' ? 2 : 1;
            if (d < 245) {
              for (const side of ['port', 'starboard']) {
                if (pl.reload[side] > 0) continue;
                const beam = k.heading + (side === 'port' ? Math.PI / 2 : -Math.PI / 2);
                const off = Math.abs(wrap(brg - beam));
                if (off < 0.5) {
                  g.fire(pl, side, 0, true);
                  if (firstShot === null) firstShot = g.timeSec;
                }
              }
            }
            if (firstShot !== null && g.timeSec - firstShot > 300) { // takıldı: pes
              raids.push({ outcome: 'aborted', find: firstShot - raidStart, fight: g.timeSec - firstShot, dmg: Math.max(0, hp0 - pl.hp), value: 0 });
              raidStart = g.timeSec; firstShot = null; hp0 = pl.hp; target = null;
            }
          }
        }
        if (process_trace && i % 600 === 0 && target) trace.push([Math.round(g.timeSec), target.ai, Math.round(Math.hypot(target.kin.x - k.x, target.kin.z - k.z)), Math.round(target.hp), Math.round(k.speed), Math.round(target.kin.speed), Math.round(target.handling.maxSpeed), target.def.id, Math.round(pl.handling.maxSpeed)]);
        g.step(dt);
        if (i % 600 === 599) await new Promise((r) => setTimeout(r)); // tarayıcıyı dondurma
      }
      const ps = g.ps;
      const end = { fled, fought, spentRepair, spentCrew, gold: ps.gold, nam: ps.nam, crew: ps.crew, hp: Math.round(g.player.hp), maxHp: g.player.maxHp, shots: g.shotsFired, ship: ps.ship ?? ps.shipId, cargo: Object.values(ps.cargo).reduce((a, b) => a + b, 0), avgSpeed: Math.round((speedSum / Math.max(1, speedN)) * 10) / 10, maxSpeed: g.player.handling.maxSpeed };
      return { trace: trace.slice(0, 60), causes, raids, deaths, end, simMinutes: (g.timeSec - startT) / 60, repairGold: repairHp * 2 };
    },
    MINUTES,
  );
  const problemsText = problems.slice(0, 3);
  await page.close();
  return { seed, ...out, problems: problemsText };
}

const server = await startServer();
let browser;
const runs = [];
try {
  browser = await launchBrowser();
  for (const seed of SEEDS) {
    const t0 = Date.now();
    const r = await runSeed(browser, seed);
    const done = r.raids.filter((x) => x.outcome !== 'aborted');
    console.log(`tohum ${seed}: ${r.raids.length} yağma (${r.raids.filter((x) => x.outcome === 'boarded').length} borda), ölüm ${r.deaths}, ${r.simMinutes.toFixed(1)} sim-dk, ${((Date.now() - t0) / 1000).toFixed(0)} sn gerçek${r.problems.length ? ' | uyarı: ' + r.problems.join(' | ') : ''}`);
    const val = done.reduce((a, x) => a + x.value, 0);
    const avg = (f) => (done.length ? (done.reduce((a, x) => a + f(x), 0) / done.length).toFixed(0) : '-');
    console.log(`   son durum ${JSON.stringify(r.end)} | yağma değeri ${val.toFixed(0)} | ort. arama ${avg((x) => x.find)} sn, çatışma ${avg((x) => x.fight)} sn, hasar ${avg((x) => x.dmg)} | iptal ${r.raids.length - done.length} | ölüm sebepleri ${JSON.stringify(r.causes).slice(0, 200)}`);
    runs.push(r);
  }
} finally {
  await browser?.close();
  server.stop();
}
mkdirSync(path.join(ROOT, 'e2e', 'out'), { recursive: true });
writeFileSync(path.join(ROOT, 'e2e', 'out', 'bot-raw.json'), JSON.stringify({ minutesPerSeed: MINUTES, runs, at: new Date().toISOString() }, null, 2));
console.log('Kaydedildi: e2e/out/bot-raw.json');
await sleep(0);
