# Guided Install from the site header

Installing Virutas through the browser alone (ADR 0006) left most woodworkers unaware it could be installed: Chromium hides it in a menu or an address-bar icon, and iOS hides it in the Share sheet. The site now offers its own **Install** entry in the header and the Menu, which opens a dialog that either triggers the browser's install prompt or shows the steps for the woodworker's browser. This supersedes the "Install through the browser" point of ADR 0006. Decided in a grilling session on 2026-12-02 (#216).

## Decision

- **One entry, on demand.** An Install button in the site header (next to Settings) and in the Menu, shown on every page. It is hidden while Virutas runs installed (`display-mode: standalone`, or `navigator.standalone` on iOS) and once the browser reports it installed (`appinstalled`). The dialog opens only when the woodworker asks: no automatic banner, no delayed prompt, and nothing is remembered about a dismissed dialog.
- **The dialog picks one Install method** for the browser it runs in:
  1. **Browser prompt**: when `beforeinstallprompt` has fired (Chrome, Edge, Samsung Internet, Opera), an Install button that calls `prompt()`. Accepted: the dialog closes, the header entry goes away and a toast confirms it. Dismissed: the event cannot be reused, so the dialog falls back to the browser-menu steps until the browser fires it again.
  2. **iOS and iPadOS** (any browser, iOS 16.4+; an iPad asking for the desktop site reports itself as a Mac): Share, then "Add to Home Screen".
  3. **Safari on macOS 14+**: File, then "Add to Dock".
  4. **Firefox for Android**: the browser menu, then "Install" / "Add to Home screen".
  5. **Chromium without the event yet**: the browser-menu steps.
  6. **No install support** (such as Firefox on desktop): says this browser cannot install apps, that Virutas still works offline in the browser, and that Chrome or Edge can install it.
- **The browser prompt is captured at start-up** in `core/`, before any page asks for it, because `beforeinstallprompt` fires once, early.
- **Choosing the method is a pure function** of the user agent, the platform, touch support and whether the event has fired, so every browser is covered by unit tests without a real one.

## Considered Options

- **Keep installing through the browser only** (ADR 0006): no code, but woodworkers rarely find it, and Virutas is most useful installed in the shop, where there is no signal.
- **A third-party install prompt library** (e.g. `pwa-install-prompt`): it only tells iOS apart from everything else, ships its own markup and styles outside the design system, and opens from a URL hash.
- **An automatic banner on the first visit**: more installs, but it interrupts a woodworker in the middle of a Job.

## Consequences

- The instructions name browser menus and their wording, which browsers change. They need checking when a supported browser changes its install flow.
