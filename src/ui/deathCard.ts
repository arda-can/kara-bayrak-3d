import { button, el, fmt } from './dom';

export interface DeathOffer {
  goldLost: number;
  cargoLost: number;
  /** Reklam izlenip ödül kazanılınca çağrılır. */
  onWatch: () => Promise<boolean>;
  /** Cezayla limanda devam. */
  onContinue: () => void;
}

/** Batınca çıkan seçim kartı: ödüllü reklamla kayıpları geri al ya da cezayla devam et. */
export class DeathCard {
  private root: HTMLElement | null = null;

  constructor(private parent: HTMLElement) {}

  get open(): boolean {
    return this.root !== null;
  }

  show(o: DeathOffer): void {
    this.hide();
    const root = el('div', 'death-card', undefined, this.parent);
    this.root = root;
    const card = el('div', 'parchment', undefined, root);
    el('h2', '', 'Gemin batıyor!', card);
    const loss: string[] = [];
    if (o.goldLost > 0) loss.push(`${fmt(o.goldLost)} altın`);
    if (o.cargoLost > 0) loss.push(`${o.cargoLost} mal`);
    el('p', '', loss.length ? `Kaybın: ${loss.join(' ve ')}.` : 'Gemin yarı canla limanda onarılacak.', card);
    const row = el('div', 'death-actions', undefined, card);
    const watch = button(
      '📺 Reklam izle: kayıpları geri al, tam canla başla',
      async () => {
        watch.disabled = true;
        cont.disabled = true;
        watch.textContent = 'Reklam açılıyor…';
        const ok = await o.onWatch();
        if (!ok) {
          watch.textContent = 'Reklam izlenmedi';
          cont.disabled = false;
        }
      },
      'btn primary',
      row,
    );
    const cont = button('Limanda devam et', () => o.onContinue(), 'btn', row);
  }

  hide(): void {
    this.root?.remove();
    this.root = null;
  }
}
