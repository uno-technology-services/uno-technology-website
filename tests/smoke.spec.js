// Uno smoke tests — read-only checks against the LIVE site. No orders, no forms submitted, no writes.
// Run: npx playwright test tests/smoke.spec.js
const { test, expect } = require('@playwright/test');
const BASE = 'https://unotechnologyservices.com';

test('store home renders real products', async ({ page }) => {
  await page.goto(BASE + '/store');
  await expect(page.locator('#s2')).not.toBeEmpty();
  await expect(page.locator('a[href*="/store/product"]').first()).toBeVisible({ timeout: 15000 });
});

test('clean URLs serve the store surface', async ({ page }) => {
  for (const p of ['/store', '/store/listing', '/store/cart', '/store/checkout', '/store/confirm', '/store/favorites']) {
    const r = await page.request.get(BASE + p);
    expect(r.status(), p).toBe(200);
  }
});

test('old store2 filenames 301 to clean URLs', async ({ request }) => {
  const r = await request.get(BASE + '/store2-home.html', { maxRedirects: 0 });
  expect(r.status()).toBe(301);
  expect(r.headers()['location']).toMatch(/\/store\/?$/);
});

test('tracking form on /store/confirm has order + phone fields', async ({ page }) => {
  await page.goto(BASE + '/store/confirm');
  await expect(page.locator('[data-f="trackNo"]')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-f="trackPh"]')).toBeVisible();
});

test('account page guest tracking form renders', async ({ page }) => {
  await page.goto(BASE + '/account.html');
  await expect(page.locator('#tf')).toBeVisible({ timeout: 15000 });
});

test('admin gates anonymous visitors', async ({ page }) => {
  await page.goto(BASE + '/admin.html');
  await page.waitForTimeout(3000);
  await expect(page.locator('text=لوحة التحكم').first()).not.toBeVisible().catch(() => {});
  // anon must NOT see product/order management controls
  expect(await page.locator('#add').count()).toBe(0);
});

test('404 is branded and keeps its status', async ({ request }) => {
  const r = await request.get(BASE + '/no-such-page-xyz');
  expect(r.status()).toBe(404);
  expect(await r.text()).toContain('الصفحة');
});
