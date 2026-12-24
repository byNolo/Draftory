import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { editions } from '../src/mlb/editions';
import { nativeResult, nativeDashboard } from './helpers';

const sim2 = process.env.DRAFTORY_SIMULATION === '2';
async function checkShare(page: Page) {
  // No real clipboard reads, writes or external shares in the browser suite.
  await page.evaluate(() => {
    const root = document.documentElement.dataset;
    Object.defineProperties(navigator, {
      clipboard: {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            root.message = text;
          },
          write: async (items: ClipboardItem[]) => {
            const png = await items[0].getType('image/png');
            root.copied = String(png.size);
          },
        },
      },
      canShare: { configurable: true, value: () => true },
      share: {
        configurable: true,
        value: async ({ files }: ShareData) => {
          root.shared = files?.[0].name;
        },
      },
    });
  });
  const open = page.getByRole('button', { name: 'Share results' });
  const dialog = page.getByRole('dialog', { name: 'Share results' });
  const record = await page.locator('.scoreboard h2').textContent();
  await open.click();
  await expect(dialog).toBeVisible();
  const download = page.waitForEvent('download');
  await dialog.getByText('Save PNG').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^draftory-2025-\d+-\d+\.png$/);
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([960, 1120]);
  await dialog.getByText('Copy image').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-copied',
    String(bytes.length),
  );
  await dialog.getByText('Copy text').click();
  const text = await page.locator('html').getAttribute('data-message');
  expect(text).toContain(record);
  expect(text).toContain('Team MVP');
  expect(text).not.toMatch(/seed|playtest|lahman:/i);
  expect(text).toContain(new URL(page.url()).origin + '/');
  expect(text!.split('\n').filter((l) => /^\d\. /.test(l))).toHaveLength(9);
  await dialog.getByText(/Share to another app/).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-shared',
    file.suggestedFilename(),
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Denied');
        },
      },
    });
  });
  await dialog.getByText('Copy text').click();
  await expect(dialog.getByRole('textbox')).toHaveValue(text!);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.scoreboard h2')).toHaveText(record!);
}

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
        name: Array.from(row.querySelector('th button')!.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent)
          .join('')
          .replace(/^\d+\. /, '')
          .trim(),
        stats: Object.fromEntries(
          Array.from(
            row.querySelectorAll('td'),
            (cell) => [cell.dataset.stat!, Number(cell.textContent)] as const,
          ),
        ),
      })),
    );
  const steals = sim2 && lines.some((line) => line.stats.SB > 0);
  await expect(awards).toHaveCount(steals ? 5 : 4);
  const ops = Math.max(...lines.map((line) => line.stats.OPS));
  expect(parseFloat(await awards.first().locator('span').innerText())).toBe(
    ops,
  );
  for (const [index, column] of [
    'HR',
    'H',
    'RBI',
    ...(steals ? ['SB'] : []),
  ].entries()) {
    const high = Math.max(...lines.map((line) => line.stats[column]));
    const winners = lines
      .filter((line) => line.stats[column] === high)
      .map((line) => line.name);
    await expect(awards.nth(index + 1).locator('strong')).toHaveText(
      winners.join(' · '),
    );
  }
  if (!alternate) {
    const winner = awards.first().getByRole('button').first();
    const winnerName = (await winner.textContent())!.trim();
    await winner.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName(winnerName);
    await expect(dialog.getByRole('table')).toContainText('MLB');
    await expect(
      dialog.locator('tbody tr').first().locator('td').last(),
    ).toHaveText(ops.toFixed(3).replace(/^0/, ''));
    await dialog.getByRole('button', { name: /Next/ }).click();
    await expect(dialog).not.toHaveAccessibleName(winnerName);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const table = page.locator('.player-lines');
    const button = table.getByRole('button', { name: 'HR', exact: true });
    await button.click();
    const homers = lines.map((l) => l.stats.HR);
    const cells = table.locator('tbody [data-stat="HR"]');
    await expect(cells).toHaveText(
      [...homers].sort((a, b) => b - a).map(String),
    );
    await button.click();
    await expect(cells).toHaveText(
      [...homers].sort((a, b) => a - b).map(String),
    );
    await table.getByRole('button', { name: /Batting order/ }).click();
    await expect(cells).toHaveText(homers.map(String));
    await table.locator('tbody button').first().click();
    await expect(dialog).toHaveAccessibleName(lines[0].name);
    await dialog.getByRole('button', { name: /Previous/ }).click();
    await expect(dialog).toHaveAccessibleName(lines[8].name);
    await dialog.getByRole('button', { name: 'Close player details' }).click();
  }
}

