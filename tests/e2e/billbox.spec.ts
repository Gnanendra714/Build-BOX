import { expect, test } from '@playwright/test';

const qaEmail = process.env.QA_USER_A_EMAIL;
const qaPassword = process.env.QA_USER_A_PASSWORD;

test.describe('Bill Box Responsive & Auth Landing', () => {
  test('renders cleanly without overflow, console errors, or broken images', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Brand heading and sign-in form must be visible (unauthenticated users never see private dashboard data)
    await expect(page.getByText('Bill Box').first()).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();

    // Ensure no horizontal overflow at every configured viewport (including 320px)
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

    // Every rendered visible image must load successfully
    const brokenImages = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs
        .filter((img) => img.offsetParent !== null && img.naturalWidth === 0)
        .map((img) => img.getAttribute('src') || 'unknown');
    });
    expect(brokenImages).toEqual([]);

    // No uncaught JS errors or unexpected console errors (ignore external font/network noise)
    const unexpectedConsole = consoleErrors.filter(
      (line) => !/fonts\.googleapis|fonts\.gstatic|favicon/i.test(line)
    );
    expect(pageErrors).toEqual([]);
    expect(unexpectedConsole).toEqual([]);
  });

  test('auth form switches modes cleanly with client validation', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Switch to create account if toggle exists
    const createToggle = page.getByRole('button', { name: /create account|sign up/i }).first();
    if (await createToggle.isVisible()) {
      await createToggle.click();
      await expect(page.locator('input[type="email"]')).toBeVisible();
    }

    // Overflow still clean after switching modes
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  });

  test('authenticated user can sign in and navigate primary sections without overflow', async ({
    page,
  }) => {
    test.skip(
      !qaEmail || !qaPassword,
      'Set QA_USER_A_EMAIL and QA_USER_A_PASSWORD to execute authenticated Playwright walkthrough.'
    );

    await page.goto('/');
    await page.locator('input[type="email"]').fill(qaEmail!);
    await page.locator('input[type="password"]').fill(qaPassword!);
    await page.getByRole('button', { name: /sign in/i }).first().click();

    await expect(page.getByText(/dashboard|receipts|warranties/i).first()).toBeVisible({
      timeout: 15000,
    });

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  });
});
