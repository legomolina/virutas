import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  fillStackedSheetJob,
  generateCuttingPlan,
  generateSheetCuttingPlan,
  generateStripsCuttingPlan,
} from './cutting-plan';
import { jobLinkTo, SHARED_SHEET_JOB } from './job-link';

test.use({ locale: 'en-US' });

test('the Cut Optimizer is bookmarkable at its own address', async ({ page }) => {
  await page.goto('/cut-optimizer');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cut Optimizer');
  await expect(
    page.getByText('Plan how to cut your Parts out of your Stock with the least Waste.'),
  ).toBeVisible();
  await expect(page).toHaveTitle('Cut Optimizer – Virutas');
});

test('the home page lists the Cut Optimizer and opens it', async ({ page }) => {
  await page.goto('/');

  await page
    .getByRole('main')
    .getByRole('link', { name: /Cut Optimizer/ })
    .click();

  await expect(page).toHaveURL('/cut-optimizer');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cut Optimizer');
});

test.describe('on a wide screen', () => {
  // The Tools go inline from 90rem (site-header.css).
  test.use({ viewport: { width: 1440, height: 800 } });

  test('the navigation lists the Cut Optimizer', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');

    await page
      .getByRole('navigation', { name: 'Tools' })
      .getByRole('link', { name: 'Cut Optimizer' })
      .click();

    await expect(page).toHaveURL('/cut-optimizer');
  });
});

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('the Menu lists the Cut Optimizer', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await page.getByRole('button', { name: 'Menu' }).click();

    await page
      .getByRole('navigation', { name: 'Tools' })
      .getByRole('link', { name: 'Cut Optimizer' })
      .click();

    await expect(page).toHaveURL('/cut-optimizer');
  });
});

