import { devices } from '@playwright/test';
import { expect, test } from './fixtures';
import { USER_AGENTS } from './install-prompt';

// What each emulated browser must report as `navigator.platform`, as the real device does, on
// any machine running the tests (the Install dialog tells an iPad from a Mac by it).
const DEVICES = [
  ['Pixel 7 (Chrome for Android)', devices['Pixel 7'].userAgent, 'Linux armv8l'],
  ['Desktop Chrome (Windows)', devices['Desktop Chrome'].userAgent, 'Win32'],
  ['iPhone Safari', USER_AGENTS.iPhoneSafari, 'iPhone'],
  ['Firefox for Android', USER_AGENTS.androidFirefox, 'Linux armv8l'],
  ['Firefox for Windows', USER_AGENTS.windowsFirefox, 'Win32'],
  [
    'iPad Safari',
    'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    'iPad',
  ],
  [
    // Also what an iPad asking for the desktop site reports: the app tells them apart by touch.
    'Safari on a Mac',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    'MacIntel',
  ],
  [
    'Chrome on Linux',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Linux x86_64',
  ],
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
