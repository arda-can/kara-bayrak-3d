import { describe, expect, it } from 'vitest';
import { falloff, MAX_DIST, panFor, Sfx } from './sfx';

describe('ses efektleri', () => {
  it('uzak top kısık ve boğuk, çok uzak top duyulmaz', () => {
    const near = falloff(20)!;
    const mid = falloff(400)!;
    expect(near.gain).toBeGreaterThan(mid.gain);
    expect(near.cutoff).toBeGreaterThan(mid.cutoff * 2);
    expect(falloff(MAX_DIST + 1)).toBeNull();
  });

  it('iskele (sol) bordadaki ses soldan, sancak sağdan, öndeki ortadan gelir', () => {
    const heading = 0.7;
    const at = (a: number) => ({ x: Math.sin(a) * 100, z: Math.cos(a) * 100 });
    const port = at(heading + Math.PI / 2);
    const star = at(heading - Math.PI / 2);
    const ahead = at(heading);
    expect(panFor(port.x, port.z, 0, 0, heading)).toBeLessThan(-0.5);
    expect(panFor(star.x, star.z, 0, 0, heading)).toBeGreaterThan(0.5);
    expect(Math.abs(panFor(ahead.x, ahead.z, 0, 0, heading))).toBeLessThan(0.05);
  });

  it('tarayıcı dışında (ses yok) hata vermeden sessiz kalır', () => {
    const s = new Sfx(() => 1, () => ({ x: 0, z: 0, yaw: 0 }));
    expect(() => {
      s.cannon(10, 0, true);
      s.hit(0, 0);
      s.splash(0, 0, 3);
      s.thud(0, 0);
    }).not.toThrow();
    expect(s.running).toBe(false);
  });
});
