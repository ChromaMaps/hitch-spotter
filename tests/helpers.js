// Shared helpers: open the app with the world renderer ready, and collect page errors.
export async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // the MediaPipe CDN is only needed for the webcam; keep tests offline and fast
  await page.route(/cdn\.jsdelivr\.net|storage\.googleapis\.com/, r => r.abort());
  await page.goto('/');
  await page.waitForFunction(() => window.__hitch && window.__hitch.R.world, null, { timeout: 60_000 });
  return errors;
}
// run the sim forward without waiting for real frames (software WebGL is slow)
export const simSteps = (page, n, dt = 0.05) => page.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) window.__hitch.step(dt); }, [n, dt]);
// park the truck with the ball right under the coupler
export const lineUp = page => page.evaluate(() => {
  const h = window.__hitch, S = h.S, t = S.tr, th = t.ph;
  S.tk = { x: t.x + h.TK.ball * Math.cos(th) + 0.01, y: t.y + h.TK.ball * Math.sin(th), th, v: 0, d: 0 };
});

// pick a job by clicking its marker in the yard, the way a person does
export const job = (page, name) => page.locator(`#labs button.go[aria-label="${{ spotter: 'Spot the truck', driver: 'Drive it yourself', hookup: 'Hook up the trailer', tow: 'Back the trailer', tire: 'Change a tire' }[name]}"]`).dispatchEvent('click');
