// SIMULATED BACKEND — these tests run against an imitation of Firestore
// (./simulated-backend.js), not the real service. They prove the app's own
// logic given controlled data; they do not prove security rules or real sync.
//
// Test titles start with the requirement id and criterion number they prove,
// e.g. "CHORES-PTS-002 AC1", matching the Ours Requirements document.
//
// Known limit of this setup: the household record itself (family members,
// reward menu, promo, parent list) comes from the app's `?dev=1` bypass, which
// hands the app a fixed household and never reads it from the backend. So
// members and rewards are created through the UI inside each test, and
// anything that needs a second signed-in member or a non-parent is out of
// reach until sign-in itself is simulated or emulated.

const { test, expect } = require('@playwright/test');
const { trackUnexpectedConsoleErrors } = require('../helpers');
const { useSimulatedBackend, readBackend, readCollection, at, HOUSEHOLD, MEMBER } = require('./simulated-backend');

const CHORES = `${HOUSEHOLD}/chores`;
const LEDGER = `${HOUSEHOLD}/pointsLedger`;
const CHORES_URL = '/projects/Chores/?dev=1';
const NOW = Date.now();
const DAY = 86400000;

function chore(n, fields) {
  return { id: `c${n}`, description: '', points: 10, estimatedTime: '', frequency: { type: 'weekly' }, links: [], createdAt: at(NOW - 30 * DAY + n * 1000), updatedAt: at(NOW - 30 * DAY + n * 1000), ...fields };
}
function entry(n, fields) {
  return { id: `e${n}`, memberId: MEMBER, type: 'earn', reason: '', by: 'Dev Preview', createdAt: at(NOW - 2 * DAY + n * 1000), ...fields };
}
function seed({ chores = [], ledger = [] }) {
  return Object.fromEntries([
    ...chores.map(c => [`${CHORES}/${c.id}`, c]),
    ...ledger.map(e => [`${LEDGER}/${e.id}`, e]),
  ]);
}
/** The collapsed row for a chore (name, points, Done button or lock text). */
function row(page, name) {
  return page.getByText(name, { exact: true }).locator('xpath=ancestor::div[contains(@style,"grid-template-columns")][1]');
}
function tab(page, name) {
  // Manage carries a pending-redemption count badge, so match on the leading word.
  return page.getByRole('button', { name: new RegExp(`^${name}\\s*\\d*$`) });
}
/** A member's line in the Rewards tab's points wallet. */
function wallet(page, memberName) {
  // First match: the wallet / award list sits above the ledger rows that repeat the name.
  return page.getByText(memberName, { exact: true }).first().locator('xpath=..');
}

test.describe('[simulated] Our Chores — chores and cadence', () => {
  test('CHORES-CHR-001 AC1: a name alone creates a 0-point Weekly chore', async ({ page }) => {
    const errors = trackUnexpectedConsoleErrors(page);
    await useSimulatedBackend(page);
    await page.goto(CHORES_URL);

    await page.getByRole('button', { name: 'Create first chore' }).click();
    await page.getByPlaceholder('Take out the trash, clean the bathroom…').fill('Water plants');
    await page.getByRole('button', { name: 'Add chore', exact: true }).click();

    await expect(row(page, 'Water plants')).toContainText('Weekly');

    const saved = await readCollection(page, CHORES);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Water plants', points: 0, description: '', links: [], frequency: { type: 'weekly' } });
    expect(errors).toEqual([]);
  });

  test('CHORES-CAD-001 AC1: a Weekly chore done just now is locked for 7 days with no Done button', async ({ page }) => {
    await useSimulatedBackend(page, seed({ chores: [chore(1, { name: 'Vacuum', lastCompletedAt: NOW, lastCompletedBy: [MEMBER] })] }));
    await page.goto(CHORES_URL);

    await expect(row(page, 'Vacuum')).toContainText(/opens in 7 days/i);
    await expect(row(page, 'Vacuum').getByRole('button', { name: /done/i })).toHaveCount(0);
  });

  test('CHORES-CAD-001 AC2: the same chore unlocks by itself once 7 days have passed', async ({ page }) => {
    await useSimulatedBackend(page, seed({ chores: [chore(1, { name: 'Vacuum', lastCompletedAt: NOW - 7 * DAY - 60000, lastCompletedBy: [MEMBER] })] }));
    await page.goto(CHORES_URL);

    await expect(row(page, 'Vacuum').getByRole('button', { name: /done/i })).toBeVisible();
    await expect(row(page, 'Vacuum')).not.toContainText(/opens/i);
  });

  test('CHORES-CAD-002 AC1: a Custom-cadence chore done minutes ago is still open', async ({ page }) => {
    await useSimulatedBackend(page, seed({ chores: [chore(1, { name: 'Water when dry', frequency: { type: 'custom', customLabel: 'When soil is dry' }, lastCompletedAt: NOW - 5 * 60000, lastCompletedBy: [MEMBER] })] }));
    await page.goto(CHORES_URL);

    await expect(row(page, 'Water when dry').getByRole('button', { name: /done/i })).toBeVisible();
    await expect(row(page, 'Water when dry')).not.toContainText(/opens/i);
  });

  test('CHORES-CAD-004 AC1: reset availability reopens a locked chore and leaves the ledger alone', async ({ page }) => {
    await useSimulatedBackend(page, seed({
      chores: [chore(1, { name: 'Vacuum', lastCompletedAt: NOW, lastCompletedBy: [MEMBER] })],
      ledger: [entry(1, { delta: 10, choreId: 'c1', choreName: 'Vacuum' })],
    }));
    await page.goto(CHORES_URL);
    const ledgerBefore = await readCollection(page, LEDGER);

    await row(page, 'Vacuum').click(); // expand
    await page.getByRole('button', { name: 'reset availability' }).click();

    await expect(row(page, 'Vacuum').getByRole('button', { name: /done/i })).toBeVisible();
    await expect.poll(async () => (await readCollection(page, CHORES))[0].lastCompletedAt).toBeNull();
    expect(await readCollection(page, LEDGER)).toEqual(ledgerBefore);
  });

  test('CHORES-LIST-002 AC1: Points sort lists the higher-value chore first whatever its lock state', async ({ page }) => {
    await useSimulatedBackend(page, seed({ chores: [
      chore(1, { name: 'Vacuum', points: 10 }),
      chore(2, { name: 'Dishes', points: 20, lastCompletedAt: NOW, lastCompletedBy: [MEMBER] }), // locked
    ] }));
    await page.goto(CHORES_URL);
    await expect(row(page, 'Vacuum')).toBeVisible();

    await page.getByRole('button', { name: 'Points', exact: true }).click();

    const order = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
      const seen = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent.trim();
        if (t === 'Vacuum' || t === 'Dishes') seen.push(t);
      }
      return seen;
    });
    expect(order).toEqual(['Dishes', 'Vacuum']);
  });
});

