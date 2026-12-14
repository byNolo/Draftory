import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  ...(mode === 'simulation2'
    ? {
        publicDir: fileURLToPath(
          new URL('../../target/simulation-2/preview/', import.meta.url),
        ),
      }
    : {}),
  worker: { format: 'es' },
  build: {
    // Player shards must remain lazy downloads, including those below 4 KB.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
        ...(mode === 'diagnostics'
          ? {
              diagnostics: fileURLToPath(
                new URL('./dev/index.html', import.meta.url),
              ),
            }
          : {}),
      },
    },
  },
  server: {
    proxy: {
      '/api': process.env.DRAFTORY_API_TARGET ?? 'http://127.0.0.1:8787',
    },
  },
  preview: {
    proxy: {
      '/api': process.env.DRAFTORY_API_TARGET ?? 'http://127.0.0.1:8787',
    },
  },
}));
