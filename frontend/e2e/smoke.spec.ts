import { expect, test } from '@playwright/test';

test.describe('Praman smoke suite', () => {
  test('landing page renders headline, disclosure, hero composition, and enters dashboard', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Every payment deserves a clear record\./i })
    ).toBeVisible();
    await expect(
      page
        .getByText(/Independent concept prototype created as a portfolio project/i)
        .first()
    ).toBeVisible();
    await expect(
      page.locator('.hero-center-card').filter({ visible: true }).first()
    ).toBeVisible();
    await expect(
      page.getByText('Organise', { exact: true }).filter({ visible: true }).first()
    ).toBeVisible();

    await page.getByRole('link', { name: 'Explore the dashboard' }).first().click();
    await expect(page).toHaveURL(/\/overview$/);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('60', { exact: true }).first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('navigates cleanly across primary routes with zero failed API calls', async ({
    page,
    isMobile,
  }) => {
    const failedResponses: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/api/') && res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    const navLabel = isMobile ? 'Mobile navigation' : 'Main navigation';
    await page.goto('/overview');
    const nav = page.getByRole('navigation', { name: navLabel });

    await nav.getByRole('link', { name: /Payments/i }).click();
    await expect(page).toHaveURL(/\/payments$/);
    await expect(page.getByRole('heading', { name: 'Payments' })).toBeVisible();

    await nav.getByRole('link', { name: /Cases/i }).click();
    await expect(page).toHaveURL(/\/cases$/);
    await expect(page.getByRole('heading', { name: 'Cases' })).toBeVisible();
    await expect(page.getByText('case_demo_01').first()).toBeVisible();

    await nav.getByRole('link', { name: /Attention/i }).click();
    await expect(page).toHaveURL(/\/attention$/);
    await expect(page.getByRole('heading', { name: 'Needs Attention' })).toBeVisible();

    await nav.getByRole('link', { name: /Privacy/i }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { name: 'Privacy & Data' })).toBeVisible();
    await expect(page.getByText('What is real and what is simulated')).toBeVisible();

    expect(failedResponses).toEqual([]);
  });

  test('payments search, segmented filter, quick note modal portal, and case workspace tabs work', async ({
    page,
  }) => {
    await page.goto('/payments');

    const search = page.getByPlaceholder('Search UPI ref or amount');
    await search.fill('UPI20261217904521');
    await expect(page.getByText('UPI20261217904521').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText('₹24,999').filter({ visible: true }).first()).toBeVisible();

    // Open Quick Note modal (non-destructive: verify portal backdrop covers y=0 & closes cleanly)
    await page.getByRole('button', { name: /^Quick note$/i }).filter({ visible: true }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox?.y).toBe(0);
    await expect(dialog.getByText(/Added later/i)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();

    // Segmented filter buttons
    await search.clear();
    await page.getByRole('button', { name: 'Standard', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Standard', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await page.getByRole('button', { name: 'All', exact: true }).click();

    // Staged Case Workspace tabs
    await page.goto('/cases/case_demo_01');
    await expect(page.getByRole('tab', { name: /Notice & extraction/i })).toBeVisible();
    await page.getByRole('tab', { name: /Match & mismatches/i }).click();
    await expect(page.getByText('Confirmed linked payment')).toBeVisible();
    await page.getByRole('tab', { name: /Checklist & files/i }).click();
    await expect(page.getByRole('heading', { name: 'Evidence checklist' })).toBeVisible();
    await page.getByRole('tab', { name: /Timeline/i }).click();
    await expect(page.getByText(/MHA \/ I4C NCRP-CFCFRMS/i).first()).toBeVisible();
    await page.getByRole('tab', { name: /Evidence pack PDF/i }).click();
    await expect(page.getByRole('heading', { name: /Evidence pack PDF/i })).toBeVisible();
  });

  test('has no unintended horizontal overflow across routes', async ({ page, isMobile }) => {
    for (const route of ['/', '/overview', '/payments', '/cases/case_demo_01', '/privacy']) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow detected on ${route}: ${overflow.scrollWidth} > ${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth + 1);

      if (isMobile && route === '/payments') {
        await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
      }
    }
  });

  test('respects prefers-reduced-motion on hero and reports clean paint timing', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Every payment deserves a clear record\./i })
    ).toBeVisible();

    const metrics = await page.evaluate(() => {
      const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0];
      const layers = Array.from(
        document.querySelectorAll(
          '.hero-center-card, .hero-wing-left, .hero-wing-right, .hero-command-bar'
        )
      ).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      return {
        fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
        visibleLayerCount: layers.length,
        allOpaque: layers.every((el) => Number(getComputedStyle(el).opacity) === 1),
      };
    });

    expect(metrics.visibleLayerCount).toBeGreaterThanOrEqual(2);
    expect(metrics.allOpaque).toBe(true);
    if (metrics.fcpMs !== null) {
      expect(metrics.fcpMs).toBeLessThan(3000);
    }
  });
});
