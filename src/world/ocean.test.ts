import { describe, expect, it } from 'vitest';
import type { DataTexture, MeshPhongMaterial } from 'three';
import { GRID_H, GRID_W, latToZ, lonToX } from './geo';
import { rawSdf } from './land';
import { Ocean } from './ocean';

describe('kıyı suyu: kara alanı dokusu', () => {
  it('okyanus tüm Akdeniz için tek bir kara dokusu kullanır; kara ve deniz doğru kodlanır', () => {
    const ocean = new Ocean();
    const mat = ocean.mesh.material as MeshPhongMaterial;
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' } as Parameters<typeof mat.onBeforeCompile>[0];
    mat.onBeforeCompile(shader, {} as Parameters<typeof mat.onBeforeCompile>[1]);
    const tex = shader.uniforms.uLand.value as DataTexture;
    expect(tex.image.width).toBe(GRID_W);
    expect(tex.image.height).toBe(GRID_H);
    const data = tex.image.data as Uint8Array;
    const cell = (lon: number, lat: number) => {
      const gx = Math.floor((lonToX(lon) + GRID_W * 8) / 16);
      const gz = Math.floor((latToZ(lat) + GRID_H * 8) / 16);
      return gz * GRID_W + gx;
    };
    // sdf = v*2 - 400: İber içi karada (> 0), Tiren denizi denizde (< 0)
    expect(data[cell(-4, 40)] * 2 - 400).toBeGreaterThan(0);
    expect(data[cell(11.5, 40)] * 2 - 400).toBeLessThan(0);
    // Kıyıya yakın hücreler ham alanla 2 birim içinde uyumlu
    const sdf = rawSdf();
    const i = cell(11.5, 40);
    if (sdf[i] > -400) expect(Math.abs(data[i] * 2 - 400 - sdf[i])).toBeLessThanOrEqual(1.01);
    ocean.mesh.geometry.dispose();
    mat.dispose();
  });
});