test.describe('the settings', () => {
  test('have a Cut Optimizer section whose defaults follow the Unit System', async ({ page }) => {
    await page.goto('/settings');
    const section = page.getByRole('region', { name: 'Cut Optimizer' });
    const linear = section.getByRole('region', { name: 'Linear' });
    const sheet = section.getByRole('region', { name: 'Sheet' });

    await expect(linear.getByLabel('Kerf')).toHaveAccessibleDescription(/1\/8"/);
    await expect(sheet.getByLabel('Minimum Offcut Width')).toHaveAccessibleDescription(/12"/);

    await page.getByRole('radio', { name: 'Metric' }).check();

    await expect(linear.getByLabel('Kerf')).toHaveAccessibleDescription(/3 mm/);
    await expect(linear.getByLabel('Minimum Offcut Length')).toHaveAccessibleDescription(/300 mm/);
    await expect(sheet.getByLabel('Minimum Offcut Width')).toHaveAccessibleDescription(/300 mm/);
  });

  test('show a message on a field with a value that is not a length', async ({ page }) => {
    await page.goto('/settings');
    const trim = page
      .getByRole('region', { name: 'Cut Optimizer' })
      .getByRole('region', { name: 'Linear' })
      .getByLabel('Trim');

    await trim.fill('abc');

    await expect(page.getByRole('alert')).toContainText("That isn't a length");
    await expect(trim).toHaveAttribute('aria-invalid', 'true');

    await trim.fill('1/4');

    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('the Cut List', () => {
  test('takes Parts from the keyboard and shows a message on a field that cannot be used', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    const cutList = page.getByRole('region', { name: 'Cut List' });
    const part1 = cutList.getByRole('group', { name: 'Part 1' });

    await part1.getByLabel('Name (optional)').fill('leg');
    await part1.getByLabel('Length').fill('720 mm');
    await part1.getByLabel('Quantity').fill('1.5');

    await expect(part1.getByRole('alert')).toHaveText(
      'The quantity must be a whole number greater than zero.',
    );
    await expect(part1.getByLabel('Quantity')).toHaveAttribute('aria-invalid', 'true');

    await cutList.getByRole('button', { name: 'Add Part' }).press('Enter');

    const part2 = cutList.getByRole('group', { name: 'Part 2' });
    await expect(part2.getByLabel('Name (optional)')).toBeFocused();

    await part2.getByRole('button', { name: 'Remove Part 2' }).press('Enter');

    await expect(part1.getByLabel('Name (optional)')).toBeFocused();
    await expect(cutList.getByRole('group')).toHaveCount(1);
  });
});

test.describe('the Cutting Plan', () => {
  test('is built in a Web Worker and takes focus once it is shown', async ({ page }) => {
    const workers: string[] = [];
    page.on('worker', (worker) => workers.push(worker.url()));
    await page.goto('/cut-optimizer');
    await page
      .getByRole('region', { name: 'Stock' })
      .getByRole('group', { name: 'Stock 1' })
      .getByLabel('Length')
      .fill('2400 mm');
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    await part1.getByLabel('Name (optional)').fill('leg');
    await part1.getByLabel('Length').fill('720 mm');
    await part1.getByLabel('Quantity').fill('6');

    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();

    const summary = page.getByRole('group', { name: 'Cutting Plan' });
    await expect(summary).toBeFocused();
    await expect(summary).toContainText('2 in total');
    expect(workers).toEqual([expect.stringMatching(/cut-optimizer.*worker|worker-/u)]);
  });

  test('"Show every Stock" expands and collapses the layouts from the keyboard', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    await page.getByRole('region', { name: 'Stock' }).getByLabel('Length').fill('2400 mm');
    const cutList = page.getByRole('region', { name: 'Cut List' });
    const legs = cutList.getByRole('group', { name: 'Part 1' });
    await legs.getByLabel('Name (optional)').fill('leg');
    await legs.getByLabel('Length').fill('800 mm');
    await legs.getByLabel('Quantity').fill('6');
    await cutList.getByRole('button', { name: 'Add Part' }).click();
    const rails = cutList.getByRole('group', { name: 'Part 2' });
    await rails.getByLabel('Name (optional)').fill('rail');
    await rails.getByLabel('Length').fill('700 mm');
    await rails.getByLabel('Quantity').fill('3');
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();

    const layouts = page.getByRole('region', { name: 'Layouts' });
    const headings = layouts.getByRole('heading', { level: 4 });
    const toggle = layouts.getByRole('checkbox', { name: 'Show every Stock' });
    await expect(headings).toHaveCount(1);

    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('region', { name: 'Cutting Plan' }).getByRole('button', { name: 'Share' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Print Cutting Plan' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');

    await expect(toggle).toBeChecked();
    await expect(headings).toHaveCount(3);
    await expect(headings).toHaveText([
      'Stock 1 of 3 · ≈ 94 1/2"',
      'Stock 2 of 3 · ≈ 94 1/2"',
      'Stock 3 of 3 · ≈ 94 1/2"',
    ]);

    await page.keyboard.press('Space');

    await expect(toggle).not.toBeChecked();
    await expect(headings).toHaveCount(1);
  });

  test('draws each Part and Offcut as wide as its share of the Stock', async ({ page }) => {
    await page.goto('/cut-optimizer');
    await generateCuttingPlan(page);
    const bars = page.locator('article wt-stock-bar');
    await expect(bars.first()).toBeVisible();

    // Kerf, Trim and Waste have a minimum width; every other segment shares what is left by its
    // length (its flex-grow). How far, in pixels, each one is from its exact share:
    const offsets = await bars.evaluateAll((elements) =>
      elements.flatMap((bar) => {
        const segments = [
          ...bar.querySelectorAll<HTMLElement>('[data-kind="part"], [data-kind="offcut"]'),
        ].map((segment) => ({
          length: Number(segment.style.flexGrow),
          width: segment.getBoundingClientRect().width,
        }));
        const pixelsPerUnit =
          segments.reduce((sum, { width }) => sum + width, 0) /
          segments.reduce((sum, { length }) => sum + length, 0);
        return segments.map(({ length, width }) => Math.abs(width - length * pixelsPerUnit));
      }),
    );

    expect(offsets.length).toBeGreaterThan(4);
    expect(Math.max(...offsets)).toBeLessThan(1);
  });

  test('keeps Kerf, Trim and Waste visible however short they are', async ({ page }) => {
    await page.goto('/cut-optimizer');
    await generateCuttingPlan(page);
    await expect(page.locator('article wt-stock-bar').first()).toBeVisible();

    const narrowest = (kind: string): Promise<number> =>
      page
        .locator(`article wt-stock-bar [data-kind="${kind}"]`)
        .evaluateAll((segments) =>
          Math.min(...segments.map((segment) => segment.getBoundingClientRect().width)),
        );

    // A 3 mm Kerf, 5 mm Trim and a few mm of Waste are well under a pixel per mm of their Stock.
    expect(await narrowest('kerf')).toBeGreaterThanOrEqual(2);
    expect(await narrowest('trim')).toBeGreaterThanOrEqual(5);
    expect(await narrowest('waste')).toBeGreaterThanOrEqual(4);
  });
});

test.describe('printing', () => {
  test.use({ colorScheme: 'dark' });

  test('prints only the Cutting Plan, in ink on white paper, even when it is out of date', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    // One Stock: a rail fits, the second rail runs out of Stock and the top is too long.
    const stock1 = page
      .getByRole('region', { name: 'Stock' })
      .getByRole('group', { name: 'Stock 1' });
    await stock1.getByLabel('Length').fill('1800 mm');
    await stock1.getByLabel('Quantity').fill('1');
    const cutList = page.getByRole('region', { name: 'Cut List' });
    const rails = cutList.getByRole('group', { name: 'Part 1' });
    await rails.getByLabel('Name (optional)').fill('rail');
    await rails.getByLabel('Length').fill('1000 mm');
    await rails.getByLabel('Quantity').fill('2');
    await cutList.getByRole('button', { name: 'Add Part' }).click();
    const top = cutList.getByRole('group', { name: 'Part 2' });
    await top.getByLabel('Name (optional)').fill('top');
    await top.getByLabel('Length').fill('2000 mm');
    await top.getByLabel('Quantity').fill('1');
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
    const plan = page.getByRole('region', { name: 'Cutting Plan' });
    await expect(plan).toBeVisible();
    await stock1.getByLabel('Quantity').fill('2');
    const masthead = page.getByText('Virutas · Cut Optimizer', { exact: true });
    await expect(masthead).toBeHidden();
    // Everything that stays on screen, each one shown before printing so its check below means something.
    const screenOnly = [
      page.getByRole('banner'),
      page.getByRole('contentinfo'),
      page.getByRole('heading', { level: 1 }),
      page.getByText('Plan how to cut your Parts out of your Stock with the least Waste.'),
      page.getByRole('region', { name: 'Stock', exact: true }),
      page.getByRole('region', { name: 'Cut List' }),
      page.getByRole('region', { name: 'Job settings' }),
      page.getByRole('button', { name: 'Generate Cutting Plan' }),
      page.getByRole('button', { name: 'Print Cutting Plan' }),
      page.getByRole('checkbox', { name: 'Show every Stock' }),
    ];
    for (const shown of screenOnly) {
      await expect(shown).toBeVisible();
    }

    await page.emulateMedia({ media: 'print' });

    await expect(masthead).toBeVisible();
    await expect(plan).toBeVisible();
    await expect(plan.getByText('Out of date.')).toBeVisible();
    await expect(plan.getByRole('region', { name: 'Unplaced Parts (2)' })).toBeVisible();
    await expect(
      plan.getByRole('region', { name: 'Layouts' }).locator('wt-stock-bar'),
    ).toBeVisible();
    for (const hidden of screenOnly) {
      await expect(hidden).toBeHidden();
    }
    // Trim and Waste hatches are drawn as content, filling their swatch or segment, so they print
    // even where a browser drops background images. Each as [hatch width, height, box width, height]:
    const hatches = await plan
      .locator('wt-hatch')
      .evaluateAll((elements) =>
        elements.map((hatch) => [
          hatch.getBoundingClientRect().width,
          hatch.getBoundingClientRect().height,
          hatch.parentElement?.clientWidth ?? 0,
          hatch.parentElement?.clientHeight ?? 0,
        ]),
      );
    expect(hatches.length).toBeGreaterThanOrEqual(2);
    for (const [width, height, boxWidth, boxHeight] of hatches) {
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect([width, height]).toEqual([boxWidth, boxHeight]);
    }
    // The light theme's ink, never the dark theme's light text, which white paper would hide.
    await expect(plan.getByRole('heading', { level: 2 })).toHaveCSS('color', 'rgb(42, 32, 23)');

    await page.emulateMedia({ media: 'screen' });

    await expect(masthead).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(plan.getByRole('heading', { level: 2 })).toHaveCSS('color', 'rgb(243, 235, 224)');
  });
});

/**
 * The whole flow in each language. en-GB and es-ES both default to the Metric Unit System (unlike
 * en-US, used elsewhere in this file), so the
 * worked example reads the same in both: 2400 mm Stock as needed, 3 mm Kerf, no Trim and a
 * 300 mm minimum Offcut length (the defaults).
 * - Six 600 mm legs: four take 2400 mm plus 3 Kerfs, too long, so each Stock holds three and
 *   keeps 2400 - 3 × 600 - 3 × 3 = 591 mm, an Offcut. Two Stock, 6 Kerfs: 18 mm of Waste.
 * - A 2500 mm top is longer than the 2400 mm usable length of every Stock: Unplaced.
 */
const FLOW_LANGUAGES = [
  {
    locale: 'en-GB',
    tool: 'Cut Optimizer',
    stock: 'Stock',
    stockEntry: 'Stock 1',
    cutList: 'Cut List',
    part: (n: number) => `Part ${n}`,
    name: 'Name (optional)',
    length: 'Length',
    quantity: 'Quantity',
    addPart: 'Add Part',
    generate: 'Generate Cutting Plan',
    plan: 'Cutting Plan',
    summary: [
      'Stock used',
      '2 in total',
      '2 × 2400 mm',
      'Waste',
      '18 mm',
      'Leftover Waste, Trim and Kerf added up.',
      'Offcuts to keep',
      '591 mm, 591 mm',
    ],
    unplaced: 'Unplaced Parts (1)',
    unplacedPart:
      '1× top, 2500 mm. Longer than the usable length of every Stock (2400 mm at most). Add longer Stock.',
    layouts: 'Layouts',
    group: '2× Stock 2400 mm',
    showEveryStock: 'Show every Stock',
    everyStock: ['Stock 1 of 2 · 2400 mm', 'Stock 2 of 2 · 2400 mm'],
    outOfDate: 'Out of date',
  },
  {
    locale: 'es-ES',
    tool: 'Optimizador de cortes',
    stock: 'Material',
    stockEntry: 'Material 1',
    cutList: 'Lista de piezas',
    part: (n: number) => `Pieza ${n}`,
    name: 'Nombre (opcional)',
    length: 'Longitud',
    quantity: 'Cantidad',
    addPart: 'Añadir pieza',
    generate: 'Generar plan de corte',
    plan: 'Plan de corte',
    summary: [
      'Material usado',
      '2 en total',
      '2 × 2400 mm',
      'Desperdicio',
      '18 mm',
      'Suma de sobrantes desperdiciados, saneado y grosor de corte.',
      'Retales para guardar',
      '591 mm, 591 mm',
    ],
    unplaced: 'Piezas sin colocar (1)',
    unplacedPart:
      '1× top, 2500 mm. Más larga que la longitud útil de todo el material (2400 mm como máximo). Añade material más largo.',
    layouts: 'Distribución por material',
    group: '2× material de 2400 mm',
    showEveryStock: 'Mostrar cada material por separado',
    everyStock: ['Material 1 de 2 · 2400 mm', 'Material 2 de 2 · 2400 mm'],
    outOfDate: 'Desactualizado',
  },
] as const;

for (const copy of FLOW_LANGUAGES) {
  test.describe(`the whole flow in a ${copy.locale} browser`, () => {
    test.use({ locale: copy.locale });

    test('builds a Cutting Plan from the home page and marks it out of date after an edit', async ({
      page,
    }) => {
      await page.goto('/');
      await page
        .getByRole('main')
        .getByRole('link', { name: new RegExp(copy.tool, 'u') })
        .click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.tool);

      await page
        .getByRole('region', { name: copy.stock, exact: true })
        .getByRole('group', { name: copy.stockEntry })
        .getByLabel(copy.length)
        .fill('2400 mm');
      const cutList = page.getByRole('region', { name: copy.cutList });
      const legs = cutList.getByRole('group', { name: copy.part(1) });
      await legs.getByLabel(copy.name).fill('leg');
      await legs.getByLabel(copy.length).fill('600 mm');
      await legs.getByLabel(copy.quantity).fill('6');
      await cutList.getByRole('button', { name: copy.addPart }).click();
      const top = cutList.getByRole('group', { name: copy.part(2) });
      await top.getByLabel(copy.name).fill('top');
      await top.getByLabel(copy.length).fill('2500 mm');
      await top.getByLabel(copy.quantity).fill('1');
      await page.getByRole('button', { name: copy.generate }).click();

      const summary = page.getByRole('group', { name: copy.plan });
      await expect(summary).toBeFocused();
      await expect(summary.locator('dt, dd')).toHaveText([...copy.summary]);
      const plan = page.getByRole('region', { name: copy.plan });
      await expect(
        plan.getByRole('region', { name: copy.unplaced }).getByRole('listitem'),
      ).toHaveText(copy.unplacedPart, { useInnerText: true });

      const layouts = plan.getByRole('region', { name: copy.layouts });
      const headings = layouts.getByRole('heading', { level: 4 });
      await expect(headings).toHaveText([copy.group]);
      await layouts.getByRole('checkbox', { name: copy.showEveryStock }).check();
      await expect(headings).toHaveText([...copy.everyStock]);

      await expect(plan.getByText(copy.outOfDate, { exact: true })).toHaveCount(0);
      await legs.getByLabel(copy.quantity).fill('5');

      await expect(plan.getByText(copy.outOfDate, { exact: true })).toBeVisible();
      await expect(headings).toHaveText([...copy.everyStock]);
    });
  });
}

test.describe('the Cutting Type', () => {
  test('switches from the keyboard, asking first when the job has entries, and is remembered', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    const cuttingType = page.getByRole('radiogroup', { name: 'Cutting Type' });
    const linear = cuttingType.getByRole('radio', { name: 'Linear' });
    const sheet = cuttingType.getByRole('radio', { name: 'Sheet' });
    const stock1 = page
      .getByRole('region', { name: 'Stock' })
      .getByRole('group', { name: 'Stock 1' });
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    const confirmation = page.getByRole('alertdialog', { name: 'Switch to Sheet?' });
    await expect(cuttingType).toHaveAccessibleDescription(/Changing it starts a new Job\./);
    await expect(linear).toBeChecked();
    await stock1.getByLabel('Length').fill('96');

    await linear.focus();
    await page.keyboard.press('ArrowRight');

    await expect(confirmation).toBeVisible();
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(linear).toBeChecked();
    await page.keyboard.press('Escape');

    await expect(confirmation).toHaveCount(0);
    // Focus moves to the Cutting Type kept once the confirmation has settled; the dialog
    // hides on Escape a moment before that.
    await expect(linear).toBeFocused();
    await expect(page.locator('wt-confirm-dialog')).toHaveCount(0);
    await expect(linear).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('96');

    await sheet.focus();
    await page.keyboard.press('Space');
    await expect(confirmation).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(confirmation.getByRole('button', { name: 'Switch to Sheet' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(confirmation).toHaveCount(0);
    await expect(sheet).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('');
    await expect(stock1.getByLabel('Width')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate Cutting Plan' })).toBeDisabled();

    // Space toggles the checkbox, the browser's own behaviour (see wt-checkbox).
    const followsGrain = part1.getByRole('checkbox', { name: 'Follows Grain' });
    await expect(followsGrain).toHaveAccessibleDescription(
      'Keep its Length along the grain of the Stock. Leave it off to let the Part turn for a better fit.',
    );
    await followsGrain.focus();
    await page.keyboard.press('Space');
    await expect(followsGrain).toBeChecked();

    await page.reload();

    // The Job comes back, and a Part that only Follows Grain is still blank.
    await expect(sheet).toBeChecked();
    await expect(followsGrain).toBeChecked();

    // An empty job switches straight away.
    await sheet.focus();
    await page.keyboard.press('ArrowLeft');

    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(linear).toBeChecked();
    await expect(stock1.getByLabel('Width')).toHaveCount(0);
  });

  test('on a narrow screen, stacks the fields of a Sheet Part', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/cut-optimizer');
    await page.getByRole('radio', { name: 'Sheet' }).check();
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });

    // boundingBox() does not wait, so wait for the Sheet fields to be shown first.
    await expect(part1.getByLabel('Width')).toBeVisible();
    const length = await part1.getByLabel('Length').boundingBox();
    const width = await part1.getByLabel('Width').boundingBox();

    expect(length).not.toBeNull();
    expect(width?.y).toBeGreaterThan(length!.y + length!.height);
  });
});

test.describe('a Sheet Cutting Plan', () => {
  // Metric, so the measurements read in millimetres and the areas in square metres.
  test.use({ locale: 'en-GB' });

  test('is built in a Web Worker, takes focus and reads without its diagram', async ({ page }) => {
    const workers: string[] = [];
    page.on('worker', (worker) => workers.push(worker.url()));
    await page.goto('/cut-optimizer');

    await generateSheetCuttingPlan(page);

    // The 1220 × 820 mm sheet less a 10 mm Trim, three 4 mm Kerfs and a 400 × 2 mm strip:
    // 48 784 mm² of Waste, 4.9 % of the 1 000 400 mm² sheet.
    const summary = page.getByRole('group', { name: 'Cutting Plan' });
    await expect(summary).toBeFocused();
    await expect(summary.locator('dt, dd')).toHaveText([
      'Stock used',
      '1 in total',
      '1 × 1220 mm × 820 mm',
      'Waste',
      '≈ 0.05 m²',
      '4.9 % of the Stock used',
      'Leftover Waste, Trim and Kerf added up.',
      'Offcuts to keep',
      '1',
      '796 mm × 296 mm',
    ]);
    expect(workers).toEqual([expect.stringMatching(/cut-optimizer.*worker|worker-/u)]);

    const layout = page.getByRole('region', { name: 'Layouts' }).getByRole('article');
    await expect(layout.getByRole('heading', { level: 4 })).toHaveText('1× Stock 1220 mm × 820 mm');
    await expect(layout.getByRole('region', { name: 'Parts' }).getByRole('listitem')).toHaveText([
      'A side 500 mm × 1200 mm, turned',
      'B shelf 400 mm × 290 mm',
    ]);
    await expect(layout.locator('dt, dd')).toHaveText([
      'Cuts',
      '3',
      'Trim',
      '10 mm at each edge',
      'Offcuts, keep them',
      '796 mm × 296 mm',
      'Waste',
      '≈ 0.05 m²',
    ]);
    // The diagram is a picture of that text, so assistive technology skips it.
    await expect(layout.locator('wt-sheet-diagram')).toHaveAttribute('aria-hidden', 'true');
  });

  /** The drawn sheet and its turned side (500 × 1200, lying along the Length), once generated. */
  async function drawnSheet(page: Page): Promise<{
    sheet: { width: number; height: number };
    side: { width: number; height: number };
  }> {
    await page.goto('/cut-optimizer');
    await generateSheetCuttingPlan(page);
    const sheet = page.locator('article wt-sheet-diagram .sheet');
    await expect(sheet).toBeVisible();
    const box = (element: Element): { width: number; height: number } => {
      const { width, height } = element.getBoundingClientRect();
      return { width, height };
    };
    return {
      sheet: await sheet.evaluate(box),
      side: await page.locator('article wt-sheet-diagram [data-kind="part"]').first().evaluate(box),
    };
  }

  test.describe('on a wide screen', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('draws the sheet to scale with its Length across the page', async ({ page }) => {
      const { sheet, side } = await drawnSheet(page);

      // 1220 × 820 mm, at least 37.5rem (600 px) wide.
      expect(sheet.width).toBeGreaterThanOrEqual(600);
      expect(sheet.width / sheet.height).toBeCloseTo(1220 / 820, 1);
      expect(side.width).toBeGreaterThan(side.height);
    });
  });

  test.describe('on a narrow screen', () => {
    test.use({ viewport: { width: 375, height: 667 } });

    test('draws the sheet to scale with its Length down the page', async ({ page }) => {
      const { sheet, side } = await drawnSheet(page);

      expect(sheet.width).toBeLessThan(600);
      expect(sheet.height / sheet.width).toBeCloseTo(1220 / 820, 1);
      expect(side.height).toBeGreaterThan(side.width);
      // Nothing pushes the page sideways (WCAG 1.4.10).
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        375,
      );
    });
  });

  /**
   * Each Part drawn: its letter (read even when hidden), its box, and the label elements shown on
   * it with their text and boxes.
   */
  async function drawnParts(page: Page): Promise<
    {
      key: string;
      piece: DOMRectReadOnly;
      shown: { part: string; text: string; box: DOMRectReadOnly }[];
    }[]
  > {
    await page.goto('/cut-optimizer');
    await generateStripsCuttingPlan(page);
    const parts = page.locator('article wt-sheet-diagram [data-kind="part"]');
    await expect(parts).toHaveCount(5);
    return parts.evaluateAll((elements) =>
      elements.map((piece) => ({
        key: piece.querySelector('.key')?.textContent.trim() ?? '',
        piece: piece.getBoundingClientRect().toJSON() as DOMRectReadOnly,
        shown: [...piece.querySelectorAll<HTMLElement>('.key, .name, .size')]
          .filter((element) => getComputedStyle(element).display !== 'none')
          .map((element) => ({
            part: element.className,
            text: element.textContent.trim(),
            box: element.getBoundingClientRect().toJSON() as DOMRectReadOnly,
          })),
      })),
    );
  }

  /** Whether `inner` lies within `outer`, give or take half a pixel of rounding. */
  function inside(inner: DOMRectReadOnly, outer: DOMRectReadOnly): boolean {
    const rounding = 0.5;
    return (
      inner.left >= outer.left - rounding &&
      inner.top >= outer.top - rounding &&
      inner.right <= outer.right + rounding &&
      inner.bottom <= outer.bottom + rounding
    );
  }

  function runsDown(box: DOMRectReadOnly): boolean {
    return box.height > box.width;
  }

  // On a wide screen the sheet's Length runs across, so the strips (turned to run along its
  // Width) stand; on a narrow one the Length runs down, so they lie.
  for (const [screen, viewport, standing] of [
    ['wide', { width: 1280, height: 800 }, true],
    ['narrow', { width: 375, height: 667 }, false],
  ] as const) {
    test.describe(`on a ${screen} screen`, () => {
      test.use({ viewport });

      test('labels long, thin Parts along the longer side as drawn, never spilling out', async ({
        page,
      }) => {
        const drawn = await drawnParts(page);

        for (const { piece, shown } of drawn) {
          expect(runsDown(piece)).toBe(standing);
          // Every strip still shows its letter, and nothing drawn on it reaches past its edges.
          expect(shown.map(({ part }) => part)).toContain('key');
          for (const { box } of shown) {
            expect(box.width).toBeGreaterThan(0);
            expect(box.height).toBeGreaterThan(0);
            expect(inside(box, piece)).toBe(true);
          }
        }
        // The 60 mm slats are too narrow for more than the letter: A, bare.
        const slats = drawn.filter(({ key }) => key === 'A');
        expect(slats).toHaveLength(4);
        for (const { shown } of slats) {
          expect(shown.map(({ part, text }) => [part, text])).toEqual([['key', 'A']]);
        }
        // The 100 mm rail has room for its name, written along it, and on a wide screen, where it is
        // drawn longer, for its measurements too.
        const rail = drawn.filter(({ key }) => key === 'B');
        expect(rail).toHaveLength(1);
        const label = rail[0]?.shown ?? [];
        expect(label.map(({ part, text }) => [part, text])).toEqual([
          ['key', 'B'],
          ['name', 'rail'],
          ...(standing ? [['size', '1200 mm × 100 mm']] : []),
        ]);
        for (const { part, box } of label.filter(({ part }) => part !== 'key')) {
          expect(runsDown(box), part).toBe(standing);
        }
      });
    });
  }

  test('is marked out of date after an edit', async ({ page }) => {
    await page.goto('/cut-optimizer');
    await generateSheetCuttingPlan(page);
    const plan = page.getByRole('region', { name: 'Cutting Plan' });
    await expect(plan).toBeVisible();
    await expect(plan.getByText('Out of date', { exact: true })).toHaveCount(0);

    await page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' })
      .getByRole('checkbox', { name: 'Follows Grain' })
      .check();

    await expect(plan.getByText('Out of date', { exact: true })).toBeVisible();
  });

  test.describe('printed', () => {
    test.use({ colorScheme: 'dark' });

    test('shows the diagram in ink on white paper', async ({ page }) => {
      await page.goto('/cut-optimizer');
      await generateSheetCuttingPlan(page);
      const plan = page.getByRole('region', { name: 'Cutting Plan' });
      await expect(plan).toBeVisible();

      await page.emulateMedia({ media: 'print' });

      await expect(plan.locator('wt-sheet-diagram')).toBeVisible();
      await expect(plan.locator('wt-sheet-diagram-legend')).toBeVisible();
      await expect(page.getByRole('region', { name: 'Cut List' })).toBeHidden();
      await expect(plan.getByRole('heading', { level: 2 })).toHaveCSS('color', 'rgb(42, 32, 23)');
    });
  });
});

test.describe('the Strategy', () => {
  // Metric, so the Stock lengths read in millimetres.
  test.use({ locale: 'en-GB' });

  test('Largest Offcut builds a Linear Cutting Plan that keeps the longest Offcuts, and names it', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    const stock = page.getByRole('region', { name: 'Stock', exact: true });
    await stock.getByRole('group', { name: 'Stock 1' }).getByLabel('Length').fill('2400 mm');
    await stock.getByRole('button', { name: 'Add Stock' }).click();
    await stock.getByRole('group', { name: 'Stock 2' }).getByLabel('Length').fill('3000 mm');
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    await part1.getByLabel('Length').fill('2000 mm');
    await part1.getByLabel('Quantity').fill('2');
    const strategy = page.getByRole('region', { name: 'Job settings' }).getByLabel('Strategy');

    await strategy.selectOption({ label: 'Largest Offcut' });

    await expect(strategy).toHaveAccessibleDescription(
      'Uses as few Stock as possible, then keeps the single longest Offcut, even if that takes longer Stock.',
    );
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
    // Two 2000 mm Parts need two Stock: two 3000s keep longer Offcuts than two 2400s.
    const summary = page.getByRole('group', { name: 'Cutting Plan' });
    await expect(summary).toBeFocused();
    await expect(summary).toContainText('2 × 3000 mm');
    await expect(summary).toContainText('997 mm, 997 mm');
    await expect(summary).toContainText('Strategy: Largest Offcut');
  });

  test('Simplest Cutting builds a Sheet Cutting Plan in Strips, and names it', async ({ page }) => {
    await page.goto('/cut-optimizer');
    await fillStackedSheetJob(page);
    const strategy = page.getByRole('region', { name: 'Job settings' }).getByLabel('Strategy');

    await strategy.selectOption({ label: 'Simplest Cutting' });

    await expect(strategy).toHaveAccessibleDescription(
      'Cuts each Stock into Strips, each Strip across into pieces, and each piece at most once more to free its Part, using as few Stock and then as few Cuts as it can. It may use more Stock than Fewest Stock.',
    );
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
    // The four Parts tile one sheet only with both doors in one piece, so Simplest Cutting takes two.
    const summary = page.getByRole('group', { name: 'Cutting Plan' });
    await expect(summary).toBeFocused();
    await expect(summary).toContainText('2 × 1000 mm × 1000 mm');
    await expect(summary).toContainText('Strategy: Simplest Cutting');
  });

  test('Largest Offcut builds a Sheet Cutting Plan that keeps the largest Offcut, and names it on paper too', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    await page
      .getByRole('radiogroup', { name: 'Cutting Type' })
      .getByRole('radio', { name: 'Sheet' })
      .check();
    const stock = page.getByRole('region', { name: 'Stock', exact: true });
    const stock1 = stock.getByRole('group', { name: 'Stock 1' });
    // Linear has a "Stock 1" Length too: type only once the Sheet fields have replaced it.
    await expect(stock1.getByLabel('Width')).toBeVisible();
    await stock1.getByLabel('Length').fill('1000 mm');
    await stock1.getByLabel('Width').fill('1000 mm');
    await stock.getByRole('button', { name: 'Add Stock' }).click();
    const stock2 = stock.getByRole('group', { name: 'Stock 2' });
    await stock2.getByLabel('Length').fill('2000 mm');
    await stock2.getByLabel('Width').fill('1000 mm');
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    await part1.getByLabel('Length').fill('900 mm');
    await part1.getByLabel('Width').fill('900 mm');
    await part1.getByLabel('Quantity').fill('1');
    const jobSettings = page.getByRole('region', { name: 'Job settings' });
    await jobSettings.getByLabel('Kerf').fill('4 mm');
    await jobSettings.getByLabel('Trim at each edge').fill('0 mm');
    await jobSettings.getByLabel('Minimum Offcut Length').fill('300 mm');
    await jobSettings.getByLabel('Minimum Offcut Width').fill('200 mm');
    const strategy = jobSettings.getByLabel('Strategy');

    await strategy.selectOption({ label: 'Largest Offcut' });

    await expect(strategy).toHaveAccessibleDescription(
      'Uses as few Stock as possible, then keeps the single largest Offcut, even if that takes larger Stock.',
    );
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
    // Fewest Stock would take the 1000 × 1000 sheet; the 2000 × 1000 one keeps 1096 mm of its Length.
    const summary = page.getByRole('group', { name: 'Cutting Plan' });
    await expect(summary).toBeFocused();
    await expect(summary).toContainText('1 × 2000 mm × 1000 mm');
    await expect(summary).toContainText('1096 mm × 1000 mm');
    await expect(summary).toContainText('Strategy: Largest Offcut');

    await page.emulateMedia({ media: 'print' });

    await expect(summary.getByText('Strategy: Largest Offcut')).toBeVisible();
  });
});

