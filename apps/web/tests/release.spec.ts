import { test, expect, type Page } from '@playwright/test';
import { editions } from '../src/mlb/editions';
import { nativeResult, nativeDashboard } from './helpers';

const sim2 = process.env.DRAFTORY_SIMULATION === '2';
async function play(page: Page, alternate = false) {
  for (let i = 0; i < 9; i++) {
    const offers = page.locator('.pick-button');
    await offers.first().waitFor();
    await offers.nth(alternate && i === 0 ? 1 : 0).click();
  }
  if (sim2)
    await expect(page.locator('.batting-stats.with-metrics')).toHaveCount(9);
  await page.getByRole('button', { name: 'Simulate 162-game season' }).click();
  if (!alternate) {
    const reveal = page.locator('.reveal');
    await expect(reveal).toBeVisible({ timeout: 15000 });
    const snapshot = () =>
      reveal.evaluate((el) => ({
        games: Number(
          el.querySelector('.reveal-top span')!.textContent!.split(' ')[1],
        ),
        record: Array.from(el.querySelectorAll('h1 b'), (node) =>
          Number(node.textContent),
        ).reduce((a, b) => a + b, 0),
        width: Number(el.querySelector('clipPath rect')!.getAttribute('width')),
      }));
    const first = await snapshot();
    await expect
      .poll(async () => (await snapshot()).games)
      .toBeGreaterThan(first.games);
    const next = await snapshot();
    expect(next.record).toBe(next.games);
    expect(next.width).toBeGreaterThan(first.width);
    await page.getByRole('button', { name: /Skip to results/ }).click();
  }
  await expect(page.locator('.scoreboard h2')).toBeVisible({ timeout: 15000 });
  const awards = page.locator('.awards article');

  const lines = await page
    .locator('#season-batting + .batting-scroll tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => ({
        name: Array.from(row.querySelector('th')!.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent)
          .join('')
          .replace(/^\d+\. /, '')
          .trim(),
        stats: Array.from(row.querySelectorAll('td'), (cell) =>
          Number(cell.textContent),
        ),
      })),
    );
  const steals = sim2 && lines.some((line) => line.stats[10] > 0);
  await expect(awards).toHaveCount(steals ? 5 : 4);
  const ops = Math.max(...lines.map((line) => line.stats.at(-1)!));
  expect(parseFloat(await awards.first().locator('span').innerText())).toBe(
    ops,
  );
  for (const [index, column] of [5, 2, 8, ...(steals ? [10] : [])].entries()) {
    const high = Math.max(...lines.map((line) => line.stats[column]));
    const winners = lines
      .filter((line) => line.stats[column] === high)
      .map((line) => line.name);
    await expect(awards.nth(index + 1).locator('strong')).toHaveText(
      winners.join(' · '),
    );
  }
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
  if (sim2)
    await expect(page.getByRole('radio', { name: '2025' })).toBeChecked();
  else await expect(page.getByLabel('MLB season')).toHaveValue('2025');
  await expect(page.getByText(/playtest|debug|seed|harness/i)).toHaveCount(0);
});
const releaseYears = editions.map((e) => e.year);
if (sim2) releaseYears.push(2020, 2011, 2000);
for (const year of releaseYears)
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
    if (sim2) {
      const decade = Math.floor(year / 10) * 10;
      await page
        .getByRole('button', { name: decade + 's', exact: true })
        .click();
      await expect(page.getByRole('radio')).toHaveCount(
        decade === 2020 ? 6 : 10,
      );
      await page.getByRole('radio', { name: String(year) }).check();
    } else await page.getByLabel('MLB season').selectOption(String(year));
    if (year === 2020)
      await expect(page.getByText(/60-game season/)).toBeVisible();
    await page.getByText('Start your draft').click();
    await expect(page.locator('.pick-button').first()).toBeEnabled();
    await expect(page.getByText(/playtest|debug|seed|harness/i)).toHaveCount(0);
    expect(
      urls.filter(
        (u) => u.includes('/players-') && !u.includes('players-' + year),
      ),
    ).toEqual([]);
    if (sim2 && !editions.some((e) => e.year === year)) {
      await page.reload();
      await expect(page.locator('.pick-button').first()).toBeEnabled();
      expect(
        urls.filter(
          (u) => /sim2-\d{4}-/.test(u) && !u.includes('sim2-' + year + '-'),
        ),
      ).toEqual([]);
    }
    if (sim2) {
      await expect(page.locator('.offer .ops-index dd').first()).toHaveText(
        /^-?\d+$/,
      );
      await expect(page.locator('.offer .ops-index dt').first()).toHaveText(
        'OPS+',
      );
    }
    await play(page);
    if (sim2) {
      const score = await page.locator('.scoreboard h2').innerText();
      await page.getByRole('link', { name: 'Simulation status' }).click();
      await expect(
        page.getByRole('heading', { name: 'Simulation status' }),
      ).toBeVisible();
      await page.goBack();
      await expect(page.locator('.scoreboard h2')).toBeVisible();
      await expect(page.locator('.scoreboard h2')).toHaveText(score);
    }
    const input = await page.evaluate(() =>
      JSON.parse((window as unknown as { season: string }).season),
    );
    if (sim2) {
      expect(input.schemaVersion).toBe('1.6.0');
      expect(input.modelVersion).toBe('full-league-162-v1');
      expect(input.opponents).toHaveLength(30);
      expect(
        input.opponents.every(
          (team: {
            lineup: {
              skills: { outfieldArm?: unknown; doublePlay?: unknown };
            }[];
          }) =>
            team.lineup.every(
              (b) => !b.skills.outfieldArm && !b.skills.doublePlay,
            ),
        ),
      ).toBe(true);
      expect(
        Number.isInteger(input.opponents[0].environment.staff.leftDelta),
      ).toBe(true);
      expect(input.pitchingEnvironment.mode).toBe('opponentStaffV1');
      expect(input.userTeam.environment.staff).toBeUndefined();
      expect(input.opponents[0].environment.staff.strikeout).toBeGreaterThan(0);
      await page
        .getByRole('button', { name: 'View game 1', exact: true })
        .click();
      await expect(page.locator('.game-detail')).toContainText(
        year + ' pitching',
      );
      await expect(page.locator('.game-detail')).toContainText(
        'left-handed pitching',
      );
      await expect(page.locator('.game-detail')).toContainText(
        'home runs allowed',
      );
      const clubs = page.locator('#opponent-summary tbody tr');
      await expect(clubs).toHaveCount(30);
      expect(await clubs.locator('th').allTextContents()).not.toContainEqual(
        expect.stringContaining('representative:'),
      );
      const games = await clubs.locator('td:first-of-type').allTextContents();
      expect(games.filter((n) => n === '6')).toHaveLength(12);
      expect(games.filter((n) => n === '5')).toHaveLength(18);
      const venues = await page
        .locator('.schedule-scroll tbody td:nth-child(3)')
        .allTextContents();
      expect(venues.filter((v) => v === 'Home')).toHaveLength(81);
      expect(venues.filter((v) => v === 'Away')).toHaveLength(81);
      const filter = page.locator('#season-schedule select').first();
      await expect(filter.locator('option')).toHaveCount(31);
      await filter.selectOption({ index: 1 });
      await expect(page.locator('.schedule-scroll tbody tr')).toHaveCount(
        Number(games[0]),
      );
      await filter.selectOption('all');
      await expect(
        page.getByRole('columnheader', { name: 'Picked off' }),
      ).toBeVisible();
    }
    const native = sim2 ? nativeDashboard(input) : nativeResult(input);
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
      await page.getByText('Simulate same team').click();
      await expect(page.locator('.scoreboard h2')).toBeVisible({
        timeout: 15000,
      });
      await expect(page.locator('.rematch')).not.toContainText(
        'Previous record',
      );
    }
    const actions = page.getByRole('group', { name: 'Play again' });
    const fresh = actions.getByRole('button', { name: 'Start a new draft' });
    await expect(actions.locator('.primary')).toHaveText('Start a new draft');
    await expect(actions.getByRole('button').first()).toHaveText(
      'Start a new draft',
    );
    await fresh.click();
    await expect(page.locator('.pick-button').first()).toBeEnabled();
    await expect(page.getByTestId('game-budget')).toContainText('65');
    await expect(page.locator('.scoreboard')).toHaveCount(0);
    expect(urls.filter((u) => u.includes('/api/'))).toEqual([]);
    expect(errors).toEqual([]);
  });

