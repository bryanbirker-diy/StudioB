// SIMULATED BACKEND — these tests run against an imitation of Firestore
// (./simulated-backend.js), not the real service. They prove the app's own
// logic given controlled data; they do not prove security rules or real sync.
//
// Test titles start with the requirement id and criterion number they prove,
// e.g. "HOME-PRJ-001 AC2", matching the Ours Requirements document.

const { test, expect } = require('@playwright/test');
const { trackUnexpectedConsoleErrors } = require('../helpers');
const { useSimulatedBackend, readCollection, setBackendFailing, assertSimulated, at, HOUSEHOLD } = require('./simulated-backend');

const PROJECTS = `${HOUSEHOLD}/homeProjects`;
const HOME_URL = '/projects/Home/?dev=1';
const T0 = Date.now() - 7 * 86400000;

/** A seeded project. `n` keeps createdAt distinct and ordered. */
function project(n, fields) {
  return { id: `p${n}`, category: '', status: 'dreaming', estimatedCost: null, quotedCost: null, notes: '', createdAt: at(T0 + n * 1000), updatedAt: at(T0 + n * 1000), ...fields };
}
function seed(...projects) {
  return Object.fromEntries(projects.map(p => [`${PROJECTS}/${p.id}`, p]));
}
/** The card for a project: the clickable block holding its name. */
function card(page, name) {
  return page.getByText(name, { exact: true }).locator('xpath=ancestor::div[contains(@style,"cursor: pointer")][1]');
}

