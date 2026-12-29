import { test, expect } from '@playwright/test';
import { open as openApp, job, lineUp, simSteps } from './helpers.js';

// these tests check behaviour, not pictures: skip the slow software drawing
const open = async page => { const e = await openApp(page); await page.evaluate(() => { window.__hitch.R.world.renderer.render = () => {}; }); return e; };

const S = (page, f) => page.evaluate(f);
// play a tire step to its end at speed: the jack runs in the sim, the rest with the picture
const settle = page => page.evaluate(() => { const H = window.__hitch, t = H.R.world.tire; for (let i = 0; i < 900 && (t.playing() || i < 2); i++) { H.step(0.05); t.update(0.05); } });
const go = async (page, label) => { await expect(page.locator('#hkGo')).toHaveText(label, { timeout: 20_000 }); await page.click('#hkGo'); await expect.poll(() => S(page, () => !!window.__hitch.R.world.tire.playing()), { timeout: 20_000 }).toBe(true); await settle(page); };
const TIRE = Array.from({ length: 10 }, (_, i) => `Play step ${i + 1}`);

test('tire: one button from start to finish, then Back all the way to the start', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tire');
  await expect(page.locator('#hkBack')).toBeDisabled();
  for (const l of TIRE) await go(page, l);
  await expect(page.locator('#scT')).toHaveText('Tire changed');
  expect(await S(page, () => window.__hitch.S.tire.errs)).toEqual([]);
  for (let i = 0; i < 14 && await page.locator('#hkBack').isEnabled(); i++) { await page.click('#hkBack'); await settle(page); await page.waitForTimeout(120); }
  expect(await S(page, () => { const { chocked, broken, lift, lugsOff, swapped, lugsOn, lowered, torqued } = window.__hitch.S.tire; return { chocked, broken, lift, lugsOff, swapped, lugsOn, lowered, n: torqued.length }; })).toEqual({ chocked: false, broken: false, lift: 0, lugsOff: false, swapped: false, lugsOn: false, lowered: false, n: 0 });
  expect(errors).toEqual([]);
});

test('tire: every step takes its time, and Skip jumps to the end of it', async ({ page }) => {
  await open(page);
  await job(page, 'tire');
  const secs = await S(page, () => {
    const H = window.__hitch, t = H.R.world.tire, out = {};
    for (const [k, a] of [['chock', 'chock'], ['break', 'break'], ['set', 'set'], ['jack', 'raise'], ['lugsOff', 'lugsOff'], ['pull', 'pull'], ['hang', 'hang'], ['lugsOn', 'lugsOn'], ['lower', 'drop'], ['torque', 'star']]) { H.tireAct(a); let n = 0; do { H.step(0.05); t.update(0.05); n++; } while (t.playing() && n < 2000); out[k] = n * 0.05; }
    return out;
  });
  for (const [k, s] of Object.entries(secs)) { expect(s, k).toBeGreaterThan(4.5); expect(s, k).toBeLessThan(k === 'torque' ? 13 : 12); }        // slow enough to follow, short enough to be one move
  await page.click('#jobReset');
  await page.click('#hkGo');
  await expect(page.locator('#hkAlt')).toHaveText('Skip', { timeout: 20_000 });
  await page.click('#hkAlt');
  await expect(page.locator('#hkGo')).toHaveText(TIRE[1]);
});

test('the training plays by itself from start to finish, and Pause stops it after the step', async ({ page }) => {
  const errors = await open(page);
  await S(page, () => { window.__hitch.S.easy = false; });                        // these two jobs are step by step whatever this says
  await job(page, 'tire');
  await expect(page.locator('#jobMenu [data-tog=easy]')).toBeHidden();
  await expect(page.locator('#hkAlt')).toHaveText('Play all');
  await page.click('#hkAlt');
  await expect(page.locator('#hkGo')).toHaveText('Pause');
  const skipTo = f => expect.poll(async () => { await page.evaluate(() => { const b = document.getElementById('hkAlt'); if (b.textContent === 'Skip') b.click(); }); return S(page, f); }, { timeout: 60_000, intervals: [100] });
  await skipTo(() => window.__hitch.S.tire.set).toBe(true);
  await page.click('#hkGo'); await expect(page.locator('#hkGo')).not.toHaveText('Pause');
  await settle(page); await page.waitForTimeout(3500);
  expect(await S(page, () => window.__hitch.S.tire.lugsOff)).toBe(false);          // paused
  await page.click('#hkAlt');
  await skipTo(() => window.__hitch.S.tire.done).toBe(true);
  await expect(page.locator('#scT')).toHaveText('Tire changed');
  await expect(page.locator('#hkGo')).toHaveText('Watch again');
  expect(errors).toEqual([]);
});

