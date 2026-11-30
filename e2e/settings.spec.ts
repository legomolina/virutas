import { expect, test } from '@playwright/test';

// An en-GB browser starts in English and Metric.
test.use({ locale: 'en-GB' });

// Reaching it from the header (and from the Menu on narrow screens) is covered by shell.spec.ts.
test('the settings page names itself in the title', async ({ page }) => {
  await page.goto('/settings');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await expect(page).toHaveTitle('Settings – Virutas');
});

test('the Unit System is chosen with the arrow keys', async ({ page }) => {
  await page.goto('/settings');
  const unitSystem = page.getByRole('radiogroup', { name: 'Unit System' });
  await expect(unitSystem).toHaveAccessibleDescription(
    'Unit for numbers you type without one. You can always type any unit.',
  );
  await unitSystem.getByRole('radio', { name: 'Metric' }).focus();

  await page.keyboard.press('ArrowRight');

  await expect(unitSystem.getByRole('radio', { name: 'Imperial' })).toBeChecked();
  await expect(unitSystem.getByRole('radio', { name: 'Imperial' })).toBeFocused();
});

test.describe('the Theme', () => {
  test.use({ colorScheme: 'light' });

  test('Dark turns the page dark and survives a reload', async ({ page }) => {
    await page.goto('/settings');
    const colorScheme = async (): Promise<string> =>
      page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    expect(await colorScheme()).toBe('light');
    const theme = page.getByRole('radiogroup', { name: 'Theme' });
    await expect(theme).toHaveAccessibleDescription("System follows your device's setting.");
    await expect(theme.getByRole('radio', { name: 'System' })).toBeChecked();

    await theme.getByRole('radio', { name: 'Dark' }).check();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await colorScheme()).toBe('dark');

    await page.reload();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await colorScheme()).toBe('dark');
    await expect(
      page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' }),
    ).toBeChecked();
  });
});

test.describe('the Theme in the footer', () => {
  test.use({ colorScheme: 'light' });

  test('Dark turns the page dark, shows on the Settings page and survives a reload', async ({
    page,
  }) => {
    await page.goto('/settings');
    const footerTheme = page.getByRole('contentinfo').getByLabel('Theme');

    await footerTheme.selectOption('dark');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(
      page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' }),
    ).toBeChecked();

    await page.reload();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('contentinfo').getByLabel('Theme')).toHaveValue('dark');
  });
});

test('the Imperial precision is described by its hint', async ({ page }) => {
  await page.goto('/settings');

  await expect(page.getByLabel('Imperial precision')).toHaveAccessibleDescription(
    'Smallest fraction shown in Imperial results.',
  );
});

test('the Settings chosen are kept after a reload', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await page.getByLabel('Imperial precision').selectOption('32');
  const cutOptimizer = page.getByRole('region', { name: 'Cut Optimizer' });
  const linear = cutOptimizer.getByRole('region', { name: 'Linear' });
  const sheet = cutOptimizer.getByRole('region', { name: 'Sheet' });
  await linear.getByLabel('Kerf').fill('3/32');
  await linear.getByLabel('Trim').fill('1/4');
  await linear.getByLabel('Minimum Offcut Length').fill('10');
  await sheet.getByLabel('Minimum Offcut Width').fill('6');
  await page.getByRole('main').getByLabel('Language').selectOption('es');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ajustes');

  await page.reload();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ajustes');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('radio', { name: 'Imperial' })).toBeChecked();
  await expect(page.getByLabel('Precisión imperial')).toHaveValue('32');
  const cutOptimizerInSpanish = page.getByRole('region', { name: 'Optimizador de cortes' });
  const linearInSpanish = cutOptimizerInSpanish.getByRole('region', { name: 'Lineal' });
  const sheetInSpanish = cutOptimizerInSpanish.getByRole('region', { name: 'Tableros' });
  await expect(linearInSpanish.getByLabel('Grosor de corte')).toHaveValue('3/32"');
  await expect(linearInSpanish.getByLabel('Saneado')).toHaveValue('1/4"');
  await expect(linearInSpanish.getByLabel('Longitud mínima de retal')).toHaveValue('10"');
  await expect(sheetInSpanish.getByLabel('Grosor de corte')).toHaveValue('');
  await expect(sheetInSpanish.getByLabel('Anchura mínima de retal')).toHaveValue('6"');
});

test('Reset all settings, from the keyboard, brings back the defaults after a reload', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await page.getByLabel('Imperial precision').selectOption('32');
  await page.getByRole('main').getByLabel('Language').selectOption('es');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ajustes');
  const reset = page.getByRole('button', { name: 'Restablecer todos los ajustes' });

  await reset.focus();
  await page.keyboard.press('Enter');
  // A danger confirmation opens with focus on Cancel; Tab reaches the confirm button.
  const dialog = page.getByRole('alertdialog', { name: '¿Restablecer todos los ajustes?' });
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Restablecer todos los ajustes' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('radio', { name: 'Metric' })).toBeChecked();
  await expect(page.getByLabel('Imperial precision')).toHaveValue('16');
});

test('switching the language translates the page in place, keeping focus on the picker', async ({
  page,
}) => {
  await page.goto('/settings');
  // A reload would reset this marker.
  await page.evaluate(() => {
    document.body.dataset['sameDocument'] = 'yes';
  });
  const language = page.getByRole('main').getByLabel('Language');

  await language.focus();
  await language.selectOption('es');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ajustes');
  await expect(page.getByRole('main').getByLabel('Idioma')).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-same-document', 'yes');
});
