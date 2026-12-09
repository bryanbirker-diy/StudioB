// SIMULATED BACKEND — these tests run against an imitation of Firestore
// (./simulated-backend.js), not the real service. They prove the app's own
// logic given controlled data; they do not prove security rules or real sync.
//
// Test titles start with the requirement id and criterion number they prove,
// e.g. "EXPL-SPOT-001 AC2", matching the Ours Requirements document.

const { test, expect } = require('@playwright/test');
const { trackUnexpectedConsoleErrors } = require('../helpers');
const { useSimulatedBackend, readBackend, at, HOUSEHOLD, MEMBER } = require('./simulated-backend');

const TRIPS = `${HOUSEHOLD}/trips`;
const META = `${HOUSEHOLD}/meta/exploring`;
const URL_ = '/projects/Exploring/?dev=1';
const DAY = 86400000;
const T0 = Date.now() - 30 * DAY;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

/** Local 'YYYY-MM-DD' for today + n days. */
function iso(n = 0) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function trip(n, fields) {
  return { id: `t${n}`, status: 'dreaming', duration: 3, startDate: '', targetDate: '', estimatedCost: 0, notes: '',
    createdAt: at(T0 + n * 1000), updatedAt: at(T0 + n * 1000), ...fields };
}
function seed(trips, meta) {
  const docs = Object.fromEntries(trips.map(t => [`${TRIPS}/${t.id}`, t]));
  if (meta) docs[META] = meta;
  return docs;
}
/** A trip already in the spotlight. */
function spotlit(n, fields, times = 1) {
  const h = [];
  for (let i = 1; i < times; i++) h.push({ startedAt: T0 + i, startedBy: 'Sam', stageAtStart: 'planning', endedAt: T0 + i + 10, endReason: 'removed', stageAtEnd: 'planning' });
  h.push({ startedAt: Date.now() - 3 * DAY, startedBy: 'Sam', stageAtStart: fields.status || 'dreaming' });
  return trip(n, { spotlightHistory: h, ...fields });
}
const card = page => page.getByTestId('spotlight-card');
const step = page => page.getByTestId('spotlight-step');
async function stored(page, id) { return (await readBackend(page))[`${TRIPS}/${id}`]; }
async function meta(page) { return (await readBackend(page))[META]; }
async function openTrip(page, name) {
  await page.getByTestId('trip-list').getByText(name, { exact: true }).click();
  await expect(page.getByText('Edit trip', { exact: true })).toBeVisible();
}
async function listNames(page) {
  return page.getByTestId('trip-list').getByTestId('trip-card').evaluateAll(els => els.map(e => e.dataset.trip));
}

