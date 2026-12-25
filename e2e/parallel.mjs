// `npm run e2e:all`: bütün uçtan uca testleri aynı anda çalıştırır; her grubun kendi portu ve Chrome'u vardır.
// Senaryolar birbirinden bağımsızdır; kontrol sayısı tek tek çalıştırmayla (`npm run e2e`) aynıdır.
// Yük, önceki koşudaki sürelere göre (e2e/out/sureler.json) gruplara eşit dağıtılır.
// Kullanım: node e2e/parallel.mjs [grup sayısı=6]   (mobil test ayrıca kendi grubunda koşar)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TIMES = path.join(HERE, 'out', 'sureler.json');
const groups = Math.max(1, Math.min(8, Number(process.argv[2] ?? 6)));
const count = (readFileSync(path.join(HERE, 'run.mjs'), 'utf8').match(/^scenario\(/gm) ?? []).length;
const times = existsSync(TIMES) ? JSON.parse(readFileSync(TIMES, 'utf8')) : {};
const cost = (i) => times[i] ?? 15;

// En uzun senaryodan başlayarak o an en boş gruba ver
const bins = Array.from({ length: groups }, () => ({ ids: [], sum: 0 }));
for (const i of Array.from({ length: count }, (_, k) => k).sort((a, b) => cost(b) - cost(a))) {
  const b = bins.reduce((m, x) => (x.sum < m.sum ? x : m));
  b.ids.push(i);
  b.sum += cost(i);
}
const jobs = bins.filter((b) => b.ids.length).map((b, k) => ({ name: `masaüstü ${k + 1}`, args: ['run.mjs', `#${b.ids.join(',')}`] }));
jobs.push({ name: 'mobil', args: ['mobile.mjs'] });

const t0 = Date.now();
const run = (job, i) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(HERE, job.args[0]), ...job.args.slice(1)], {
      env: { ...process.env, E2E_PORT: String(4181 + i) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ ...job, code, out, sec: (Date.now() - t0) / 1000 }));
  });

const results = await Promise.all(jobs.map(run));
let bad = 0;
let total = 0;
for (const r of results) {
  const lines = r.out.split('\n');
  const fails = lines.filter((l) => /^\s*(FAIL|✗)/.test(l));
  const passes = lines.filter((l) => /^\s*(PASS|✓)/.test(l)).length;
  for (const l of lines) {
    const m = /^\s*@(\d+) ([\d.]+)/.exec(l);
    if (m) times[m[1]] = Number(m[2]);
  }
  total += passes;
  if (r.code !== 0) bad++;
  console.log(`${r.code === 0 ? '✓' : '✗'} ${r.name}: ${passes} geçti, ${fails.length} kaldı (${r.sec.toFixed(0)} sn)`);
  for (const f of fails) console.log(`   ${f.trim()}`);
  if (r.code !== 0 && fails.length === 0) console.log(lines.slice(-12).join('\n'));
}
mkdirSync(path.dirname(TIMES), { recursive: true });
writeFileSync(TIMES, JSON.stringify(times));
console.log(`${total} kontrol geçti · toplam ${((Date.now() - t0) / 1000).toFixed(0)} sn`);
process.exit(bad ? 1 : 0);
