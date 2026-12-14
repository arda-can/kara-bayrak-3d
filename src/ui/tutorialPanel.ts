import { device } from './device';
import type { TutorialStep } from '../logic/tutorial';
import { button, el } from './dom';

/** Ekranın solunda küçük "Kaptan Notları" paneli. */
export class TutorialPanel {
  private readonly root: HTMLElement;
  private readonly count: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly pips: HTMLElement;

  constructor(
    parent: HTMLElement,
    onSkip: () => void,
  ) {
    this.root = el('div', 'tutorial panel', undefined, parent);
    this.root.hidden = true;
    const head = el('div', 'tutorial-head', undefined, this.root);
    el('span', 'tutorial-kicker', 'Kaptan Notları', head);
    this.count = el('span', 'tutorial-count', '', head);
    this.title = el('div', 'tutorial-title', '', this.root);
    this.text = el('div', 'tutorial-text', '', this.root);
    this.pips = el('div', 'tutorial-pips', undefined, this.root);
    button('Öğreticiyi atla', onSkip, 'btn small tutorial-skip', this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(step: TutorialStep, index: number, total: number): void {
    this.root.hidden = false;
    this.count.textContent = `${index + 1}/${total}`;
    this.title.textContent = step.title;
    this.text.textContent = device.touch && step.touchText ? step.touchText : step.text;
    this.pips.replaceChildren();
    for (let i = 0; i < total; i++) el('i', `pip${i < index ? ' on' : ''}${i === index ? ' now' : ''}`, undefined, this.pips);
    // Yeni adım gelince kısa vurgu
    this.root.classList.remove('flash');
    void this.root.offsetWidth;
    this.root.classList.add('flash');
  }

  hide(): void {
    this.root.hidden = true;
  }
}
