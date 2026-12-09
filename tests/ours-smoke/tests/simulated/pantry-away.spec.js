// SIMULATED BACKEND — these tests run against an imitation of Firestore
// (./simulated-backend.js), not the real service. They prove the app's own
// logic given controlled data; they do not prove security rules or real sync.
//
// Test titles start with the requirement id and criterion number they prove.

const { test, expect } = require('@playwright/test');
const { trackUnexpectedConsoleErrors } = require('../helpers');
const { useSimulatedBackend, readBackend, HOUSEHOLD } = require('./simulated-backend');

const PLAN = `${HOUSEHOLD}/meta/plan`;
const PANTRY_URL = '/projects/Pantry/?dev=1';

function iso(n = 0) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function plan(fromOffset, days, fill = {}) {
  const slots = [];
  for (let i = 0; i < days; i++) {
    const date = iso(fromOffset + i);
    for (const meal_type of ['breakfast', 'lunch', 'dinner', 'dessert']) {
      const f = fill[`${i}:${meal_type}`];
      slots.push({ id: `s${i}${meal_type}`, date, meal_type, status: f ? f.status : 'empty', recipe_id: f ? f.recipe_id : null, label: '' });
    }
  }
  return { start_date: iso(fromOffset), end_date: iso(fromOffset + days - 1), slots };
}
/** Put trips in Our Exploring's cache on this device, as Exploring would. */
async function cacheTrips(page, trips) {
  await page.context().addInitScript(t => {
    if (localStorage.getItem('ex_trips') === null) localStorage.setItem('ex_trips', JSON.stringify(t));
  }, trips);
}
async function storedPlan(page) { return (await readBackend(page))[PLAN]; }

test.describe('[simulated] Our Pantry — away from home', () => {
  test('EXPL-XMOD-001 AC1/AC2/AC3/AC4: a booked trip inside the plan offers to mark those meals Going out, leaving filled slots and desserts alone', async ({ page }) => {
    const errors = trackUnexpectedConsoleErrors(page);
    const recipe = { id: 'r1', main_dish_name: 'Tacos', side_dishes: [], ingredients: ['tortillas'] };
    await useSimulatedBackend(page, {
      [PLAN]: plan(0, 7, { '3:dinner': { status: 'recipe', recipe_id: 'r1' } }),
      [`${HOUSEHOLD}/recipes/r1`]: recipe,
    });
    await cacheTrips(page, [{ id: 'x1', name: 'Lake weekend', status: 'booked', startDate: iso(2), duration: 3 }]);
    await page.goto(PANTRY_URL);

    const banner = page.getByTestId('away-banner');
    await expect(banner).toContainText('Lake weekend');
    const start = new Date(); start.setDate(start.getDate() + 2);
    const end = new Date(); end.setDate(end.getDate() + 4);
    const mon = d => d.toLocaleDateString('en-US', { month: 'short' });
    const expected = mon(start) === mon(end) ? `${mon(start)} ${start.getDate()} to ${end.getDate()}` : `${mon(start)} ${start.getDate()} to ${mon(end)} ${end.getDate()}`;
    await expect(banner).toContainText(expected);

    await banner.getByRole('button', { name: 'Mark those meals Going out' }).click();
    await expect(page.getByTestId('away-banner')).toHaveCount(0);
    await expect.poll(async () => (await storedPlan(page)).slots.filter(s => s.status === 'going_out').length).toBe(8);
    const slots = (await storedPlan(page)).slots;
    const away = [iso(2), iso(3), iso(4)];
    for (const s of slots) {
      const inTrip = away.includes(s.date);
      if (s.date === iso(3) && s.meal_type === 'dinner') expect(s).toMatchObject({ status: 'recipe', recipe_id: 'r1' });
      else if (inTrip && s.meal_type !== 'dessert') expect(s).toMatchObject({ status: 'going_out', label: 'Lake weekend' });
      else expect(s.status).toBe('empty');
    }

    await page.reload();
    await expect(page.getByText('Tacos').first()).toBeVisible();
    await expect(page.getByTestId('away-banner')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('EXPL-XMOD-001 AC4: "Not now" hides the banner for that trip and plan', async ({ page }) => {
    await useSimulatedBackend(page, { [PLAN]: plan(0, 5) });
    await cacheTrips(page, [{ id: 'x1', name: 'Lake weekend', status: 'booked', startDate: iso(1), duration: 2 }]);
    await page.goto(PANTRY_URL);
    await page.getByRole('button', { name: 'Dismiss trip banner' }).click();
    await expect(page.getByTestId('away-banner')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Start new plan' })).toBeVisible();
    await expect(page.getByTestId('away-banner')).toHaveCount(0);
    expect((await storedPlan(page)).slots.every(s => s.status === 'empty')).toBe(true);
  });

  test('EXPL-XMOD-001 AC5: a trip that is only Planning shows no banner', async ({ page }) => {
    await useSimulatedBackend(page, { [PLAN]: plan(0, 5) });
    await cacheTrips(page, [{ id: 'x1', name: 'Maybe trip', status: 'planning', startDate: iso(1), duration: 2 }]);
    await page.goto(PANTRY_URL);
    await expect(page.getByRole('button', { name: 'Start new plan' })).toBeVisible();
    await expect(page.getByTestId('away-banner')).toHaveCount(0);
  });
});

test.describe('[simulated] Our Pantry — planning days slider', () => {
  async function dayCount(page) {
    return Number((await page.getByText(/^\d+ days?$/).first().textContent()).match(/\d+/)[0]);
  }

  test('PANTRY-PLN-001 AC6: the handles stop at a 2-day window and cannot cross', async ({ page }) => {
    await useSimulatedBackend(page, {});
    await page.goto(PANTRY_URL);
    const end = page.getByRole('slider', { name: 'End date' });
    await expect(end).toBeVisible();
    await end.focus();
    await page.keyboard.press('Home');
    expect(await dayCount(page)).toBe(2);
    const start = page.getByRole('slider', { name: 'Start date' });
    await start.focus();
    await page.keyboard.press('End');
    expect(await dayCount(page)).toBe(2);
    expect(Number(await start.inputValue())).toBeLessThan(Number(await end.inputValue()));
  });

  test('PANTRY-PLN-001 AC8: Shift+Arrow moves a handle 7 days; plain Arrow moves 1', async ({ page }) => {
    await useSimulatedBackend(page, {});
    await page.goto(PANTRY_URL);
    const end = page.getByRole('slider', { name: 'End date' });
    await expect(end).toBeVisible();
    await end.focus();
    await page.keyboard.press('Home');            // 2 days
    await page.keyboard.press('Shift+ArrowRight'); // 9 days
    expect(await dayCount(page)).toBe(9);
    await page.keyboard.press('ArrowRight');       // 10 days
    expect(await dayCount(page)).toBe(10);
    await page.keyboard.press('Shift+ArrowLeft');  // 3 days
    expect(await dayCount(page)).toBe(3);
    await page.keyboard.press('Shift+ArrowLeft');  // clamps at 2
    expect(await dayCount(page)).toBe(2);
  });
});