test('any step can be watched, forward or back, with everything before it done', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tire');
  const nums = page.locator('#hkSteps button');
  for (const [i, k] of [[6, 'hang'], [2, 'set'], [9, 'torque'], [0, 'chock']]) {
    await nums.nth(i).click();
    await expect.poll(() => S(page, () => window.__hitch.R.world.tire.playing()), { timeout: 20_000 }).toBe(k);
    await settle(page);
    expect(await S(page, () => { const t = window.__hitch.S.tire; return [t.chocked, t.set, t.swapped, t.done, t.errs.length]; })).toEqual([true, i >= 2, i >= 6, i >= 9, 0]);
  }
  await job2(page, 'hookup');
  for (const [i, k] of [[8, 'cord'], [3, 'pinned'], [6, 'chains'], [2, 'latched']]) {
    await nums.nth(i).click();
    await expect.poll(async () => (await hook(page))[k === 'chains' ? 'crossed' : k], { timeout: 20_000 }).toBe(true);
    await simSteps(page, 200);
    expect(await hook(page)).toMatchObject({ latched: true, pinned: i >= 3, stowed: i > 5, crossed: i >= 6, inspected: i > 7, cord: i >= 8, errs: {} });
  }
  expect(errors).toEqual([]);
});

test('nothing on the parts asks to be clicked: one pointer, for the step at hand', async ({ page }) => {
  await open(page);
  await S(page, () => { window.__hitch.S.easy = false; });
  await job(page, 'hookup');
  const labs = () => S(page, () => [...document.querySelectorAll('#labs button:not([hidden])')].map(b => [b.textContent, b.disabled]));
  await expect.poll(labs).toEqual([['Jack crank', true]]);
  await job2(page, 'tire');
  await expect.poll(labs).toEqual([['Wheel blocks', true]]);
});

const cam = page => S(page, () => window.__hitch.R.world.camera.position.toArray());
// how far the camera moved, in metres. It eases to a stop, so a few centimetres is still the same view; the next step's view is over a metre away
const moved = async (page, a) => { const b = await cam(page); return Math.hypot(...b.map((v, i) => v - a[i])); };
const frames = (page, n) => page.evaluate(n => new Promise(r => { const f = () => n-- > 0 ? requestAnimationFrame(f) : r(); f(); }), n);          // a click only reaches the camera on the next frame
const still = async page => { for (let n = 0; n < 60; n++) { const a = await cam(page); await frames(page, 8); if (await moved(page, a) < 0.01 && await S(page, () => window.__hitch.R.world.arrived())) return cam(page); } throw new Error('the camera never settled'); };
const same = async (page, a) => { await still(page); expect(await moved(page, a)).toBeLessThan(0.25); };

test('the view stays put when a step ends, and a view you choose or move is never taken away', async ({ page }) => {
  await open(page);
  await job(page, 'tire');
  await go(page, TIRE[0]);
  const a = await still(page); await page.waitForTimeout(800); await same(page, a);            // Follow: no jump when the step ends
  await page.click('#viewRow [data-v=low]'); const b = await still(page);
  await go(page, TIRE[1]); await go(page, TIRE[2]); await same(page, b);                      // a picked angle holds through the next steps
  await page.click('#viewRow [data-v=close]'); await still(page);
  await page.mouse.move(500, 330); await page.mouse.down(); await page.mouse.move(640, 300, { steps: 4 }); await page.mouse.up();
  const c = await still(page); await go(page, TIRE[3]); await go(page, TIRE[4]); await same(page, c);
  await job2(page, 'hookup');
  await page.mouse.move(500, 330); await page.mouse.down(); await page.mouse.move(420, 300, { steps: 4 }); await page.mouse.up();
  const d = await still(page);
  for (let i = 0; i < 3; i++) { await expect(page.locator('#hkGo')).toBeEnabled({ timeout: 40_000 }); await page.click('#hkGo'); await page.waitForTimeout(300); await simSteps(page, 200); }
  await expect(page.locator('#hkGo')).toBeEnabled({ timeout: 40_000 });
  await same(page, d);
});
const job2 = (page, m) => page.click(`#jobNav [data-job=${m}]`);

