import { devices } from '@playwright/test';
import { expect, test } from './fixtures';
import { USER_AGENTS } from './install-prompt';

// What each emulated browser must report as `navigator.platform`, as the real device does, on
// any machine running the tests (the Install dialog tells an iPad from a Mac by it).
const DEVICES = [
  ['Pixel 7 (Chrome for Android)', devices['Pixel 7'].userAgent, 'Linux armv81'],
  ['Desktop Chrome (Windows)', devices['Desktop Chrome'].userAgent, 'Win32'],
  ['iPhone Safari', USER_AGENTS.iPhoneSafari, 'iPhone'],
  ['Firefox for Android', USER_AGENTS.androidFirefox, 'Linux armv81'],
  ['Firefox for Windows', USER_AGENTS.windowsFirefox, 'Win32'],
] as const;

for (const [device, userAgent, platform] of DEVICES) {
  test.describe(device, () => {
    test.use({ userAgent });

    test(`reports the ${platform} platform, as the real device does`, async ({ page }) => {
      await page.goto('/settings');

      expect(await page.evaluate(() => navigator.platform)).toBe(platform);
    });
  });
}
