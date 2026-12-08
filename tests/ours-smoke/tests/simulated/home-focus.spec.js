// SIMULATED BACKEND — these tests run against an imitation of Firestore
// (./simulated-backend.js), not the real service. They prove the app's own
// logic given controlled data; they do not prove security rules or real sync.
//
// Test titles start with the requirement id and criterion number they prove,
// e.g. "HOME-FOC-001 AC2", matching the Ours Requirements document.

const { test, expect } = require('@playwright/test');
const { trackUnexpectedConsoleErrors } = require('../helpers');
const { useSimulatedBackend, readBackend, at, HOUSEHOLD } = require('./simulated-backend');

const PROJECTS = `${HOUSEHOLD}/homeProjects`;
const META = `${HOUSEHOLD}/meta/home`;
const HOME_URL = '/projects/Home/?dev=1';
const DAY = 86400000;
const T0 = Date.now() - 30 * DAY;

function project(n, fields) {
  return { id: `p${n}`, category: '', status: 'dreaming', estimatedCost: null, quotedCost: null, notes: '', createdAt: at(T0 + n * 1000), updatedAt: at(T0 + n * 1000), ...fields };
}
/** Seed projects, and optionally the household's focus pointer. */
function seed(projects, meta) {
  const docs = Object.fromEntries(projects.map(p => [`${PROJECTS}/${p.id}`, p]));
  if (meta) docs[META] = meta;
  return docs;
}
/** A project already in focus for `days` days. */
function focused(n, fields, days = 3) {
  return project(n, { focusHistory: [{ startedAt: Date.now() - days * DAY - 60000, startedBy: 'Sam', stageAtStart: fields.status || 'dreaming' }], ...fields });
}
const focusCard = page => page.getByTestId('focus-card');
const step = page => page.getByTestId('focus-step');
const sheetOf = page => page.getByText('Edit project').locator('xpath=ancestor::div[2]');
async function stored(page, id) { return (await readBackend(page))[`${PROJECTS}/${id}`]; }
async function meta(page) { return (await readBackend(page))[META]; }
/** Names of the list cards in on-screen order (focus card excluded). */
async function listOrder(page, names) {
  return page.evaluate(wanted => {
    const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
    const seen = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim();
      if (wanted.includes(t) && !n.parentElement.closest('[data-testid="focus-card"]')) seen.push(t);
    }
    return seen;
  }, names);
}
async function openProject(page, name) {
  await page.getByText(name, { exact: true }).first().click();
  await expect(page.getByText('Edit project')).toBeVisible();
}