const hook = page => S(page, () => { const { L, latched, pinned, stowed, chainD, chainP, inspected, cord, lights, errs } = window.__hitch.S.hook; return { L, latched, pinned, stowed, crossed: chainD === 'P' && chainP === 'D', inspected, cord, lights, errs }; });

test('hookup: one button from start to finish, then Back all the way to the start', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'hookup');
  await expect(page.locator('#hkBack')).toBeDisabled();
  for (let i = 0; i < 9; i++) { await expect(page.locator('#hkGo')).toBeEnabled({ timeout: 40_000 }); await page.click('#hkGo'); await simSteps(page, 200); }
  await expect(page.locator('#hkGo')).toBeEnabled({ timeout: 40_000 });
  expect(await hook(page)).toMatchObject({ latched: true, pinned: true, stowed: true, crossed: true, inspected: true, cord: true, errs: {} });
  await page.click('#hkGo');
  await expect.poll(async () => (await hook(page)).lights, { timeout: 30_000 }).toBe(true);
  for (let i = 0; i < 16 && await page.locator('#hkBack').isEnabled(); i++) { await page.click('#hkBack'); await simSteps(page, 200); await page.waitForTimeout(150); }
  expect(await hook(page)).toMatchObject({ L: 0, latched: false, pinned: false, stowed: false, crossed: false, inspected: false, cord: false, lights: false, errs: {} });
  expect(errors).toEqual([]);
});

test('tow opens on both mirrors, and steering toward the mirror that shows more trailer straightens it', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tow');
  expect(await S(page, () => window.__hitch.G.drivePerspective)).toBe('both');
  const r = await S(page, () => {                                                                                       // all in one go, so a slow machine cannot add time in between
    const H = window.__hitch, s = H.S, go = (sig, n) => { window.__extSig = sig; for (let i = 0; i < n; i++) H.step(0.05); };
    go({ back: true, left: true }, 12); const d = s.tk.d; go({ back: true }, 50);
    const o = { d, held: s.tk.d, tail: s.tr.x - 5.5 * Math.cos(s.tr.ph), more: s.tow.coach.more, a: Math.abs(s.tow.gamma) }; go({ back: true, right: true }, 95); window.__extSig = null; o.b = Math.abs(s.tow.gamma); return o;
  });
  expect(r.held).toBe(r.d); expect(r.d).toBeLessThan(-0.2);                                                              // the wheel stays where you leave it
  expect(r.tail).toBeLessThan(-0.2);                                                                                     // steer left in reverse: the tail goes right (the rig faces +y, so right is -x)
  expect(r.more).toBe('right'); expect(r.b).toBeLessThan(r.a - 0.1);
  expect(errors).toEqual([]);
});

test('tow: doing what the coach says parks the trailer in every bay without touching a cone', async ({ page }) => {
  await open(page);
  await job(page, 'tow');
  for (const sc of ['straight', 'alley', 'blind']) {
    await page.click(`#viewRow [data-v="s:${sc}"]`);
    const r = await S(page, () => { const H = window.__hitch, s = H.S; let n = 0, said = '', since = 0, short = 99; for (; n < 2400 && !s.tow.done; n++) { const c = s.tow.coach || { dir: 'back', turn: '' }; if (s.tow.coach && c.why !== said) { if (said && c.dir !== 'stop') short = Math.min(short, s.t - since); said = c.why; since = s.t; } window.__extSig = { back: c.dir === 'back', fwd: c.dir === 'ahead', stop: c.dir === 'stop', left: c.turn === 'left', right: c.turn === 'right' }; H.step(0.05); } window.__extSig = null; window.__short = short; return { done: s.tow.done, pulls: s.tow.pullUps, hits: s.tow.cones.filter(c => c.hit).length }; });
    expect(r, sc).toEqual({ done: true, pulls: 0, hits: 0 });
    expect(await S(page, () => window.__short), sc).toBeGreaterThan(2.4);                   // every message stays up long enough to read
  }
  await expect(page.locator('#scT')).toHaveText('Parked in the bay');
});

