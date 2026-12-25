import { describe, expect, it } from 'vitest';
import { AdaptiveScale, SCALE_STEPS } from './adaptive';

/** sec saniye boyunca fps hızında kare gönderir; ölçeğin kaç kez değiştiğini döndürür. */
const run = (a: AdaptiveScale, fps: number, sec: number) => {
  let changes = 0;
  for (let i = 0; i < fps * sec; i++) if (a.sample(1 / fps)) changes++;
  return changes;
};

describe('uyarlanan çözünürlük', () => {
  it('60 kare/sn akıyorsa dokunmaz', () => {
    const a = new AdaptiveScale();
    expect(run(a, 60, 120)).toBe(0);
    expect(a.scale).toBe(1);
  });

  it('yavaş kalırsa 10 saniye içinde bir kademe iner, en alt kademede durur', () => {
    const a = new AdaptiveScale();
    run(a, 15, 10);
    expect(a.scale).toBeLessThan(1);
    run(a, 25, 120);
    expect(a.scale).toBe(SCALE_STEPS.at(-1));
  });

  it('kısa yavaşlama ve tek takılma çözünürlüğü düşürmez', () => {
    const a = new AdaptiveScale();
    run(a, 60, 5);
    run(a, 30, 2);
    run(a, 60, 5);
    for (let i = 0; i < 50; i++) {
      a.sample(0.2);
      run(a, 60, 1);
    }
    expect(a.scale).toBe(1);
  });

  it('çok yavaş cihazda (5 kare/sn) da iner: her kare takılma sayılmaz', () => {
    const a = new AdaptiveScale();
    run(a, 5, 15);
    expect(a.scale).toBeLessThan(1);
  });

  it('30 kareye kilitli telefonda düşürmek işe yaramaz: tam çözünürlüğe döner ve bırakır', () => {
    const a = new AdaptiveScale();
    run(a, 30, 60);
    expect(a.scale).toBe(1);
    expect(run(a, 30, 300)).toBe(0);
    a.reset();
    expect(run(a, 30, 6)).toBe(1);
  });

  it('rahatlayınca bir kez geri çıkar; yine yavaşlarsa bir daha denemez', () => {
    const a = new AdaptiveScale();
    run(a, 30, 6);
    expect(a.scale).toBe(SCALE_STEPS[1]);
    run(a, 60, 40);
    expect(a.scale).toBe(1);
    run(a, 30, 6);
    expect(a.scale).toBe(SCALE_STEPS[1]);
    expect(run(a, 60, 300)).toBe(0);
  });

  it('50 kare/sn arada kalır: ne iner ne çıkar (gidip gelmesin)', () => {
    const a = new AdaptiveScale();
    run(a, 30, 6);
    expect(run(a, 50, 120)).toBe(0);
  });
});