test.beforeEach(async ({ page }) => {
  await page.route('**/events', (route) => route.fulfill({ status: 204 }));
});

if (sim2)
  test('analytics honors opt-out across reloads and counts each step once', async ({
    page,
  }) => {
    const events: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/events')) events.push(r.postData() ?? '');
    });
    await page.goto('/');
    await expect(
      page.getByRole('link', { name: /feedback on Discord/ }),
    ).toHaveAttribute('href', 'https://bnlo.ca/discord');
    await page.getByText('Start your draft').click();
    const pick = page.locator('.pick-button').first();
    await pick.click();
    await expect(page.locator('.undo-pick')).toHaveCount(0);
    await page.getByRole('button', { name: 'Privacy & analytics' }).click();
    await page.getByLabel('Allow gameplay analytics').uncheck();
    await page.reload();
    await page.getByRole('button', { name: 'Privacy & analytics' }).click();
    await expect(page.getByLabel('Allow gameplay analytics')).not.toBeChecked();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await pick.click();
    await page.getByRole('button', { name: 'Privacy & analytics' }).click();
    await page.getByLabel('Allow gameplay analytics').check();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Data credits' }).click();
    await expect(page.getByRole('dialog')).toContainText('Retrosheet');
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('button', { name: 'Data credits' }),
    ).toBeFocused();
    await pick.click();
    await expect
      .poll(() => events)
      .toEqual(['["start",2025,0]', '["pick",2025,1]', '["pick",2025,3]']);
  });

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
    if (year === 2025 && sim2) await checkShare(page);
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
  await expect(page.locator('.undo-pick')).toHaveCount(0);
  await at('DH').click();
  await at('C').click();
  await expect(at('DH')).toHaveAttribute('title', name);
  for (let i = 2; i < 9; i++) await pick.click();
  await expect(page.locator('.undo-pick')).toHaveCount(0);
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

if (sim2)
  test('daily challenge keeps official results separate from practice and Classic', async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const events: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/events'))
        events.push(JSON.parse(r.postData()!)[0]);
    });
    await page.goto('/');
    await page.getByText('Start your draft').click();
    const offers = page.locator('.offer h2');
    await expect(offers).toHaveCount(3);
    const classic = await offers.allTextContents();
    await page.getByRole('link', { name: 'Daily Challenge' }).click();
    await page.getByText('Play today’s challenge').waitFor();
    await page.screenshot({ path: 'target/day-' + info.project.name + '.png' });
    await page.getByText('Play today’s challenge').click();
    const pick = page.locator('.pick-button:enabled');
    await pick.first().click();
    await page.locator('.undo-pick').click();
    await pick.last().click();
    await page.reload();
    await expect(offers).toHaveCount(3);
    const second = await offers.allTextContents();
    const undo = page.locator('.undo-pick');
    await pick.first().click();
    await undo.click();
    await expect(offers).toHaveText(second);
    await expect(undo).toHaveCount(0);
    await page.reload();
    await expect(offers).toHaveText(second);
    await expect(undo).toHaveCount(0);
    await pick.last().click();
    await undo.click();
    await expect(offers).toHaveText(second);
    await expect(undo).toHaveCount(0);
    await expect(page.locator('.reroll-button')).toHaveCount(0);
    await expect(page.getByText('Start practice')).toHaveCount(0);
    for (let n = 1; n < 9; n++) await pick.first().click();
    await page
      .getByRole('button', { name: 'Simulate 162-game season' })
      .click();
    const score = page.locator('.scoreboard h2');
    await expect(score).toBeVisible({ timeout: 20000 });
    const record = await score.innerText();
    await page.reload();
    await expect(score).toHaveText(record);
    await page.getByRole('link', { name: 'Player statistics' }).click();
    await expect(page.getByText('Practice today’s draft')).toBeVisible();
    await expect(page.locator('.undo-pick')).toHaveCount(0);
    await page.getByText('Share results', { exact: true }).click();
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            document.documentElement.dataset.daily = text;
          },
        },
      }),
    );
    await page.getByText('Copy spoiler-free text').click();
    const message = await page.locator('html').getAttribute('data-daily');
    expect(message).toContain(new URL(page.url()).origin + '/#daily');
    expect(message).not.toContain('Batting order');
    expect(message?.match(/[🟩🟨🟥]/gu)).toHaveLength(9);

    await page.keyboard.press('Escape');
    await page.getByText('Practice today’s draft').click();
    await page.getByText('Start practice').click();
    await pick.first().click();
    await expect(offers).toHaveText(second);
    await pick.first().click();
    await undo.click();
    await undo.click();
    await expect(undo).toHaveCount(0);
    await expect(page.locator('h1')).toHaveText('Who’s your C?');
    await page.getByText('Official results', { exact: true }).click();
    await expect(score).toHaveText(record);
    await page.getByRole('link', { name: 'Classic Draft' }).click();
    await expect(offers).toHaveText(classic);
    expect(events.filter((x) => x === 'daily_season')).toHaveLength(1);
    expect(events).toContain('practice_pick');
  });

