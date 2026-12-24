import { test, expect } from '@playwright/test';
import { open, job } from './helpers.js';

// Gate for phase 2: each spotter signal reads clearly in the driver's left mirror.
// Places the truck so the AI spotter gives each signal, glances at the left mirror and saves a shot.
const SETUPS = {
  back: { dist: 4.0, lat: 0, ang: 0 },
  slow: { dist: 1.4, lat: 0.02, ang: 0 },
  left: { dist: 1.6, lat: 0.25, ang: 0.05 },
  right: { dist: 1.6, lat: -0.25, ang: -0.05 },
  stop: { dist: 0.02, lat: 0, ang: 0 },
  fwd: { dist: -0.08, lat: 0, ang: 0 },
};
test('each spotter signal shows in the left mirror', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'driver');
  await page.evaluate(() => window.__hitch.setPerspective('left'));
  for (const [sig, s] of Object.entries(SETUPS)) {
    await page.evaluate(({ dist, lat, ang }) => {
      const h = window.__hitch, S = h.S, t = S.tr, th = t.ph + ang;
      const bx = t.x + Math.cos(t.ph) * dist - Math.sin(t.ph) * lat, by = t.y + Math.sin(t.ph) * dist + Math.cos(t.ph) * lat;
      S.tk = { x: bx + h.TK.ball * Math.cos(th), y: by + h.TK.ball * Math.sin(th), th, v: 0, d: 0 };
    }, s);
    await expect.poll(() => page.evaluate(() => window.__hitch.R.world.AI.sig), { timeout: 30_000 }).toBe(sig);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/mirror-${sig}.png` });
  }
  expect(errors).toEqual([]);
});