test.describe('from the keyboard alone', () => {
  // Metric, so the Stock lengths read in millimetres.
  test.use({ locale: 'en-GB' });

  test('a keyboard-only run adds a Stock and a Part and generates the Cutting Plan', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    const stock = page.getByRole('region', { name: 'Stock', exact: true });
    const stock1 = stock.getByRole('group', { name: 'Stock 1' });
    const stock2 = stock.getByRole('group', { name: 'Stock 2' });
    const cutList = page.getByRole('region', { name: 'Cut List' });
    const part1 = cutList.getByRole('group', { name: 'Part 1' });
    const part2 = cutList.getByRole('group', { name: 'Part 2' });
    const jobSettings = page.getByRole('region', { name: 'Job settings' });
    const generate = page.getByRole('button', { name: 'Generate Cutting Plan' });
    /** Presses Tab and checks it lands on `next`, so every stop of the Tab order is pinned. */
    const tabTo = async (next: Locator): Promise<void> => {
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
    };
    // The keyboard starts at the first field of the page.
    await stock1.getByLabel('Length').focus();
    await page.keyboard.type('2400 mm');
    await tabTo(stock1.getByLabel('Quantity'));
    await tabTo(stock1.getByRole('button', { name: 'Remove Stock 1' }));
    await tabTo(stock.getByRole('button', { name: 'Add Stock' }));
    await page.keyboard.press('Enter');
    await expect(stock2.getByLabel('Length')).toBeFocused();
    await page.keyboard.type('1000 mm');
    await tabTo(stock2.getByLabel('Quantity'));
    await page.keyboard.type('1');
    await tabTo(stock2.getByRole('button', { name: 'Remove Stock 2' }));
    await tabTo(stock.getByRole('button', { name: 'Add Stock' }));
    // Export is disabled while the Cut List is empty, so only Import is a stop before Part 1.
    await tabTo(cutList.getByRole('button', { name: 'Import' }));
    await tabTo(part1.getByLabel('Name (optional)'));
    await page.keyboard.type('leg');
    await tabTo(part1.getByLabel('Length'));
    await page.keyboard.type('600 mm');
    await tabTo(part1.getByLabel('Quantity'));
    await page.keyboard.type('3');
    await tabTo(part1.getByRole('button', { name: 'Remove Part 1' }));
    await tabTo(cutList.getByRole('button', { name: 'Add Part' }));
    await page.keyboard.press('Enter');
    await expect(part2.getByLabel('Name (optional)')).toBeFocused();
    await page.keyboard.type('rail');
    await tabTo(part2.getByLabel('Length'));
    await page.keyboard.type('900 mm');
    await tabTo(part2.getByLabel('Quantity'));
    await page.keyboard.type('1');
    // A disabled button is left out of the Tab order: the input is complete only now.
    await expect(generate).toBeEnabled();
    await tabTo(part2.getByRole('button', { name: 'Remove Part 2' }));
    await tabTo(cutList.getByRole('button', { name: 'Add Part' }));
    await tabTo(jobSettings.getByRole('link', { name: 'Change your defaults in Settings' }));
    await tabTo(jobSettings.getByLabel('Kerf'));
    await tabTo(jobSettings.getByLabel('Trim at each end'));
    await tabTo(jobSettings.getByLabel('Minimum Offcut Length'));
    await tabTo(jobSettings.getByLabel('Strategy'));
    await tabTo(generate);

    await page.keyboard.press('Enter');

    // Three 600 mm legs and a 900 mm rail need two Stock; 2400 mm and the added 1000 mm Stock
    // are less total Stock length than two of 2400 mm.
    const summary = page.getByRole('group', { name: 'Cutting Plan' });
    await expect(summary).toBeFocused();
    await expect(summary).toContainText('2 in total');
    await expect(summary).toContainText('1 × 1000 mm');
    await expect(summary).toContainText('1 × 2400 mm');
  });
});