test('assign a second catcher at DH, swap, refresh and keep batting order', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.getByText('Start your draft').click();
  const first = page.locator('.offer').first();
  const pick = first.locator('.pick-button');
  await expect(pick).toBeEnabled();
  const name = await first.locator('h2').innerText();
  const field = page.getByLabel('Your lineup', { exact: true });
  const at = (position: string) =>
    field.locator(`[data-position="${position}"]`);
  const fits = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  await first.getByRole('combobox').selectOption('DH');
  await pick.click();
  await expect(at('DH')).toHaveAttribute('title', name);
  await expect(page.locator('h1')).toHaveText('Who’s your C?');
  await fits();
  await pick.click();
  const second = await at('C').getAttribute('title');
  const credits = await page.getByTestId('game-budget').textContent();
  const cards = await page.locator('.offer h2').allTextContents();
  await at('DH').click();
  if (sim2) {
    await expect(page.locator('.field-options')).toContainText('DH');
    await expect(page.locator('.field-options')).toContainText('C');
    await fits();
    await page.screenshot({
      path: 'target/swap-' + info.project.name + '.png',
      scale: 'css',
    });
  }
  await expect(at('C')).toHaveAccessibleName('Swap to C with ' + second);
  await at('C').click();
  await expect(at('C')).toHaveAttribute('title', name);
  await expect(page.getByTestId('game-budget')).toHaveText(credits!);
  await expect(page.locator('.offer h2')).toHaveText(cards);
  await page.reload();
  await expect(at('DH')).toHaveAttribute('title', second!);
  await page.getByText('Undo last pick').click();
  await expect(at('DH')).toHaveAttribute('title', name);
  for (let i = 1; i < 9; i++) await pick.click();
  const order = page.getByRole('list', { name: 'Batting order' });
  await order
    .getByRole('button', { name: /^Move .* down$/ })
    .first()
    .click();
  const names = () =>
    order
      .locator('.batting-name')
      .evaluateAll((nodes) => nodes.map((n) => n.firstChild?.textContent));
  const before = await names();
  await at('C').click();
  await at('DH').click();
  await expect(at('C')).toHaveAttribute('title', name);
  expect(await names()).toEqual(before);
  await fits();
  await expect(page.getByLabel('Skip reveal')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.screenshot({ path: `target/flex-${info.project.name}.png` });
  if (sim2)
    await expect(page.locator('.batting-stats.with-metrics')).toHaveCount(9);
  await page.getByRole('button', { name: 'Simulate 162-game season' }).click();
  await expect(page.locator('.scoreboard h2')).toBeVisible();
  await expect(
    page.locator('#season-batting + .batting-scroll tbody tr').nth(1),
  ).toContainText(second!);
  await expect(
    page.locator('#season-batting + .batting-scroll tbody tr').last(),
  ).toContainText(name);
});

