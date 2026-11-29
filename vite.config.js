import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  // `npm run dev` serves the app; `npm run dev:api` runs the Worker on 8787.
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { target: 'es2022', sourcemap: false },
});
