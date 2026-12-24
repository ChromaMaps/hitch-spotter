// Dev helper: screenshots of the models and the UI from fixed cameras. Not a test.
// Usage: node tools/look.mjs [outDir]   (needs `npx vite preview --port 4173` running)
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
await p.evaluate(() => window.__hitch.goMode('spotter'));
await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/ui-top.png` });
// park the truck 2.5 m out and look at it from set orbits (camera set directly)
await p.evaluate(() => { const h = window.__hitch, S = h.S, t = S.tr; S.tk = { x: t.x + (h.TK.ball + 2.5) * Math.cos(t.ph), y: t.y + (h.TK.ball + 2.5) * Math.sin(t.ph), th: t.ph + 0.0, v: 0, d: 0.2 }; });
const shots = {
  truck: [[4.5, 2.2, 6.5], [0, 1.0, -7.5]],      // [eye offset from truck centre], [look offset]
  rear: [[-2.5, 2.0, 5.0], [0, 0.7, -4.0]],
};
for (const [name, [e, l]] of Object.entries(shots)) {
  await p.evaluate(([e, l]) => {
    const w = window.__hitch.R.world, S = window.__hitch.S, c = w.camera, x = S.tk.x, y = S.tk.y;
    w.debugCam = { eye: [x + e[0], e[1], y + e[2]], look: [x + l[0], l[1], y + l[2]] };
  }, [e, l]);
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/${name}.png` });
}
// the spotter, front and three-quarter, giving the stop signal through the AI cue path
for (const [name, ang] of [['worker', 0.0], ['worker34', 0.8]]) {
  await p.evaluate(a => { const h = window.__hitch, sp = h.spotterPose(), w = h.R.world;
    const d = 2.6, ex = sp.x + Math.cos(sp.th + a) * d, ey = sp.y + Math.sin(sp.th + a) * d;
    w.debugCam = { eye: [ex, 1.35, ey], look: [sp.x, 1.0, sp.y] }; window.__extSig = { stop: true }; }, ang);
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/${name}.png` });
}
await p.evaluate(() => { window.__hitch.R.world.debugCam = null; });
console.log('errors', errs);
await b.close();