if (sim2)
  test('status page describes this build and preserves legacy drafts', async ({
    page,
  }, info) => {
    await page.addInitScript(() =>
      localStorage.setItem('draftory.mlb.sim2.v1', 'legacy'),
    );
    await page.goto('/#simulation-status');
    await expect(
      page.getByText('Opponent pitching', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/Your left, center and right fielders/),
    ).toBeVisible();
    await expect(
      page.getByText(/With the bases empty, a good defender/),
    ).toBeVisible();
    await expect(
      page.getByText(/Throw-out odds stay at league rates/),
    ).toBeVisible();
    await expect(page.getByText(/Each opponent’s season mix/)).toBeVisible();
    await expect(
      page.getByText(/your shortstop’s feed to second/),
    ).toBeVisible();
    await expect(page.getByText(/65 credits in every season/)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Simulation status' }),
    ).toBeFocused();
    await expect(
      page.getByText('Stealing bases', { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      scale: 'css',
      path: 'target/status-' + info.project.name + '.png',
    });
    for (const label of [
      'Implemented',
      'Partially implemented',
      'Not implemented',
      'Not planned',
    ]) {
      await page.getByRole('button', { name: label, exact: true }).click();
      const tags = page.locator('.guide-tag');
      expect(await tags.count()).toBeGreaterThan(0);
      for (const tag of await tags.all())
        await expect(tag).toContainText(label);
    }
    await expect(page.getByText('Weather', { exact: true })).toBeVisible();
    await expect(page.getByText('Stealing bases', { exact: true })).toHaveCount(
      0,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole('link', { name: 'Back to game' }).first().click();
    await expect(page.getByText(/Your earlier draft/)).toBeVisible();
    expect(
      await page.evaluate(() => localStorage.getItem('draftory.mlb.sim2.v1')),
    ).toBe('legacy');
  });

if (sim2)
  test('all historical seasons open and switch without stale offers', async ({
    page,
  }, info) => {
    test.setTimeout(180000);
    await page.goto('/');
    await page.getByRole('radio', { name: '2025' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: '2024' })).toBeChecked();
    await page.getByRole('radio', { name: '2025' }).check();
    await page.screenshot({
      path: 'target/era-picker-' + info.project.name + '.png',
      scale: 'css',
    });
    const years = Array.from({ length: 26 }, (_, i) => 2025 - i);
    for (const year of years) {
      await page
        .getByRole('button', {
          name: Math.floor(year / 10) * 10 + 's',
          exact: true,
        })
        .click();
      const picker = page.getByRole('radio', { name: String(year) });
      await picker.check();
      await page.getByText('Start your draft').click();
      await expect(page.locator('.pick-button').first()).toBeEnabled({
        timeout: 15000,
      });
      await expect(page.locator('.offer .slash').first()).toBeVisible();
      await expect(page.locator('.draft-heading .eyebrow')).toContainText(
        year + ' MLB',
      );
      await page.getByRole('button', { name: 'Change season' }).click();
      await expect(picker).toBeChecked();
    }
  });

if (sim2)
  test('historical WAR preserves negative values and identifies the estimate', async ({
    page,
  }) => {
    await page.route('**/assets/stats-2025-*.json', async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      for (const id of Object.keys(data.players))
        data.players[id].war = { value: -0.4, source: 'Draftory estimate' };
      await route.fulfill({ response, json: data });
    });
    await page.goto('/');
    await page.getByText('Start your draft').click();
    await expect(page.locator('.count-stats').first()).toContainText(
      '-0.4 WAR est.',
    );
    await page.getByText('Stat guide', { exact: true }).first().click();
    await expect(page.locator('.offer details').first()).toContainText(
      'Draftory estimates',
    );
    for (let i = 0; i < 9; i++)
      await page.locator('.pick-button').first().click();
    await expect(page.locator('.batting-stats.with-war')).toHaveCount(9);
    await expect(
      page.locator('.with-war').first().locator('dd').last(),
    ).toHaveText('-0.4');
  });
