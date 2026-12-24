import { test, expect } from '@playwright/test';
import { open, job, simSteps } from './helpers.js';

const act = (page, a, arg) => page.evaluate(([a, arg]) => window.__hitch.act(a, arg), [a, arg]);
const crank = async (page, dir, steps) => { await page.evaluate(d => { window.__hitch.hook().crank = d; }, dir); await simSteps(page, steps); await page.evaluate(() => { window.__hitch.hook().crank = 0; }); };

test('out-of-order steps are blocked and logged', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'hookup');
  await act(page, 'latch');
  await act(page, 'stow');
  const h = await page.evaluate(() => window.__hitch.hook());
  expect(h.latched).toBe(false);
  expect(h.stowed).toBe(false);
  expect(Object.keys(h.errs).sort()).toEqual(['latchEarly', 'stowEarly']);
  expect(errors).toEqual([]);
});

test('full hookup in order passes', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'hookup');
  for (const a of ['pov', 'side', 'close', 'high', 'top']) {
    await page.evaluate(a => window.__hitch.setHookAngle(a), a);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/hookup-${a}.png` });
  }
  await crank(page, 1, 160);                       // seat, transfer weight, lift the foot clear
  await act(page, 'latch'); await act(page, 'pin');
  await act(page, 'lift'); await simSteps(page, 300);
  await act(page, 'jack'); await simSteps(page, 300);
  await act(page, 'stow');
  await act(page, 'chain', 'D'); await act(page, 'loop', 'P');
  await act(page, 'chain', 'P'); await act(page, 'loop', 'D');
  await act(page, 'inspect'); await act(page, 'cord'); await act(page, 'lights');
  await expect.poll(() => page.evaluate(() => window.__hitch.hook().lights), { timeout: 30_000 }).toBe(true);   // the light check runs on a real-time timer
  await act(page, 'finish');
  await expect(page.locator('#resH')).toContainText('Hooked up and ready to tow');
  await page.evaluate(() => { document.getElementById('result').style.display = 'none'; window.__hitch.setHookAngle('close'); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/hookup-done.png' });
  const h = await page.evaluate(() => window.__hitch.hook());
  expect(h.errs).toEqual({});
  expect(errors).toEqual([]);
});