test.describe('[simulated] Our Exploring — the next adventure', () => {
  test('EXPL-SPOT-011 AC1 + EXPL-SPOT-001 AC1/AC6 + EXPL-SPOT-002 AC1: the invitation picks a trip, saved for the household and pinned above the list', async ({ page }) => {
    const errors = trackUnexpectedConsoleErrors(page);
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Iceland' }), trip(2, { name: 'Japan' }), trip(3, { name: 'Maine' }),
    ]));
    await page.goto(URL_);
    const invite = page.getByTestId('spotlight-invite');
    await expect(invite.getByText('Where to next?')).toBeVisible();
    await invite.getByRole('button', { name: 'Pick our next adventure' }).click();
    await page.getByRole('dialog', { name: 'Pick our next adventure' }).getByText('Japan', { exact: true }).click();

    await expect(card(page)).toContainText('Our next adventure');
    await expect(card(page).getByRole('heading', { name: 'Japan' })).toBeVisible();
    await expect(page.getByTestId('spotlight-invite')).toHaveCount(0);
    expect(await listNames(page)).not.toContain('Japan');
    expect((await meta(page)).spotlightTripId).toBe('t2');
    expect((await stored(page, 't2')).spotlightHistory).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test('EXPL-SPOT-011 AC2/AC3: the invitation suggests the soonest booked trip and spotlights it in one tap', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Ohio', status: 'booked', startDate: iso(90) }),
      trip(2, { name: 'Florida', status: 'booked', startDate: iso(40) }),
      trip(3, { name: 'Dream', status: 'dreaming' }),
    ]));
    await page.goto(URL_);
    const suggestion = page.getByTestId('spotlight-suggestion');
    await expect(suggestion).toContainText('Florida');
    await suggestion.click();
    await expect(card(page).getByRole('heading', { name: 'Florida' })).toBeVisible();
    expect((await meta(page)).spotlightTripId).toBe('t2');
  });

  test('EXPL-SPOT-011 AC4: no invitation when every trip is Home again', async ({ page }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Old trip', status: 'done', startDate: '2025-05-01' })]));
    await page.goto(URL_);
    await expect(page.getByTestId('travel-story')).toContainText('Old trip');
    await expect(page.getByTestId('spotlight-invite')).toHaveCount(0);
  });

  test('EXPL-SPOT-011 AC5: with no trips the empty state shows and no invitation', async ({ page }) => {
    await useSimulatedBackend(page, {});
    await page.goto(URL_);
    await expect(page.getByText('Where do you want to go?')).toBeVisible();
    await expect(page.getByTestId('spotlight-invite')).toHaveCount(0);
  });

  test('EXPL-SPOT-002 AC2/AC5/AC6: a Booked spotlight shows "23 days to go" and the six-stage track, readable at 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Florida', status: 'booked', startDate: iso(23), whosComing: 'family' })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await expect(page.getByTestId('spotlight-countdown')).toHaveText('23 days to go');
    const states = await card(page).locator('[data-stage]').evaluateAll(els => els.map(e => `${e.dataset.stage}:${e.dataset.state}`));
    expect(states).toEqual(['dreaming:passed', 'planning:passed', 'booked:current', 'prepping:ahead', 'away:ahead', 'done:ahead']);
    for (const label of ['Dreaming', 'Planning', 'Booked', 'Getting ready', 'Away', 'Home again']) {
      const el = page.getByTestId('trip-track').getByText(label, { exact: true });
      await expect(el).toBeVisible();
      const clipped = await el.evaluate(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > window.innerWidth);
      expect(clipped, `${label} is clipped`).toBe(false);
    }
  });

  test('EXPL-SPOT-002 AC3/AC4: "Tomorrow!" the day before, and "by <date>" with no countdown when there is no start date', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Soon', status: 'booked', startDate: iso(1) })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await expect(page.getByTestId('spotlight-countdown')).toHaveText('Tomorrow!');

    const target = `${new Date().getFullYear() + 1}-06-01`;
    await page.evaluate(([key, path, t]) => {
      const db = JSON.parse(localStorage.getItem(key));
      db[path] = { ...db[path], status: 'dreaming', startDate: '', targetDate: t };
      localStorage.setItem(key, JSON.stringify(db));
    }, ['__sim_fs', `${TRIPS}/t1`, target]);
    await page.reload();
    await expect(page.getByTestId('spotlight-dates')).toHaveText('by June 1');
    await expect(page.getByTestId('spotlight-countdown')).toHaveCount(0);
  });

  test('EXPL-SPOT-003 AC1/AC2/AC3/AC6 + EXPL-SPOT-005 AC4: the calendar moves Booked trips on and records it as automatic; dreams are left alone', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Lake', status: 'booked', startDate: iso(13) }),
      trip(2, { name: 'City', status: 'prepping', startDate: iso(0) }),
      trip(3, { name: 'Coast', status: 'away', startDate: iso(-4), duration: 3 }),
      trip(4, { name: 'Late plan', status: 'planning', targetDate: iso(-5) }),
    ]));
    await page.goto(URL_);
    await expect.poll(async () => (await stored(page, 't1')).status).toBe('prepping');
    const lake = await stored(page, 't1');
    expect(lake.stageHistory.at(-1)).toMatchObject({ from: 'booked', to: 'prepping', by: 'auto' });
    expect((await stored(page, 't2')).status).toBe('away');
    expect((await stored(page, 't3')).status).toBe('done');
    expect((await stored(page, 't4')).status).toBe('planning');

    await openTrip(page, 'Lake');
    await expect(page.getByTestId('stage-history')).toContainText('Booked → Getting ready');
    await expect(page.getByTestId('stage-history')).toContainText('· automatically');
  });

  test('EXPL-SPOT-003 AC4/AC5: moving a Getting ready trip 30 days later returns it to Booked; an old Done trip shows as Home again unchanged', async ({ page }) => {
    const legacy = trip(2, { name: 'Old trip', status: 'done', startDate: '2024-04-02' });
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Lake', status: 'prepping', startDate: iso(10) }),
      legacy,
    ]));
    await page.goto(URL_);
    await expect(page.getByTestId('travel-story')).toContainText('Old trip');
    expect(await stored(page, 't2')).toEqual(legacy);

    await openTrip(page, 'Lake');
    await page.getByRole('dialog', { name: 'Edit trip' }).locator('input[type="date"]').first().fill(iso(40));
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(async () => (await stored(page, 't1')).status).toBe('booked');
    expect((await stored(page, 't1')).stageHistory.at(-1)).toMatchObject({ from: 'prepping', to: 'booked', by: 'auto' });
  });

  test('EXPL-SPOT-004 AC1/AC2 + EXPL-SPOT-005: Dreaming asks "when by?" and only then can start planning; the step is recorded', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Iceland' })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    const go = step(page).getByRole('button', { name: 'Start planning' });
    await expect(go).toBeDisabled();
    await step(page).getByLabel('Complete by').fill(iso(60));
    await expect(go).toBeEnabled();
    await go.click();
    await expect.poll(async () => (await stored(page, 't1')).status).toBe('planning');
    expect((await stored(page, 't1')).stageHistory).toEqual([expect.objectContaining({ from: 'dreaming', to: 'planning', by: 'Dev' })]);
  });

  test('EXPL-SPOT-004 AC3/AC4 + EXPL-SPOT-005 AC1/AC2/AC3: Planning offers windows, "These dates" sets the start, and a confirmed booking unlocks "We\'re booked!"', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Iceland', status: 'planning', duration: 3, targetDate: iso(60), windowType: 'any' })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    const windows = step(page).getByTestId('spotlight-window');
    await expect(windows.first()).toBeVisible();
    const n = await windows.count();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(3);
    await windows.first().getByRole('button', { name: 'These dates' }).click();
    await expect.poll(async () => (await stored(page, 't1')).startDate).toMatch(/^\d{4}-\d\d-\d\d$/);
    await expect(page.getByTestId('spotlight-chosen-dates')).toBeVisible();

    const booked = step(page).getByRole('button', { name: "We're booked!" });
    await expect(booked).toBeDisabled();
    await step(page).getByRole('button', { name: '＋ Add a booking' }).click();
    await step(page).getByLabel('Booking name').fill('Guesthouse');
    await step(page).getByLabel('Confirmed', { exact: true }).check();
    await step(page).getByRole('button', { name: 'Save booking' }).click();
    await expect(booked).toBeEnabled();
    await booked.click();
    await expect.poll(async () => ['booked', 'prepping'].includes((await stored(page, 't1')).status)).toBe(true);
    const h = (await stored(page, 't1')).stageHistory;
    expect(h[0]).toMatchObject({ from: 'planning', to: 'booked', by: 'Dev' });

    await page.getByRole('button', { name: 'Open Iceland' }).click();
    const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    await expect(page.getByTestId('stage-history')).toContainText(`Planning → Booked · ${today} · Dev`);
  });

  test('EXPL-SPOT-004 AC5: a Booked spotlight counts confirmed bookings and names what is still to confirm', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Coast', status: 'booked', startDate: iso(40), bookings: [
      { id: 'b1', type: 'stay', name: 'Beach house', date: iso(40), confirmed: true },
      { id: 'b2', type: 'travel', name: 'Car rental', date: iso(40), confirmed: false },
    ] })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await expect(page.getByTestId('booking-summary')).toContainText('1 of 2 confirmed');
    await expect(page.getByTestId('still-to-confirm')).toHaveText('Still to confirm: Car rental');
  });

  test('EXPL-SPOT-005 AC5/AC6: the sheet can move a trip back to Planning, recorded; older trips show no invented history', async ({ page }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Coast', status: 'booked', startDate: iso(60) })]));
    await page.goto(URL_);
    await openTrip(page, 'Coast');
    await expect(page.getByTestId('stage-history')).toHaveCount(0);
    await page.getByRole('dialog', { name: 'Edit trip' }).getByRole('button', { name: 'Planning', exact: true }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(async () => (await stored(page, 't1')).status).toBe('planning');
    expect((await stored(page, 't1')).stageHistory).toEqual([expect.objectContaining({ from: 'booked', to: 'planning', by: 'Dev' })]);
  });

  test('EXPL-SPOT-006 AC1–AC5: bookings hold their details, compare against the estimate, copy codes, refuse blank names and open links in a new tab', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await useSimulatedBackend(page, seed([trip(1, { name: 'Coast', status: 'planning', estimatedCost: 1000, bookings: [
      { id: 'b0', type: 'travel', name: 'Ferry', date: iso(30), cost: 250, confirmed: true, link: 'https://example.com/ferry' },
    ] })]));
    await page.goto(URL_);
    await openTrip(page, 'Coast');
    const sheet = page.getByRole('dialog', { name: 'Edit trip' });
    const bookings = sheet.getByTestId('bookings');

    await bookings.getByRole('button', { name: '＋ Add a booking' }).click();
    await bookings.getByRole('button', { name: 'Save booking' }).click();
    await expect(bookings.getByRole('alert')).toHaveText('Give the booking a name.');
    expect((await stored(page, 't1')).bookings).toHaveLength(1);

    await bookings.getByLabel('Type').selectOption('stay');
    await bookings.getByLabel('Booking name').fill('Beach house');
    await bookings.getByLabel('Date').fill(iso(31));
    await bookings.getByLabel('Confirmation code').fill('HX4492');
    await bookings.getByLabel('Cost ($)').fill('900');
    await bookings.getByRole('button', { name: 'Save booking' }).click();
    await expect.poll(async () => (await stored(page, 't1')).bookings.length).toBe(2);
    expect((await stored(page, 't1')).bookings[1]).toMatchObject({ type: 'stay', name: 'Beach house', date: iso(31), code: 'HX4492', cost: 900 });

    await expect(bookings.getByTestId('booking-costs')).toHaveText('$1,000 est. → $1,150 booked (+15%)');
    await expect(bookings.getByTestId('booked-total')).toHaveCSS('color', await page.evaluate(() => {
      const el = document.createElement('span'); el.style.color = 'var(--terracotta)'; document.body.appendChild(el);
      const c = getComputedStyle(el).color; el.remove(); return c;
    }));

    await bookings.getByRole('button', { name: 'Copy code HX4492' }).click();
    await expect(bookings.getByRole('button', { name: 'Copy code HX4492' })).toHaveText('✓ Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('HX4492');

    await expect(bookings.getByRole('link', { name: 'Ferry' })).toHaveAttribute('target', '_blank');
  });

  test('EXPL-SPOT-007 AC1/AC3/AC4/AC5: Getting ready starts from our usual list, counts ticks, and the starter list applies until edited', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Lake', status: 'prepping', startDate: iso(5) })],
      { spotlightTripId: 't1', usualPrep: [{ id: 'u1', text: 'Hold the mail' }, { id: 'u2', text: 'Charge devices' }] }));
    await page.goto(URL_);
    await step(page).getByRole('button', { name: 'Start from our usual list' }).click();
    await expect(step(page).getByTestId('prep-row')).toHaveCount(2);
    await step(page).getByRole('checkbox', { name: 'Hold the mail' }).check();
    await expect(page.getByTestId('prep-count')).toHaveText('1 of 2 done');
    const prep = (await stored(page, 't1')).prep;
    expect(prep.map(p => [p.text, p.done])).toEqual([['Hold the mail', true], ['Charge devices', false]]);

    // AC5: a household that never edited its list gets the five starters.
    await page.evaluate(([key, path]) => {
      const db = JSON.parse(localStorage.getItem(key));
      db[path] = { spotlightTripId: 't1' };
      db[`${path.replace('meta/exploring', 'trips/t1')}`].prep = [];
      localStorage.setItem(key, JSON.stringify(db));
    }, ['__sim_fs', META]);
    await page.reload();
    await step(page).getByRole('button', { name: 'Start from our usual list' }).click();
    await expect(step(page).getByTestId('prep-row')).toHaveCount(5);
    await expect(page.getByTestId('prep-count')).toHaveText('0 of 5 done');
  });

  test('EXPL-SPOT-007 AC4: once Away, the checklist leaves the card but stays in the sheet', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Lake', status: 'away', startDate: iso(0), duration: 3,
      prep: [{ id: 'p1', text: 'Hold the mail', done: false }] })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await expect(step(page).getByTestId('prep-row')).toHaveCount(0);
    await page.getByRole('button', { name: 'Open Lake' }).click();
    await expect(page.getByTestId('sheet-prep').getByText('Hold the mail')).toBeVisible();
  });

  test('EXPL-SPOT-008 AC1–AC5: Away shows the day, today\'s bookings, and collects moments of up to 280 characters', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Coast', status: 'away', startDate: iso(-1), duration: 5, bookings: [
      { id: 'b1', type: 'activity', name: 'Kayak tour', date: iso(0), confirmed: true },
      { id: 'b2', type: 'activity', name: 'Whale watch', date: iso(1), confirmed: true },
    ] })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await expect(page.getByTestId('day-of-trip')).toHaveText('Day 2 of 5');
    await expect(page.getByTestId('today-bookings')).toContainText('Kayak tour');
    await expect(page.getByTestId('today-bookings')).not.toContainText('Whale watch');

    await step(page).getByLabel('Add a moment').fill('x'.repeat(281));
    await step(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(step(page).getByRole('alert')).toContainText('280');
    expect((await stored(page, 't1')).moments).toBeUndefined();

    await step(page).getByLabel('Add a moment').fill('Found the best taco stand');
    await step(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(step(page).getByTestId('moment').first()).toContainText('Found the best taco stand');
    await expect(step(page).getByTestId('moment').first()).toContainText('Dev');
    expect((await stored(page, 't1')).moments).toEqual([expect.objectContaining({ text: 'Found the best taco stand', by: 'Dev' })]);
  });

  test('EXPL-SPOT-008 AC3: "Nothing booked today" when no booking is dated today', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Coast', status: 'away', startDate: iso(0), duration: 2 })], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await expect(page.getByTestId('today-bookings')).toHaveText('Nothing booked today');
  });

  test('EXPL-SPOT-009 AC1/AC2/AC3/AC5/AC6: coming home shows the welcome card, records cost and rating, and closing it files the trip in the story', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      spotlit(1, { name: 'Coast', status: 'away', startDate: iso(-4), duration: 4, estimatedCost: 2000 }),
      trip(2, { name: 'Next dream' }),
    ], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    const welcome = page.getByTestId('welcome-card');
    await expect(welcome.getByRole('heading', { name: 'Coast' })).toBeVisible();
    await expect(welcome.getByTestId('days-away')).toHaveText('4 days away');
    const states = await welcome.locator('[data-stage]').evaluateAll(els => els.map(e => e.dataset.state));
    expect(states).toEqual(Array(6).fill('passed'));
    await expect.poll(async () => (await meta(page))?.finishedTripId).toBe('t1');
    expect((await stored(page, 't1')).spotlightHistory.at(-1)).toMatchObject({ endReason: 'completed', stageAtEnd: 'done' });

    await welcome.getByLabel('What did it cost in the end? (optional)').fill('2300');
    await welcome.getByRole('button', { name: 'Rate 4 of 5' }).click();
    await expect(welcome.getByTestId('actual-vs-estimate')).toHaveText('$2,000 est. → $2,300 actual (+15%)');
    await expect.poll(async () => (await stored(page, 't1')).ratings).toEqual({ [MEMBER]: 4 });
    expect((await stored(page, 't1')).actualCost).toBe(2300);
    await expect(welcome.getByTestId('avg-rating')).toHaveText('★ 4');

    await page.reload();
    await expect(page.getByTestId('welcome-card')).toBeVisible();

    await page.getByTestId('welcome-card').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('welcome-card')).toHaveCount(0);
    await expect(page.getByTestId('travel-story')).toContainText('Coast');
    await expect(page.getByTestId('spotlight-invite')).toBeVisible();
    expect(await meta(page)).toMatchObject({ spotlightTripId: null, finishedTripId: null });
  });

  test('EXPL-SPOT-009 AC4: "Pick our next adventure" on the welcome card hands the spotlight on', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Coast', status: 'done', startDate: iso(-6), duration: 2 }),
      trip(2, { name: 'Next dream' }),
    ], { spotlightTripId: null, finishedTripId: 't1' }));
    await page.goto(URL_);
    await page.getByTestId('welcome-card').getByRole('button', { name: 'Pick our next adventure' }).click();
    await page.getByRole('dialog', { name: 'Pick our next adventure' }).getByText('Next dream', { exact: true }).click();
    await expect(card(page).getByRole('heading', { name: 'Next dream' })).toBeVisible();
    expect(await meta(page)).toMatchObject({ spotlightTripId: 't2', finishedTripId: null });
  });

  test('EXPL-SPOT-010 AC1–AC5 + EXPL-SPOT-001 AC4: replacing the spotlight asks first, keeps the old trip\'s work, and a return says "2nd time"', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      spotlit(1, { name: 'Florida', status: 'planning', startDate: iso(70), bookings: [{ id: 'b1', type: 'stay', name: 'Condo', confirmed: true }, { id: 'b2', type: 'other', name: 'Tickets', confirmed: false }] }),
      trip(2, { name: 'Asheville', status: 'planning' }),
    ], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await openTrip(page, 'Asheville');
    await page.getByRole('button', { name: '✈ Make this our next adventure' }).click();
    await expect(page.getByTestId('confirm-replace')).toContainText('‘Asheville’ will replace ‘Florida’');
    expect((await meta(page)).spotlightTripId).toBe('t1');
    await page.getByRole('button', { name: 'Yes, replace it' }).click();

    await expect(card(page).getByRole('heading', { name: 'Asheville' })).toBeVisible();
    expect(await listNames(page)).toContain('Florida');
    const florida = await stored(page, 't1');
    expect(florida.bookings).toHaveLength(2);
    expect(florida.startDate).toBe(iso(70));
    expect(florida.spotlightHistory.at(-1)).toMatchObject({ endReason: 'replaced', replacedBy: 'Asheville' });

    // Take Asheville out, then bring Florida back.
    await page.getByRole('button', { name: 'Open Asheville' }).click();
    await page.getByRole('button', { name: 'Take out of spotlight' }).click();
    expect((await meta(page)).spotlightTripId).toBe(null);
    await openTrip(page, 'Florida');
    await page.getByRole('button', { name: '✈ Make this our next adventure' }).click();
    await expect(page.getByTestId('spotlight-return')).toHaveText(' · Back in the spotlight · 2nd time');
    await page.getByRole('button', { name: 'Open Florida' }).click();
    const lines = page.getByTestId('spotlight-history').locator('li');
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toContainText('Replaced by Asheville');
    await expect(lines.nth(1)).toContainText('Our next adventure now');
  });

  test('EXPL-SPOT-001 AC3/AC5: no spotlight control on a Home again trip; deleting the spotlight trip clears it', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      spotlit(1, { name: 'Florida', status: 'planning' }),
      trip(2, { name: 'Old trip', status: 'done', startDate: '2025-03-01' }),
    ], { spotlightTripId: 't1' }));
    await page.goto(URL_);
    await page.getByTestId('travel-story').getByText('Old trip').click();
    await expect(page.getByText('Edit trip', { exact: true })).toBeVisible();
    await expect(page.getByTestId('sheet-spotlight')).toHaveCount(0);
    await page.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'Open Florida' }).click();
    await page.getByRole('button', { name: 'Delete trip' }).click();
    await page.getByRole('button', { name: 'Yes, delete' }).click();
    await expect(card(page)).toHaveCount(0);
    expect((await meta(page)).spotlightTripId).toBe(null);
  });

  test('EXPL-SPOT-001 AC2: a spotlight set on one screen appears on another without a refresh', async ({ page, context }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Iceland' }), trip(2, { name: 'Japan' })]));
    await page.goto(URL_);
    const other = await context.newPage();
    await other.goto(URL_);
    await expect(other.getByTestId('spotlight-invite')).toBeVisible();
    await page.getByTestId('spotlight-invite').getByRole('button', { name: 'Pick our next adventure' }).click();
    await page.getByRole('dialog', { name: 'Pick our next adventure' }).getByText('Iceland', { exact: true }).click();
    await expect(other.getByTestId('spotlight-card').getByRole('heading', { name: 'Iceland' })).toBeVisible();
  });
});

