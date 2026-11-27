// End-to-end: real-place photos on landmark cards, the photo viewer and the credits list.
// Run: node build.mjs --demo && node tests/e2e/photos.e2e.mjs
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const BASE = 'http://localhost:4173/demo/';
const shots = process.env.SHOTS ?? '/tmp/e2e';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [label, viewport] of [['laptop', { width: 1366, height: 860 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, hasTouch: label === 'phone', isMobile: label === 'phone' });
    const page = await ctx.newPage();
    const bad = [];
    page.on('pageerror', (e) => bad.push(String(e)));
    page.on('response', (r) => { if (r.status() >= 400 && /photos\//.test(r.url())) bad.push(`${r.status()} ${r.url()}`); });
    await page.goto(BASE);
    await page.locator('.chooser').waitFor({ timeout: 30000 });
    await page.locator('.chooser .pick').first().click();
    await page.getByRole('button', { name: /Play as/ }).click();
    await page.locator('.intro-card').waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Look around first' }).click();
    await page.getByRole('button', { name: /Map/ }).first().click();
    await page.locator('.sheet').waitFor();
    await page.locator('.sheet button', { hasText: 'Chorsu Bazaar' }).first().click();
    await page.locator('.interact').waitFor({ timeout: 20000 });
    if (label === 'laptop') await page.keyboard.press('e'); else await page.locator('.interact').click();
    await page.locator('.lm-card').waitFor();
    await page.locator('.photo-thumb img').waitFor();
    await page.waitForFunction(() => { const i = document.querySelector('.photo-thumb img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    check(`${label}: the Chorsu card shows a photo of the real place`, true);
    check(`${label}: the card still lists its missions`, (await page.locator('.lm-card .mcard').count()) === 3);
    await page.locator('.photo-thumb').click();
    await page.locator('.photo-viewer img').waitFor();
    await page.waitForFunction(() => { const i = document.querySelector('.photo-viewer img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    const credit = await page.locator('.photo-viewer .photo-credit').textContent();
    check(`${label}: the viewer credits photographer, licence and source`, /Adam Harangozó/.test(credit) && /CC BY-SA 4\.0/.test(credit) && (await page.locator('.photo-viewer a', { hasText: 'Source' }).getAttribute('href')).includes('commons.wikimedia.org'));
    await page.screenshot({ path: `${shots}/photos-${label}-viewer.png` });
    await page.locator('.photo-next').click();
    check(`${label}: the viewer steps to the next photo`, (await page.locator('.photo-viewer h3').textContent()) === 'Inside Chorsu Bazaar');
    await page.keyboard.press('Escape');
    check(`${label}: Escape closes the viewer and keeps the card`, (await page.locator('.photo-viewer').count()) === 0 && (await page.locator('.lm-card').count()) === 1);
    // Credits in Settings list every photo, including the reference-only ones
    await page.locator('.lm-card .icon-btn[aria-label="Close"]').click();
    await page.getByRole('button', { name: /Progress/ }).first().click();
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.locator('.credits-box summary').click();
    const creditsText = await page.locator('.photo-credits').textContent();
    check(`${label}: Settings → Photo credits lists all 24 photos`, (await page.locator('.photo-credits .photo-list li').count()) === 24 && /Reference only/.test(creditsText) && /Westminster Bridge/.test(creditsText));
    check(`${label}: no missing photo files or page errors`, bad.length === 0, bad.slice(0, 3).join(' | '));
    await ctx.close();
  }
} catch (e) {
  check('unexpected error', false, String(e).slice(0, 500));
} finally {
  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