test('tow: a cone you back over falls and is counted', async ({ page }) => {
  await open(page);
  await job(page, 'tow');
  await S(page, () => { const H = window.__hitch, s = H.S; s.tk.x += 1; s.tr.x += 1; window.__extSig = { back: true }; for (let i = 0; i < 260; i++) H.step(0.05); window.__extSig = null; });
  expect(await S(page, () => window.__hitch.S.tow.cones.filter(c => c.hit).length)).toBeGreaterThan(0);
  await expect(page.locator('#toast')).toContainText('Cone hit');
});

test('tow: a coach that is ignored for a while still gets the trailer in', async ({ page }) => {
  await open(page);
  await job(page, 'tow');
  for (const [sc, bad] of [['alley', 'right'], ['blind', 'right'], ['straight', 'left']]) {
    await page.click(`#viewRow [data-v="s:${sc}"]`);
    expect(await page.evaluate(bad => { const H = window.__hitch, s = H.S; window.__extSig = { back: true, [bad]: true }; for (let i = 0; i < 100; i++) H.step(0.05); for (let n = 0; n < 4000 && !s.tow.done; n++) { const c = s.tow.coach; window.__extSig = { back: c.dir === 'back', fwd: c.dir === 'ahead', stop: c.dir === 'stop', left: c.turn === 'left', right: c.turn === 'right' }; H.step(0.05); } window.__extSig = null; return s.tow.done; }, bad), sc).toBe(true);
  }
});

test('the edge of the yard stops the rig, says so, and lets it back in', async ({ page }) => {
  await open(page);
  await job(page, 'tow');
  const go = sig => page.evaluate(sig => { window.__extSig = { [sig]: true }; for (let i = 0; i < 800; i++) window.__hitch.step(0.05); window.__extSig = null; return [window.__hitch.S.edge, window.__hitch.S.tk.v]; }, sig);
  await page.click('#viewRow [data-v="s:straight"]');
  await S(page, () => { window.__hitch.S.easy = false; window.__hitch.S.tow.bay.x = 90; });                                      // no bay in the way
  expect(await go('back')).toEqual(['back', 0]);
  await expect(page.locator('#scT')).toHaveText('Edge of the yard'); await expect(page.locator('#deckNext')).toHaveText('Start again');
  await S(page, () => { window.__extSig = { fwd: true }; for (let i = 0; i < 60; i++) window.__hitch.step(0.05); window.__extSig = null; });
  expect(await S(page, () => window.__hitch.S.edge)).toBe('');
  await page.click('#jobNav [data-job=driver]'); await expect(page.locator('#deckNext')).toBeHidden();
  expect(await go('fwd')).toEqual(['ahead', 0]);
  await expect(page.locator('#deckNext')).toBeVisible(); await expect(page.locator('#deckNext')).toHaveText('Start again');
  await page.locator('#deckNext').dispatchEvent('click');
  expect(await S(page, () => window.__hitch.S.edge)).toBe('');
});

test('Drive: contact is one line on the deck with a way to try again, no card', async ({ page }) => {
  await open(page);
  await job(page, 'driver');
  await page.keyboard.down('ArrowDown'); await simSteps(page, 600); await page.keyboard.up('ArrowDown');
  await expect(page.locator('#scT')).toHaveText('Contact'); await expect(page.locator('#result')).toBeHidden();
  await page.locator('#deckNext').dispatchEvent('click');
  expect(await S(page, () => window.__hitch.S.state)).toBe('run');
});