if (sim2)
  test('an open Daily tab switches to the next Eastern challenge', async ({
    page,
  }) => {
    let visits = 0;
    await page.route('**/daily', (route) => {
      visits++;
      return route.fulfill({
        json: {
          id: visits,
          year: visits === 1 ? 2010 : 2012,
          now: 100,
          reset: visits === 1 ? 3100 : 86400100,
          seed: String(visits),
          season: '8',
        },
      });
    });
    await page.goto('/#daily');
    await expect(page.getByRole('heading', { name: /Daily #1/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Daily #2/ })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByText('Play today’s challenge')).toBeEnabled();
  });

if (sim2)
  test('mode switch preserves the current screen on a slow or cancelled request', async ({
    page,
  }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/daily', async (route) => {
      await gate;
      await route.fulfill({
        json: {
          id: 17,
          year: 2020,
          now: 100,
          reset: 3600000,
          seed: '2',
          season: '1',
        },
      });
    });
    await page.goto('/');
    const classic = page.getByRole('link', { name: 'Classic Draft' });
    const daily = page.getByRole('link', { name: 'Daily Challenge' });
    await expect(page.locator('.masthead .modes')).toBeVisible();
    await daily.click();
    await expect(page.locator('.modes')).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByText('Start your draft')).toBeVisible();
    await classic.click();
    await expect(classic).toHaveAttribute('aria-current', 'page');
    release();
    await expect(page.locator('.modes')).toHaveAttribute('aria-busy', 'false');
    await daily.click();
    await expect(page.getByText('Play today’s challenge')).toBeVisible();
    await expect(daily).toHaveAttribute('aria-current', 'page');
    await classic.click();
    await expect(page.getByText('Start your draft')).toBeVisible();
  });

if (sim2)
  test('a late Classic catalog cannot displace Daily stats', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/daily', (route) =>
      route.fulfill({
        json: {
          id: 2,
          year: 2023,
          now: 1,
          reset: 86400000,
          seed: '23',
          season: '52',
        },
      }),
    );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/assets/sim2-2025-*.json', async (route) => {
      const data = await route.fetch();
      await gate;
      await route.fulfill({ response: data });
    });
    await page.goto('/');
    const pending = page.waitForRequest('**/assets/sim2-2025-*.json');
    await page.getByText('Start your draft').click();
    await pending;
    await page.getByRole('link', { name: 'Daily Challenge' }).click();
    await page.getByText('Play today’s challenge').click();
    const pick = page.locator('.pick-button:enabled').first();
    await expect(pick).toBeVisible({ timeout: 15000 });
    const response = page.waitForResponse('**/assets/sim2-2025-*.json');
    release();
    await (await response).finished();
    await pick.click();
    await expect(page.getByText('Round 2 of 9')).toBeVisible();
    await expect(pick).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
