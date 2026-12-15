import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { WCAG_AA_TAGS } from '../src/testing/wcag-aa-tags';
import { generateCuttingPlan, generateSheetCuttingPlan } from './cutting-plan';
import { offerInstallPrompt, openInstallDialog, USER_AGENTS } from './install-prompt';
import { jobLinkTo, SHARED_SHEET_JOB } from './job-link';
import { appRoutes } from './routes';

/**
 * Both themes are first-class: every route is audited in each. `surface` is
 * the theme's page background from src/styles/tokens.json, as computed RGB.
 */
const THEMES = [
  { colorScheme: 'light', surface: 'rgb(247, 241, 232)' }, // #f7f1e8
  { colorScheme: 'dark', surface: 'rgb(27, 23, 19)' }, // #1b1713
] as const;

/**
 * Pages in a state their first load does not show, such as a result, audited
 * after `prepare` brings them there.
 */
const PAGE_STATES: readonly {
  readonly name: string;
  readonly path: string;
  readonly heading: string;
  /** The browser to emulate, when the state depends on it. */
  readonly userAgent?: string;
  readonly prepare: (page: Page) => Promise<void>;
}[] = [
  {
    name: 'the Cut Optimizer with a Cutting Plan',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await generateCuttingPlan(page);
      // Every kind of segment, and the marker of a very short Part, is on the page.
      for (const kind of ['part', 'kerf', 'trim', 'offcut', 'waste']) {
        await expect(page.locator(`wt-stock-bar [data-kind="${kind}"]`).first()).toBeVisible();
      }
      await expect(page.locator('wt-stock-bar [data-marker]').first()).toBeVisible();
    },
  },
  {
    name: 'the Cut Optimizer with a Sheet Cutting Plan',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await generateSheetCuttingPlan(page);
      // Every kind of piece, the Trim and the turned marker are on the page.
      for (const kind of ['part', 'offcut', 'waste']) {
        await expect(page.locator(`wt-sheet-diagram [data-kind="${kind}"]`).first()).toBeVisible();
      }
      await expect(page.locator('wt-sheet-diagram .sheet > wt-hatch').first()).toBeVisible();
      await expect(
        page.locator('wt-sheet-diagram wt-icon[name="rotate-cw"]').first(),
      ).toBeVisible();
    },
  },
  {
    name: 'the Cut Optimizer with the New Job confirmation open',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await page
        .getByRole('region', { name: 'Stock', exact: true })
        .getByRole('group', { name: 'Stock 1' })
        .getByLabel('Length')
        .fill('2400');
      await page.getByRole('button', { name: 'New Job' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Start a new Job?' })).toBeVisible();
    },
  },
  {
    name: 'the Cut Optimizer with the Import dialog open, warning and showing its field error',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      const cutList = page.getByRole('region', { name: 'Cut List' });
      await cutList.getByRole('group', { name: 'Part 1' }).getByLabel('Length').fill('720');
      await cutList.getByRole('button', { name: 'Import' }).click();
      const dialog = page.getByRole('dialog', { name: 'Import Cut List' });
      await dialog.getByLabel('Cells from a spreadsheet or a CSV file').fill('Name\nshelf');
      await dialog.getByRole('button', { name: 'Import' }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await expect(dialog).toHaveAccessibleDescription(/It replaces the 1 Parts/);
    },
  },
  {
    name: 'the Cut Optimizer asking whether a Job Link replaces the Job in progress',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await page
        .getByRole('region', { name: 'Stock', exact: true })
        .getByRole('group', { name: 'Stock 1' })
        .getByLabel('Length')
        .fill('2400');
      await page.goto(jobLinkTo());
      await expect(page.getByRole('alertdialog', { name: 'Open the shared Job?' })).toBeVisible();
    },
  },
  {
    name: 'the Cut Optimizer with a Job Link opened',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await page.goto(jobLinkTo());
      await expect(
        page.getByRole('status').filter({ hasText: 'Shared Job opened.' }),
      ).toBeVisible();
      await expect(page.getByRole('region', { name: 'Cutting Plan' })).toBeVisible();
    },
  },
  {
    name: 'the Cut Optimizer saying a Job Link could not be opened',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await page
        .getByRole('region', { name: 'Stock', exact: true })
        .getByRole('group', { name: 'Stock 1' })
        .getByLabel('Length')
        .fill('2400');
      await page.goto(jobLinkTo({ ...SHARED_SHEET_JOB, version: 99 }));
      await expect(
        page.getByRole('region', { name: 'Notifications' }).getByRole('listitem'),
      ).toContainText("Couldn't open the Job Link");
    },
  },
  {
    name: 'the Cut Optimizer with its Job Link copied',
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.goto(jobLinkTo());
      // The clipboard path: a browser without the Web Share API.
      await page.evaluate('delete Navigator.prototype.share');
      await page.getByRole('button', { name: 'Share' }).first().click();
      await expect(
        page.getByRole('region', { name: 'Notifications' }).getByRole('listitem'),
      ).toContainText('Job Link copied');
    },
  },
  {
    name: 'the Polygon Calculator with its results and the warning above 45°',
    path: '/polygon-calculator',
    heading: 'Polygon Calculator',
    prepare: async (page) => {
      await page.getByRole('textbox', { name: 'Segments' }).fill('3');
      await page.getByRole('textbox', { name: 'Outer Length' }).fill('300');
      await page.getByRole('textbox', { name: 'Width' }).fill('10');
      await expect(page.getByText('Most saws stop at 45°.')).toBeVisible();
    },
  },
  {
    name: 'the Polygon Calculator with an error on the Width',
    path: '/polygon-calculator',
    heading: 'Polygon Calculator',
    prepare: async (page) => {
      await page.getByRole('textbox', { name: 'Outer Length' }).fill('300');
      await page.getByRole('textbox', { name: 'Width' }).fill('260');
      await expect(page.getByRole('alert')).toBeVisible();
    },
  },
  {
    name: 'the Settings page with the reset confirmation open',
    path: '/settings',
    heading: 'Settings',
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Reset all settings' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Reset all settings?' })).toBeVisible();
    },
  },
  {
    name: 'the home page with the Install dialog open, offering the Install button',
    path: '/',
    heading: 'Virutas',
    prepare: async (page) => {
      await offerInstallPrompt(page, 'accepted');
      await openInstallDialog(page);
      await expect(
        page
          .getByRole('dialog', { name: 'Install Virutas' })
          .getByRole('button', { name: 'Install' }),
      ).toBeVisible();
    },
  },
  {
    name: 'the home page with the Install dialog open, showing the browser-menu steps after a dismissed prompt',
    path: '/',
    heading: 'Virutas',
    prepare: async (page) => {
      await offerInstallPrompt(page, 'dismissed');
      await openInstallDialog(page);
      const dialog = page.getByRole('dialog', { name: 'Install Virutas' });
      // A dismissed prompt is used up: the dialog falls back to the browser-menu steps.
      await dialog.getByRole('button', { name: 'Install' }).click();
      await expect(
        dialog.getByText('Choose Install Virutas… or Add to Home screen.'),
      ).toBeVisible();
    },
  },
  {
    name: 'the home page on an iPhone with the Install dialog open, showing the iOS steps',
    path: '/',
    heading: 'Virutas',
    userAgent: USER_AGENTS.iPhoneSafari,
    prepare: async (page) => {
      await openInstallDialog(page);
      await expect(
        page.getByRole('dialog', { name: 'Install Virutas' }).getByText('Add to Home Screen'),
      ).toBeVisible();
    },
  },
  {
    name: 'the home page in Firefox for Android with the Install dialog open, showing its steps',
    path: '/',
    heading: 'Virutas',
    userAgent: USER_AGENTS.androidFirefox,
    prepare: async (page) => {
      await openInstallDialog(page);
      await expect(
        page
          .getByRole('dialog', { name: 'Install Virutas' })
          .getByText('Tap Install or Add to Home screen.'),
      ).toBeVisible();
    },
  },
  {
    name: 'the home page in Firefox with the Install dialog open, saying this browser cannot install apps',
    path: '/',
    heading: 'Virutas',
    userAgent: USER_AGENTS.windowsFirefox,
    prepare: async (page) => {
      await openInstallDialog(page);
      await expect(
        page
          .getByRole('dialog', { name: 'Install Virutas' })
          .getByText('This browser cannot install apps.'),
      ).toBeVisible();
    },
  },
  {
    name: "a Tool's page at a middling width with the Tools dropdown open",
    path: '/cut-optimizer',
    heading: 'Cut Optimizer',
    prepare: async (page) => {
      await page.setViewportSize({ width: 768, height: 720 });
      await page.getByRole('button', { name: 'Tools', exact: true }).click();
      await expect(
        page.getByRole('link', { name: 'Cut Optimizer', exact: true }).filter({ visible: true }),
      ).toHaveAttribute('aria-current', 'page');
    },
  },
];

