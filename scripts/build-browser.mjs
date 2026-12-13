// Repackage pinned offline publications. Never downloads or provisions resources.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const localPython = resolve(
  root,
  'data/pipeline/.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);
function ready(manifest, catalog) {
  try {
    const saved = JSON.parse(readFileSync(manifest));
    return (
      saved.schemaVersion === '1.0.0' &&
      saved.catalogId === catalog.id &&
      saved.sourceSqlSha256 === catalog.sourceSqlSha256 &&
      Object.keys(saved.players).length === catalog.players.length &&
      Object.values(saved.players).every(
        (digest) =>
          typeof digest === 'string' &&
          /^[a-f0-9]{64}$/.test(digest) &&
          existsSync(resolve(manifest, '..', `${digest}.json`)),
      )
    );
  } catch {
    return false;
  }
}
const editions = JSON.parse(
  readFileSync(resolve(root, 'contracts/mlb-editions-v1.json')),
).editions;
for (const { year, catalogId } of editions) {
  const generated = resolve(root, 'apps/web/src/generated');
  const folder = year === 2016 ? generated : resolve(root, 'data/publications');
  if (year === 2016 && !existsSync(resolve(folder, 'mlb-draft-2016-v2.json'))) {
    execFileSync(
      existsSync(localPython) ? localPython : 'python',
      ['-m', 'draftory_data.edition_2025', '--year', '2016'],
      {
        cwd: resolve(root, 'data/pipeline'),
        env: { ...process.env, PYTHONPATH: resolve(root, 'data/pipeline/src') },
        windowsHide: true,
        stdio: 'inherit',
      },
    );
  }
  writeFileSync(
    resolve(generated, `players-${year}.ts`),
    `export default import.meta.glob<string>('./browser-${year}/*.json',{query:'?url',import:'default',eager:true});\n`,
  );

  const manifest = resolve(
    root,
    `apps/web/src/generated/browser-${year}/manifest.json`,
  );
  const catalog = JSON.parse(
    readFileSync(resolve(folder, `mlb-draft-${year}-v2.json`)),
  );
  if (catalog.id !== catalogId)
    throw new Error('Unverified MLB catalog ' + year);
  if (ready(manifest, catalog)) continue;
  if (!existsSync(resolve(root, `data/processed/d1-${year}/import.sql`))) {
    throw new Error(
      `Missing verified ${year} publication. Prepare data/processed/d1-${year}/import.sql using docs/PLAYER_DATA_API.md before building the playable game. No demo data is substituted.`,
    );
  }
  execFileSync(
    existsSync(localPython) ? localPython : 'python',
    [
      '-m',
      'draftory_data.browser_publication',
      '--root',
      root,
      '--year',
      String(year),
    ],
    {
      cwd: resolve(root, 'data/pipeline'),
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, PYTHONPATH: resolve(root, 'data/pipeline/src') },
    },
  );
}
