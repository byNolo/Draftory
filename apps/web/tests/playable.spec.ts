import { test, expect, type Page } from '@playwright/test';
import { SAVE_KEY } from '../src/mlb/game/save';
import { nativeResult } from './helpers';
import type { WorkerRequest, WorkerResponse } from '../src/workers/protocol';

type Run = {
  request: Extract<WorkerRequest, { type: 'simulate' }>;
  response: Extract<WorkerResponse, { type: 'result' }>;
};

async function captureWorker(page: Page) {
  await page.addInitScript(() => {
    const runs: unknown[] = [];
    (window as unknown as { gameRuns: unknown[] }).gameRuns = runs;
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      message: unknown,
      ...args: unknown[]
    ) {
      const m = message as { type?: string; requestId?: string };
      if (m.type === 'simulate') {
        const listener = (event: MessageEvent) => {
          if (event.data.requestId === m.requestId) {
            runs.push({ request: message, response: event.data });
            this.removeEventListener('message', listener);
          }
        };
        this.addEventListener('message', listener);
      }
      return Reflect.apply(original, this, [message, ...args]);
    };
  });
}

const runs = (page: Page) =>
  page.evaluate(() => (window as unknown as { gameRuns: Run[] }).gameRuns);

async function finishDraft(page: Page) {
  for (let round = 0; round < 9; round++) {
    const pick = page.getByRole('button', { name: /^Draft / }).first();
    if (!(await pick.count())) break;
    await pick.click();
  }
  await expect(
    page.getByRole('button', { name: 'Simulate 162-game season', exact: true }),
  ).toBeVisible();
}

test('real historical draft, restore, order, WASM season, replay and reset without an API', async ({
  page,
}, info) => {
  const errors: string[] = [];
  await captureWorker(page);
  const apiRequests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (route) => {
    apiRequests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  await page.getByLabel('MLB season').selectOption('2024');
  await page.getByRole('button', { name: 'Start your draft' }).click();
  const picks = page.getByRole('button', { name: /^Draft / });
  await expect(picks.first()).toBeEnabled();
  await expect(page.locator('.offer').first()).toContainText('historical PA');
  const name = await picks.first().textContent();
  await picks.first().click();
  await page
    .getByRole('button', { name: 'Undo last pick', exact: true })
    .click();
  await expect(picks.first()).toHaveText(name!);
  await picks.first().click();
  await page.reload();
  await expect(page.getByLabel('Your lineup', { exact: true })).toContainText(
    '1 / 9',
  );
  await finishDraft(page);
  const list = page.getByRole('list', { name: 'Batting order' });
  const original = await list.locator('li').allTextContents();
  await list
    .getByRole('button', { name: /^Move .* down$/ })
    .first()
    .click();
  const reordered = await list.locator('li').allTextContents();
  expect(reordered).not.toEqual(original);
  await page.reload();
  await expect
    .poll(() => list.locator('li').allTextContents())
    .toEqual(reordered);
  await page
    .getByRole('button', { name: 'Simulate 162-game season', exact: true })
    .click();
  const results = page.getByRole('region', {
    name: 'Simulated season results',
    exact: true,
  });
  await expect(results).toBeVisible();
  const [firstRun] = await runs(page);
  const input = JSON.parse(firstRun.request.inputJson);
  const selectedOrder = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).battingOrder,
    SAVE_KEY,
  );
  expect(input.userTeam.lineup.map((p: { id: string }) => p.id)).toEqual(
    selectedOrder.map((id: string) => `draft:2024:${id}`),
  );
  const native = nativeResult(input);
  expect(firstRun.response.batting!.batters).toEqual(native.team.batters);
  expect(firstRun.response.dashboard!.games.map((g) => g.score)).toEqual(
    native.games.map((g: { score: number[] }) => g.score),
  );
  expect(firstRun.response.summary.wins).toEqual(native.wins);
  await expect(
    page
      .getByRole('region', { name: 'Game results table', exact: true })
      .locator('tbody tr'),
  ).toHaveCount(162);
  const firstRecord = await results.locator('.scoreboard h2').textContent();
  const firstBatting = await results
    .locator('.batting-scroll tbody')
    .first()
    .textContent();
  const firstSeed = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).seasonSeed,
    SAVE_KEY,
  );
  await page.getByText('Season seed and model notes', { exact: true }).click();
  await page
    .getByRole('button', { name: 'Replay this season seed', exact: true })
    .click();
  await expect(page.locator('.feedback')).toContainText('Season complete');
  await expect.poll(async () => (await runs(page)).length).toBe(2);
  expect((await runs(page))[1].response.summary).toEqual(
    firstRun.response.summary,
  );
  expect((await runs(page))[1].response.batting).toEqual(
    firstRun.response.batting,
  );
  expect(await results.locator('.scoreboard h2').textContent()).toEqual(
    firstRecord,
  );
  expect(
    await results.locator('.batting-scroll tbody').first().textContent(),
  ).toEqual(firstBatting);
  await page
    .getByRole('button', { name: 'Simulate same team', exact: true })
    .click();
  await expect
    .poll(async () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).seasonSeed,
        SAVE_KEY,
      ),
    )
    .not.toEqual(firstSeed);
  await expect(page.locator('.feedback')).toContainText('Season complete');
  await page.screenshot({
    path: `target/playable-results/season-${info.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole('button', { name: 'Edit batting order', exact: true })
    .click();
  expect(await list.locator('li').allTextContents()).toEqual(reordered);
  await page
    .getByRole('button', { name: 'Start a new draft', exact: true })
    .click();
  await expect(page.getByLabel('Your lineup', { exact: true })).toContainText(
    '0 / 9',
  );
  await expect(results).toHaveCount(0);
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test('2025 selection and corrupted save recover without backend services', async ({
  page,
}) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, '{corrupt'),
    SAVE_KEY,
  );
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('could not be restored');
  await page.getByLabel('MLB season').selectOption('2025');
  await page.getByRole('button', { name: 'Start your draft' }).click();
  await expect(page.locator('.league-tag')).toContainText('2025');
  await expect(page.locator('.offers')).toBeVisible();
  await expect(page.getByText(/historical batting/i)).toHaveCount(0);
  await finishDraft(page);
  await page
    .getByRole('button', { name: 'Simulate 162-game season', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'Simulated season results', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/simulated 2025 environment/)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('temporary catalog failure preserves the saved team until reload succeeds', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('MLB season').selectOption('2024');
  await page.getByRole('button', { name: 'Start your draft' }).click();
  await page
    .getByRole('button', { name: /^Draft / })
    .first()
    .click();
  await expect(page.getByLabel('Your lineup', { exact: true })).toContainText(
    '1 / 9',
  );
  const saved = await page.evaluate(
    (key) => localStorage.getItem(key),
    SAVE_KEY,
  );
  await page.route('**/assets/mlb-draft-2024-*.json', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText(
    'Your saved game is safe',
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY),
  ).toEqual(saved);
  await page.unroute('**/assets/mlb-draft-2024-*.json');
  await page
    .getByRole('button', { name: 'Retry saved game', exact: true })
    .click();
  await expect(page.getByLabel('Your lineup', { exact: true })).toContainText(
    '1 / 9',
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
});
