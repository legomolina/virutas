# Installable and offline with the Angular service worker

Virutas is used in the shop, where there is often no mobile signal or Wi-Fi. The app is an installable PWA that works fully offline: on the first visit with a connection, `@angular/service-worker` (set up with `@angular/pwa`) downloads the whole app, so every Tool works offline afterwards, including those never opened. A new version is applied only when the woodworker reloads, never by the app on its own, because reloading clears the Job in progress. Decided in a grilling session on 2026-11-29 (#179).

## Decision

- **Precache everything the app needs**: the app shell, every Tool's lazy chunks, the English and Spanish translation files, fonts and icons. Files that only serve search engines and link previews (`og-image.png`, `sitemap.xml`, `robots.txt`) are left out. Caching only what was visited would leave a Tool broken in the shop because it was never opened at home.
- **Production builds only.** The service worker is registered in production builds, so in production and in every PR preview, and never by the dev server (`pnpm start`). End-to-end tests block service workers, so a cache never hides a failure, except a dedicated test that goes offline and opens every Tool in the registry.
- **New versions: the woodworker decides.** The service worker checks for updates when the app starts and whenever it comes back to the foreground (`visibilitychange`); offline, the check fails silently. A downloaded version is offered in a toast with a Reload action, and the toast says that reloading clears the current Job. A dismissed toast leaves the new version to be applied the next time the app is opened. The one exception is an unrecoverable service worker state, which can only be resolved by reloading.
- **Install through the browser.** _Superseded by ADR 0009 (Guided Install from the site header)._ ~~No install button of our own: `beforeinstallprompt` exists only in Chromium and iOS has no install API.~~ The web app manifest is static and in English (`name` "Virutas", `display: standalone`, `start_url` and `scope` `/`), with `theme-color` per colour scheme set in `index.html`. The install icons, including maskable ones, come from the design system artifact.
- **No offline indicator.** Everything works offline, so there is nothing to warn about.

## Considered Options

- **A hand-written service worker**: no dependency, but we would maintain cache versioning, integrity checks and clean-up ourselves. A broken worker can trap users on an old version.
- **Workbox**: flexible, but a second toolchain next to the Angular build that adds nothing this static app needs.
- **Applying new versions silently on the next launch**: no UI needed, but a woodworker could keep an old version for days in an installed app that is never closed.
- **Reloading automatically when a new version is ready**: always current, but it throws away the Job in progress, which is not saved (ADR 0005).

## Consequences

- Removing the service worker later needs a deliberate retirement (Angular's `safety-worker.js`), not just deleting it, or installed copies keep serving the old version.
- The "reloading clears the current Job" wording stays only until the Job in progress is saved; that is a separate decision that revisits ADR 0005.
