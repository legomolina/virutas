import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { appRoutes } from './routes';

test.use({ locale: 'en-US' });

/**
 * How many rows the visible header controls (brand, Tools, Settings, Install,
 * GitHub, Menu) take up, and how far the header and the page scroll sideways.
 */
async function headerLayout(page: Page): Promise<{ rows: number; overflow: number }> {
  return page.evaluate(() => {
    const header = document.querySelector('wt-site-header header');
    if (!header) {
      throw new Error('No site header on the page.');
    }
    const boxes = [...header.querySelectorAll('a, button')]
      .filter((control) => !control.closest('[popover]') && control.checkVisibility())
      .map((control) => control.getBoundingClientRect());
    // Controls on one row overlap vertically; each one entirely below another starts a new row.
    const rows = new Set(
      boxes.map((box) => boxes.filter((other) => other.bottom <= box.top).length),
    ).size;
    const root = document.documentElement;
    return {
      rows,
      overflow: Math.max(
        root.scrollWidth - root.clientWidth,
        header.scrollWidth - header.clientWidth,
      ),
    };
  });
}

// From 44rem (704px) up the header is one row. X, where the Tools go inline, is 90rem
// (1440px), set in site-header.css. When this fails at 1440px after adding a Tool,
// raise X there: the inline Tools no longer fit. Spanish has the longer copy, and a
// Tool's page shows its link in bold, so every page is checked.
test.describe('the site header fits on one row', () => {
  for (const width of [704, 768, 1024, 1280, 1439, 1440]) {
    // The settings link's text proves the language under test is the one shown.
    for (const { locale, settings } of [
      { locale: 'en-US', settings: 'Settings' },
      { locale: 'es-ES', settings: 'Ajustes' },
    ]) {
      test.describe(`at ${width}px in ${locale}`, () => {
        test.use({ locale, viewport: { width, height: 720 } });

        test('on every page, with nothing scrolling sideways', async ({ page }) => {
          for (const { path } of appRoutes) {
            await page.goto(path);
            await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty();
            await expect(
              page.getByRole('banner').getByRole('link', { name: settings }),
            ).toBeVisible();
            // Measure with the self-hosted fonts in place, not the narrower fallback.
            await page.evaluate(async () => document.fonts.ready);

            expect(await headerLayout(page), path).toEqual({ rows: 1, overflow: 0 });
          }
        });
      });
    }
  }
});

test.describe('the Tools navigation', () => {
  for (const { width, inline } of [
    { width: 704, inline: false },
    { width: 1280, inline: false },
    { width: 1439, inline: false },
    { width: 1440, inline: true },
  ]) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 720 } });

      test(`is ${inline ? 'inline' : 'the Tools dropdown'}`, async ({ page }) => {
        await page.goto('/settings');
        const banner = page.getByRole('banner');

        await expect(banner.getByRole('link', { name: 'Unit Converter' })).toBeVisible({
          visible: inline,
        });
        await expect(banner.getByRole('button', { name: 'Tools' })).toBeVisible({
          visible: !inline,
        });
        await expect(banner.getByRole('link', { name: 'Settings' })).toBeVisible();
        await expect(banner.getByRole('button', { name: 'Menu' })).toBeHidden();
      });
    });
  }
});

