import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
export default defineConfig({
  root: 'web',
  base: '/couple/',
  plugins: [vue()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: { port: 5173, proxy: { '/couple/api': 'http://127.0.0.1:3100' } },
});
