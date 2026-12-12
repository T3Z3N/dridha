import { expect, test } from '@playwright/test';
import pkg from '../packages/ui/package.json' with { type: 'json' };

interface DridhaProbe {
  exports: string[];
  info: { name: string; version: string; placeholder: boolean; message: string };
  frozen: boolean;
}

test.describe('@dridha/ui placeholder in a real browser', () => {
  test('loads as a native ES module and reports its info', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

    await page.goto('/');
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');

    const probe = await page.evaluate(() => (window as unknown as { __dridha: DridhaProbe }).__dridha);
    expect(probe.exports).toEqual(['PLACEHOLDER', 'VERSION', 'info']);
    expect(probe.info).toMatchObject({ name: '@dridha/ui', version: pkg.version, placeholder: true });
    expect(probe.frozen).toBe(true);
    await expect(page.locator('#out')).toContainText('not released yet');
    expect(errors).toEqual([]);
  });

  test('the test server refuses paths outside its roots', async ({ request }) => {
    for (const path of ['/../package.json', '/ui/../../package.json', '/%2e%2e/LICENSE', '/ui/%E0%A4%A']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(404);
    }
  });

  test('unknown files return 404, not a crash', async ({ request }) => {
    expect((await request.get('/ui/does-not-exist.js')).status()).toBe(404);
    expect((await request.get('/missing.html')).status()).toBe(404);
  });
});