test.describe('just below 44rem', () => {
  test.use({ viewport: { width: 703, height: 720 } });

  test('every control is in the Menu', async ({ page }) => {
    await page.goto('/settings');
    const banner = page.getByRole('banner');

    await expect(banner.getByRole('button', { name: 'Menu' })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Settings' })).toBeHidden();
    await expect(banner.getByRole('button', { name: 'Install' })).toBeHidden();
    await expect(banner.getByRole('button', { name: 'Tools' })).toBeHidden();
  });
});

test.describe('the Tools dropdown', () => {
  test.use({ viewport: { width: 768, height: 720 } });

  const toolsButton = (page: Page): Locator =>
    page.getByRole('banner').getByRole('button', { name: 'Tools' });
  const toolLink = (page: Page, name: string): Locator =>
    page.getByRole('banner').getByRole('link', { name, exact: true });

  test('lists the Tools as links, marking the current one, and Escape closes it', async ({
    page,
  }) => {
    await page.goto('/bevel-fence-calculator');
    await expect(toolsButton(page)).toHaveAttribute('data-active', '');
    await expect(toolLink(page, 'Unit Converter')).toBeHidden();

    await toolsButton(page).click();

    await expect(toolsButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(toolLink(page, 'Unit Converter')).toBeVisible();
    await expect(toolLink(page, 'Bevel Fence Calculator')).toHaveAttribute('aria-current', 'page');
    await expect(toolLink(page, 'Cut Optimizer')).not.toHaveAttribute('aria-current');

    await page.keyboard.press('Tab');
    await expect(toolLink(page, 'Unit Converter')).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(toolLink(page, 'Unit Converter')).toBeHidden();
    await expect(toolsButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(toolsButton(page)).toBeFocused();
  });

  test('is not marked active away from a Tool', async ({ page }) => {
    await page.goto('/settings');

    await expect(toolsButton(page)).not.toHaveAttribute('data-active');
  });

  test('closes on a click outside it', async ({ page }) => {
    await page.goto('/settings');
    await toolsButton(page).click();
    await expect(toolLink(page, 'Cut Optimizer')).toBeVisible();

    // The header's top padding, away from every control and from the list below the header.
    await page.getByRole('banner').click({ position: { x: 450, y: 4 } });

    await expect(toolLink(page, 'Cut Optimizer')).toBeHidden();
    await expect(toolsButton(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('closes when a Tool is chosen', async ({ page }) => {
    await page.goto('/settings');
    await toolsButton(page).click();

    await toolLink(page, 'Cut Optimizer').click();

    await expect(page).toHaveURL('/cut-optimizer');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cut Optimizer');
    await expect(toolLink(page, 'Cut Optimizer')).toBeHidden();
    await expect(toolsButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(toolsButton(page)).toHaveAttribute('data-active', '');
  });

  test('closes when focus moves on past it, so it never covers what has focus', async ({
    page,
  }) => {
    await page.goto('/settings');
    await toolsButton(page).click();
    await page.keyboard.press('Tab');
    await expect(toolLink(page, 'Unit Converter')).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(toolLink(page, 'Cut Optimizer')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(toolLink(page, 'Polygon Calculator')).toBeFocused();

    await page.keyboard.press('Tab');

    await expect(page.getByRole('banner').getByRole('link', { name: 'Settings' })).toBeFocused();
    await expect(toolLink(page, 'Polygon Calculator')).toBeHidden();
  });

  test('closes when focus moves back past its button', async ({ page }) => {
    await page.goto('/settings');
    await toolsButton(page).click();
    await expect(toolLink(page, 'Unit Converter')).toBeVisible();

    await page.keyboard.press('Shift+Tab');

    await expect(page.getByRole('banner').getByRole('link', { name: 'Virutas' })).toBeFocused();
    await expect(toolLink(page, 'Unit Converter')).toBeHidden();
    await expect(toolsButton(page)).toHaveAttribute('aria-expanded', 'false');
  });
});

test('the skip link is the first stop and moves focus to the main content', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');

  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();

  await page.keyboard.press('Enter');

  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL('/no-such-page');
  // The next Tab continues inside the main content.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeFocused();
});

test('the brand leads home from any page', async ({ page }) => {
  await page.goto('/no-such-page');

  await page.getByRole('banner').getByRole('link', { name: 'Virutas' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Virutas');
  await expect(page).toHaveTitle('Virutas');
});

test('the notifications region is on every page, between the main content and the footer, taking no room while empty', async ({
  page,
}) => {
  for (const { path, heading } of appRoutes) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);

    const region = page.getByRole('region', { name: 'Notifications' });
    await expect(region, path).toBeAttached();
    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      const toaster = document.querySelector('wt-toaster');
      const footer = document.querySelector('wt-site-footer');
      if (!main || !toaster || !footer) {
        throw new Error('No main content, toaster or footer.');
      }
      const follows = (before: Element, after: Element): boolean =>
        Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
      return {
        inOrder: follows(main, toaster) && follows(toaster, footer),
        gap: footer.getBoundingClientRect().top - main.getBoundingClientRect().bottom,
      };
    });
    expect(layout.inOrder, path).toBe(true);
    expect(layout.gap, path).toBeCloseTo(0, 1);
  }
});

test('the brand mark loads on a page below the root', async ({ page }) => {
  await page.goto('/settings/');

  const mark = page.getByRole('banner').locator('a img');
  await expect(mark).toHaveCount(1);
  await expect
    .poll(() => mark.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
    .toBeGreaterThan(0);
});

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('the Menu reveals the settings link and Escape closes it', async ({ page }) => {
    await page.goto('/');
    const settings = page.getByRole('link', { name: 'Settings' });
    await expect(settings).toBeHidden();

    await page.getByRole('button', { name: 'Menu' }).click();

    await expect(page.getByRole('button', { name: 'Menu', expanded: true })).toBeVisible();
    await expect(settings).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(settings).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu', expanded: false })).toBeFocused();
  });

  test('the Menu stays open when the page it was opened on finishes loading', async ({ page }) => {
    // Hold back the home page's lazy-loaded script so the first navigation is still running
    // when the Menu opens, as on a slow connection. Chunk names change with every build, so the
    // script is found by the home page's component selector. If it stops matching, nothing is
    // held, the page is there before the Menu opens and the heading check below goes red.
    let releaseHomePage = (): void => undefined;
    const homePageHeld = new Promise<void>((resolve) => {
      releaseHomePage = resolve;
    });
    await page.route('**/*.js', async (route) => {
      const response = await route.fetch();
      if ((await response.text()).includes('wt-home-page')) {
        await homePageHeld;
      }
      await route.fulfill({ response });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
    releaseHomePage();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Virutas');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu', expanded: true })).toBeVisible();
    // The home page lazy-loads more scripts (the Tools' illustrations): one still in flight when
    // the test ends would otherwise be read after it is disposed, failing the test.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('the Menu closes when focus moves on past it, so it never covers what has focus', async ({
    page,
  }) => {
    await page.goto('/no-such-page');
    // The next Tab stop past the Menu is in the page, so wait for the page to be there.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Unit Converter' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Bevel Fence Calculator' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Cut Optimizer' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Polygon Calculator' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#site-menu').getByRole('button', { name: 'Install' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'GitHub' })).toBeFocused();

    await page.keyboard.press('Tab');

    await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeFocused();
    await expect(page.getByRole('link', { name: 'Settings' })).toBeHidden();
  });

  test('the Menu closes once one of its links is followed', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Menu' }).click();

    await page.getByRole('link', { name: 'Settings' }).click();

    await expect(page).toHaveURL('/settings');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu', expanded: false })).toBeVisible();
  });

  // 320 CSS px is a 1280px window at 400% zoom (WCAG 1.4.10 reflow): stricter than 200% text,
  // which the px-sized text tokens only reach through zoom. Spanish has the longer copy.
  for (const locale of ['en-US', 'es-ES']) {
    test.describe(locale, () => {
      test.use({ locale });

      for (const path of ['/', '/settings', '/no-such-page']) {
        test(`nothing scrolls sideways at ${path}`, async ({ page }) => {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty();

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );

          expect(overflow).toBe(0);
        });
      }
    });
  }
});
