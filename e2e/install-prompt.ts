import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * Keeps any install prompt the browser itself offers from reaching the app, so
 * a test decides whether there is one: only `offerInstallPrompt` gets through.
 * Call it before `page.goto`.
 */
export async function blockBrowserInstallPrompt(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener(
      'beforeinstallprompt',
      (event) => {
        if (!('synthetic' in event)) {
          event.stopImmediatePropagation();
        }
      },
      { capture: true },
    );
  });
}

/**
 * Fires a synthetic `beforeinstallprompt`, as a browser that can install
 * Virutas does, whose prompt the woodworker answers with `outcome`. Call it
 * once the page has loaded.
 */
export async function offerInstallPrompt(
  page: Page,
  outcome: 'accepted' | 'dismissed',
): Promise<void> {
  await page.evaluate((answer) => {
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        synthetic: true,
        prompt: async (): Promise<void> => Promise.resolve(),
        userChoice: Promise.resolve({ outcome: answer, platform: 'web' }),
      }),
    );
  }, outcome);
}

/**
 * Opens the Install dialog from the Install entry on screen: the header's on a
 * wide screen, the Menu's on a narrow one.
 */
export async function openInstallDialog(page: Page): Promise<void> {
  const menuButton = page.getByRole('banner').getByRole('button', { name: 'Menu' });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
  await page.getByRole('button', { name: 'Install' }).filter({ visible: true }).click();
  await expect(page.getByRole('dialog', { name: 'Install Virutas' })).toBeVisible();
}

/** Runs the page as an installed app, in `display-mode: standalone`. Call it before `page.goto`. */
export async function runInstalled(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string): MediaQueryList => {
      const list = matchMedia(query);
      return query === '(display-mode: standalone)'
        ? Object.defineProperty(list, 'matches', { value: true })
        : list;
    };
  });
}
