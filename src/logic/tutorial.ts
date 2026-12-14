import { angleDiff } from './mathx';

export interface TutorialStep {
  id: 'sail' | 'steer' | 'wind' | 'fire' | 'plunder' | 'port';
  title: string;
  text: string;
  /** Dokunmatik cihazda gösterilen metin. */
  touchText?: string;
}

/** Kısa öğretici: 6 adım, hepsi oyuncunun gerçekten yaptığı şeyle ilerler. */
export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'sail', title: 'Yelkeni aç', text: 'W tuşuyla yelken aç, S ile kıs. Üç kademe var: dur, yarım, tam.', touchText: 'Sol alttaki Yelken + ile yelken aç, − ile kıs. Üç kademe var: dur, yarım, tam.' },
  { id: 'steer', title: 'Dümen', text: 'A ve D ile dümeni çevir. Kamera geminin arkasında kalır, döndükçe ekran da döner.', touchText: 'Sol alttaki dümeni sola ya da sağa sürükle. Kamera geminin arkasında kalır, döndükçe ekran da döner.' },
  { id: 'wind', title: 'Rüzgâr', text: 'Rüzgârı arkana alırsan en hızlı gidersin. Alttaki pusulada ok, rüzgârın estiği yönü gösterir.' },
  { id: 'fire', title: 'Borda ateşi', text: 'Toplar yalnızca yanlardan ateşlenir: Q sol, E sağ. Düşman geminin yan tarafına gelsin, hareketliyse biraz önünü hedefle.', touchText: 'Toplar yalnızca yanlardan ateşlenir: sağ alttaki Sol ve Sağ düğmeleri. Düşman geminin yan tarafına gelsin, hareketliyse biraz önünü hedefle.' },
  { id: 'plunder', title: 'Yağma', text: 'Canı azalan düşman beyaz bayrak çeker. Yanına yaklaş ve F ile borda et: ganimetin tamamı senin. Batırırsan yarısı denizde kalır.', touchText: 'Canı azalan düşman beyaz bayrak çeker. Yanına yaklaş ve Yağmala düğmesine bas: ganimetin tamamı senin. Batırırsan yarısı denizde kalır.' },
  { id: 'port', title: 'Liman', text: 'Ganimeti limanda sat: adaya yaklaşıp yavaşla (S). Pazar, tersane ve onarım menüsü kendiliğinden açılır.', touchText: 'Ganimeti limanda sat: limana yaklaşıp yelkeni kıs. Pazar, tersane ve onarım menüsü kendiliğinden açılır.' },
];

/** Bir adımın en az bu kadar görünür kalması (saniye): hızlı geçilen adımlar göz kırpmasın. */
export const MIN_STEP_TIME = 1.5;
/** "Rüzgâr" adımı bu sürede kendiliğinden geçer. */
export const WIND_STEP_TIMEOUT = 15;
export const TURN_GOAL = 0.6;

export interface TutorialProgress {
  dt: number;
  sail: number;
  heading: number;
  /** Anlık hız / azami hız. */
  speedFrac: number;
  shotsFired: number;
  plundered: number;
  portVisits: number;
}

export class TutorialState {
  index = 0;
  private elapsed = 0;
  private turned = 0;
  private lastHeading: number | null = null;
  private skipped = false;

  constructor(private readonly base: { shots: number; plundered: number; ports: number }) {}

  get done(): boolean {
    return this.skipped || this.index >= TUTORIAL_STEPS.length;
  }

  get step(): TutorialStep | null {
    return this.done ? null : TUTORIAL_STEPS[this.index];
  }

  skip(): void {
    this.skipped = true;
  }

  private satisfied(p: TutorialProgress): boolean {
    switch (TUTORIAL_STEPS[this.index].id) {
      case 'sail':
        return p.sail >= 1;
      case 'steer':
        return this.turned >= TURN_GOAL;
      case 'wind':
        return p.speedFrac >= 0.85 || this.elapsed >= WIND_STEP_TIMEOUT;
      case 'fire':
        return p.shotsFired > this.base.shots;
      case 'plunder':
        return p.plundered > this.base.plundered;
      case 'port':
        return p.portVisits > this.base.ports;
    }
  }

  /** Dönen değer: adım değişti mi (arayüzü tazelemek için). */
  update(p: TutorialProgress): boolean {
    if (this.done) return false;
    if (this.lastHeading !== null) this.turned += Math.abs(angleDiff(p.heading, this.lastHeading));
    this.lastHeading = p.heading;
    this.elapsed += p.dt;
    if (this.elapsed >= MIN_STEP_TIME && this.satisfied(p)) {
      this.index++;
      this.elapsed = 0;
      this.turned = 0;
      return true;
    }
    return false;
  }
}

const KEY = 'karaBayrak.tutorial';

export function isTutorialDone(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(KEY) === 'done';
  } catch {
    return false;
  }
}

export function setTutorialDone(storage: Pick<Storage, 'setItem' | 'removeItem'> | null, done: boolean): void {
  try {
    if (done) storage?.setItem(KEY, 'done');
    else storage?.removeItem(KEY);
  } catch {
    /* yok say */
  }
}
