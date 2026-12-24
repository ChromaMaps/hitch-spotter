import { test, expect } from '@playwright/test';
import { open as openApp, job, lineUp, simSteps } from './helpers.js';

// these tests check behaviour, not pictures: skip the slow software drawing
const open = async page => { const e = await openApp(page); await page.evaluate(() => { window.__hitch.R.world.renderer.render = () => {}; }); return e; };

const S = (page, f) => page.evaluate(f);
// the tire animations play with the picture, so let them finish at speed
const settle = page => page.evaluate(() => { const t = window.__hitch.R.world.tire; for (let i = 0; i < 400; i++) t.update(0.05); });
const hold = async (page, sel, steps) => { const b = await page.locator(sel).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await simSteps(page, steps); await page.mouse.up(); };

test('tire change from the deck: wrong order is blocked, right order finishes', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tire');
  await expect(page.locator('#scT')).toHaveText('Block the opposite wheel');
  await page.click('[data-tk=lugsOff]');
  expect(await S(page, () => window.__hitch.S.tire.lugsOff)).toBe(false);
  expect(await S(page, () => window.__hitch.S.tire.errs.length)).toBe(1);
  await page.click('[data-tk=chock]'); await settle(page);
  await page.click('[data-tk=break]'); await settle(page);
  await hold(page, '[data-tk=jack]', 120);
  expect(await S(page, () => window.__hitch.S.tire.lift)).toBe(1);
  for (const k of ['lugsOff', 'swap', 'lugsOn']) { await page.click(`[data-tk=${k}]`); await settle(page); }
  await hold(page, '[data-tk=lower]', 120);
  await S(page, () => window.__hitch.tireAct('torque', 1));                       // not the first nut in the star
  expect(await S(page, () => window.__hitch.S.tire.torqued.length)).toBe(0);
  for (const i of [0, 3, 1, 4, 2, 5]) { await page.evaluate(i => window.__hitch.tireAct('torque', i), i); await settle(page); }
  await expect(page.locator('#scT')).toHaveText('Tire changed');
  await expect(page.locator('#deckNext')).toHaveText('Again');
  expect(errors).toEqual([]);
});

test('letting go of the jack stops it', async ({ page }) => {
  await open(page);
  await job(page, 'tire');
  await page.click('[data-tk=chock]'); await settle(page);
  await page.click('[data-tk=break]'); await settle(page);
  await hold(page, '[data-tk=jack]', 15);
  const a = await S(page, () => window.__hitch.S.tire.lift);
  await simSteps(page, 20);
  expect(a).toBeGreaterThan(0); expect(a).toBeLessThan(1);
  expect(await S(page, () => window.__hitch.S.tire.lift)).toBe(a);
});

test('tire: Back undoes one step at a time, all the way to the start', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tire');
  await page.click('[data-tk=chock]'); await settle(page);
  await page.click('[data-tk=break]'); await settle(page);
  await hold(page, '[data-tk=jack]', 120);
  await page.click('[data-tk=lugsOff]'); await settle(page);
  for (const done of [f => f.lift === 1 && !f.lugsOff, f => f.lift === 0 && f.broken, f => !f.broken && f.chocked, f => !f.chocked]) {
    await page.click('#tkBack'); await simSteps(page, 100); await settle(page);
    expect(done(await S(page, () => ({ ...window.__hitch.S.tire })))).toBe(true);
  }
  expect(await S(page, () => window.__hitch.S.tire.errs.length)).toBe(0);
  expect(errors).toEqual([]);
});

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

test('hookup: a finished step can be opened again from the progress row', async ({ page }) => {
  await open(page);
  await job(page, 'hookup');
  for (let i = 0; i < 7; i++) { await expect(page.locator('#hkGo')).toBeEnabled({ timeout: 40_000 }); await page.click('#hkGo'); await simSteps(page, 200); }
  await expect(page.locator('#hkGo')).toBeEnabled({ timeout: 40_000 });
  await page.locator('#hkSteps button').nth(3).click();                             // back to the pin
  await expect.poll(async () => { await simSteps(page, 200); return (await hook(page)).pinned; }, { timeout: 30_000 }).toBe(false);
  expect(await hook(page)).toMatchObject({ latched: true, pinned: false, stowed: false, crossed: false, errs: {} });
});

test('tow: steering left in reverse sends the trailer right, as the hint says', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'tow');
  await expect(page.locator('#scP')).toContainText('steer left to send it right');
  const right = () => S(page, () => { const { tr } = window.__hitch.S; return tr.x - 5.5 * Math.cos(tr.ph); });
  const x0 = await right();
  await page.keyboard.down('ArrowDown'); await page.keyboard.down('ArrowLeft');
  await simSteps(page, 50);
  await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowDown');
  expect(await right()).toBeLessThan(x0 - 0.3);                                   // the rig faces +y, so its right side is -x
  expect(errors).toEqual([]);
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

test('Normal hookup: the chains can be hooked straight, and taken off again', async ({ page }) => {
  const errors = await open(page);
  await job(page, 'hookup');
  await S(page, () => { window.__hitch.S.easy = false; });
  const lab = name => page.locator(`#labs button[aria-label="${name}"]:not([hidden])`);
  const press = async name => { await expect(lab(name)).toHaveCount(1); await lab(name).dispatchEvent('click'); };
  await press('Driver side chain'); await press('Driver side loop');
  expect(await S(page, () => window.__hitch.S.hook.chainD)).toBe('D');
  await press('Driver side chain');
  expect(await S(page, () => window.__hitch.S.hook.chainD)).toBe(null);
  await press('Driver side chain'); await press('Passenger side loop');
  await press('Passenger side chain'); await press('Driver side loop');
  expect((await hook(page)).crossed).toBe(true);
  await S(page, () => { window.__hitch.S.easy = true; });
  expect(errors).toEqual([]);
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

test('tire keys rest while a step plays, and say when to hold', async ({ page }) => {
  await open(page);
  await job(page, 'tire');
  await page.click('[data-tk=chock]');
  await expect(page.locator('[data-tk=break]')).toBeDisabled();
  await settle(page);
  await expect(page.locator('[data-tk=break]')).toBeEnabled();
  await page.click('[data-tk=break]'); await settle(page);
  await expect(page.locator('#scP')).toContainText('Hold Raise');
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator('[data-tk=jack] kbd')).toBeVisible();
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
  await page.click('[data-tk=lugsOff]');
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

test('Normal hookup: every marker can be clicked in every view', async ({ page }) => {
  await open(page);
  await job(page, 'hookup');
  await S(page, () => { window.__hitch.S.easy = false; });
  const covered = () => S(page, () => [...document.querySelectorAll('#labs button:not([hidden])')].filter(b => { const r = b.querySelector('i').getBoundingClientRect(), t = document.elementFromPoint(r.x + 13, r.y + 13); return !t || !b.contains(t); }).map(b => b.getAttribute('aria-label')));
  for (const v of ['close', 'pov', 'side', 'high', 'top']) {
    await page.click(`#viewRow [data-v=${v}]`); await page.waitForTimeout(900);
    await expect.poll(covered, { message: v }).toEqual([]);
    await page.evaluate(() => window.__hitch.act('chain', 'D')); await page.waitForTimeout(900);
    await expect.poll(covered, { message: `${v}, chain in hand` }).toEqual([]);
    await page.evaluate(() => window.__hitch.act('chain', 'D'));
  }
  await S(page, () => { window.__hitch.S.easy = true; });
});
