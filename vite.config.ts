import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Göreli yollar: GitHub Pages alt klasöründe ve Android (TWA) içinde aynı derleme çalışır
  base: './',
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // CI makineleri yavaş: dünya kurulumu (kara maskesi) birkaç saniye sürebilir
    testTimeout: 30000,
  },
});
