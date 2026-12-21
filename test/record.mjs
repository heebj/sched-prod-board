// Records the board in use (open-board, watch-board, ack-incident) as a webm, with a visible cursor and
// captions, and logs each ack with its second in the video. Usage: node test/record.mjs <url> <out-dir> [mode]
// mode "shift" (default): one deliberate ack, then a hold-still ack while a new incident arrives.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [url = 'https://heebj.github.io/sched-prod-board/', out = '../rec-raw', mode = 'shift'] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({
  locale: 'de-DE', timezoneId: 'Europe/Berlin', viewport: { width: 1280, height: 720 },
  recordVideo: { dir: out, size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
const t0 = Date.now();
const mmss = () => { const s = Math.floor((Date.now() - t0) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const events = [];
const log = (e) => { e.at = mmss(); e.ms = Date.now() - t0; events.push(e); console.log(JSON.stringify(e)); };
page.on('console', (m) => { if (m.text().startsWith('ack ')) { const [, id, ackedAt, receipt] = m.text().split(' '); log({ kind: 'ack-receipt', id, ackedAt, receipt }); } });
await page.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;z-index:9999;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(220,0,60,.55);border:2px solid #c00;pointer-events:none;left:-50px;top:-50px;transition:transform .1s';
    addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; });
    addEventListener('mousedown', () => { dot.style.transform = 'scale(1.8)'; });
    addEventListener('mouseup', () => { dot.style.transform = ''; });
    const cap = document.createElement('div');
    cap.id = '__cap';
    cap.style.cssText = 'position:fixed;z-index:9998;right:16px;bottom:16px;max-width:560px;padding:8px 12px;background:#1d1d1f;color:#fff;font:14px/1.35 system-ui;border-radius:8px;opacity:.92';
    cap.textContent = 'recording · open-board';
    document.body.append(dot, cap);
  });
});
const caption = (text) => page.evaluate((t) => { document.getElementById('__cap').textContent = t; }, text);
const rows = page.locator('[data-testid="incident-row"]');
const topId = () => rows.first().getAttribute('data-id');
const waitNewTop = async (prev) => mode === 'bar' ? takeBar(prev) : page.waitForFunction((p) => document.querySelector('[data-testid="incident-row"]')?.dataset.id !== p, prev, { timeout: 60000, polling: 50 });

// New build: new incidents wait behind the bar; on-call clicks it to take them in.
async function takeBar(prev) {
  const bar = page.locator('[data-testid="new-bar"]');
  await bar.waitFor({ timeout: 60000 });
  await caption(`watch-board · the list holds still; "${await bar.textContent()}" waits above it`);
  await page.waitForTimeout(2000);
  await bar.hover(); await page.waitForTimeout(400); await bar.click();
}
log({ kind: 'open-board', url });
await page.goto(url);
await rows.first().waitFor();
const sha = await page.locator('[data-testid="build-sha"]').textContent();
log({ kind: 'loaded', sha, rows: await rows.count() });
await caption(`open-board · build ${sha} · ${await rows.count()} incidents, newest first, local time (de-DE, Berlin)`);
await page.mouse.move(640, 120);
await page.waitForTimeout(2500);

await caption('watch-board · no reload, waiting for a new incident');
let top = await topId();
await waitNewTop(top);
log({ kind: 'new-incident-top', id: await topId(), was: top });
await caption(`watch-board · ${await topId()} came in at the top without a reload`);
await page.waitForTimeout(2500);

// A deliberate ack, clicked right after a refresh.
top = await topId();
await waitNewTop(top);
await page.waitForTimeout(400);
const goodRow = rows.nth(1);
const goodId = await goodRow.getAttribute('data-id');
await caption(`ack-incident · ack ${goodId}`);
await goodRow.locator('[data-testid="ack"]').hover();
await page.waitForTimeout(600);
log({ kind: 'click', intended: goodId });
await goodRow.locator('[data-testid="ack"]').click();
await goodRow.locator('[data-testid="acked"]').waitFor();
await page.waitForTimeout(2000);

if (mode === 'bar') {
  // Same hold-still ack as step 1: on-call aims at row 4, a new incident arrives before the click.
  const aimRow = rows.nth(3);
  const aimId = await aimRow.getAttribute('data-id');
  const box = await aimRow.locator('[data-testid="ack"]').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 12 });
  await caption(`ack-incident · aiming at Ack on ${aimId} (row 4) — the mouse stays still from here`);
  const bar = page.locator('[data-testid="new-bar"]');
  await bar.waitFor({ timeout: 60000 });
  const barAt = mmss();
  log({ kind: 'new-bar', text: await bar.textContent() });
  await page.waitForTimeout(250);
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="incident-row"]')?.dataset.id, [x, y]);
  log({ kind: 'click', intended: aimId, under, barAt });
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(800);
  await caption(`ack-incident · "${await bar.textContent()}" appeared at ${barAt}; the list did not move; acked ${under}`);
  await page.waitForTimeout(4000);
  await bar.hover(); await page.waitForTimeout(500);
  const before = await topId();
  await bar.click();
  log({ kind: 'bar-click', before, top: await topId() });
  await caption(`watch-board · bar clicked: ${await topId()} came in at the top, newest first`);
  await page.waitForTimeout(4000);
}
if (mode === 'shift') {
  // On-call aims at a row and clicks a moment later; an incident arrives in between.
  const aimRow = rows.nth(3);
  const aimId = await aimRow.getAttribute('data-id');
  const box = await aimRow.locator('[data-testid="ack"]').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 12 });
  await caption(`ack-incident · aiming at Ack on ${aimId} (row 4) — the mouse stays still from here`);
  top = await topId();
  await waitNewTop(top);
  const shiftAt = mmss();
  log({ kind: 'new-incident-top', id: await topId(), was: top });
  await page.waitForTimeout(250); // the click a person had already started
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="incident-row"]')?.dataset.id, [x, y]);
  log({ kind: 'click', intended: aimId, under, shiftAt });
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(800);
  await caption(`ack-incident · meant ${aimId}, the list moved down one row at ${shiftAt}, acked ${under}`);
  await page.waitForTimeout(5000);
}
await caption('end of recording');
await page.waitForTimeout(1500);
log({ kind: 'end' });
const video = page.video();
await ctx.close();
const file = await video.path();
fs.writeFileSync(`${out}/events.json`, JSON.stringify({ sha, file, events }, null, 2));
console.log('video', file);
await browser.close();