test.describe('[simulated] Our Chores — points and ledger', () => {
  test('CHORES-ACC-003 AC1 + CHORES-PTS-002 AC1: add a person mid-completion, then split 10 points two ways', async ({ page }) => {
    await useSimulatedBackend(page, seed({ chores: [chore(1, { name: 'Dishes', points: 10 })] }));
    await page.goto(CHORES_URL);

    await row(page, 'Dishes').getByRole('button', { name: /done/i }).click();
    await expect(page.getByText('Who did it?')).toBeVisible();

    // CHORES-ACC-003 AC1 — "＋ Add person" uses the browser's prompt().
    page.once('dialog', dialog => dialog.accept('Riley'));
    await page.getByRole('button', { name: '＋ Add person' }).click();
    await expect(page.getByRole('button', { name: 'Riley', exact: true })).toBeVisible();
    await expect.poll(async () => ((await readBackend(page))[HOUSEHOLD] || {}).familyMembers?.map(m => m.name))
      .toEqual(['Dev Preview', 'Riley']);

    // CHORES-PTS-002 AC1 — Riley is pre-selected by the add; tick Dev Preview too.
    await page.getByRole('button', { name: 'Dev Preview', exact: true }).click();
    await expect(page.getByText('Split 2 ways — 5 pts each.')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();

    await expect.poll(async () => (await readCollection(page, LEDGER)).length).toBe(2);
    const ledger = await readCollection(page, LEDGER);
    const members = (await readBackend(page))[HOUSEHOLD].familyMembers;
    const riley = members.find(m => m.name === 'Riley').id;
    const byMember = Object.fromEntries(ledger.map(e => [e.memberId, e]));
    expect(byMember[MEMBER]).toMatchObject({ delta: 5, type: 'earn', choreId: 'c1', choreName: 'Dishes', reason: 'split with Riley' });
    expect(byMember[riley]).toMatchObject({ delta: 5, type: 'earn', choreId: 'c1', choreName: 'Dishes', reason: 'split with Dev Preview' });
  });

  test('CHORES-PTS-004 AC1: a balance is the sum of the ledger (+10, −4, +2 shows 8) everywhere', async ({ page }) => {
    await useSimulatedBackend(page, seed({
      chores: [chore(1, { name: 'Dishes' })],
      ledger: [entry(1, { delta: 10 }), entry(2, { delta: -4, type: 'dock' }), entry(3, { delta: 2, type: 'award' })],
    }));
    await page.goto(CHORES_URL);

    await tab(page, 'Rewards').click();
    await expect(wallet(page, 'Dev Preview')).toContainText('8 pts');     // wallet
    await tab(page, 'Manage').click();
    await expect(wallet(page, 'Dev Preview')).toContainText('8 pts');     // award list
    const stored = await readBackend(page);
    expect(JSON.stringify(stored)).not.toMatch(/"balance"/);               // never stored as a field
  });

  test('CHORES-PTS-006 AC1+AC2+AC3: give 20, dock 5, and a blank amount records nothing', async ({ page }) => {
    await useSimulatedBackend(page, seed({ chores: [chore(1, { name: 'Dishes' })] }));
    await page.goto(CHORES_URL);
    await tab(page, 'Manage').click();
    const award = () => wallet(page, 'Dev Preview').getByRole('button', { name: 'Award', exact: true });

    // AC3 — blank amount
    await award().click();
    await page.getByRole('button', { name: 'Give points', exact: true }).click();
    await expect(page.getByText('Award points', { exact: true }).first()).toBeVisible();
    expect(await readCollection(page, LEDGER)).toEqual([]);

    // AC1 — give 20
    await page.getByPlaceholder('20', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Give points', exact: true }).click();
    await expect(wallet(page, 'Dev Preview')).toContainText('20 pts');

    // AC2 — dock 5
    await award().click();
    await page.getByRole('button', { name: '− Dock', exact: true }).click();
    await page.getByPlaceholder('20', { exact: true }).fill('5');
    await page.getByRole('button', { name: 'Dock points', exact: true }).click();
    await expect(wallet(page, 'Dev Preview')).toContainText('15 pts');

    await expect.poll(async () => (await readCollection(page, LEDGER)).length).toBe(2);
    const ledger = (await readCollection(page, LEDGER)).map(e => ({ delta: e.delta, type: e.type, memberId: e.memberId }));
    expect(ledger).toEqual(expect.arrayContaining([
      { delta: 20, type: 'award', memberId: MEMBER },
      { delta: -5, type: 'dock', memberId: MEMBER },
    ]));
  });
});

test.describe('[simulated] Our Chores — rewards', () => {
  /** Rewards live on the household record, so each test adds one through Manage. */
  async function addReward(page, name, cost) {
    await tab(page, 'Manage').click();
    await page.getByRole('button', { name: '＋ Add reward' }).click();
    await page.getByPlaceholder('Movie night, 1 hr screen time, $10 cash…').fill(name);
    await page.getByPlaceholder('100', { exact: true }).fill(String(cost));
    await page.getByRole('button', { name: 'Add reward', exact: true }).click();
    await expect.poll(async () => ((await readBackend(page))[HOUSEHOLD] || {}).rewards?.map(r => r.name)).toEqual([name]);
  }

  test('CHORES-RWD-001 AC1+AC2 + CHORES-PTS-005 AC1: redeeming debits at once; marking given changes only status', async ({ page }) => {
    await useSimulatedBackend(page, seed({
      chores: [chore(1, { name: 'Dishes' })],
      ledger: [entry(1, { delta: 80 })],
    }));
    await page.goto(CHORES_URL);
    await addReward(page, 'Movie night', 50);

    // RWD-001 AC1 — balance drops by 50 before any parent acts.
    await tab(page, 'Rewards').click();
    await expect(wallet(page, 'Dev Preview')).toContainText('80 pts');
    await page.getByRole('button', { name: 'Redeem', exact: true }).click();
    await page.getByRole('button', { name: /Dev Preview/ }).click();
    await expect(wallet(page, 'Dev Preview')).toContainText('30 pts');

    const redeem = async () => (await readCollection(page, LEDGER)).find(e => e.type === 'redeem');
    await expect.poll(async () => (await redeem())?.status).toBe('pending');
    const before = await redeem();
    expect(before).toMatchObject({ delta: -50, memberId: MEMBER, rewardName: 'Movie night' });

    // RWD-001 AC2 + PTS-005 AC1 — "Mark given" moves no points and rewrites nothing else.
    await tab(page, 'Manage').click();
    await page.getByRole('button', { name: 'Mark given', exact: true }).click();
    await expect.poll(async () => (await redeem())?.status).toBe('given');
    const after = await redeem();
    expect(typeof after.givenAt).toBe('number');
    const { status: s1, givenAt: g1, ...restBefore } = before;
    const { status: s2, givenAt: g2, ...restAfter } = after;
    expect(restAfter).toEqual(restBefore);
    await expect(wallet(page, 'Dev Preview')).toContainText('30 pts');
  });

  test('CHORES-RWD-002 AC1 (one member only): a member below the cost cannot redeem', async ({ page }) => {
    // The criterion compares two members. With one member this proves the
    // block itself; the "evaluated per member, not household total" half
    // needs a second member with points and is not covered here.
    await useSimulatedBackend(page, seed({
      chores: [chore(1, { name: 'Dishes' })],
      ledger: [entry(1, { delta: 30 })],
    }));
    await page.goto(CHORES_URL);
    await addReward(page, 'Movie night', 50);

    await tab(page, 'Rewards').click();
    await page.getByRole('button', { name: 'Redeem', exact: true }).click();
    await expect(page.getByRole('button', { name: /Dev Preview · 30 pts/ })).toBeDisabled();
    await expect(page.getByText('Nobody has enough points for this yet.')).toBeVisible();
  });
});
