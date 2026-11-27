import { expect, test } from '@playwright/test';
import { openApp } from '@x10/shared/e2e';

const ELENA = 'demo-duty-manager';

test.describe('Valet Vault smoke & acceptance criteria', () => {
  test('centrepiece renders, switches lens, focuses Today item, toggles list view, and supports ?nowebgl', async ({ page }, info) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await openApp(page, '/?nowebgl=1', ELENA);
    await expect(page.getByTestId('vault-svg')).toBeVisible();
    await expect(page.getByTestId('locker-column')).toHaveCount(16);

    // AC 3: VV-AU-01 (ATP=5, lambda=4 -> P(oversell) ≈ 21.5%) is marked critical
    const solsticeCol = page.locator('[data-testid="locker-column"][data-sku="VV-AU-01"]');
    await expect(solsticeCol).toHaveAttribute('data-risk', 'critical');

    // Lens switch
    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /ATP/ }).click();
    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Oversell/ }).click();

    // Today item focuses locker column & shows 21.5% oversell probability
    if (info.project.name === 'phone') {
      await page.getByRole('button', { name: /^Today/ }).click();
    }
    await page.getByRole('button', { name: /oversell risk/ }).first().click();
    await expect(page.getByTestId('vault-inspector')).toBeVisible();

    // Focus VV-AU-01 directly to verify AC 3 (21.5% Poisson tail)
    await page.keyboard.press('Escape');
    await solsticeCol.click();
    await expect(page.getByTestId('vault-inspector')).toContainText('21.5%');

    // Toggle List view
    await page.getByRole('radio', { name: 'List' }).click();
    await expect(page.getByTestId('vault-list')).toBeVisible();
    await expect(page.getByTestId('vault-list')).toContainText('Solstice ANC Headphones');

    // No horizontal overflow at 390px
    if (info.project.name === 'phone') {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow).toBe(false);
    }

    expect(errors).toEqual([]);
  });

  test('AC 1 & AC 4: refuses hold exceeding channel ATP and refuses second active hold for same customer', async ({ page }) => {
    await openApp(page, '/coat-check?sku=VV-HM-03', ELENA);
    // VV-HM-03 has 0 ATP on Web
    await page.getByLabel('Customer ref').fill('cust-ac1');
    await page.getByLabel('Quantity').fill('1');
    await page.getByTestId('place-hold-btn').click();
    await expect(page.getByRole('alert')).toContainText('Web ATP is 0');

    // Switch to VV-AU-01 (Web ATP = 3, cap = 2) and place a valid hold
    await page.getByLabel('Stock line').selectOption({ index: 0 });
    await page.getByLabel('Customer ref').fill('cust-ac4');
    await page.getByLabel('Quantity').fill('1');
    await page.getByTestId('place-hold-btn').click();
    await expect(page.getByRole('cell', { name: 'cust-ac4' })).toBeVisible();

    // AC 4: Second active hold for same customer & SKU is refused
    await page.getByTestId('place-hold-btn').click();
    await expect(page.getByRole('alert')).toContainText('already has an active hold');
  });

  test('AC 2: Coat check displays adaptive TTL never below 3 minutes under heavy demand', async ({ page }) => {
    await openApp(page, '/coat-check?sku=VV-AU-05', ELENA);
    // VV-AU-05 has demand 4/min, Web ATP 10 -> adaptive TTL clamped to 3 min
    await expect(page.getByTestId('ttl-preview')).toContainText('3 min');
  });

  test('AC 5: Hook plan displays recommended safety stock 8 for sigma=0.8, lead=30', async ({ page }) => {
    await openApp(page, '/hook-plan', ELENA);
    await expect(page.getByTestId('rec-safety-VV-AU-01')).toHaveText('8');
  });
});