test.describe('[simulated] Our Home — projects', () => {
  test('HOME-PRJ-001 AC1: a blank name is refused and nothing is saved', async ({ page }) => {
    await useSimulatedBackend(page);
    await page.goto(HOME_URL);
    await assertSimulated(page);

    await page.getByRole('button', { name: '＋ Add a project' }).click();
    await page.getByRole('button', { name: '＋ Add project', exact: true }).click();

    await expect(page.getByText('Give this project a name.')).toBeVisible();
    expect(await readCollection(page, PROJECTS)).toEqual([]);
  });

  test('HOME-PRJ-001 AC2: a name alone saves a Dreaming project with no category or costs', async ({ page }) => {
    const errors = trackUnexpectedConsoleErrors(page);
    await useSimulatedBackend(page);
    await page.goto(HOME_URL);

    await page.getByRole('button', { name: '＋ Add a project' }).click();
    await page.getByPlaceholder('Kitchen backsplash, fix the deck...').fill('Fix the deck');
    await page.getByRole('button', { name: '＋ Add project', exact: true }).click();

    // The record only appears on screen once the backend reports it back.
    await expect(card(page, 'Fix the deck')).toContainText('Dreaming');

    const saved = await readCollection(page, PROJECTS);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Fix the deck', status: 'dreaming', category: '', estimatedCost: null, quotedCost: null, notes: '' });
    expect(errors).toEqual([]);
  });

  test('HOME-PRJ-002 AC1+AC2: list runs In Progress, Quoted, Dreaming, with Done set apart and struck through', async ({ page }) => {
    await useSimulatedBackend(page, seed(
      project(1, { name: 'Dream sauna', status: 'dreaming' }),
      project(2, { name: 'Old fence', status: 'done' }),
      project(3, { name: 'Roof quote', status: 'quoted' }),
      project(4, { name: 'Deck rebuild', status: 'in-progress' }),
    ));
    await page.goto(HOME_URL);
    await expect(page.getByText('Deck rebuild', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Done ✓/ }).click(); // Done is collapsed until opened (HOME-LIST-001)

    const order = await page.evaluate(() => {
      const names = ['Dream sauna', 'Old fence', 'Roof quote', 'Deck rebuild', 'Done ✓ ('];
      const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
      const seen = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent.trim();
        if (names.includes(t)) seen.push(t);
      }
      return seen;
    });
    expect(order).toEqual(['Deck rebuild', 'Roof quote', 'Dream sauna', 'Done ✓ (', 'Old fence']);
    await expect(page.getByText('Old fence', { exact: true })).toHaveCSS('text-decoration-line', 'line-through');
    await expect(page.getByText('Deck rebuild', { exact: true })).toHaveCSS('text-decoration-line', 'none');
  });

  test('HOME-PRJ-004 AC1+AC2+AC3: delete asks first; Keep it keeps, Yes delete removes', async ({ page }) => {
    await useSimulatedBackend(page, seed(project(1, { name: 'Paint the shed' })));
    await page.goto(HOME_URL);

    await page.getByText('Paint the shed', { exact: true }).click();
    await page.getByRole('button', { name: 'Delete project' }).click();
    await expect(page.getByRole('button', { name: 'Yes, delete' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keep it' })).toBeVisible();
    expect(await readCollection(page, PROJECTS)).toHaveLength(1); // AC1: nothing deleted yet

    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('button', { name: 'Delete project' })).toBeVisible();
    expect(await readCollection(page, PROJECTS)).toHaveLength(1); // AC2

    await page.getByRole('button', { name: 'Delete project' }).click();
    await page.getByRole('button', { name: 'Yes, delete' }).click();
    await expect(page.getByText('Edit project')).toHaveCount(0);
    await expect(page.getByText('Paint the shed', { exact: true })).toHaveCount(0);
    await expect.poll(() => readCollection(page, PROJECTS)).toEqual([]); // AC3
  });

  test('HOME-PRJ-004 AC4: a new project has no delete control', async ({ page }) => {
    await useSimulatedBackend(page);
    await page.goto(HOME_URL);
    await page.getByRole('button', { name: '＋ Add a project' }).click();
    await expect(page.getByText('＋ New project')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete project' })).toHaveCount(0);
  });
});

test.describe('[simulated] Our Home — costs', () => {
  test('HOME-COST-001 AC1–AC4: estimate and quote are shown and compared on the card', async ({ page }) => {
    await useSimulatedBackend(page, seed(
      project(1, { name: 'Estimate only', estimatedCost: 1000 }),
      project(2, { name: 'Quote over', estimatedCost: 1000, quotedCost: 1250 }),
      project(3, { name: 'Quote under', estimatedCost: 1000, quotedCost: 800 }),
      project(4, { name: 'No costs', estimatedCost: 0, quotedCost: null }),
    ));
    await page.goto(HOME_URL);

    await expect(card(page, 'Estimate only')).toContainText('est. $1,000');                 // AC1
    await expect(card(page, 'Quote over')).toContainText(/\$1,000\s*→\s*\$1,250\s*\(\+25%\)/); // AC2
    await expect(card(page, 'Quote under')).toContainText(/\$1,000\s*→\s*\$800\s*\(-20%\)/);   // AC3
    await expect(card(page, 'No costs')).not.toContainText('$');                             // AC4

    // AC2/AC3 colour: over the estimate is terracotta, under is olive — compare the two.
    const colour = name => card(page, name).getByText(/^\$(1,250|800)$/).evaluate(el => getComputedStyle(el).color);
    expect(await colour('Quote over')).not.toEqual(await colour('Quote under'));
  });

  test('HOME-COST-002 AC1+AC2: summary bar totals open projects only', async ({ page }) => {
    await useSimulatedBackend(page, seed(
      project(1, { name: 'Open A', status: 'planning', estimatedCost: 500, quotedCost: 900 }),
      project(2, { name: 'Open B', status: 'quoted', estimatedCost: 1500, quotedCost: 1500 }),
      project(3, { name: 'Finished', status: 'done', estimatedCost: 9000, quotedCost: 9000 }),
    ));
    await page.goto(HOME_URL);

    await expect(page.getByText('2 active projects')).toBeVisible();
    await expect(page.getByText(/est\. \$2,000/)).toBeVisible();
    await expect(page.getByText(/→ \$2,400 quoted/)).toBeVisible();
    await expect(page.getByText(/9,000/)).toHaveCount(0); // not in the bar, and Done is collapsed
    await page.getByRole('button', { name: /Done ✓/ }).click();
    await expect(page.getByText(/9,000/)).toHaveCount(1); // only on the Done card itself
  });

  test('HOME-COST-002 AC3: no projects, no summary bar', async ({ page }) => {
    await useSimulatedBackend(page);
    await page.goto(HOME_URL);
    await expect(page.getByText('What needs to happen around the house?')).toBeVisible();
    await expect(page.getByText(/active project/)).toHaveCount(0);
  });
});

test.describe('[simulated] Platform — shared behaviour, checked in Our Home', () => {
  test('PLAT-SYNC-001 AC2: a project added on one screen appears on another without a refresh', async ({ page, context }) => {
    // Two pages in one browser stand in for two devices in one household. This
    // shows the app redraws when its subscription reports a change; it does
    // not prove real Firestore delivers that change between real devices.
    await useSimulatedBackend(page);
    await page.goto(HOME_URL);
    const other = await context.newPage();
    await other.goto(HOME_URL);
    await expect(other.getByText('What needs to happen around the house?')).toBeVisible();

    await page.getByRole('button', { name: '＋ Add a project' }).click();
    await page.getByPlaceholder('Kitchen backsplash, fix the deck...').fill('Shared gutter job');
    await page.getByRole('button', { name: '＋ Add project', exact: true }).click();

    await expect(other.getByText('Shared gutter job', { exact: true })).toBeVisible();
  });

  test('PLAT-SYNC-001 AC1: previously seen records show from the local cache before live data arrives', async ({ page }) => {
    // First visit: live data arrives and is cached in this browser.
    await useSimulatedBackend(page, seed(project(1, { name: 'Cached project' })));
    await page.goto(HOME_URL);
    await expect(page.getByText('Cached project', { exact: true })).toBeVisible();

    // Second visit with the backend down: only the cache can be showing it.
    await setBackendFailing(page, true);
    await page.reload();
    await expect(page.getByText('Cached project', { exact: true })).toBeVisible();
  });

  test('PLAT-UI-003 AC1: tapping outside the new-project sheet keeps it open with the text intact', async ({ page }) => {
    await useSimulatedBackend(page);
    await page.goto(HOME_URL);
    await page.getByRole('button', { name: '＋ Add a project' }).click();
    const name = page.getByPlaceholder('Kitchen backsplash, fix the deck...');
    await name.fill('Half-typed idea');

    await page.mouse.click(10, 10); // the dimmed area, well outside the sheet

    await expect(page.getByText('＋ New project')).toBeVisible();
    await expect(name).toHaveValue('Half-typed idea');
  });
});
