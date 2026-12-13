import { test, expect, type Page } from '@playwright/test';
import { editions } from '../src/mlb/editions';
import { nativeResult } from './helpers';

async function play(page: Page, alternate = false) {
  for (let i = 0; i < 9; i++) {
    const offers = page.locator('.pick-button');
    await offers.first().waitFor();
    await offers.nth(alternate && i === 0 ? 1 : 0).click();
  }
  await page.getByRole('button', { name: 'Simulate 162-game season' }).click();
  await expect(page.locator('.scoreboard h2')).toBeVisible();
}

test('public surface excludes developer routes, tools and API', async ({
  page,
  request,
}) => {
  for (const path of [
    '/dev',
    '/dev/',
    '/api/health',
    '/missing.json',
    '/.assetsignore',
  ])
    expect((await request.get(path)).status()).toBe(404);
  const response = await page.goto('/?playtest=1');
  expect(response?.headers()['content-security-policy']).toContain(
    'wasm-unsafe-eval',
  );
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.getByLabel('MLB season')).toHaveValue('2025');
  await expect(page.getByText(/playtest|debug|seed|harness/i)).toHaveCount(0);
});
for (const { year } of editions)
  test(`${year} public draft, native parity and comparison`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args: unknown[]) {
        if (message.type === 'simulate')
          Object.assign(window, { season: message.inputJson });
        return Reflect.apply(send, this, [message, ...args]);
      };
    });
    await page.goto('/?playtest=1');
    await page.getByLabel('MLB season').selectOption(String(year));
    await page.getByText('Start your draft').click();
    await expect(page.locator('.pick-button').first()).toBeEnabled();
    await expect(page.getByText(/playtest|debug|seed|harness/i)).toHaveCount(0);
    expect(
      urls.filter(
        (u) => u.includes('/players-') && !u.includes('players-' + year),
      ),
    ).toEqual([]);
    await play(page);
    const input = await page.evaluate(() =>
      JSON.parse((window as unknown as { season: string }).season),
    );
    const native = nativeResult(input);
    expect(input.userTeam.id).toBe('draft:' + year);
    await expect(page.locator('.scoreboard h2')).toHaveText(
      `${native.wins}–${native.losses}`,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `target/mlb-${year}-${info.project.name}.png`,
    });
    if (year === 2025) {
      await page.getByText('Redraft this challenge').click();
      await page.reload();
      await play(page, true);
      await expect(page.locator('.rematch')).toContainText('Previous record');
      await page.getByText('Play another season').click();
      await expect(page.locator('.scoreboard h2')).toBeVisible();
      await expect(page.locator('.rematch')).not.toContainText(
        'Previous record',
      );
    }
    expect(urls.filter((u) => u.includes('/api/'))).toEqual([]);
    expect(errors).toEqual([]);
  });
