/**
 * Redesign screenshots (not a regular test). Run: SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts
 * Saves PNGs to docs/redesign/<name>-<theme>-<desktop|phone>.png.
 */
import { test, type Page } from '@playwright/test';
import { openApp } from '@x10/shared/e2e';

const ELENA = 'demo-duty-manager';

type Shot = { name: string; path: string; full?: boolean; act?: (page: Page, phone: boolean) => Promise<void> };

const SHOTS: Shot[] = [
  { name: 'vault', path: '/' },
  {
    name: 'vault-atp',
    path: '/',
    act: async (page) => {
      await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /ATP/ }).click();
    },
  },
  {
    name: 'vault-focus',
    path: '/',
    act: async (page, phone) => {
      if (phone) await page.getByRole('button', { name: /^Today/ }).click();
      await page.getByRole('button', { name: /oversell risk/ }).first().click();
    },
  },
  { name: 'vault-svg', path: '/?nowebgl=1' },
  { name: 'coat-check', path: '/coat-check?sku=VV-AU-01', full: true },
  { name: 'hook-plan', path: '/hook-plan', full: true },
  { name: 'brass-tags', path: '/brass-tags', full: true },
  { name: 'lost-property', path: '/lost-property', full: true },
];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });
    for (const s of SHOTS) {
      test(`${s.name} ${scheme}`, async ({ page }, info) => {
        test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to capture redesign screenshots.');
        const phone = info.project.name === 'phone';
        // Only reduce motion on non-3D shots so WebGL renders in the hero shot!
        if (s.path.includes('nowebgl')) {
          await page.emulateMedia({ reducedMotion: 'reduce' });
        }
        await openApp(page, s.path, ELENA);
        await page.getByTestId('demo-banner').getByRole('button').first().click().catch(() => undefined);
        if (s.act) await s.act(page, phone);
        await page.waitForTimeout(900);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: `docs/redesign/${s.name}-${scheme}-${phone ? 'phone' : 'desktop'}.png`,
          fullPage: !!s.full && !phone,
        });
      });
    }
  });
}