test('hand signals drive the truck the same way as the keys', async ({ page }) => {
  await open(page);
  await job(page, 'spotter');
  const d0 = await S(page, () => window.__hitch.offset().d);
  await S(page, () => { window.__handOverride = true; window.__hitch.HAND.out = { signal: 'back', hands: {}, anyHand: true, armed: true }; });
  await simSteps(page, 80);
  const d1 = await S(page, () => window.__hitch.offset().d);
  expect(d1).toBeLessThan(d0 - 0.5);
  await S(page, () => { window.__hitch.HAND.out.signal = 'stop'; });
  await simSteps(page, 60);
  expect(Math.abs(await S(page, () => window.__hitch.S.tk.v))).toBeLessThan(0.02);
});

test('every job opens from the job bar, resets in place and returns to the yard', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'spotter');
  for (const [m, st] of [['tire', 'tire'], ['tow', 'tow'], ['hookup', 'hookup'], ['driver', 'run'], ['spotter', 'run']]) {
    await page.click(`#jobNav [data-job=${m}]`);
    await expect.poll(() => S(page, () => window.__hitch.S.state)).toBe(st);
    await page.keyboard.press('r');
    await expect.poll(() => S(page, () => window.__hitch.S.state)).toBe(st);
  }
  await page.click('#toYard');
  await expect(page.locator('#yardStart')).toBeVisible();
  expect(errors).toEqual([]);
});

test('sound turns on, plays each part and mutes', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tire');
  await S(page, () => { for (const k of ['creak', 'nut', 'tight', 'jack', 'thud', 'latch', 'pin', 'chain', 'plug', 'crank', 'clunk']) window.__hitch.sound(k); });
  await page.keyboard.press('m');
  expect(await S(page, () => localStorage.getItem('hitchMute'))).toBe('1');
  expect(errors).toEqual([]);
});

test('refresh: only the loading cover shows until the yard is ready', async ({ page }) => {
  let go; const gate = new Promise(r => { go = r; });
  await page.route(/assets\/world-.*\.js/, async r => { await gate; await r.continue(); });
  await page.goto('/');
  await page.waitForFunction(() => window.__hitch);
  await page.waitForTimeout(600);
  await expect(page.locator('#yardLoad')).toBeVisible();
  expect(await S(page, () => { const r = id => document.getElementById(id).getBoundingClientRect(), c = r('yardLoad'); return { full: c.width >= innerWidth && c.height >= innerHeight, top: document.elementFromPoint(innerWidth / 2, innerHeight - 60).id, deck: r('deck').height, menu: r('jobMenu').height, nav: r('jobNav').height }; })).toEqual({ full: true, top: 'yardLoad', deck: 0, menu: 0, nav: 0 });
  go();
  await expect(page.locator('#yardStart')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#yardLoad')).toBeHidden();
});

test('phone: nothing runs off the side', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await page.click('#yardStart [data-job=hookup]');
  const over = await S(page, () => [...document.querySelectorAll('#jobNav > button, #deck .key, #scr, #hkSteps button, #hkGo, #hkBack')].filter(e => e.offsetParent && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map(e => e.textContent));
  expect(over).toEqual([]);
});

test('the webcam runs only while you spot the truck', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'spotter');
  await S(page, () => { const H = window.__hitch.HAND; H.on = true; H.out = { signal: 'back', hands: {}, anyHand: true, armed: true }; window.__stopped = 0; H.stream = { getTracks: () => [{ stop() { window.__stopped++; } }] }; });
  await page.click('#jobNav [data-job=tow]');
  await expect.poll(() => S(page, () => [window.__hitch.HAND.on, window.__stopped])).toEqual([false, 1]);
  const x = () => S(page, () => window.__hitch.S.tk.y);
  await S(page, () => { window.__handOverride = true; window.__hitch.HAND.out = { signal: 'back', hands: {}, anyHand: true, armed: true }; });
  for (const m of ['tow', 'driver']) { await page.click(`#jobNav [data-job=${m}]`); const y = await x(); await simSteps(page, 40); expect(await x()).toBe(y); }
  expect(errors).toEqual([]);
});