test.describe('[simulated] Our Exploring — list, dreams, fund and memories', () => {
  test('EXPL-TRIP-003 AC1–AC4: Away, Getting ready, Booked, Planning, Dreaming; Home again only in the story', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Dream', status: 'dreaming' }),
      trip(2, { name: 'Plan May', status: 'planning', targetDate: iso(150) }),
      trip(3, { name: 'Plan undated', status: 'planning' }),
      trip(4, { name: 'Plan March', status: 'planning', targetDate: iso(90) }),
      trip(5, { name: 'Booked late', status: 'booked', startDate: iso(120) }),
      trip(6, { name: 'Booked soon', status: 'booked', startDate: iso(40) }),
      trip(7, { name: 'Ready', status: 'prepping', startDate: iso(5) }),
      trip(8, { name: 'Gone', status: 'away', startDate: iso(0) }),
      trip(9, { name: 'Past', status: 'done', startDate: '2025-02-01' }),
    ], { spotlightTripId: null }));
    await page.goto(URL_);
    await expect(page.getByTestId('trip-list')).toBeVisible();
    await expect(page.getByTestId('trip-card')).toHaveCount(8);
    expect(await listNames(page)).toEqual(['Gone', 'Ready', 'Booked soon', 'Booked late', 'Plan March', 'Plan May', 'Plan undated', 'Dream']);
    await expect(page.getByTestId('travel-story')).toContainText('Past');
  });

  test('EXPL-TRIP-004 AC1–AC4: only Dreaming or Planning trips get the terracotta edge; a start date replaces "by"', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Close plan', status: 'planning', targetDate: iso(20) }),
      trip(2, { name: 'Late plan', status: 'planning', targetDate: iso(-2) }),
      trip(3, { name: 'Booked close', status: 'booked', targetDate: iso(20), startDate: iso(60) }),
    ]));
    await page.goto(URL_);
    const cardOf = name => page.locator(`[data-testid="trip-card"][data-trip="${name}"]`);
    const terracotta = await page.evaluate(() => {
      const el = document.createElement('span'); el.style.color = 'var(--terracotta)'; document.body.appendChild(el);
      const c = getComputedStyle(el).color; el.remove(); return c;
    });
    await expect(cardOf('Close plan').getByTestId('trip-target')).toContainText('20d');
    await expect(cardOf('Close plan')).toHaveCSS('border-left-color', terracotta);
    await expect(cardOf('Late plan').getByTestId('trip-target')).toContainText('overdue');
    await expect(cardOf('Booked close')).not.toHaveCSS('border-left-color', terracotta);
    await expect(cardOf('Booked close').getByTestId('trip-target')).toHaveCount(0);
  });

  test('EXPL-DRM-001 AC1/AC2/AC3/AC4: hearts toggle, favourites rise, "Everyone\'s in" shows, and the link opens in a new tab', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'One heart', hearts: ['someone-else'] }),
      trip(2, { name: 'Two hearts', hearts: ['a', 'b'], inspirationUrl: 'https://example.com/post' }),
      trip(3, { name: 'No hearts' }),
    ]));
    await page.goto(URL_);
    await expect(page.getByTestId('trip-card')).toHaveCount(3);
    expect(await listNames(page)).toEqual(['Two hearts', 'One heart', 'No hearts']);
    const noHearts = page.locator('[data-testid="trip-card"][data-trip="No hearts"]');
    await noHearts.getByRole('button', { name: "I'm in ♥" }).click();
    await expect(noHearts.getByTestId('heart-count')).toHaveText('1 heart');
    expect((await stored(page, 't3')).hearts).toEqual([MEMBER]);
    // The preview household has one member, so their heart is everyone's.
    await expect(noHearts.getByTestId('everyones-in')).toBeVisible();
    await noHearts.getByRole('button', { name: "I'm in ♥" }).click();
    await expect(noHearts.getByTestId('heart-count')).toHaveText('0 hearts');
    expect((await stored(page, 't3')).hearts).toEqual([]);

    const link = page.locator('[data-testid="trip-card"][data-trip="Two hearts"]').getByTestId('inspiration-link');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('href', 'https://example.com/post');
  });

  test('EXPL-DRM-001 AC5: a heart added on one screen updates the count on another without a refresh', async ({ page, context }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Dream' })]));
    await page.goto(URL_);
    const other = await context.newPage();
    await other.goto(URL_);
    await page.getByRole('button', { name: "I'm in ♥" }).click();
    await expect(other.getByTestId('heart-count')).toHaveText('1 heart');
  });

  test('EXPL-FUND-001 AC1–AC5: the goal defaults to the estimate; contributions fill the bar; zero is refused; removal lowers the total', async ({ page }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Coast', status: 'planning', estimatedCost: 2000 })]));
    await page.goto(URL_);
    await openTrip(page, 'Coast');
    const fund = page.getByRole('dialog', { name: 'Edit trip' }).getByTestId('trip-fund');
    await expect(fund.getByTestId('fund-goal')).toHaveAttribute('placeholder', '2000');
    await expect(fund.getByTestId('fund-status')).toContainText('$0 of $2,000 saved');

    await fund.getByRole('button', { name: 'Add to fund' }).click();
    await expect(fund.getByRole('alert')).toHaveText('Enter an amount above $0.');
    await fund.getByLabel('Amount put aside').fill('0');
    await fund.getByRole('button', { name: 'Add to fund' }).click();
    await expect(fund.getByRole('alert')).toBeVisible();

    await fund.getByLabel('Amount put aside').fill('400');
    await fund.getByRole('button', { name: 'Add to fund' }).click();
    await fund.getByLabel('Amount put aside').fill('200');
    await fund.getByRole('button', { name: 'Add to fund' }).click();
    await expect(fund.getByTestId('fund-status')).toContainText('$600 of $2,000 saved');
    await expect(fund.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30');
    expect((await stored(page, 't1')).contributions.map(c => [c.amount, c.by])).toEqual([[400, 'Dev'], [200, 'Dev']]);

    await fund.getByRole('button', { name: 'Remove contribution $200' }).click();
    await expect(fund.getByTestId('fund-status')).toContainText('$400 of $2,000 saved');

    await fund.getByLabel('Amount put aside').fill('1600');
    await fund.getByRole('button', { name: 'Add to fund' }).click();
    await expect(fund.getByTestId('fund-status')).toContainText('Fully funded');
  });

  test('EXPL-MEM-001 AC1–AC5: Home again trips become a travel story by year, newest first, with ratings and moments', async ({ page }) => {
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Lake 26', status: 'done', startDate: '2026-06-01', duration: 3, ratings: { a: 4, b: 5 },
        moments: [{ id: 'm1', text: 'First swim', by: 'Sam', at: Date.UTC(2026, 5, 1) }, { id: 'm2', text: 'Last sunset', by: 'Sam', at: Date.UTC(2026, 5, 3) }] }),
      trip(2, { name: 'City 26', status: 'done', startDate: '2026-02-10', duration: 5 }),
      trip(3, { name: 'Coast 27', status: 'done', startDate: '2027-01-02', duration: 2 }),
      trip(4, { name: 'Open', status: 'dreaming' }),
    ]));
    await page.goto(URL_);
    const story = page.getByTestId('travel-story');
    await expect(story.getByTestId('story-year')).toHaveCount(2);
    const years = await story.getByTestId('story-year').evaluateAll(els => els.map(e => e.dataset.year));
    expect(years).toEqual(['2027', '2026']);
    await expect(story.locator('[data-year="2026"]').getByTestId('story-year-heading')).toHaveText('2026 · 2 trips · 8 days away');
    const lake = story.getByTestId('story-entry').filter({ hasText: 'Lake 26' });
    await expect(lake.getByTestId('story-rating')).toHaveText('★ 4.5');
    await expect(lake).toContainText('First swim');
    await lake.click();
    const moments = page.getByTestId('sheet-moments').getByTestId('moment');
    await expect(moments.nth(0)).toContainText('Last sunset');
    await expect(moments.nth(1)).toContainText('First swim');
  });

  test('EXPL-MEM-001 AC5: with no trips Home again there is no travel story', async ({ page }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Open' })]));
    await page.goto(URL_);
    await expect(page.getByTestId('trip-list')).toBeVisible();
    await expect(page.getByTestId('travel-story')).toHaveCount(0);
  });

  test('EXPL-MEM-002 AC1/AC3/AC4 + EXPL-HUB-001: "A year ago today" shows on Trips and the hub, with a moment, and stays dismissed for the day', async ({ page }) => {
    const y = new Date().getFullYear() - 1;
    const d = new Date(); d.setDate(d.getDate() - 1);
    const start = `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await useSimulatedBackend(page, seed([
      trip(1, { name: 'Coast', status: 'done', startDate: start, duration: 3, moments: [{ id: 'm1', text: 'Sandcastle win', by: 'Sam', at: T0 }] }),
    ]));
    await page.goto(URL_);
    const otd = page.getByTestId('on-this-day');
    await expect(otd).toContainText('A year ago today: Coast');
    await expect(otd).toContainText('Sandcastle win');

    await page.goto('/?dev=1');
    await expect(page.getByTestId('exploring-memory')).toHaveText('A year ago today: Coast');

    await page.goto(URL_);
    await page.getByRole('button', { name: 'Dismiss for today' }).click();
    await expect(page.getByTestId('on-this-day')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('travel-story')).toContainText('Coast');
    await expect(page.getByTestId('on-this-day')).toHaveCount(0);
  });

  test('EXPL-MEM-002 AC2: nothing shows when today is outside last year\'s dates', async ({ page }) => {
    const y = new Date().getFullYear() - 1;
    const d = new Date(); d.setDate(d.getDate() + 4);
    const start = `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await useSimulatedBackend(page, seed([trip(1, { name: 'Coast', status: 'done', startDate: start, duration: 3 })]));
    await page.goto(URL_);
    await expect(page.getByTestId('travel-story')).toBeVisible();
    await expect(page.getByTestId('on-this-day')).toHaveCount(0);
  });
});