test('the job and its Cutting Plan are still there after visiting the home page and coming back', async ({
  page,
}) => {
  await page.goto('/cut-optimizer');
  const stock1 = page
    .getByRole('region', { name: 'Stock' })
    .getByRole('group', { name: 'Stock 1' });
  const part1 = page
    .getByRole('region', { name: 'Cut List' })
    .getByRole('group', { name: 'Part 1' });
  const cuttingPlan = page.getByRole('region', { name: 'Cutting Plan' });
  await stock1.getByLabel('Length').fill('2400 mm');
  await part1.getByLabel('Name (optional)').fill('leg');
  await part1.getByLabel('Length').fill('720 mm');
  await part1.getByLabel('Quantity').fill('3');
  await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
  await expect(cuttingPlan).toBeVisible();

  await page
    .getByRole('banner')
    .getByRole('link', { name: /Virutas/ })
    .first()
    .click();
  await expect(page).toHaveURL('/');
  await page
    .getByRole('main')
    .getByRole('link', { name: /Cut Optimizer/ })
    .click();

  await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');
  await expect(part1.getByLabel('Name (optional)')).toHaveValue('leg');
  await expect(part1.getByLabel('Quantity')).toHaveValue('3');
  await expect(cuttingPlan).toBeVisible();
  await expect(cuttingPlan.getByText('Out of date', { exact: true })).toHaveCount(0);

  await page.reload();

  // The Job comes back after a reload, and its up-to-date Cutting Plan is generated again.
  await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');
  await expect(part1.getByLabel('Name (optional)')).toHaveValue('leg');
  await expect(cuttingPlan).toBeVisible();
  await expect(cuttingPlan.getByText('Out of date', { exact: true })).toHaveCount(0);
});

