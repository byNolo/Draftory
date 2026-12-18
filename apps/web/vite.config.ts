import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import eras from '../../contracts/mlb-eras-v1.json' with { type: 'json' };
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  function asset(path: string, prefix: string, year: number) {
    const source = readFileSync(
      new URL(
        '../../target/simulation-2/' + path + year + '.json',
        import.meta.url,
      ),
    );
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
    return {
      year,
      source,
      fileName: 'assets/' + prefix + year + '-' + hash + '.json',
    };
  }
  const files =
    mode === 'simulation2'
      ? eras.years.map((year) => asset('pitching/sim2-', 'sim2-', year))
      : [];
  const stats = files.map(({ year }) =>
    asset('advanced/stats-', 'stats-', year),
  );
  return {
    define: {
      __MLB_STATS__: JSON.stringify(
        Object.fromEntries(stats.map((f) => [f.year, '/' + f.fileName])),
      ),
      __MLB_BUNDLES__: JSON.stringify(
        Object.fromEntries(files.map((f) => [f.year, '/' + f.fileName])),
      ),
    },
    plugins: [
      react(),
      {
        name: 'mlb-bundles',
        generateBundle() {
          for (const { fileName, source } of [...files, ...stats])
            this.emitFile({ type: 'asset', fileName, source });
        },
      },
    ],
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
  };
});
