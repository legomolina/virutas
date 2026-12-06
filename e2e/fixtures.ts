import { test as base } from '@playwright/test';

/**
 * The `navigator.platform` a real device reports with this user agent.
 *
 * Playwright emulates the user agent and touch, but leaves `navigator.platform` as the machine
 * running the tests. On a Mac that is `MacIntel`, so an emulated touch device (the `mobile`
 * project's Pixel 7) looks like an iPad asking for the desktop site, and the Install dialog shows
 * the iOS steps.
 */
export function platformFor(userAgent: string): string {
  if (userAgent.includes('iPhone')) {
    return 'iPhone';
  }
  if (userAgent.includes('iPad')) {
    return 'iPad';
  }
  if (userAgent.includes('Android')) {
    return 'Linux armv81';
  }
  if (userAgent.includes('Windows')) {
    return 'Win32';
  }
  if (userAgent.includes('Macintosh')) {
    return 'MacIntel';
  }
  return 'Linux x86_64';
}

/**
 * Playwright's `test`, with `navigator.platform` matching the emulated user agent, so a test
 * behaves the same on any machine. Every spec imports `test` from here (a lint rule enforces it).
 */
export const test = base.extend<{ devicePlatform: undefined }>({
  devicePlatform: [
    async ({ page, userAgent }, use) => {
      const platform = platformFor(userAgent ?? (await page.evaluate(() => navigator.userAgent)));
      await page.addInitScript((value) => {
        Object.defineProperty(Navigator.prototype, 'platform', { get: () => value });
      }, platform);
      await use(undefined);
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