test('a Cutting Plan generated again after a reload is the same, and none comes back once an entry changed', async ({
  page,
}) => {
  await page.goto('/cut-optimizer');
  const part1 = page
    .getByRole('region', { name: 'Cut List' })
    .getByRole('group', { name: 'Part 1' });
  const cuttingPlan = page.getByRole('region', { name: 'Cutting Plan' });
  await page
    .getByRole('region', { name: 'Stock', exact: true })
    .getByRole('group', { name: 'Stock 1' })
    .getByLabel('Length')
    .fill('2400 mm');
  await part1.getByLabel('Length').fill('720 mm');
  await part1.getByLabel('Quantity').fill('6');
  await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
  await expect(cuttingPlan).toContainText('2 in total');
  const planText = await cuttingPlan.innerText();

  await page.reload();

  await expect.poll(async () => cuttingPlan.innerText()).toBe(planText);

  await part1.getByLabel('Quantity').fill('3');
  await page.reload();

  await expect(part1.getByLabel('Quantity')).toHaveValue('3');
  await expect(cuttingPlan).toHaveCount(0);
});

test.describe('the Job, after a reload', () => {
  // Metric, so the lengths read in millimetres.
  test.use({ locale: 'en-GB' });

  test('a Linear Job comes back as typed, with its job settings and Strategy', async ({ page }) => {
    await page.goto('/cut-optimizer');
    const stock = page.getByRole('region', { name: 'Stock', exact: true });
    const stock1 = stock.getByRole('group', { name: 'Stock 1' });
    const stock2 = stock.getByRole('group', { name: 'Stock 2' });
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    const jobSettings = page.getByRole('region', { name: 'Job settings' });
    await stock1.getByLabel('Length').fill('2400 mm');
    await stock.getByRole('button', { name: 'Add Stock' }).click();
    await stock2.getByLabel('Length').fill('long');
    await stock2.getByLabel('Quantity').fill('2');
    await part1.getByLabel('Name (optional)').fill('leg');
    await part1.getByLabel('Length').fill('720 mm');
    await part1.getByLabel('Quantity').fill('3');
    await jobSettings.getByLabel('Kerf').fill('2.5 mm');
    await jobSettings.getByLabel('Strategy').selectOption({ label: 'Largest Offcut' });

    await page.reload();

    await expect(page.getByRole('radio', { name: 'Linear' })).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');
    await expect(stock1.getByLabel('Quantity')).toHaveValue('');
    // An entry with an error comes back as typed, with its message.
    await expect(stock2.getByLabel('Length')).toHaveValue('long');
    await expect(stock2.getByLabel('Length')).toHaveAccessibleDescription(
      /That length can't be read\./,
    );
    await expect(stock2.getByLabel('Quantity')).toHaveValue('2');
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('leg');
    await expect(part1.getByLabel('Length')).toHaveValue('720 mm');
    await expect(part1.getByLabel('Quantity')).toHaveValue('3');
    await expect(jobSettings.getByLabel('Kerf')).toHaveValue('2.5 mm');
    // A job setting left alone keeps following its default.
    await expect(jobSettings.getByLabel('Minimum Offcut Length')).toHaveValue('300 mm');
    await expect(jobSettings.getByLabel('Strategy')).toHaveValue('largest-offcut');
  });

  test('a Sheet Job comes back as typed, with its job settings and Strategy', async ({ page }) => {
    await page.goto('/cut-optimizer');
    await page.getByRole('radio', { name: 'Sheet' }).check();
    const stock1 = page
      .getByRole('region', { name: 'Stock', exact: true })
      .getByRole('group', { name: 'Stock 1' });
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    const jobSettings = page.getByRole('region', { name: 'Job settings' });
    // Linear has a "Stock 1" Length too: type only once the Sheet fields have replaced it.
    await expect(stock1.getByLabel('Width')).toBeVisible();
    await stock1.getByLabel('Length').fill('2440 mm');
    await stock1.getByLabel('Width').fill('1220 mm');
    await part1.getByLabel('Name (optional)').fill('side');
    await part1.getByLabel('Length').fill('720 mm');
    await part1.getByLabel('Width').fill('560 mm');
    await part1.getByLabel('Quantity').fill('2');
    await part1.getByRole('checkbox', { name: 'Follows Grain' }).check();
    await jobSettings.getByLabel('Minimum Offcut Width').fill('100 mm');
    await jobSettings.getByLabel('Strategy').selectOption({ label: 'Simplest Cutting' });

    await page.reload();

    await expect(page.getByRole('radio', { name: 'Sheet' })).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('2440 mm');
    await expect(stock1.getByLabel('Width')).toHaveValue('1220 mm');
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('side');
    await expect(part1.getByLabel('Length')).toHaveValue('720 mm');
    await expect(part1.getByLabel('Width')).toHaveValue('560 mm');
    await expect(part1.getByLabel('Quantity')).toHaveValue('2');
    await expect(part1.getByRole('checkbox', { name: 'Follows Grain' })).toBeChecked();
    await expect(jobSettings.getByLabel('Minimum Offcut Width')).toHaveValue('100 mm');
    await expect(jobSettings.getByLabel('Kerf')).toHaveValue('3 mm');
    await expect(jobSettings.getByLabel('Strategy')).toHaveValue('simplest-cutting');
  });

  test('New Job asks first, empties the Job when confirmed, and a reload shows the new Job', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    const stock1 = page
      .getByRole('region', { name: 'Stock', exact: true })
      .getByRole('group', { name: 'Stock 1' });
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    const jobSettings = page.getByRole('region', { name: 'Job settings' });
    const newJob = page.getByRole('button', { name: 'New Job' });
    const confirmation = page.getByRole('alertdialog', { name: 'Start a new Job?' });
    await expect(newJob).toHaveAccessibleDescription(
      'Your Job is kept in this browser until you start a new one.',
    );
    await stock1.getByLabel('Length').fill('2400 mm');
    await part1.getByLabel('Name (optional)').fill('leg');
    await jobSettings.getByLabel('Kerf').fill('2.5 mm');
    await jobSettings.getByLabel('Strategy').selectOption({ label: 'Largest Offcut' });

    await newJob.focus();
    await page.keyboard.press('Enter');

    await expect(confirmation).toBeVisible();
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('wt-confirm-dialog')).toHaveCount(0);
    await expect(newJob).toBeFocused();
    await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');

    await page.keyboard.press('Enter');
    await expect(confirmation).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(confirmation.getByRole('button', { name: 'Start a new Job' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(confirmation).toHaveCount(0);
    await expect(newJob).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'New Job started.' })).toHaveCount(1);
    await expect(stock1.getByLabel('Length')).toHaveValue('');
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('');
    await expect(jobSettings.getByLabel('Kerf')).toHaveValue('3 mm');

    await page.reload();

    await expect(page.getByRole('radio', { name: 'Linear' })).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('');
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('');
    await expect(jobSettings.getByLabel('Kerf')).toHaveValue('3 mm');
    // The Strategy chosen last stays.
    await expect(jobSettings.getByLabel('Strategy')).toHaveValue('largest-offcut');
  });

  test.describe('on a narrow screen', () => {
    test.use({ viewport: { width: 375, height: 667 } });

    test('stacks New Job and its note under the Cutting Type', async ({ page }) => {
      await page.goto('/cut-optimizer');
      const cuttingType = await page
        .getByRole('radiogroup', { name: 'Cutting Type' })
        .boundingBox();
      const newJob = await page.getByRole('button', { name: 'New Job' }).boundingBox();

      expect(cuttingType).not.toBeNull();
      expect(newJob?.y).toBeGreaterThan(cuttingType!.y + cuttingType!.height);
    });
  });

  test.describe('on a wide screen', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('puts New Job beside the Cutting Type, lined up with it', async ({ page }) => {
      await page.goto('/cut-optimizer');
      const cuttingType = await page
        .getByRole('radiogroup', { name: 'Cutting Type' })
        .boundingBox();
      const newJob = await page.getByRole('button', { name: 'New Job' }).boundingBox();

      expect(cuttingType).not.toBeNull();
      expect(newJob?.x).toBeGreaterThan(cuttingType!.x + cuttingType!.width);
      expect(Math.abs(newJob!.y - cuttingType!.y)).toBeLessThan(2);
    });
  });
});

