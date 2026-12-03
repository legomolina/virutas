import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** Real user agents, to emulate a browser with no install prompt: set one with `test.use({ userAgent })`. */
export const USER_AGENTS = {
  iPhoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
  windowsFirefox:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
} as const;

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
