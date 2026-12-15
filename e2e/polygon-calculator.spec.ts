import { expect, test } from './fixtures';

// An en-GB browser starts in English and Metric, so lengths show in millimetres.
test.use({ locale: 'en-GB' });

test('the hexagonal frame: from its Outer Length, then from its Inner Length', async ({ page }) => {
  await page.goto('/polygon-calculator');
  await expect(page.getByRole('textbox', { name: 'Arc Angle' })).toHaveValue('360');
  await expect(page.getByRole('textbox', { name: 'Segments' })).toHaveValue('6');

  await page.getByRole('textbox', { name: 'Outer Length' }).fill('300 mm');
  await expect(page.getByRole('heading', { level: 2, name: 'Mitre Angle' })).toHaveCount(0);

  await page.getByRole('textbox', { name: 'Width' }).fill('50 mm');

  const angle = page.getByRole('region', { name: 'Mitre Angle' });
  await expect(angle.getByText('30°', { exact: true })).toBeVisible();
  const segment = page.getByRole('region', { name: 'Each Segment' });
  await expect(segment.getByRole('definition').first()).toHaveText('≈ 242.3 mm');
  const figure = page.getByRole('region', { name: 'The whole figure' });
  await expect(figure.getByText('600 mm', { exact: true })).toBeVisible();
  await expect(figure.getByText('≈ 519.6 mm', { exact: true })).toBeVisible();

  await page.getByRole('radio', { name: 'Inner Length' }).check();
  await page.getByRole('textbox', { name: 'Inner Length' }).fill('242.26 mm');

  await expect(segment.getByRole('term')).toHaveText('Outer Length');
  await expect(segment.getByRole('definition').first()).toHaveText('≈ 300 mm');
});

test('the segmented ring: a Circle of 12 Segments, then a solid disc', async ({ page }) => {
  await page.goto('/polygon-calculator');
  await page.getByRole('radio', { name: 'Circle' }).check();
  await page.getByRole('textbox', { name: 'Segments' }).fill('12');
  await page.getByRole('textbox', { name: 'Outer diameter' }).fill('300 mm');
  await page.getByRole('textbox', { name: 'Inner diameter' }).fill('200 mm');

  const angle = page.getByRole('region', { name: 'Mitre Angle' });
  await expect(angle.getByText('15°', { exact: true })).toBeVisible();
  const segment = page.getByRole('region', { name: 'Each Segment' });
  await expect(segment.getByRole('term')).toHaveText([
    'Outer Length',
    'Inner Length',
    'Minimum Width',
  ]);
  // Each row's values, without the cells that hold its Copy button.
  const values = segment.getByRole('definition').filter({ hasNot: page.getByRole('button') });
  await expect(values).toHaveText(['≈ 80.4 mm', '≈ 51.8 mm', '≈ 53.4 mm']);
  await expect(page.getByRole('region', { name: 'The whole figure' })).toHaveCount(0);

  await page.getByRole('textbox', { name: 'Inner diameter' }).fill('');

  await expect(values).toHaveText(['≈ 80.4 mm', '0 mm', '150 mm']);
  await expect(segment).toContainText('The Segments are wedges');

  await page.getByRole('textbox', { name: 'Inner diameter' }).fill('300 mm');

  await expect(page.getByRole('alert')).toHaveText(
    'The inner diameter must be smaller than the outer diameter, 300 mm.',
  );
});

test('an Upright box gives a Bevel Angle and takes a Thickness', async ({ page }) => {
  await page.goto('/polygon-calculator');
  await page.getByRole('radio', { name: 'Upright' }).check();
  await page.getByRole('textbox', { name: 'Segments' }).fill('8');
  await page.getByRole('textbox', { name: 'Outer Length' }).fill('300 mm');
  await page.getByRole('textbox', { name: 'Thickness' }).fill('19 mm');

  const angle = page.getByRole('region', { name: 'Bevel Angle' });
  await expect(angle.getByText('22.5°', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Each Segment' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Width' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Circle' })).toHaveCount(0);
});

test('a figure the Segments cannot make shows a message on the Segments', async ({ page }) => {
  await page.goto('/polygon-calculator');
  await page.getByRole('textbox', { name: 'Segments' }).fill('2');

  await expect(page.getByRole('textbox', { name: 'Segments' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByRole('alert')).toHaveText('A closed figure needs at least 3 Segments.');
});

test('above 45° the angle is warned and its complement given', async ({ page }) => {
  await page.goto('/polygon-calculator');
  await page.getByRole('textbox', { name: 'Segments' }).fill('3');
  await page.getByRole('textbox', { name: 'Outer Length' }).fill('300');
  await page.getByRole('textbox', { name: 'Width' }).fill('10');

  const angle = page.getByRole('region', { name: 'Mitre Angle' });
  await expect(angle.getByText('60°', { exact: true })).toBeVisible();
  await expect(angle).toContainText('Cut it at the complement, 30°');
});

test('the values are still there after leaving the Tool and coming back', async ({ page }) => {
  await page.goto('/polygon-calculator');
  await page.getByRole('textbox', { name: 'Segments' }).fill('8');
  await page.getByRole('textbox', { name: 'Outer Length' }).fill('300 mm');
  await page.getByRole('textbox', { name: 'Width' }).fill('50 mm');

  await page.getByRole('link', { name: 'Virutas' }).first().click();
  await page.getByRole('link', { name: 'Polygon Calculator' }).first().click();

  await expect(page.getByRole('textbox', { name: 'Segments' })).toHaveValue('8');
  await expect(page.getByRole('textbox', { name: 'Outer Length' })).toHaveValue('300 mm');
  await expect(page.getByRole('heading', { level: 2, name: 'Mitre Angle' })).toBeVisible();
});

test('copying a value confirms it politely', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/polygon-calculator');
  await page.getByRole('textbox', { name: 'Outer Length' }).fill('300 mm');
  await page.getByRole('textbox', { name: 'Width' }).fill('50 mm');

  await page.getByRole('button', { name: 'Copy the Inner Length' }).click();

  await expect(page.getByRole('status')).toHaveText('Copied the Inner Length');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('242.3 mm');
});