test.describe('[simulated] Hub — Our Exploring line', () => {
  async function hubLine(page) {
    await page.goto('/?dev=1');
    return page.getByTestId('exploring-status');
  }

  test('EXPL-HUB-001 AC1/AC5: the hub counts down to the spotlight trip with the same number Exploring shows', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Florida', status: 'booked', startDate: iso(23) })], { spotlightTripId: 't1' }));
    await expect(await hubLine(page)).toContainText('Florida in 23 days');
    await page.goto(URL_);
    await expect(page.getByTestId('spotlight-countdown')).toHaveText('23 days to go');
  });

  test('EXPL-HUB-001 AC2: while away the hub shows the day of the trip', async ({ page }) => {
    await useSimulatedBackend(page, seed([spotlit(1, { name: 'Florida', status: 'away', startDate: iso(-1), duration: 5 })], { spotlightTripId: 't1' }));
    await expect(await hubLine(page)).toContainText('Florida · Day 2 of 5');
  });

  test('EXPL-HUB-001 AC3: with the welcome-home card up the hub says welcome home', async ({ page }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Florida', status: 'done', startDate: iso(-8), duration: 5 })], { finishedTripId: 't1' }));
    await expect(await hubLine(page)).toContainText('Welcome home from Florida');
  });

  test('EXPL-HUB-001 AC4: with no spotlight the hub asks "Where to next?"', async ({ page }) => {
    await useSimulatedBackend(page, seed([trip(1, { name: 'Dream' })]));
    await expect(await hubLine(page)).toContainText('Where to next?');
  });
});

test.describe('[simulated] Platform — sheets lock the page behind them', () => {
  test('PLAT-UI-002 AC1–AC3: the Exploring and Home sheets fix the page in place and restore the scroll position on close', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 500 });
    const many = Array.from({ length: 14 }, (_, i) => trip(i + 1, { name: `Trip ${i + 1}`, notes: 'Somewhere nice to go and see things' }));
    await useSimulatedBackend(page, seed(many));
    for (const [url, addLabel, closeName] of [[URL_, '＋ Trip', 'Close'], ['/projects/Home/?dev=1', '＋ Project', null]]) {
      await page.goto(url);
      await page.waitForTimeout(300);
      if (url === URL_) await expect(page.getByTestId('trip-list')).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 400));
      const y = await page.evaluate(() => window.scrollY);
      await page.getByRole('button', { name: addLabel }).first().click();
      await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('fixed');
      if (closeName) await page.getByRole('dialog').getByRole('button', { name: closeName }).click();
      else await page.locator('.modal-backdrop').getByRole('button', { name: '✕' }).first().click();
      await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe('');
      expect(await page.evaluate(() => window.scrollY)).toBe(y);
    }
  });
});
