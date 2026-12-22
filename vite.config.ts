import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    root: 'client', plugins: [react(), tailwindcss()],
    server: { host: '127.0.0.1', port: Number(env.WEB_PORT || 5173), strictPort: true, proxy: { '/api': `http://127.0.0.1:${Number(env.API_PORT || 8787)}` } },
    build: { outDir: '../dist/client', emptyOutDir: true },
    worker: { format: 'es' }
  };
});
