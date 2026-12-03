/**
 * How the Install dialog tells the woodworker to Install Virutas (ADR 0009):
 *
 * - `prompt`: the browser's own install prompt, behind an Install button.
 * - `ios`: iOS and iPadOS, any browser: Share, then "Add to Home Screen".
 * - `mac-safari`: Safari on macOS 14+: File, then "Add to Dock".
 * - `firefox-android`: Firefox for Android: the browser menu, then "Install".
 * - `browser-menu`: a Chromium browser without the prompt: its menu.
 * - `unsupported`: this browser cannot install apps.
 */
export type InstallMethod =
  'prompt' | 'ios' | 'mac-safari' | 'firefox-android' | 'browser-menu' | 'unsupported';

/** What the browser says about itself: `navigator.userAgent`, `navigator.platform` and `navigator.maxTouchPoints`. */
export interface InstallBrowser {
  readonly userAgent: string;
  readonly platform: string;
  readonly maxTouchPoints: number;
  /** Whether the browser has offered its install prompt (`beforeinstallprompt`). */
  readonly promptAvailable: boolean;
}

/**
 * Safari 17 came with macOS 14, which added "Add to Dock". Safari's user agent
 * reports every macOS as 10_15_7, so the Safari version is the only hint: a
 * Mac on macOS 12 or 13 that updated to Safari 17 gets these steps too.
 */
const FIRST_SAFARI_WITH_ADD_TO_DOCK = 17;

function isIos({ userAgent, platform, maxTouchPoints }: InstallBrowser): boolean {
  // An iPad asking for the desktop site reports itself as a Mac, but a Mac has no touch screen.
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 0);
}

/**
 * Safari's own version (`Version/17.5 Safari/…`), or undefined in any other
 * browser: Chromium and Firefox report no `Version/`.
 */
function safariVersion(userAgent: string): number | undefined {
  const match = /Version\/(\d+)[\d.]* Safari\//.exec(userAgent);
  return match ? Number(match[1]) : undefined;
}

/**
 * The Install method for the browser Virutas runs in. The browser prompt wins
 * whenever it is offered; otherwise the browser is told apart by its user agent,
 * platform and touch support.
 */
export function installMethod(browser: InstallBrowser): InstallMethod {
  const { userAgent, platform } = browser;
  if (browser.promptAvailable) {
    return 'prompt';
  }
  if (isIos(browser)) {
    return 'ios';
  }
  if (
    platform.startsWith('Mac') &&
    (safariVersion(userAgent) ?? 0) >= FIRST_SAFARI_WITH_ADD_TO_DOCK
  ) {
    return 'mac-safari';
  }
  if (userAgent.includes('Android') && userAgent.includes('Firefox/')) {
    return 'firefox-android';
  }
  if (/Chrome\/|Chromium\//.test(userAgent)) {
    return 'browser-menu';
  }
  return 'unsupported';
}
