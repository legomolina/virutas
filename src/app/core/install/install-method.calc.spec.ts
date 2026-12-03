import { installMethod } from './install-method.calc';
import type { InstallMethod } from './install-method.calc';

/** Real user agent strings, with the `navigator.platform` and `maxTouchPoints` each browser reports. */
const BROWSERS = {
  iPhoneSafari: {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  },
  iPhoneChrome: {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  },
  iPhoneFirefox: {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
    platform: 'iPhone',
    maxTouchPoints: 5,
  },
  iPadSafari: {
    userAgent:
      'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPad',
    maxTouchPoints: 5,
  },
  // An iPad asking for the desktop site: the same user agent and platform as Safari on a Mac.
  iPadSafariDesktopSite: {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
  },
  macSafari17: {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 0,
  },
  macSafari16: {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 0,
  },
  macChrome: {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    platform: 'MacIntel',
    maxTouchPoints: 0,
  },
  macFirefox: {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:127.0) Gecko/20100101 Firefox/127.0',
    platform: 'MacIntel',
    maxTouchPoints: 0,
  },
  androidFirefox: {
    userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
    platform: 'Linux armv81',
    maxTouchPoints: 5,
  },
  androidChrome: {
    userAgent:
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv81',
    maxTouchPoints: 5,
  },
  androidSamsungInternet: {
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv81',
    maxTouchPoints: 5,
  },
  windowsChrome: {
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    platform: 'Win32',
    maxTouchPoints: 0,
  },
  // A touch-screen laptop: touch alone never makes it an iPad.
  windowsEdgeTouch: {
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
    platform: 'Win32',
    maxTouchPoints: 10,
  },
  windowsOpera: {
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 OPR/111.0.0.0',
    platform: 'Win32',
    maxTouchPoints: 0,
  },
  windowsFirefox: {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
    platform: 'Win32',
    maxTouchPoints: 0,
  },
  // GNOME Web reports itself as Safari, but runs on Linux, which has no Dock.
  linuxGnomeWeb: {
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
  },
  linuxFirefox: {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
  },
} as const;

type Browser = keyof typeof BROWSERS;

function methodIn(browser: Browser, promptAvailable = false): InstallMethod {
  return installMethod({ ...BROWSERS[browser], promptAvailable });
}

describe('installMethod', () => {
  describe('with the browser prompt available', () => {
    // Whatever else the browser is, as no other method can install in one step.
    it.each<Browser>([
      'iPhoneSafari',
      'macSafari17',
      'androidFirefox',
      'androidChrome',
      'windowsChrome',
      'windowsEdgeTouch',
      'androidSamsungInternet',
      'windowsOpera',
      'macChrome',
    ])('is the browser prompt in %s', (browser) => {
      expect(methodIn(browser, true)).toBe('prompt');
    });
  });

  describe('on iOS and iPadOS', () => {
    it.each<Browser>(['iPhoneSafari', 'iPhoneChrome', 'iPhoneFirefox', 'iPadSafari'])(
      'is the iOS steps in %s, whatever the browser',
      (browser) => {
        expect(methodIn(browser)).toBe('ios');
      },
    );

    it('is the iOS steps on an iPad asking for the desktop site, which reports itself as a Mac', () => {
      expect(methodIn('iPadSafariDesktopSite')).toBe('ios');
    });
  });

  describe('on a Mac', () => {
    it('is the Add to Dock steps in Safari 17, the Safari of macOS 14', () => {
      expect(methodIn('macSafari17')).toBe('mac-safari');
    });

    it('is the Add to Dock steps in later Safari versions', () => {
      expect(
        installMethod({
          userAgent:
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
          platform: 'MacIntel',
          maxTouchPoints: 0,
          promptAvailable: false,
        }),
      ).toBe('mac-safari');
    });

    it('cannot install in Safari 16, which has no Add to Dock', () => {
      expect(methodIn('macSafari16')).toBe('unsupported');
    });

    it('is the browser-menu steps in Chrome without the prompt', () => {
      expect(methodIn('macChrome')).toBe('browser-menu');
    });

    it('cannot install in Firefox', () => {
      expect(methodIn('macFirefox')).toBe('unsupported');
    });
  });

  describe('on Android', () => {
    it('is the Firefox for Android steps in Firefox', () => {
      expect(methodIn('androidFirefox')).toBe('firefox-android');
    });

    it.each<Browser>(['androidChrome', 'androidSamsungInternet'])(
      'is the browser-menu steps in %s without the prompt',
      (browser) => {
        expect(methodIn(browser)).toBe('browser-menu');
      },
    );
  });

  describe('on Windows and Linux', () => {
    it.each<Browser>(['windowsChrome', 'windowsEdgeTouch', 'windowsOpera'])(
      'is the browser-menu steps in %s without the prompt',
      (browser) => {
        expect(methodIn(browser)).toBe('browser-menu');
      },
    );

    it.each<Browser>(['windowsFirefox', 'linuxFirefox'])('cannot install in %s', (browser) => {
      expect(methodIn(browser)).toBe('unsupported');
    });

    it('never shows the Add to Dock steps off a Mac, even to a browser that reports itself as Safari', () => {
      expect(methodIn('linuxGnomeWeb')).toBe('unsupported');
    });
  });

  it('cannot install in a browser it does not know', () => {
    expect(
      installMethod({ userAgent: '', platform: '', maxTouchPoints: 0, promptAvailable: false }),
    ).toBe('unsupported');
  });
});
