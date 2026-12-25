import { test, expect } from '@playwright/test';
import { open, job, simSteps, lineUp } from './helpers.js';

test('loads with the world renderer and no page errors', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('body')).toHaveClass(/sw3ready/);
  await job(page, 'spotter');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/top.png' });
  expect(errors).toEqual([]);
});

test('spotter mode: come back moves the truck toward the trailer', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'spotter');
  const d0 = await page.evaluate(() => window.__hitch.offset().d);
  await page.evaluate(() => { window.__hitch.S.sig.back = true; });
  await page.keyboard.down('ArrowDown');
  await simSteps(page, 120);
  await page.keyboard.up('ArrowDown');
  const d1 = await page.evaluate(() => window.__hitch.offset().d);
  expect(d1).toBeLessThan(d0 - 0.5);
  expect(errors).toEqual([]);
});

// draw one frame now and wait until it is finished; a page screenshot can wait minutes for its turn on a machine without a graphics card
const draw = page => page.evaluate(() => { const W = window.__hitch.R.world, gl = W.renderer.getContext(); W.render(0.02); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); });

test('drive mode: park lined up, then hookup keeps the same renderer', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'driver');
  for (const m of ['dash', 'left', 'right', 'rear', 'full', 'outside']) {
    await page.evaluate(m => window.__hitch.setPerspective(m), m);
    await draw(page);
  }
  await page.evaluate(() => window.__hitch.setPerspective('dash'));
  await lineUp(page);
  await page.keyboard.down(' ');
  await simSteps(page, 40);
  await page.keyboard.up(' ');
  await expect.poll(() => page.evaluate(() => window.__hitch.S.state)).toBe('parked');
  await expect(page.locator('#scT')).toHaveText('Lined up');
  await expect(page.locator('#result')).toBeHidden();                            // one line on the deck, no card
  await expect(page.locator('#deckNext')).toHaveText('Hook up');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__hitch.S.state)).toBe('hookup');
  await expect(page.locator('body')).toHaveClass(/sw3on/);
  await draw(page);
  expect(errors).toEqual([]);
});

test('the scene is drawn in a few hundred pieces, not thousands', async ({ page }) => {
  await open(page);
  await job(page, 'driver');
  for (const [m, most] of [['dash', 800], ['left', 600], ['rear', 600]]) {
    const n = await page.evaluate(async m => { const H = window.__hitch, g = H.R.world.renderer; H.setPerspective(m); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); g.info.autoReset = false; g.info.reset(); H.R.world.render(0.02); H.R.world.render(0.02); g.info.autoReset = true; return g.info.render.calls / 2; }, m);
    expect(n, m).toBeGreaterThan(20); expect(n, m).toBeLessThan(most);
  }
});