test.describe('a Job Link', () => {
  // Metric, so the lengths read in millimetres.
  test.use({ locale: 'en-GB' });

  test('opens the shared Job and its Cutting Plan, saves it, and leaves the link out of the address and history', async ({
    page,
  }) => {
    const stock1 = page
      .getByRole('region', { name: 'Stock', exact: true })
      .getByRole('group', { name: 'Stock 1' });
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    const jobSettings = page.getByRole('region', { name: 'Job settings' });
    const cuttingPlan = page.getByRole('region', { name: 'Cutting Plan' });
    await page.goto('/');

    await page.goto(jobLinkTo());

    await expect(page.getByRole('radio', { name: 'Sheet' })).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('2440 mm');
    await expect(stock1.getByLabel('Width')).toHaveValue('1220 mm');
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('shelf');
    await expect(part1.getByLabel('Width')).toHaveValue('300 mm');
    await expect(part1.getByRole('checkbox', { name: 'Follows Grain' })).toBeChecked();
    await expect(jobSettings.getByLabel('Kerf')).toHaveValue('4 mm');
    await expect(jobSettings.getByLabel('Trim at each edge')).toHaveValue('10 mm');
    await expect(page.getByRole('status').filter({ hasText: 'Shared Job opened.' })).toHaveCount(1);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/cut-optimizer$/);
    // The Cutting Plan generated again is the one Generate gives for the same Job.
    await expect(cuttingPlan).toContainText('1 in total');
    const planText = await cuttingPlan.innerText();
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
    await expect.poll(async () => cuttingPlan.innerText()).toBe(planText);

    // Saved as the Job in progress, without the link opening again.
    await part1.getByLabel('Quantity').fill('3');
    await page.reload();
    await expect(part1.getByLabel('Quantity')).toHaveValue('3');
    await expect(page.getByRole('status').filter({ hasText: 'Shared Job opened.' })).toHaveCount(0);

    // Back leaves the Cut Optimizer instead of opening the link again.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });

  test('asks first over a Job with entries: cancelling keeps that Job, confirming opens the link', async ({
    page,
  }) => {
    const stock1 = page
      .getByRole('region', { name: 'Stock', exact: true })
      .getByRole('group', { name: 'Stock 1' });
    const confirmation = page.getByRole('alertdialog', { name: 'Open the shared Job?' });
    await page.goto('/cut-optimizer');
    await stock1.getByLabel('Length').fill('2400 mm');

    await page.goto(jobLinkTo());

    await expect(confirmation).toBeVisible();
    await expect(confirmation).toContainText('It replaces the Job in progress');
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(page.getByRole('radio', { name: 'Linear' })).toBeChecked();
    await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');
    await page.keyboard.press('Escape');

    await expect(confirmation).toHaveCount(0);
    await expect(page).toHaveURL(/\/cut-optimizer$/);
    await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');
    await expect(page.getByRole('status').filter({ hasText: 'Shared Job opened.' })).toHaveCount(0);
    await page.reload();
    await expect(stock1.getByLabel('Length')).toHaveValue('2400 mm');
    await expect(confirmation).toHaveCount(0);

    await page.goto(jobLinkTo());
    await confirmation.getByRole('button', { name: 'Open Job' }).click();

    await expect(confirmation).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Sheet' })).toBeChecked();
    await expect(stock1.getByLabel('Width')).toHaveValue('1220 mm');
    await expect(page.getByRole('status').filter({ hasText: 'Shared Job opened.' })).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Cutting Plan' })).toContainText('1 in total');
  });

  test('Share copies the Job Link, which opens the same Job and Cutting Plan in a fresh browser', async ({
    page,
    context,
    browser,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // The clipboard path: a browser without the Web Share API.
    await context.addInitScript('delete Navigator.prototype.share');
    const stock1 = page
      .getByRole('region', { name: 'Stock', exact: true })
      .getByRole('group', { name: 'Stock 1' });
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    const cuttingPlan = page.getByRole('region', { name: 'Cutting Plan' });
    const share = page.getByRole('button', { name: 'Share' });
    await page.goto('/cut-optimizer');
    await expect(share).toBeDisabled();

    await stock1.getByLabel('Length').fill('2400 mm');
    await part1.getByLabel('Name (optional)').fill('leg');
    await part1.getByLabel('Length').fill('720 mm');
    await part1.getByLabel('Quantity').fill('2');
    await page.getByRole('region', { name: 'Job settings' }).getByLabel('Kerf').fill('2.5 mm');
    await page.getByRole('button', { name: 'Generate Cutting Plan' }).click();
    await expect(cuttingPlan).toContainText('1 in total');
    const planText = await cuttingPlan.innerText();

    // Share beside New Job, and in the Cutting Plan's header.
    await expect(share).toHaveCount(2);
    await share.first().focus();
    await page.keyboard.press('Enter');

    const notifications = page.getByRole('region', { name: 'Notifications' });
    await expect(notifications.getByRole('listitem')).toHaveCount(1);
    await expect(notifications.getByRole('listitem')).toContainText('Job Link copied');
    // Announced politely by the toaster's live region.
    await expect(notifications.locator('[aria-live="polite"]')).toContainText('Job Link copied');
    await expect(share.first()).toBeFocused();
    const link = await page.evaluate(async () => navigator.clipboard.readText());
    expect(new URL(link).pathname).toBe('/cut-optimizer');

    // Another device: nothing saved, and its own Settings.
    const other = await browser.newContext({ locale: 'en-GB', serviceWorkers: 'block' });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto(link);

      const otherStock1 = otherPage
        .getByRole('region', { name: 'Stock', exact: true })
        .getByRole('group', { name: 'Stock 1' });
      const otherPart1 = otherPage
        .getByRole('region', { name: 'Cut List' })
        .getByRole('group', { name: 'Part 1' });
      await expect(otherPage.getByRole('radio', { name: 'Linear' })).toBeChecked();
      await expect(otherStock1.getByLabel('Length')).toHaveValue('2400 mm');
      await expect(otherPart1.getByLabel('Name (optional)')).toHaveValue('leg');
      await expect(otherPart1.getByLabel('Quantity')).toHaveValue('2');
      await expect(
        otherPage.getByRole('region', { name: 'Job settings' }).getByLabel('Kerf'),
      ).toHaveValue('2.5 mm');
      const otherPlan = otherPage.getByRole('region', { name: 'Cutting Plan' });
      await expect(otherPlan).toContainText('1 in total');
      await expect.poll(async () => otherPlan.innerText()).toBe(planText);
    } finally {
      await other.close();
    }
  });

  test('keeps the Job in progress and says so when the link cannot be read', async ({ page }) => {
    const stock1Length = page
      .getByRole('region', { name: 'Stock', exact: true })
      .getByRole('group', { name: 'Stock 1' })
      .getByLabel('Length');
    // The toast on screen: the region also repeats its text for screen readers.
    const toast = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem');
    await page.goto('/cut-optimizer');
    await stock1Length.fill('2400 mm');

    await page.goto(jobLinkTo({ ...SHARED_SHEET_JOB, version: 99 }));

    await expect(page).toHaveURL(/\/cut-optimizer$/);
    await expect(stock1Length).toHaveValue('2400 mm');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText("Couldn't open the Job Link");
    await expect(toast).toContainText('Your Job in progress is unchanged.');

    // Shown once: a reload does not show it again.
    await page.reload();
    await expect(stock1Length).toHaveValue('2400 mm');
    await expect(toast).toHaveCount(0);
  });
});

test.describe('exporting the Cut List', () => {
  test.use({ locale: 'en-GB' });

  /** Presses Export and returns the downloaded file's name and bytes as text, byte order mark kept. */
  async function exportFile(page: Page): Promise<{ fileName: string; content: string }> {
    const download = page.waitForEvent('download');
    await page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('button', { name: 'Export' })
      .click();
    const file = await download;
    const bytes = await readFile((await file.path()) ?? '');
    return {
      fileName: file.suggestedFilename(),
      content: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
    };
  }

  test('downloads a Linear Cut List as typed', async ({ page }) => {
    const cutList = page.getByRole('region', { name: 'Cut List' });
    const part1 = cutList.getByRole('group', { name: 'Part 1' });
    await page.goto('/cut-optimizer');
    await expect(cutList.getByRole('button', { name: 'Export' })).toBeDisabled();

    await part1.getByLabel('Name (optional)').fill('=leg');
    await part1.getByLabel('Length').fill('60 cm');
    await part1.getByLabel('Quantity').fill('2');
    await cutList.getByRole('button', { name: 'Add Part' }).click();
    await cutList.getByRole('group', { name: 'Part 2' }).getByLabel('Length').fill('abc');
    // A blank Part is left out.
    await cutList.getByRole('button', { name: 'Add Part' }).click();

    await expect(cutList.getByRole('button', { name: 'Export' })).toBeEnabled();
    expect(await exportFile(page)).toEqual({
      fileName: 'cut-list.csv',
      content: "﻿Name,Length,Quantity\r\n'=leg,60 cm,2\r\n,abc,\r\n",
    });
  });

  test('downloads a Sheet Cut List as typed, in Spanish', async ({ page }) => {
    await page.goto('/cut-optimizer');
    await page.getByRole('radio', { name: 'Sheet' }).check();
    const part1 = page
      .getByRole('region', { name: 'Cut List' })
      .getByRole('group', { name: 'Part 1' });
    // The Sheet Cut List replaces the Linear one: type into it only once it is there.
    await expect(part1.getByLabel('Width')).toBeVisible();
    await part1.getByLabel('Name (optional)').fill('shelf');
    await part1.getByLabel('Length').fill('800');
    await part1.getByLabel('Width').fill('30 cm');
    await part1.getByLabel('Quantity').fill('4');
    await part1.getByRole('checkbox', { name: 'Follows Grain' }).check();

    expect(await exportFile(page)).toEqual({
      fileName: 'cut-list.csv',
      content: '﻿Name,Length,Width,Quantity,Follows Grain\r\nshelf,800,30 cm,4,yes\r\n',
    });

    await page.getByLabel('Language').selectOption('es');
    const spanish = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar' }).click();
    const file = await spanish;
    expect(file.suggestedFilename()).toBe('lista-de-piezas.csv');
    expect(
      new TextDecoder('utf-8', { ignoreBOM: true }).decode(
        await readFile((await file.path()) ?? ''),
      ),
    ).toBe('﻿Nombre;Longitud;Anchura;Cantidad;Sigue la veta\r\nshelf;800;30 cm;4;sí\r\n');
  });

  test("a file's text imports back into the same Cut List", async ({ page }) => {
    const cutList = page.getByRole('region', { name: 'Cut List' });
    await page.goto('/cut-optimizer');
    const part1 = cutList.getByRole('group', { name: 'Part 1' });
    await part1.getByLabel('Name (optional)').fill('=leg, "front"');
    await part1.getByLabel('Length').fill('2,5 cm');
    await part1.getByLabel('Quantity').fill('2');
    await cutList.getByRole('button', { name: 'Add Part' }).click();
    const part2 = cutList.getByRole('group', { name: 'Part 2' });
    await part2.getByLabel('Name (optional)').fill('rail');
    await part2.getByLabel('Length').fill('abc');
    const { content } = await exportFile(page);

    await cutList.getByRole('button', { name: 'Import' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
    await dialog.getByLabel('Cells from a spreadsheet or a CSV file').fill(content);
    await dialog.getByRole('button', { name: 'Import' }).click();

    await expect(dialog).toBeHidden();
    await expect(cutList.getByRole('group')).toHaveCount(2);
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('=leg, "front"');
    await expect(part1.getByLabel('Length')).toHaveValue('2,5 cm');
    await expect(part1.getByLabel('Quantity')).toHaveValue('2');
    await expect(part2.getByLabel('Name (optional)')).toHaveValue('rail');
    await expect(part2.getByLabel('Length')).toHaveValue('abc');
    await expect(part2.getByLabel('Quantity')).toHaveValue('');
  });

  test('a file exported by Export, chosen in the Import dialog, imports back into the same Cut List', async ({
    page,
  }) => {
    const cutList = page.getByRole('region', { name: 'Cut List' });
    await page.goto('/cut-optimizer');
    const part1 = cutList.getByRole('group', { name: 'Part 1' });
    await part1.getByLabel('Name (optional)').fill('=leg, "front"');
    await part1.getByLabel('Length').fill('2,5 cm');
    await part1.getByLabel('Quantity').fill('2');
    await cutList.getByRole('button', { name: 'Add Part' }).click();
    const part2 = cutList.getByRole('group', { name: 'Part 2' });
    await part2.getByLabel('Name (optional)').fill('rail');
    await part2.getByLabel('Length').fill('abc');
    const download = page.waitForEvent('download');
    await cutList.getByRole('button', { name: 'Export' }).click();
    const file = await (await download).path();

    await cutList.getByRole('button', { name: 'Import' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
    await dialog.locator('input[type="file"]').setInputFiles(file);
    await expect(dialog.getByLabel('Cells from a spreadsheet or a CSV file')).toBeFocused();
    await dialog.getByRole('button', { name: 'Import' }).click();

    await expect(dialog).toBeHidden();
    await expect(cutList.getByRole('group')).toHaveCount(2);
    await expect(part1.getByLabel('Name (optional)')).toHaveValue('=leg, "front"');
    await expect(part1.getByLabel('Length')).toHaveValue('2,5 cm');
    await expect(part1.getByLabel('Quantity')).toHaveValue('2');
    await expect(part2.getByLabel('Name (optional)')).toHaveValue('rail');
    await expect(part2.getByLabel('Length')).toHaveValue('abc');
  });
});

test.describe('importing the Cut List', () => {
  // Metric, so the lengths read in millimetres.
  test.use({ locale: 'en-GB' });

  test('a chosen CSV file fills the field, replacing its text, and imports as a Sheet Cut List', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    await page.getByRole('radio', { name: 'Sheet' }).check();
    const cutList = page.getByRole('region', { name: 'Cut List' });
    await expect(cutList.getByRole('group', { name: 'Part 1' }).getByLabel('Width')).toBeVisible();

    await cutList.getByRole('button', { name: 'Import' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
    const field = dialog.getByLabel('Cells from a spreadsheet or a CSV file');
    await field.fill('typed text');
    await expect(dialog.getByRole('button', { name: 'Choose CSV file' })).toBeVisible();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'parts.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        '﻿Name,Length,Width,Quantity,Follows Grain\nSide,720,560,2,yes\nBack,700,500,1,\n',
      ),
    });

    await expect(field).toHaveValue(
      'Name,Length,Width,Quantity,Follows Grain\nSide,720,560,2,yes\nBack,700,500,1,\n',
    );
    await expect(field).toBeFocused();
    await expect(cutList.getByRole('group', { name: 'Part 2' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Import' }).click();

    await expect(dialog).toBeHidden();
    const side = cutList.getByRole('group', { name: 'Part 1' });
    await expect(cutList.getByRole('group')).toHaveCount(2);
    await expect(side.getByLabel('Name (optional)')).toHaveValue('Side');
    await expect(side.getByLabel('Width')).toHaveValue('560');
    await expect(side.getByRole('checkbox', { name: 'Follows Grain' })).toBeChecked();
    await expect(
      cutList.getByRole('group', { name: 'Part 2' }).getByLabel('Name (optional)'),
    ).toHaveValue('Back');
  });

  test('pasted cells become the Cut List of a Sheet Job, as if typed, and a toast says so', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    await page.getByRole('radio', { name: 'Sheet' }).check();
    const cutList = page.getByRole('region', { name: 'Cut List' });
    await expect(cutList.getByRole('group', { name: 'Part 1' }).getByLabel('Width')).toBeVisible();
    const importButton = cutList.getByRole('button', { name: 'Import' });

    await importButton.click();
    const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
    const field = dialog.getByLabel('Cells from a spreadsheet or a CSV file');
    await expect(field).toBeFocused();
    await expect(field).toHaveAccessibleDescription(
      'Paste them with their header row: Name, Length, Width, Quantity, Follows Grain.',
    );
    await expect(dialog.getByRole('button', { name: 'Import' })).toBeDisabled();
    // Cells copied from a spreadsheet arrive separated by tabs.
    await page.keyboard.insertText(
      'Name\tLength\tWidth\tQuantity\tFollows Grain\nSide\t720\t56,5 cm\t2\tyes\nBack\t700\twide\t1\t\n',
    );
    await dialog.getByRole('button', { name: 'Import' }).click();

    await expect(dialog).toBeHidden();
    await expect(importButton).toBeFocused();
    const side = cutList.getByRole('group', { name: 'Part 1' });
    const back = cutList.getByRole('group', { name: 'Part 2' });
    await expect(cutList.getByRole('group')).toHaveCount(2);
    await expect(side.getByLabel('Name (optional)')).toHaveValue('Side');
    await expect(side.getByLabel('Length')).toHaveValue('720');
    await expect(side.getByLabel('Width')).toHaveValue('56,5 cm');
    // A decimal comma reads as typed: no error.
    await expect(side.getByLabel('Width')).not.toHaveAttribute('aria-invalid');
    await expect(side.getByLabel('Quantity')).toHaveValue('2');
    await expect(side.getByRole('checkbox', { name: 'Follows Grain' })).toBeChecked();
    await expect(back.getByLabel('Name (optional)')).toHaveValue('Back');
    await expect(back.getByRole('checkbox', { name: 'Follows Grain' })).not.toBeChecked();
    // A cell that cannot be read is imported as is and shows its error.
    await expect(back.getByLabel('Width')).toHaveValue('wide');
    await expect(back.getByLabel('Width')).toHaveAccessibleDescription(
      /That width can't be read\./,
    );
    const notifications = page.getByRole('region', { name: 'Notifications' });
    await expect(notifications.getByRole('listitem')).toHaveCount(1);
    await expect(notifications.getByRole('listitem')).toContainText('Cut List imported');
    await expect(notifications.getByRole('listitem')).toContainText(
      '2 Parts imported. Check the ones marked.',
    );
    // Saved in the browser like any other change.
    await page.reload();
    await expect(side.getByLabel('Width')).toHaveValue('56,5 cm');
  });

  test('over a Cut List with entries, the dialog warns, and cancelling keeps the Cut List', async ({
    page,
  }) => {
    await page.goto('/cut-optimizer');
    const cutList = page.getByRole('region', { name: 'Cut List' });
    const part1 = cutList.getByRole('group', { name: 'Part 1' });
    await part1.getByLabel('Length').fill('720');
    const importButton = cutList.getByRole('button', { name: 'Import' });

    await importButton.click();
    const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
    await expect(dialog).toHaveAccessibleDescription(
      'It replaces the 1 Parts in your Cut List. This cannot be undone.',
    );
    await page.keyboard.insertText('Name\tLength\nshelf\t600');
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(dialog).toBeHidden();
    await expect(importButton).toBeFocused();
    await expect(part1.getByLabel('Length')).toHaveValue('720');
    await expect(cutList.getByRole('group')).toHaveCount(1);

    // Escape changes nothing either.
    await importButton.click();
    // It opens on the next render: wait for it before typing.
    await expect(dialog.getByLabel('Cells from a spreadsheet or a CSV file')).toBeFocused();
    await page.keyboard.insertText('Name\tLength\nshelf\t600');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(part1.getByLabel('Length')).toHaveValue('720');
  });

  test('unreadable text stays in the field, which shows why and takes focus', async ({ page }) => {
    await page.goto('/cut-optimizer');
    const cutList = page.getByRole('region', { name: 'Cut List' });

    await cutList.getByRole('button', { name: 'Import' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
    const field = dialog.getByLabel('Cells from a spreadsheet or a CSV file');
    await field.fill('Name,Quantity\nshelf,2');
    await dialog.getByRole('button', { name: 'Import' }).click();

    await expect(dialog).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('Name,Quantity\nshelf,2');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(
      "Couldn't read a Cut List: it needs a Length column and at least one row.",
    );
    await expect(dialog.getByRole('alert')).toHaveText(
      "Couldn't read a Cut List: it needs a Length column and at least one row.",
    );
  });
});
