import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * Generates a Cutting Plan in millimetres on the Cut Optimizer page (already open) whose layouts
 * show every kind of bar segment: 5 mm Trim, 3 mm Kerf, Offcuts, Waste and a 30 mm spacer, a Part
 * under 2 % of its 2 400 mm Stock.
 */
export async function generateCuttingPlan(page: Page): Promise<void> {
  const stock = page.getByRole('region', { name: 'Stock' });
  await stock.getByRole('group', { name: 'Stock 1' }).getByLabel('Length').fill('2400 mm');

  const cutList = page.getByRole('region', { name: 'Cut List' });
  const parts = [
    ['rail', '900 mm', '2'],
    ['stile', '540 mm', '1'],
    ['spacer', '30 mm', '1'],
    ['shelf', '1100 mm', '1'],
    ['apron', '380 mm', '1'],
  ] as const;
  for (const [index, [name, length, quantity]] of parts.entries()) {
    if (index > 0) {
      await cutList.getByRole('button', { name: 'Add Part' }).click();
    }
    const part = cutList.getByRole('group', { name: `Part ${index + 1}` });
    await part.getByLabel('Name (optional)').fill(name);
    await part.getByLabel('Length').fill(length);
    await part.getByLabel('Quantity').fill(quantity);
  }
  await page.getByLabel('Trim at each end').fill('5 mm');

  await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
}

/**
 * Switches the Cut Optimizer page (already open, with an empty job) to Sheet and generates a Sheet
 * Cutting Plan in millimetres whose diagram shows every kind of piece: on a 1220 × 820 mm sheet
 * with a 10 mm Trim and a 4 mm Kerf, the side (500 × 1200, free to turn) only fits turned; the
 * shelf (400 × 290, Follows Grain) goes beside it, leaving a 796 × 296 mm Offcut and a 2 mm strip
 * of Waste.
 */
export async function generateSheetCuttingPlan(page: Page): Promise<void> {
  await page
    .getByRole('radiogroup', { name: 'Cutting Type' })
    .getByRole('radio', { name: 'Sheet' })
    .check();
  const stock1 = page
    .getByRole('region', { name: 'Stock', exact: true })
    .getByRole('group', { name: 'Stock 1' });
  // Linear has a "Stock 1" Length too: type only once the Sheet fields have replaced it.
  await expect(stock1.getByLabel('Width')).toBeVisible();
  await stock1.getByLabel('Length').fill('1220 mm');
  await stock1.getByLabel('Width').fill('820 mm');

  const cutList = page.getByRole('region', { name: 'Cut List' });
  const side = cutList.getByRole('group', { name: 'Part 1' });
  await side.getByLabel('Name (optional)').fill('side');
  await side.getByLabel('Length').fill('500 mm');
  await side.getByLabel('Width').fill('1200 mm');
  await side.getByLabel('Quantity').fill('1');
  await cutList.getByRole('button', { name: 'Add Part' }).click();
  const shelf = cutList.getByRole('group', { name: 'Part 2' });
  await shelf.getByLabel('Name (optional)').fill('shelf');
  await shelf.getByLabel('Length').fill('400 mm');
  await shelf.getByLabel('Width').fill('290 mm');
  await shelf.getByLabel('Quantity').fill('1');
  await shelf.getByRole('checkbox', { name: 'Follows Grain' }).check();

  const jobSettings = page.getByRole('region', { name: 'Job settings' });
  await jobSettings.getByLabel('Kerf').fill('4 mm');
  await jobSettings.getByLabel('Trim at each edge').fill('10 mm');
  await jobSettings.getByLabel('Minimum Offcut Length').fill('300 mm');
  await jobSettings.getByLabel('Minimum Offcut Width').fill('200 mm');

  const generate = page.getByRole('button', { name: 'Generate Cutting Plan' });
  await expect(generate).toBeEnabled();
  await generate.click();
}

/**
 * Switches the Cut Optimizer page (already open, with an empty job) to Sheet and fills in, without
 * generating, a Job with no Kerf whose four Parts, all Following Grain, tile one 1000 × 1000 mm sheet
 * only with two of them in one piece: a side (400 × 1000) across one end, a top (600 × 500) beside
 * it and two doors (300 × 500) side by side in the 600 × 500 piece left.
 */
export async function fillStackedSheetJob(page: Page): Promise<void> {
  await page
    .getByRole('radiogroup', { name: 'Cutting Type' })
    .getByRole('radio', { name: 'Sheet' })
    .check();
  const stock1 = page
    .getByRole('region', { name: 'Stock', exact: true })
    .getByRole('group', { name: 'Stock 1' });
  // Linear has a "Stock 1" Length too: type only once the Sheet fields have replaced it.
  await expect(stock1.getByLabel('Width')).toBeVisible();
  await stock1.getByLabel('Length').fill('1000 mm');
  await stock1.getByLabel('Width').fill('1000 mm');

  const cutList = page.getByRole('region', { name: 'Cut List' });
  const parts = [
    ['side', '400 mm', '1000 mm', '1'],
    ['top', '600 mm', '500 mm', '1'],
    ['door', '300 mm', '500 mm', '2'],
  ] as const;
  for (const [index, [name, length, width, quantity]] of parts.entries()) {
    if (index > 0) {
      await cutList.getByRole('button', { name: 'Add Part' }).click();
    }
    const part = cutList.getByRole('group', { name: `Part ${index + 1}` });
    await part.getByLabel('Name (optional)').fill(name);
    await part.getByLabel('Length').fill(length);
    await part.getByLabel('Width').fill(width);
    await part.getByLabel('Quantity').fill(quantity);
    await part.getByRole('checkbox', { name: 'Follows Grain' }).check();
  }
  await page.getByRole('region', { name: 'Job settings' }).getByLabel('Kerf').fill('0 mm');
}

/**
 * Switches the Cut Optimizer page (already open, with an empty job) to Sheet and generates a Sheet
 * Cutting Plan of long, thin Parts on a 2400 × 1200 mm sheet: four slats (1200 × 60 mm, Part A),
 * too narrow on screen for the square key, and a rail (1200 × 100 mm, Part B), wide enough for its
 * name and measurements on one line.
 */
export async function generateStripsCuttingPlan(page: Page): Promise<void> {
  await page
    .getByRole('radiogroup', { name: 'Cutting Type' })
    .getByRole('radio', { name: 'Sheet' })
    .check();
  const stock1 = page
    .getByRole('region', { name: 'Stock', exact: true })
    .getByRole('group', { name: 'Stock 1' });
  // Linear has a "Stock 1" Length too: type only once the Sheet fields have replaced it.
  await expect(stock1.getByLabel('Width')).toBeVisible();
  await stock1.getByLabel('Length').fill('2400 mm');
  await stock1.getByLabel('Width').fill('1200 mm');

  const cutList = page.getByRole('region', { name: 'Cut List' });
  const parts = [
    ['slat', '1200 mm', '60 mm', '4'],
    ['rail', '1200 mm', '100 mm', '1'],
  ] as const;
  for (const [index, [name, length, width, quantity]] of parts.entries()) {
    if (index > 0) {
      await cutList.getByRole('button', { name: 'Add Part' }).click();
    }
    const part = cutList.getByRole('group', { name: `Part ${index + 1}` });
    await part.getByLabel('Name (optional)').fill(name);
    await part.getByLabel('Length').fill(length);
    await part.getByLabel('Width').fill(width);
    await part.getByLabel('Quantity').fill(quantity);
  }

  const generate = page.getByRole('button', { name: 'Generate Cutting Plan' });
  await expect(generate).toBeEnabled();
  await generate.click();
}