for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) test(`a phone on its side keeps most of the yard in view (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page);
  for (const b of await page.locator('#yardStart .jobs button').all()) { const r = await b.boundingBox(); expect(r.y).toBeGreaterThanOrEqual(0); expect(r.y + r.height).toBeLessThanOrEqual(height); }
  expect(await S(page, () => document.getElementById('yardOpts').getBoundingClientRect().right <= document.querySelector('#yardStart .jobs').getBoundingClientRect().left)).toBe(true);
  for (const m of ['spotter', 'driver', 'hookup', 'tow', 'tire']) {
    if (m === 'spotter') await page.click('#yardStart [data-job=spotter]'); else await page.click(`#jobNav [data-job=${m}]`);
    await expect.poll(() => S(page, () => document.body.dataset.mode)).toBe(m);
    const o = await S(page, () => { const d = document.getElementById('deck').getBoundingClientRect(); return { left: d.left, out: [...document.querySelectorAll('#deck button, #jobNav > button')].filter(e => e.offsetParent).filter(e => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < 0; }).map(e => e.textContent) }; });
    expect(o.left).toBeGreaterThan(width * 0.5); expect(o.out).toEqual([]);
  }
});

test('lift test: refused before the pin, then passes', async ({ page }) => {
  await open(page);
  await job(page, 'hookup');
  const act = a => page.evaluate(a => window.__hitch.act(a), a), h = f => S(page, () => ({ lift: window.__hitch.S.hook.liftTest, errs: window.__hitch.S.hook.errs })).then(f);
  await act('jack'); await simSteps(page, 300);
  await act('lift'); expect(await h(x => x.errs.liftEarly)).toBe(1);
  await act('latch'); await act('pin'); await act('lift'); await simSteps(page, 400);
  expect(await h(x => x.lift)).toBe(true);
});

test('Help keeps the keys to itself, and Space presses a selected button', async ({ page }) => {
  await open(page);
  await job(page, 'spotter');
  await page.click('#jobMore'); await page.click('#jobMenu [data-tog=help]');
  await page.keyboard.down('ArrowDown'); await simSteps(page, 40);
  expect(await S(page, () => window.__hitch.S.tk.v)).toBe(0);
  await expect.poll(() => S(page, () => document.querySelector('#helpModal .card').scrollTop)).toBeGreaterThan(0);
  await page.keyboard.up('ArrowDown'); await page.keyboard.press('Escape');
  await expect(page.locator('#helpModal')).toBeHidden();
  await page.locator('#jobNav [data-job=hookup]').focus(); await page.keyboard.press('Space');
  await expect.poll(() => S(page, () => window.__hitch.S.state)).toBe('hookup');
  await page.click('#jobNav [data-job=spotter]');                                    // a mouse press leaves Space free for Stop
  await expect.poll(() => S(page, () => window.__hitch.S.state)).toBe('run');
  await page.keyboard.down('Space'); await simSteps(page, 2);
  expect(await S(page, () => window.__hitch.S.sig.stop)).toBe(true);
  await page.keyboard.up('Space');
});

test('old warnings go when the job changes, and a parked run survives Easy/Normal', async ({ page }) => {
  await open(page);
  await job(page, 'tire');
  await S(page, () => window.__hitch.tireAct('lugsOff'));
  await expect(page.locator('#toast')).toBeVisible();
  await page.click('#jobNav [data-job=spotter]');
  await expect(page.locator('#toast')).toBeHidden({ timeout: 1500 });
  await lineUp(page); await simSteps(page, 100);
  expect(await S(page, () => window.__hitch.S.state)).toBe('parked');
  await page.click('#jobMore'); await page.click('#jobMenu [data-tog=easy]');
  expect(await S(page, () => window.__hitch.S.state)).toBe('parked');
  await expect(page.locator('#result')).toBeVisible();
});

test('the webcam comes back when Restart returns you to spotting', async ({ page }) => {
  await open(page);
  await job(page, 'spotter');
  await S(page, () => { window.__asked = 0; navigator.mediaDevices.getUserMedia = async () => { window.__asked++; throw new Error('no camera in tests'); }; window.__hitch.HAND.on = true; });
  await lineUp(page); await simSteps(page, 100);
  await page.click('#resHook');
  await expect.poll(() => S(page, () => window.__hitch.HAND.on)).toBe(false);
  await S(page, () => { window.__hitch.S.easy = false; window.__hitch.act('finish'); window.__hitch.S.easy = true; });
  await S(page, () => { window.__hitch.restart(); });
  await expect.poll(() => S(page, () => window.__asked)).toBe(1);
});

