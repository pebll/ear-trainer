// End-to-end: the real app in Chromium, with sampled guitar notes as the microphone.
// Run: npm run build && npm run preview, then node tests/e2e/run.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const URL = 'http://localhost:5180/?e2e';
const shots = process.env.SHOTS || path.join(__dirname, '../../test-results');
fs.mkdirSync(shots, { recursive: true });

const log = (...a) => console.log('·', ...a);
const assert = (c, msg) => {
  if (!c) throw new Error('FAILED: ' + msg);
  log('ok', msg);
};

async function main() {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
  await context.addInitScript({ path: path.join(__dirname, 'fake-mic.js') });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  const nk = () => page.evaluate(() => window.__nk);
  const waitPhase = async (phases, timeout = 15000) => {
    await page.waitForFunction((ps) => window.__nk && ps.includes(window.__nk.phase), phases, { timeout });
    return nk();
  };
  const play = (midis, gap) => page.evaluate(([m, g]) => window.__fake.play(m, g), [midis, gap]);

  // First start: setup screen.
  const t0 = Date.now();
  await page.goto(URL);
  await page.getByRole('button', { name: 'Start playing' }).click();
  await page.getByText('Play set').waitFor();
  log('neck shown after', Date.now() - t0, 'ms');
  await page.screenshot({ path: `${shots}/neck-1280.png` });

  // ---- Fret 1, keyboard only ----
  await page.keyboard.press('Enter');
  let n = await waitPhase(['LISTENING']);
  assert(n.kind === 'note' && n.target[0] >= 48 && n.target[0] <= 59, 'fret 1 asks for a note in C3–B3');
  // Searching: single notes are never judged.
  await play([n.target[0] + 2], 600);
  await page.waitForTimeout(500);
  assert((await nk()).phase === 'LISTENING', 'a single note is not judged');
  // Wrong note twice: X.
  await play([n.target[0] + 2, n.target[0] + 2], 700);
  await waitPhase(['JUDGED', 'LISTENING']);
  await page.waitForTimeout(100);
  assert((await page.locator('.v-x').count()) > 0, 'a wrong double hit shows X');
  await page.screenshot({ path: `${shots}/practice-x-1280.png` });
  await waitPhase(['LISTENING']);
  // Octave: ~
  const oct = n.target[0] + 12;
  await play([oct, oct], 700);
  await page.waitForTimeout(300);
  assert((await page.locator('.v-octave').count()) > 0, 'right note, wrong octave shows ~');
  await waitPhase(['LISTENING']);
  // Replay with R.
  await page.keyboard.press(' ');
  await waitPhase(['PLAYING']);
  await waitPhase(['LISTENING']);
  await play([n.target[0], n.target[0]], 700);
  await waitPhase(['SOLVED']);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${shots}/practice-solved-1280.png` });
  log('round 1 solved');
  for (let i = 1; i < 10; i++) {
    await page.waitForFunction((k) => window.__nk && window.__nk.index === k && window.__nk.phase === 'LISTENING', i, { timeout: 15000 });
    n = await nk();
    await play([n.target[0], n.target[0]], 700);
    await waitPhase(['SOLVED']);
    await page.keyboard.press('Enter'); // skip the 1.5 s pause
  }
  await page.getByText('Clean rounds').waitFor();
  const xp1 = await page.locator('.xp').getAttribute('aria-label');
  log('fret 1 set done:', xp1);
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${shots}/setdone-1280.png` });

  // ---- Back to the neck, then fret 4 (intervals) ----
  await page.keyboard.press('Escape');
  await page.getByText('Play set').waitFor();
  await page.keyboard.press('4');
  await page.keyboard.press('Enter');
  await page.getByText('One tip before intervals').waitFor();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction((k) => window.__nk && window.__nk.index === k && window.__nk.phase === 'LISTENING', i, { timeout: 15000 });
    n = await nk();
    assert(n.kind === 'interval' && [1, 2, 3, 4].includes(n.target[1] - n.target[0]), `fret 4 interval ${n.target}`);
    const [a, b] = n.target;
    await play([a, b, a, b], 650);
    await waitPhase(['SOLVED']);
    const name = await page.locator('.answer').innerText();
    assert(/(second|third), up/.test(name), `interval name after solving: ${name.replace(/\n/g, ' ')}`);
    if (i === 0) await page.screenshot({ path: `${shots}/interval-solved-1280.png` });
  }
  await page.keyboard.press('Escape');

  // ---- Fret 11 (phrases of 5–6) ----
  await page.getByText('Play set').waitFor();
  await page.keyboard.press('9');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight'); // 9 -> 11
  await page.keyboard.press('Enter');
  n = await waitPhase(['LISTENING'], 20000);
  assert(n.kind === 'phrase' && n.target.length >= 5, `fret 11 phrase ${n.target}`);
  // Missing note: count message, no mistake.
  await page.keyboard.press('Enter');
  await waitPhase(['ARMED']);
  await play(n.target.slice(0, -1), 650);
  await page.getByText(/Heard \d notes, expected \d/).waitFor({ timeout: 6000 });
  assert(true, 'a missed note gives the count message');
  await page.screenshot({ path: `${shots}/phrase-count-1280.png` });
  // One wrong note: one X, the rest ✓.
  await waitPhase(['LISTENING']);
  await page.keyboard.press('Enter');
  await waitPhase(['ARMED']);
  const wrong = [...n.target];
  wrong[2] = wrong[2] + (wrong[2] < 70 ? 1 : -1);
  await play(wrong, 650);
  await waitPhase(['JUDGED', 'LISTENING'], 6000);
  await page.waitForTimeout(100);
  const verdicts = await page.locator('.big-verdicts span, .history .att span').allInnerTexts();
  log('phrase verdicts', verdicts.join(' '));
  assert(verdicts.filter((v) => v.startsWith('X')).length === 1 && verdicts.filter((v) => v === '✓').length === n.target.length - 1, 'one verdict per note');
  await waitPhase(['LISTENING']);
  await page.keyboard.press('Enter');
  await play(n.target, 650);
  await waitPhase(['SOLVED'], 6000);
  log('phrase solved');
  // Smoothness: frame times while listening.
  await waitPhase(['SOLVED', 'LISTENING', 'PLAYING'], 3000).catch(() => {});
  const frames = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const ts = [];
        const step = (t) => {
          ts.push(t);
          if (ts.length < 120) requestAnimationFrame(step);
          else resolve(ts.slice(1).map((x, i) => x - ts[i]));
        };
        requestAnimationFrame(step);
      }),
  );
  const sorted = [...frames].sort((a, b) => a - b);
  log('frame time median', sorted[60].toFixed(1), 'ms, 95th', sorted[114].toFixed(1), 'ms');
  await page.keyboard.press('Escape');

  // ---- Gig on fret 3: all solved -> pearl inlay ----
  await page.getByText('Play set').waitFor();
  await page.keyboard.press('3');
  await page.keyboard.press('g');
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction((k) => window.__nk && window.__nk.index === k && window.__nk.phase === 'LISTENING', i, { timeout: 15000 });
    n = await nk();
    await play([n.target[0], n.target[0]], 700);
    const st = await waitPhase(['SOLVED', 'LOST', 'JUDGED'], 6000).catch(() => null);
    if (!st || st.phase !== 'SOLVED') {
      const heard = await page.evaluate(() => window.__nk);
      log('gig round', i, 'target', n.target, 'state', JSON.stringify(heard), await page.locator('.history').innerText());
      await waitPhase(['SOLVED', 'LOST', 'LISTENING']);
      if ((await nk()).phase === 'LISTENING') await play([n.target[0], n.target[0]], 900);
      await waitPhase(['SOLVED', 'LOST']);
    }
    await page.keyboard.press('Enter');
  }
  await page.getByText(/Gig passed|Gig: \d+ of 10/).waitFor();
  assert(await page.getByText('Gig passed').count(), 'gig passed');
  await page.keyboard.press('Escape');
  await page.getByText('Play set').waitFor();
  assert((await page.locator('#fret-3 .inlay.pearl').count()) === 1, 'fret 3 inlay is pearl');

  // ---- Persistence across a reload ----
  await page.getByText('Play set').waitFor();
  const before = await page.locator('.rank .num').innerText();
  await page.reload();
  await page.getByText('Play set').waitFor();
  const after = await page.locator('.rank .num').innerText();
  assert(before === after && /\d/.test(after), `XP survives a reload (${after})`);
  await page.screenshot({ path: `${shots}/neck-after-1280.png` });

  // ---- Ear page ----
  await page.keyboard.press('e');
  await page.getByText('Your ear').waitFor();
  await page.screenshot({ path: `${shots}/ear-1280.png`, fullPage: true });

  // ---- 1920 screenshots ----
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole('button', { name: '← Neck' }).click();
  await page.screenshot({ path: `${shots}/neck-1920.png` });
  await page.keyboard.press('Enter');
  await waitPhase(['LISTENING'], 20000);
  await page.screenshot({ path: `${shots}/practice-1920.png` });

  // ---- Light theme ----
  await page.emulateMedia({ colorScheme: 'light' });
  await page.keyboard.press('Escape');
  await page.getByText('Play set').waitFor();
  await page.screenshot({ path: `${shots}/neck-light-1920.png` });

  assert(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  await browser.close();
  log('ALL PASSED');
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
