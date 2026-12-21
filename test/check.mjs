// Checks the plan's hooks and R1–R6 against a board URL. Acks are stubbed so a check run sends none.
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:8765/';
const browser = await chromium.launch();
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fail++; };
for (const [locale, timezoneId] of [['de-DE', 'Europe/Berlin'], ['en-NZ', 'Pacific/Auckland'], ['en-US', 'America/New_York']]) {
  const ctx = await browser.newContext({ locale, timezoneId });
  const page = await ctx.newPage();
  await page.route('**/ack?**', (r) => {
    const id = new URL(r.request().url()).searchParams.get('id');
    r.fulfill({ json: { id, ackedAt: new Date().toISOString(), receipt: 'stub' } });
  });
  await page.goto(url);
  const sawLoader = await page.locator('[data-testid="loader"]').isVisible().catch(() => false);
  await page.locator('[data-testid="incident-row"]').first().waitFor();
  ok(await page.locator('[data-testid="loader"]').count() === 0, `${locale}: loader gone after load (seen on open: ${sawLoader})`);
  const ats = await page.locator('[data-testid="incident-row"] time').evaluateAll((ts) => ts.map((t) => t.getAttribute('datetime')));
  ok(ats.every((a, k) => k === 0 || ats[k - 1] >= a), `${locale}: newest first (${ats.length} rows)`);
  const t = page.locator('[data-testid="incident-row"][data-id="INC-2858"] time');
  console.log(`     ${locale} ${timezoneId}: INC-2858 shows "${await t.textContent()}" datetime=${await t.getAttribute('datetime')}`);
  const sha = await page.locator('meta[name="build"]').getAttribute('content');
  ok(sha && sha === (await page.locator('[data-testid="build-sha"]').textContent()) && !sha.includes('__'), `${locale}: build sha ${sha} in head and footer`);
  if (locale === 'de-DE') {
    const first = await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id');
    const listY = (await page.locator('[data-testid="incident-list"]').boundingBox()).y;
    await page.locator('[data-testid="new-bar"]').waitFor({ timeout: 30000 });
    ok(await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id') === first, `list holds still while "${await page.locator('[data-testid="new-bar"]').textContent()}" shows`);
    ok((await page.locator('[data-testid="incident-list"]').boundingBox()).y === listY, 'the bar does not move the list');
    await page.locator('[data-testid="new-bar"]').click();
    ok(await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id') !== first && await page.locator('[data-testid="new-bar"]').isHidden(), `bar click brings the new incident in at the top (${first} -> ${await page.locator('[data-testid="incident-row"]').first().getAttribute('data-id')})`);
    const row = page.locator('[data-testid="incident-row"]').nth(2);
    const id = await row.getAttribute('data-id');
    await row.locator('[data-testid="ack"]').click();
    await row.locator('[data-testid="acked"]').waitFor();
    await page.waitForTimeout(4500);
    ok(await page.locator(`[data-testid="incident-row"][data-id="${id}"] [data-testid="acked"]`).count() === 1, `ack ${id} marks the row and survives refreshes`);
  }
  await ctx.close();
}
await browser.close();
process.exit(fail ? 1 : 0);
