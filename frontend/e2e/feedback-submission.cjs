// Run against the development frontend and a real backend with fictional demo data.
// Requires Playwright (or PLAYWRIGHT_MODULE pointing to an installed Playwright module).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:4200';
    const offeringId = process.env.OFFERING_ID || '1';
    const summaryUrl = `/api/course-offerings/${offeringId}/feedback-summary`;
    const feedbackUrl = `/api/course-offerings/${offeringId}/feedback`;
    await page.goto(`${baseUrl}/feedback?offeringId=${offeringId}`);
    await page.locator('app-feedback-list tbody tr').first().waitFor();
    const before = await (await page.request.get(`${baseUrl}${summaryUrl}`)).json();
    const comment = `Demo feedback: the exercises and examples made the concepts clear. Browser check ${Date.now()}.`;
    const search = page.getByRole('searchbox', { name: 'Search comments' });

    // Apply a real filter, order and second page; leave a separate unfinished search draft.
    const queryUrl = `${baseUrl}/feedback?offeringId=${offeringId}&search=exercises&sort=rating,asc&page=1&size=10`;
    await page.goto(queryUrl);
    await page.locator('app-feedback-list [aria-busy="false"]').waitFor();
    await search.fill('unfinished search draft');
    await page.getByRole('button', { name: 'Give feedback', exact: true }).click();
    const form = page.locator('#feedback-form');
    await form.getByRole('button', { name: 'Submit feedback' }).click();
    await form.getByText('Enter a comment.', { exact: true }).waitFor();
    await form.getByRole('combobox', { name: 'Rating', exact: true }).click();
    await page.getByRole('option', { name: '4 / 5', exact: true }).click();
    await page.getByRole('listbox').waitFor({ state: 'hidden' });
    const commentInput = form.getByRole('textbox', { name: 'Comment', exact: true });
    await commentInput.fill('a'.repeat(2000));
    await commentInput.press('End');
    await commentInput.press('x');
    assert.equal((await commentInput.inputValue()).length, 2000);
    await form.getByText('2000 / 2000 characters', { exact: true }).waitFor();
    await commentInput.fill(`  ${comment}  `);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Give feedback', exact: true }).click();
    assert.equal(await commentInput.inputValue(), `  ${comment}  `);

    let postCount = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === feedbackUrl) postCount++;
    });
    // Hold the real response briefly to inspect the pending UI without mocking the backend.
    let releaseResponse;
    const responseGate = new Promise((resolve) => { releaseResponse = resolve; });
    await page.route(`**${feedbackUrl}`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      await responseGate;
      await route.fulfill({ response });
    });
    await form.getByRole('button', { name: 'Submit feedback' }).click();
    await form.getByRole('button', { name: 'Submitting…' }).waitFor();
    assert.equal(await form.getByRole('button', { name: 'Close', exact: true }).isDisabled(), true);
    await page.keyboard.press('Escape');
    await page.locator('.cdk-overlay-backdrop').click({ position: { x: 1, y: 1 } });
    assert.equal(await page.getByRole('dialog').isVisible(), true);
    assert.equal(await form.getByRole('textbox', { name: 'Comment', exact: true }).isDisabled(), true);
    for (const select of await page.locator('.course-selection mat-select').all()) {
      assert.equal(await select.getAttribute('aria-disabled'), 'true');
    }
    await form.evaluate((node) => node.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const postResponse = page.waitForResponse((response) => response.request().method() === 'POST');
    const summaryResponse = page.waitForResponse((response) => new URL(response.url()).pathname === summaryUrl);
    const listResponse = page.waitForResponse((response) => response.request().method() === 'GET'
      && new URL(response.url()).pathname === feedbackUrl);
    releaseResponse();
    assert.equal((await postResponse).status(), 201);
    const summary = await (await summaryResponse).json();
    const refreshedList = await listResponse;
    assert.equal(summary.totalFeedback, before.totalFeedback + 1);
    assert.equal(summary.ratingDistribution.find((entry) => entry.rating === 4).count,
      before.ratingDistribution.find((entry) => entry.rating === 4).count + 1);
    const refreshedQuery = new URL(refreshedList.url()).searchParams;
    assert.equal(refreshedQuery.get('page'), '1');
    assert.equal(refreshedQuery.get('size'), '10');
    assert.equal(refreshedQuery.get('search'), 'exercises');
    assert.equal(refreshedQuery.get('sort'), 'rating,asc');
    await page.getByText('Thank you! Your feedback has been saved.', { exact: false }).waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Give feedback');
    assert.equal(postCount, 1);
    assert.equal(page.url(), queryUrl);
    assert.equal(await search.inputValue(), 'unfinished search draft');
    const persisted = await (await page.request.get(`${baseUrl}${feedbackUrl}?search=${encodeURIComponent(comment)}`)).json();
    assert.equal(persisted.totalElements, 1);
    assert.equal(persisted.content[0].comment, comment);
    await page.getByRole('button', { name: 'Give feedback', exact: true }).click();
    assert.equal(await form.getByRole('textbox', { name: 'Comment', exact: true }).inputValue(), '');
    assert.equal(await form.getByRole('combobox', { name: 'Rating', exact: true }).innerText(), '');

    if (process.env.SCREENSHOT_DIR) {
      await page.goto(`${baseUrl}/feedback?offeringId=${offeringId}&size=10`);
      await page.locator('app-feedback-list tbody tr').first().waitFor();
      await page.setViewportSize({ width: 1440, height: 1600 });
      await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'feedback-desktop.png'), animations: 'disabled' });
      await page.setViewportSize({ width: 1440, height: 1100 });
      await page.getByRole('button', { name: 'Give feedback', exact: true }).click();
      await page.waitForFunction(() => document.activeElement?.id === 'feedback-rating');
      await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'feedback-form.png'), animations: 'disabled' });
      await page.setViewportSize({ width: 390, height: 1200 });
      await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'feedback-mobile.png'), animations: 'disabled' });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: real POST 201, one submission, persisted example, summary/list refresh, URL/draft preserved, empty form and screenshots.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
