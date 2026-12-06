import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  blockBrowserInstallPrompt,
  offerInstallPrompt,
  openInstallDialog,
  runInstalled,
  USER_AGENTS,
} from './install-prompt';

test.use({ locale: 'en-US' });

const installDialog = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Install Virutas' });

const installButton = (page: Page): Locator =>
  installDialog(page).getByRole('button', { name: 'Install' });

const cannotInstall = (page: Page): Locator =>
  installDialog(page).getByText('This browser cannot install apps.');

const steps = (page: Page): Locator => installDialog(page).getByRole('list').getByRole('listitem');

const BROWSER_MENU_STEPS = [
  'At the end of the address bar, open the browser menu: Menu.',
  'Choose Install Virutas… or Add to Home screen.',
];

test.beforeEach(async ({ page }) => {
  await blockBrowserInstallPrompt(page);
});

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  // Hidden ones too, so a count of 0 means the entry is not rendered at all.
  const entry = (page: Page): Locator =>
    page.getByRole('banner').getByRole('button', { name: 'Install', includeHidden: true });

  /** Opens `path` and waits for its page, so the app is listening for the browser's prompt. */
  async function open(page: Page, path = '/settings'): Promise<void> {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty();
  }

  test('the Install entry opens the dialog only when asked, with the Install button when the browser has a prompt', async ({
    page,
  }) => {
    await open(page);
    await offerInstallPrompt(page, 'accepted');
    await expect(installDialog(page)).toBeHidden();

    await entry(page).click();

    await expect(installDialog(page)).toBeVisible();
    await expect(
      installDialog(page).getByText(
        'Virutas opens in its own window, like any other app, and works offline in the shop.',
      ),
    ).toBeVisible();
    await expect(installButton(page)).toBeVisible();
    await expect(cannotInstall(page)).toBeHidden();
  });

  test('accepting the prompt closes the dialog, hides the entry and confirms it in a toast', async ({
    page,
  }) => {
    await open(page);
    await offerInstallPrompt(page, 'accepted');
    await entry(page).click();

    await installButton(page).click();

    await expect(installDialog(page)).toBeHidden();
    await expect(entry(page)).toHaveCount(0);
    // The toast on screen: the region also repeats its text for screen readers.
    const toast = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem');
    await expect(toast).toHaveCount(1);
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('Virutas is installed');
    await expect(toast).toContainText('Open it from your apps, like any other.');
    // The entry that had focus is gone: focus moves on to the GitHub link after it.
    await expect(page.getByRole('banner').getByRole('link', { name: /GitHub/ })).toBeFocused();
  });

  test('dismissing the prompt keeps the dialog open, showing the browser-menu steps with focus on its heading', async ({
    page,
  }) => {
    await open(page);
    await offerInstallPrompt(page, 'dismissed');
    await entry(page).click();

    await installButton(page).click();

    await expect(installDialog(page)).toBeVisible();
    await expect(installButton(page)).toHaveCount(0);
    await expect(steps(page)).toHaveText(BROWSER_MENU_STEPS);
    await expect(
      installDialog(page).getByRole('heading', { name: 'Install Virutas' }),
    ).toBeFocused();
    await expect(entry(page)).toBeVisible();
  });

  test('in Chromium without a prompt, the dialog shows the browser-menu steps, and Done closes it', async ({
    page,
  }) => {
    await open(page);

    await entry(page).click();

    await expect(steps(page)).toHaveText(BROWSER_MENU_STEPS);
    await expect(installButton(page)).toHaveCount(0);

    await installDialog(page).getByRole('button', { name: 'Done' }).click();

    await expect(installDialog(page)).toBeHidden();
    await expect(entry(page)).toBeFocused();
  });

  test.describe('in Firefox', () => {
    test.use({ userAgent: USER_AGENTS.windowsFirefox });

    test('the dialog says this browser cannot install apps, and Escape closes it', async ({
      page,
    }) => {
      await open(page);

      await entry(page).click();

      await expect(cannotInstall(page)).toBeVisible();
      await expect(
        installDialog(page).getByText('Virutas still works offline in it, in an ordinary tab.'),
      ).toBeVisible();
      await expect(
        installDialog(page).getByText('To install Virutas, open it in Chrome or Edge.'),
      ).toBeVisible();
      await expect(steps(page)).toHaveCount(0);
      await expect(installButton(page)).toHaveCount(0);

      await page.keyboard.press('Escape');

      await expect(installDialog(page)).toBeHidden();
      await expect(entry(page)).toBeFocused();
    });
  });

  test('the entry is hidden while Virutas runs installed', async ({ page }) => {
    await runInstalled(page);
    await open(page);

    await expect(page.getByRole('banner').getByRole('link', { name: 'Settings' })).toBeVisible();
    // Not rendered at all, not merely hidden by CSS.
    await expect(page.getByRole('button', { name: 'Install', includeHidden: true })).toHaveCount(0);
  });
});

test.describe('on an iPhone', () => {
  test.use({ viewport: { width: 390, height: 844 }, userAgent: USER_AGENTS.iPhoneSafari });

  test('the dialog numbers the iOS steps: Share, then "Add to Home Screen"', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Virutas');

    await openInstallDialog(page);

    await expect(steps(page)).toHaveText([
      "In the browser's toolbar, tap Share.",
      'Scroll down and tap Add to Home Screen.',
      'To confirm, tap Add.',
    ]);
    await expect(installDialog(page).locator('kbd wt-icon')).toHaveCount(2);
    await expect(installButton(page)).toHaveCount(0);
    await expect(installDialog(page).getByRole('button', { name: 'Done' })).toBeVisible();
  });
});

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('the Install entry in the Menu closes the Menu and opens the dialog, giving focus back to the Menu button', async ({
    page,
  }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await page.getByRole('button', { name: 'Menu' }).click();

    await page.locator('#site-menu').getByRole('button', { name: 'Install' }).click();

    await expect(installDialog(page)).toBeVisible();
    // A Chromium browser without the prompt, on a phone as on a desktop: not the iOS steps.
    await expect(steps(page)).toHaveText(BROWSER_MENU_STEPS);
    await expect(page.getByRole('link', { name: 'Settings' })).toBeHidden();

    await page.keyboard.press('Escape');

    await expect(installDialog(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu', expanded: false })).toBeFocused();
  });

  test('the entry is hidden from the Menu while Virutas runs installed', async ({ page }) => {
    await runInstalled(page);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');

    await page.getByRole('button', { name: 'Menu' }).click();

    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
    // Not rendered at all, not merely hidden by CSS.
    await expect(page.getByRole('button', { name: 'Install', includeHidden: true })).toHaveCount(0);
  });
});
