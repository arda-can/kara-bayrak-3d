import './ui/styles.css';
import { Game } from './game';
import { isWater } from './world/land';

const container = document.getElementById('game')!;
const ui = document.getElementById('ui')!;

// F1 paneli, window.game ve ?autostart yalnızca geliştirmede veya ?debug ile açılır.
const params = new URLSearchParams(location.search);
const debug = import.meta.env.DEV || params.has('debug');

if (debug && params.has('seed')) Game.seed = Number(params.get('seed'));

try {
  const game = new Game(container, ui, { debug });
  game.start();

  if (debug) {
    (window as unknown as { game: Game }).game = game;
    (window as unknown as { isWater: typeof isWater }).isWater = isWater; // bot/testler için
    if (params.has('autostart')) game.newGame();
  }
  // Çevrimdışı oynanış ve "ana ekrana ekle" için (yalnızca üretim derlemesinde; otomatik testlerde değil)
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.webdriver) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
} catch (err) {
  console.error(err);
  const box = document.createElement('div');
  box.className = 'fatal';
  box.textContent = `Oyun başlatılamadı: ${err instanceof Error ? err.message : String(err)}. Tarayıcında WebGL açık mı?`;
  document.body.appendChild(box);
}