/**
 * Opens `path`, checks the right page rendered in the theme in use, lets `prepare` act on it,
 * then returns its axe violations and any page or console errors.
 */
async function audit(
  page: Page,
  {
    path,
    heading,
    colorScheme,
    surface,
    prepare,
  }: {
    path: string;
    heading: string;
    colorScheme: string;
    surface: string;
    prepare?: (page: Page) => Promise<void>;
  },
): Promise<{
  violations: { rule: string; impact: unknown; help: string; elements: string[] }[];
  errors: string[];
}> {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const consoleMessages: { type: string; text: string }[] = [];
  page.on('console', (message) =>
    consoleMessages.push({ type: message.type(), text: message.text() }),
  );

  await page.goto(path);

  // Proves this route's own page rendered: a blank page or a fallback page
  // (e.g. a mistyped path) would otherwise pass every accessibility rule.
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
  // Exactly one h1 per page: the shell must not add its own on a Tool page.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

  // Proves the theme under test is the one applied, both its scheme and its
  // palette, so a broken dark theme cannot pass as a second light run.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    colorScheme,
  );
  await expect(page.locator('body')).toHaveCSS('background-color', surface);

  await prepare?.(page);

  const { violations, incomplete } = await new AxeBuilder({ page })
    .withTags([...WCAG_AA_TAGS])
    .analyze();

  // axe reports contrast it cannot compute (gradients, background images)
  // as incomplete: surface it for a human to check instead of dropping it.
  for (const result of incomplete) {
    test.info().annotations.push({
      type: 'axe-incomplete',
      description: `${result.id}: ${result.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    });
  }

  const consoleErrors = consoleMessages.filter((message) => message.type === 'error');
  return {
    // A compact summary keeps failures readable for humans and agents.
    violations: violations.map((violation) => ({
      rule: violation.id,
      impact: violation.impact,
      help: violation.help,
      elements: violation.nodes.map((node) => node.target.join(' ')),
    })),
    errors: [...pageErrors, ...consoleErrors.map((message) => message.text)],
  };
}

for (const { colorScheme, surface } of THEMES) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const { path, heading } of appRoutes) {
      test(`${path} renders and has no WCAG AA violations`, async ({ page }) => {
        const { violations, errors } = await audit(page, { path, heading, colorScheme, surface });

        expect(violations).toEqual([]);
        expect(errors).toEqual([]);
      });
    }

    test.describe('page states', () => {
      // `prepare` steps find controls by their English names.
      test.use({ locale: 'en-US' });

      for (const { name, path, heading, userAgent, prepare } of PAGE_STATES) {
        test.describe(name, () => {
          if (userAgent !== undefined) {
            test.use({ userAgent });
          }

          test(`${name} has no WCAG AA violations`, async ({ page }) => {
            const { violations, errors } = await audit(page, {
              path,
              heading,
              colorScheme,
              surface,
              prepare,
            });

            expect(violations).toEqual([]);
            expect(errors).toEqual([]);
          });
        });
      }
    });
  });
}