test.describe('[simulated] Our Home — list', () => {
  test('HOME-LIST-001 AC1–AC4: Done is collapsed with a count, opens on tap, and collapses again on return', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      project(1, { name: 'Open one', status: 'planning' }),
      project(2, { name: 'Old fence', status: 'done' }),
      project(3, { name: 'Old gate', status: 'done' }),
    ]));
    await page.goto(HOME_URL);

    const toggle = page.getByRole('button', { name: 'Done ✓ (2)' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Old fence', { exact: true })).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Old fence', { exact: true })).toHaveCSS('text-decoration-line', 'line-through');
    await expect(page.getByText('Old gate', { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'Done ✓ (2)' })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Old fence', { exact: true })).toHaveCount(0);
  });

  test('HOME-LIST-001 AC5: with nothing Done there is no Done section', async ({ page }) => {
    await useSimulatedBackend(page, seed([project(1, { name: 'Open one' })]));
    await page.goto(HOME_URL);
    await expect(page.getByText('Open one', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Done ✓/ })).toHaveCount(0);
  });

  test('HOME-LIST-002: Arrange by Status, Room and Cost reorder open projects, and the choice is remembered', async ({ page }) => {
    const names = ['Cheap paint', 'Big roof', 'Mid deck', 'No number'];
    await useSimulatedBackend(page, seed([
      project(1, { name: 'Cheap paint', status: 'in-progress', category: 'bedroom', estimatedCost: 200 }),
      project(2, { name: 'Big roof', status: 'dreaming', category: 'garage', estimatedCost: 9000, quotedCost: 12000 }),
      project(3, { name: 'Mid deck', status: 'quoted', category: 'garage', estimatedCost: 3000 }),
      project(4, { name: 'No number', status: 'planning' }),
      project(5, { name: 'Old fence', status: 'done', estimatedCost: 99999 }),
    ]));
    await page.goto(HOME_URL);
    const group = page.getByRole('group', { name: 'Arrange by' });
    const btn = n => group.getByRole('button', { name: n, exact: true });

    // Status is the default.
    await expect(btn('Status')).toHaveAttribute('aria-pressed', 'true');
    expect(await listOrder(page, names)).toEqual(['Cheap paint', 'Mid deck', 'No number', 'Big roof']);

    // Cost: highest first, using the quote when there is one; no number last.
    await btn('Cost').click();
    expect(await listOrder(page, names)).toEqual(['Big roof', 'Mid deck', 'Cheap paint', 'No number']);

    // Room: grouped under room headings, "No room" last.
    await btn('Room').click();
    const headings = await page.getByTestId('room-heading').allTextContents();
    expect(headings[headings.length - 1]).toBe('No room');
    expect(headings).toHaveLength(3);
    const order = await listOrder(page, names);
    expect(order.indexOf('Mid deck')).toBeLessThan(order.indexOf('Big roof')); // same room, status order inside it
    expect(order[order.length - 1]).toBe('No number');

    // Done stays collapsed whatever the arrangement.
    await expect(page.getByText('Old fence', { exact: true })).toHaveCount(0);

    // Remembered on this device.
    await page.reload();
    await expect(page.getByRole('group', { name: 'Arrange by' }).getByRole('button', { name: 'Room', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('room-heading').first()).toBeVisible();
  });

  test('HOME-LIST-002: with fewer than two open projects there is no Arrange control', async ({ page }) => {
    await useSimulatedBackend(page, seed([project(1, { name: 'Only one' }), project(2, { name: 'Old fence', status: 'done' })]));
    await page.goto(HOME_URL);
    await expect(page.getByText('Only one', { exact: true })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Arrange by' })).toHaveCount(0);
  });
});

test.describe('[simulated] Our Home — focus project', () => {
  test('HOME-FOC-008 + HOME-FOC-001: the invitation picks a focus, which is saved for the household and pinned above the list', async ({ page }) => {
    const errors = trackUnexpectedConsoleErrors(page);
    await useSimulatedBackend(page, seed([
      project(1, { name: 'Deck rebuild', status: 'planning', category: 'garage', estimatedCost: 5000 }),
      project(2, { name: 'Dream sauna' }),
      project(3, { name: 'Old fence', status: 'done' }),
    ]));
    await page.goto(HOME_URL);

    await expect(page.getByText('What are we tackling next?')).toBeVisible();
    await page.getByRole('button', { name: 'Pick our focus' }).click();
    const picker = page.getByRole('dialog', { name: 'Pick our focus' });
    await expect(picker.getByText('Old fence')).toHaveCount(0); // Done projects can't be the focus
    await picker.getByText('Deck rebuild').click();

    await expect(focusCard(page)).toContainText('Our focus');
    await expect(focusCard(page)).toContainText('Deck rebuild');
    await expect(page.getByTestId('focus-days')).toHaveText('In focus for 0 days');
    await expect(page.getByTestId('focus-invite')).toHaveCount(0);
    // Not duplicated in the list.
    await expect(page.getByText('Deck rebuild', { exact: true })).toHaveCount(1);

    expect(await meta(page)).toMatchObject({ focusProjectId: 'p1' });
    const saved = await stored(page, 'p1');
    expect(saved.focusHistory).toHaveLength(1);
    expect(saved.focusHistory[0]).toMatchObject({ startedBy: 'Dev', stageAtStart: 'planning' });
    expect(saved.focusHistory[0].endedAt).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('HOME-FOC-008: no invitation when every project is Done, or when there are none', async ({ page }) => {
    await useSimulatedBackend(page, seed([project(1, { name: 'Old fence', status: 'done' })]));
    await page.goto(HOME_URL);
    await expect(page.getByRole('button', { name: 'Done ✓ (1)' })).toBeVisible();
    await expect(page.getByTestId('focus-invite')).toHaveCount(0);
  });

  test('HOME-FOC-002: the focus card sits above the summary bar and shows the five-stage track and days in focus', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      focused(1, { name: 'Deck rebuild', status: 'quoted', category: 'garage', estimatedCost: 5000, quotedCost: 6000 }, 12),
      project(2, { name: 'Dream sauna' }),
    ], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    await expect(focusCard(page)).toContainText('★ Our focus');
    await expect(page.getByTestId('focus-days')).toHaveText('In focus for 12 days');
    const states = await page.getByTestId('stage-track').locator('li').evaluateAll(els => els.map(e => `${e.dataset.stage}:${e.dataset.state}`));
    expect(states).toEqual(['dreaming:passed', 'planning:passed', 'quoted:current', 'in-progress:ahead', 'done:ahead']);

    const cardBox = await focusCard(page).boundingBox();
    const barBox = await page.getByText('2 active projects').boundingBox();
    expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(barBox.y);
    await expect(page.getByText('Deck rebuild', { exact: true })).toHaveCount(1);
  });

  test('HOME-FOC-001: the sheet says which project is the focus, takes it out of focus, and offers nothing for Done', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      focused(1, { name: 'Deck rebuild', status: 'planning' }),
      project(2, { name: 'Old fence', status: 'done' }),
    ], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    await page.getByRole('button', { name: /Done ✓/ }).click();
    await openProject(page, 'Old fence');
    await expect(page.getByRole('button', { name: /Make this our focus/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close' }).or(page.getByRole('button', { name: '✕' })).first().click();

    await focusCard(page).getByRole('button', { name: 'Open Deck rebuild' }).click();
    await expect(page.getByText('★ This is our focus')).toBeVisible();
    await page.getByRole('button', { name: 'Take out of focus' }).click();

    await expect(focusCard(page)).toHaveCount(0);
    await expect(page.getByTestId('focus-invite')).toBeVisible();
    expect((await meta(page)).focusProjectId).toBeNull();
    const saved = await stored(page, 'p1');
    expect(saved.focusHistory[0]).toMatchObject({ endReason: 'removed', stageAtEnd: 'planning' });
    expect(saved.focusHistory[0].endedAt).toBeGreaterThan(0);
  });

  test('HOME-FOC-006: replacing the focus asks first, names both, keeps history, and a return shows "Back in focus · 2nd time"', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      focused(1, { name: 'Deck rebuild', status: 'planning' }),
      project(2, { name: 'Dream sauna' }),
    ], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    await openProject(page, 'Dream sauna');
    await page.getByRole('button', { name: /Make this our focus/ }).click();
    const confirm = page.getByTestId('confirm-replace');
    await expect(confirm).toContainText('Dream sauna');
    await expect(confirm).toContainText('Deck rebuild');

    // Keep current focus: nothing changes.
    await confirm.getByRole('button', { name: 'Keep current focus' }).click();
    expect((await meta(page)).focusProjectId).toBe('p1');

    await page.getByRole('button', { name: /Make this our focus/ }).click();
    await page.getByTestId('confirm-replace').getByRole('button', { name: 'Yes, replace it' }).click();
    await expect(focusCard(page)).toContainText('Dream sauna');
    expect((await meta(page)).focusProjectId).toBe('p2');
    expect((await stored(page, 'p1')).focusHistory[0]).toMatchObject({ endReason: 'replaced', replacedBy: 'Dream sauna', stageAtEnd: 'planning' });

    // The replaced project shows its focus history on its sheet.
    await openProject(page, 'Deck rebuild');
    await expect(page.getByTestId('focus-history')).toContainText('Replaced by Dream sauna');

    // Bringing it back reactivates its focus and keeps the first period.
    await page.getByRole('button', { name: /Make this our focus/ }).click();
    await page.getByTestId('confirm-replace').getByRole('button', { name: 'Yes, replace it' }).click();
    await expect(focusCard(page)).toContainText('Deck rebuild');
    await expect(focusCard(page)).toContainText('Back in focus · 2nd time');
    const back = await stored(page, 'p1');
    expect(back.focusHistory).toHaveLength(2);
    expect(back.focusHistory[0].endReason).toBe('replaced');
    expect(back.focusHistory[1].endedAt).toBeUndefined();
  });

  test('HOME-FOC-003 + HOME-FOC-005: Dreaming asks for an estimate and room, and only then can move to Planning', async ({ page }) => {
    await useSimulatedBackend(page, seed([focused(1, { name: 'Dream sauna', status: 'dreaming' })], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    const go = step(page).getByRole('button', { name: 'Move to Planning' });
    await expect(go).toBeDisabled();
    await step(page).getByLabel('Room').selectOption('bedroom');
    await step(page).getByLabel('Your estimate ($)').fill('4000');
    await expect(go).toBeEnabled();
    await go.click();

    await expect(step(page)).toContainText('No quotes yet');
    const saved = await stored(page, 'p1');
    expect(saved).toMatchObject({ status: 'planning', estimatedCost: 4000, category: 'bedroom' });
    expect(saved.stageHistory).toHaveLength(1);
    expect(saved.stageHistory[0]).toMatchObject({ from: 'dreaming', to: 'planning', by: 'Dev' });
  });

  test('HOME-FOC-003 + HOME-FOC-004 + HOME-FOC-005: Planning collects quotes; a blank amount is refused; choosing one sets the quoted cost and unlocks Quoted', async ({ page }) => {
    await useSimulatedBackend(page, seed([focused(1, { name: 'Deck rebuild', status: 'planning', estimatedCost: 5000 })], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    const go = step(page).getByRole('button', { name: 'Mark as Quoted' });
    await expect(step(page)).toContainText('No quotes yet');
    await expect(go).toBeDisabled();

    await step(page).getByRole('button', { name: /Add a quote/ }).click();
    await step(page).getByLabel('Who is the quote from').fill('Acme Decks');
    await step(page).getByRole('button', { name: 'Save quote' }).click();
    await expect(step(page)).toContainText('Enter the quote amount.');
    expect((await stored(page, 'p1')).quotes).toBeUndefined();

    await step(page).getByLabel('Quote amount').fill('6150');
    await step(page).getByLabel('Quote note').fill('Includes railing');
    await step(page).getByRole('button', { name: 'Save quote' }).click();
    await step(page).getByRole('button', { name: /Add a quote/ }).click();
    await step(page).getByLabel('Who is the quote from').fill('Budget Build');
    await step(page).getByLabel('Quote amount').fill('5400');
    await step(page).getByRole('button', { name: 'Save quote' }).click();

    await expect(page.getByTestId('quote-row')).toHaveCount(2);
    await expect(go).toBeDisabled(); // quotes exist but none chosen
    expect((await stored(page, 'p1')).quotedCost).toBeNull();

    await page.getByTestId('quote-row').filter({ hasText: 'Acme Decks' }).getByRole('button', { name: 'Choose' }).click();
    await expect(go).toBeEnabled();
    let saved = await stored(page, 'p1');
    expect(saved.quotedCost).toBe(6150);
    expect(saved.quotes.map(q => [q.from, q.amount, q.chosen])).toEqual([['Acme Decks', 6150, true], ['Budget Build', 5400, false]]);
    expect(saved.quotes[0].note).toBe('Includes railing');

    await go.click();
    await expect(page.getByTestId('quote-vs-estimate')).toHaveText('Chosen quote $6,150 against an estimate of $5,000 (+23%)');
    saved = await stored(page, 'p1');
    expect(saved.status).toBe('quoted');
    expect(saved.stageHistory[0]).toMatchObject({ from: 'planning', to: 'quoted' });
  });

  test('HOME-FOC-003 + HOME-FOC-005: Quoted needs a start date before the work can start', async ({ page }) => {
    await useSimulatedBackend(page, seed([focused(1, { name: 'Deck rebuild', status: 'quoted', estimatedCost: 5000, quotedCost: 6150 })], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    const go = step(page).getByRole('button', { name: 'Start the work' });
    await expect(go).toBeDisabled();
    await step(page).getByLabel('Start date').fill('2027-03-15');
    await expect(go).toBeEnabled();
    await go.click();

    await expect(step(page)).toContainText('Started Mar 15, 2027');
    await expect(page.getByTestId('task-count')).toHaveText('No tasks yet');
    expect(await stored(page, 'p1')).toMatchObject({ status: 'in-progress', startDate: '2027-03-15' });
  });

  test('HOME-FOC-003 + HOME-FOC-005 + HOME-FOC-007: tasks are ticked off; unticked tasks ask before Done; the finished card records the actual cost', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      focused(1, { name: 'Deck rebuild', status: 'in-progress', estimatedCost: 5000, quotedCost: 6000, startDate: '2027-03-15' }, 20),
      project(2, { name: 'Dream sauna' }),
    ], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    for (const t of ['Order lumber', 'Pour footings']) {
      await step(page).getByLabel('New task').fill(t);
      await step(page).getByRole('button', { name: 'Add', exact: true }).click();
    }
    await expect(page.getByTestId('task-count')).toHaveText('0 of 2 done');
    await step(page).getByRole('checkbox', { name: 'Order lumber' }).check();
    await expect(page.getByTestId('task-count')).toHaveText('1 of 2 done');
    expect((await stored(page, 'p1')).tasks.map(t => [t.text, t.done])).toEqual([['Order lumber', true], ['Pour footings', false]]);

    await step(page).getByRole('button', { name: 'Mark it done' }).click();
    await expect(page.getByTestId('confirm-done')).toContainText('1 task isn’t ticked off.');
    await page.getByTestId('confirm-done').getByRole('button', { name: 'Not yet' }).click();
    expect((await stored(page, 'p1')).status).toBe('in-progress');

    await step(page).getByRole('button', { name: 'Mark it done' }).click();
    await page.getByTestId('confirm-done').getByRole('button', { name: 'Yes, it’s done' }).click();

    const fin = page.getByTestId('finished-card');
    await expect(fin).toContainText('Deck rebuild');
    await expect(page.getByTestId('finished-days')).toHaveText('20 days in focus');
    const states = await fin.getByTestId('stage-track').locator('li').evaluateAll(els => els.map(e => e.dataset.state));
    expect(states).toEqual(['passed', 'passed', 'passed', 'passed', 'passed']);
    await expect(focusCard(page)).toHaveCount(0);

    let saved = await stored(page, 'p1');
    expect(saved.status).toBe('done');
    expect(saved.focusHistory[0]).toMatchObject({ endReason: 'completed', stageAtEnd: 'done' });
    expect(saved.stageHistory[0]).toMatchObject({ from: 'in-progress', to: 'done' });
    expect(await meta(page)).toMatchObject({ focusProjectId: null, finishedProjectId: 'p1' });

    // It stays up across a reload until someone closes it.
    await page.reload();
    await expect(page.getByTestId('finished-card')).toBeVisible();

    await page.getByLabel('What did it cost in the end? (optional)').fill('6150');
    await page.getByTestId('finished-card').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('finished-card')).toHaveCount(0);
    await expect(page.getByTestId('focus-invite')).toBeVisible();
    expect((await stored(page, 'p1')).actualCost).toBe(6150);
    expect((await meta(page)).finishedProjectId).toBeNull();

    await page.getByRole('button', { name: /Done ✓/ }).click();
    await expect(page.getByText('$5,000 est. → $6,150 actual (+23%)')).toBeVisible();
  });

  test('HOME-FOC-007: "Pick our next focus" on the finished card hands the focus to another project', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      project(1, { name: 'Deck rebuild', status: 'done', focusHistory: [{ startedAt: Date.now() - 9 * DAY, startedBy: 'Sam', stageAtStart: 'planning', endedAt: Date.now() - 2 * DAY, endReason: 'completed', stageAtEnd: 'done' }] }),
      project(2, { name: 'Dream sauna' }),
    ], { focusProjectId: null, finishedProjectId: 'p1' }));
    await page.goto(HOME_URL);

    await expect(page.getByTestId('finished-days')).toHaveText('7 days in focus');
    await page.getByRole('button', { name: 'Pick our next focus' }).click();
    await page.getByRole('dialog', { name: 'Pick our focus' }).getByText('Dream sauna').click();

    await expect(focusCard(page)).toContainText('Dream sauna');
    await expect(page.getByTestId('finished-card')).toHaveCount(0);
    expect(await meta(page)).toMatchObject({ focusProjectId: 'p2', finishedProjectId: null });
  });

  test('HOME-FOC-005: the sheet can change status freely, and every change lands in the stage history', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      project(1, { name: 'Dream sauna', status: 'planning', stageHistory: [{ from: 'dreaming', to: 'planning', at: new Date(2027, 2, 10, 12).getTime(), by: 'Sam' }] }),
    ]));
    await page.goto(HOME_URL);

    await openProject(page, 'Dream sauna');
    await expect(page.getByTestId('stage-history')).toContainText('Dreaming → Planning · Mar 10, 2027 · Sam');
    await page.getByRole('button', { name: 'In Progress', exact: true }).click(); // skips Quoted
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect.poll(async () => (await stored(page, 'p1')).status).toBe('in-progress');
    const saved = await stored(page, 'p1');
    expect(saved.stageHistory).toHaveLength(2);
    expect(saved.stageHistory[1]).toMatchObject({ from: 'planning', to: 'in-progress', by: 'Dev' });
  });

  test('HOME-FOC-004: quotes are managed on the project sheet too, and an older typed quote appears as the chosen quote', async ({ page }) => {
    await useSimulatedBackend(page, seed([project(1, { name: 'Roof', status: 'quoted', estimatedCost: 8000, quotedCost: 9000 })]));
    await page.goto(HOME_URL);

    await openProject(page, 'Roof');
    await expect(page.getByTestId('chosen-quote')).toHaveText('$9,000');
    await expect(page.getByTestId('quote-row')).toHaveCount(1);

    await page.getByRole('button', { name: /Add a quote/ }).click();
    await page.getByLabel('Who is the quote from').fill('TopRoof');
    await page.getByLabel('Quote amount').fill('8500');
    await page.getByRole('button', { name: 'Save quote' }).click();
    await page.getByTestId('quote-row').filter({ hasText: 'TopRoof' }).getByRole('button', { name: 'Choose' }).click();
    await expect(page.getByTestId('chosen-quote')).toHaveText('$8,500');
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect.poll(async () => (await stored(page, 'p1')).quotedCost).toBe(8500);
    expect((await stored(page, 'p1')).quotes).toHaveLength(2);
  });

  test('HOME-FOC-001: deleting the focus project clears the household focus', async ({ page }) => {
    await useSimulatedBackend(page, seed([focused(1, { name: 'Deck rebuild', status: 'planning' }), project(2, { name: 'Dream sauna' })], { focusProjectId: 'p1', finishedProjectId: null }));
    await page.goto(HOME_URL);

    await focusCard(page).getByRole('button', { name: 'Open Deck rebuild' }).click();
    await page.getByRole('button', { name: /Delete/ }).click();
    await page.getByRole('button', { name: /Yes, delete/ }).click();

    await expect(focusCard(page)).toHaveCount(0);
    await expect(page.getByTestId('focus-invite')).toBeVisible();
    expect((await meta(page)).focusProjectId).toBeNull();
  });
});
