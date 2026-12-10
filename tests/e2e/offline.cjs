// M7: the app runs with the network switched off, samples included.
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ colorScheme: 'dark' });
  await context.addInitScript({ path: path.join(__dirname, 'fake-mic.js') });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:5180/?e2e');
  // Wait until the service worker controls the page and has precached everything.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 60000 }).catch(async () => {
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 60000 });
  });
  const cached = await page.evaluate(async () => {
    let n = 0;
    for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).filter((r) => r.url.includes('.mp3')).length;
    return n;
  });
  console.log('· cached samples:', cached);
  if (cached < 72) throw new Error('not all samples cached');

  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: /Start playing|Play set/ }).first().click();
  if (await page.getByText('Play set').count()) await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__nk && window.__nk.phase === 'LISTENING', null, { timeout: 15000 });
  const n = await page.evaluate(() => window.__nk);
  await page.evaluate((m) => window.__fake.play([m, m], 700), n.target[0]);
  await page.waitForFunction(() => window.__nk.phase === 'SOLVED', null, { timeout: 8000 });
  console.log('· offline: played and solved a round');
  // Other sound: guitar samples offline too.
  const ok = await page.evaluate(async () => (await fetch('/samples/guitar/E2.mp3')).ok && (await fetch('/samples/piano/E5.mp3')).ok);
  if (!ok) throw new Error('samples not served offline');
  if (errors.length) throw new Error(errors.join(' | '));
  console.log('· OFFLINE PASSED');
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
