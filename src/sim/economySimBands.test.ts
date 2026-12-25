import { describe, expect, it } from 'vitest';
import { BUNDLES, POLICIES, percentile, simulate, type Strategy } from './economySim';

// economySim.test.ts'in en ağır testi: ayrı dosyada, diğerleriyle aynı anda koşar.
const run = (strategy: Strategy, bundle: keyof typeof BUNDLES, seed: number, policy = POLICIES[0]) =>
  simulate({ strategy, policy, assumptions: BUNDLES[bundle], seed, maxMinutes: 200 });

describe('ekonomi simülatörü: varsayım bantları', () => {
  it('iyimser varsayımlar kötümserden geç değildir (ortanca, 5 tohum)', () => {
    for (const s of ['raider', 'mixed'] as const) {
      const med = (b: keyof typeof BUNDLES) => percentile(Array.from({ length: 5 }, (_, i) => run(s, b, i + 1).shipMinutes.brigantine ?? 999), 0.5);
      expect(med('optimistic'), s).toBeLessThanOrEqual(med('pessimistic'));
    }
  });
});
