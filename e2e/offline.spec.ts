import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import en from '../public/i18n/en.json';
import es from '../public/i18n/es.json';
import { TOOLS } from '../src/app/core/tool-registry/tools';
import type { AppPage } from '../src/testing/tool-pages';
import { toolPages } from '../src/testing/tool-pages';

/*
 * Runs only in the `offline` project, against a production build with service
 * workers allowed (see playwright.config.ts): after one visit with a
 * connection, the whole app works offline (ADR 0006).
 */

/** The home page and every Tool in the registry, as each language shows them. */
const LANGUAGES = [
  {
    locale: 'en-US',
    lang: 'en',
    pages: [{ path: '/', heading: 'Virutas' }, ...toolPages(TOOLS, en)],
  },
  {
    locale: 'es-ES',
    lang: 'es',
    pages: [{ path: '/', heading: 'Virutas' }, ...toolPages(TOOLS, es)],
  },
] as const satisfies readonly { locale: string; lang: string; pages: readonly AppPage[] }[];

/** Every file the service worker precaches, read from the manifest the build generates. */
async function precachedFiles(request: APIRequestContext): Promise<string[]> {
  const response = await request.get('/ngsw.json?ngsw-bypass=true');
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as { hashTable: Record<string, string> };
  return Object.keys(manifest.hashTable);
}

/** Waits until the service worker has downloaded every file it precaches, not just registered. */
async function waitUntilPrecached(page: Page, files: readonly string[]): Promise<void> {
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await expect
    .poll(
      async () =>
        page.evaluate(async (urls) => {
          const missing: string[] = [];
          for (const url of urls) {
            if ((await caches.match(url)) === undefined) {
              missing.push(url);
            }
          }
          return missing;
        }, files),
      { message: 'files not precached yet', timeout: 30_000 },
    )
    .toEqual([]);
}

test('precaches the app but not the files only search engines and link previews use', async ({
  request,
}) => {
  const files = await precachedFiles(request);

  expect(files).toContain('/index.html');
  expect(files).not.toContain('/og-image.png');
  expect(files).not.toContain('/sitemap.xml');
  expect(files).not.toContain('/robots.txt');
});

for (const { locale, lang, pages } of LANGUAGES) {
  test.describe(`${locale} browser`, () => {
    test.use({ locale });

    test(`opens the home page and every Tool offline in ${lang} after one visit`, async ({
      context,
      page,
      request,
    }) => {
      const failedRequests: string[] = [];
      page.on('requestfailed', (failed) => {
        failedRequests.push(failed.url());
      });
      // Only the home page is visited online: no Tool has been opened yet.
      await page.goto('/');
      await waitUntilPrecached(page, await precachedFiles(request));

      await context.setOffline(true);

      for (const { path, heading } of pages) {
        await test.step(path, async () => {
          await page.goto(path);

          await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
          await expect(page.locator('html')).toHaveAttribute('lang', lang);
        });
      }
      expect(failedRequests).toEqual([]);
    });
  });
}
