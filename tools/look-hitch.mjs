// Dev helper: close-ups of the hitch hardware before, during and after the hookup. Not a test.
// Usage: node tools/look-hitch.mjs [outDir]   (needs `npx vite preview --port 4173` running)
import { chromium } from '@playwright/test';
import fs from 'fs';
const out = process.argv[2] || 'test-results/look'; fs.mkdirSync(out, { recursive: true });
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const b = await chromium.launch({ ...(fs.existsSync(exe) ? { executablePath: exe } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.route(/cdn\.jsdelivr\.net|storage\.googleapis\.com|fonts\.g/, r => r.abort());
await p.goto('http://localhost:4173/');
await p.waitForFunction(() => window.__hitch && window.__hitch.R.world, null, { timeout: 60000 });
await p.evaluate(() => window.__hitch.goMode('hookup'));
await p.waitForTimeout(500);
const steps = n => p.evaluate(n => { for (let i = 0; i < n; i++) window.__hitch.step(0.05); }, n);
const crank = async (d, n) => { await p.evaluate(d => { window.__hitch.hook().crank = d; }, d); await steps(n); await p.evaluate(() => { window.__hitch.hook().crank = 0; }); };
const act = (a, arg) => p.evaluate(([a, arg]) => window.__hitch.act(a, arg), [a, arg]);
// camera around the coupler in the trailer frame: [forward, right, up] offsets for eye and look
async function shot(name, eye, look = [0, 0, 0.6]) {
  await p.evaluate(([e, l]) => { const h = window.__hitch, t = h.S.tr, c = Math.cos(t.ph), s = Math.sin(t.ph);
    const W = q => [t.x + q[0] * c - q[1] * s, q[2], t.y + q[0] * s + q[1] * c];
    h.R.world.debugCam = { eye: W(e), look: W(l) }; }, [eye, look]);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/${name}.png` });
}
await p.evaluate(() => { document.querySelectorAll('.hot, #hot, .hs').forEach(e => e.style.display = 'none'); });
await shot('h-start-side', [-0.2, -1.6, 0.9], [-0.25, 0, 0.55]);
await shot('h-start-34', [0.05, -0.9, 1.05], [-0.1, 0, 0.55]);
await shot('h-jack', [-0.3, 1.2, 0.8], [-0.5, 0.3, 0.55]);
await crank(1, 160); await act('latch'); await act('pin');
await shot('h-latched', [-0.12, -0.42, 0.92], [-0.08, 0, 0.66]);
await act('stow'); await act('chain', 'D'); await act('loop', 'P'); await act('chain', 'P'); await act('loop', 'D'); await act('cord');
await steps(20);
await shot('h-done-side', [-0.2, -1.4, 0.8], [-0.2, 0, 0.5]);
await shot('h-done-under', [-0.35, -0.6, 0.3], [0.05, 0, 0.45]);
await shot('h-done-top', [-0.45, -0.25, 1.25], [0.0, 0, 0.5]);
await p.evaluate(() => { window.__hitch.R.world.debugCam = null; window.__hitch.setHookAngle('pov'); });
await p.waitForTimeout(800); await p.screenshot({ path: `${out}/h-pov.png` });
console.log('errors', errs);
await b.close();
