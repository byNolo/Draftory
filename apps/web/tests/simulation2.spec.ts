import { test, expect } from '@playwright/test';
import { nativeDashboard } from './helpers';

for (const year of [2025, 2024, 2016]) {
  test('Simulation 2.1 ' + year, async ({ page }, info) => {
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args: unknown[]) {
        if (message.type === 'simulate')
          Object.assign(window, { season: message.inputJson });
        return Reflect.apply(send, this, [message, ...args]);
      };
    });
    await page.goto('/');
    await page
      .getByRole('button', {
        name: Math.floor(year / 10) * 10 + 's',
        exact: true,
      })
      .click();
    await page.getByRole('radio', { name: String(year) }).check();
    await page.getByText('Start your draft').click();
    const pick = page.locator('.pick-button').first();
    await expect(pick).toBeEnabled({ timeout: 20000 });
    await expect(page.locator('.sim2-scout').first()).toBeVisible();
    await page.screenshot({
      path: 'target/simulation-2/offers-' + info.project.name + '.png',
    });
    await page.locator('.offer select').first().selectOption('DH');
    for (let i = 0; i < 9; i++) await pick.click();
    const at = (pos: string) =>
      page.locator('.fielder[data-position="' + pos + '"]');
    await at('C').click();
    await at('DH').click();
    await page
      .getByRole('button', { name: /^Move .* down$/ })
      .first()
      .click();
    await page.reload();
    await page.getByText('Simulate 162-game season').click();
    await expect(page.locator('.scoreboard h2')).toBeVisible({
      timeout: 30000,
    });
    const input = await page.evaluate(() =>
      JSON.parse((window as unknown as { season: string }).season),
    );
    const result = nativeDashboard(input);
    expect(input.schemaVersion).toBe('1.6.0');
    expect(input.config.defense.assignments[0].battingProfileId).toBe(
      input.userTeam.lineup[8].profileId,
    );
    await expect(page.locator('.scoreboard h2')).toHaveText(
      result.wins + '–' + result.losses,
    );
    const table = page.locator('#season-batting + .batting-scroll');
    for (const label of ['SB', 'CS', 'SF', 'SH'])
      await expect(
        table.getByRole('columnheader', { name: label, exact: true }),
      ).toBeVisible();
    await expect(table.locator('tfoot [data-stat=SB]')).toHaveText(
      String(result.batting.totals.stolenBases ?? 0),
    );
    await expect(table.locator('tfoot [data-stat=CS]')).toHaveText(
      String(result.batting.totals.caughtStealing ?? 0),
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: 'target/simulation-2/results-' + info.project.name + '.png',
    });
    await page.getByText('Start a new draft', { exact: true }).click();
    await expect(pick).toBeEnabled();
  });
}
