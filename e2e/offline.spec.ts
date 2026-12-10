import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import en from '../public/i18n/en.json';
import es from '../public/i18n/es.json';
import { TOOLS } from '../src/app/core/tool-registry/tools';
import type { AppPage } from '../src/testing/tool-pages';
import { toolPages, translationAt } from '../src/testing/tool-pages';
import { jobLinkTo } from './job-link';

/*
 * Runs only in the `offline` project, against a production build with service
 * workers allowed (see playwright.config.ts): after one visit with a
 * connection, the whole app works offline (ADR 0006).
 */

/**
 * The pages to open offline, as `translations` names them: the home page, the
 * Settings page and every Tool in the registry. Only the home page is opened
 * online, so the others must come from the precache.
 */
function offlinePages(translations: unknown): AppPage[] {
  const settings = translationAt(translations, 'settings.title');
  if (settings === undefined) {
    throw new Error('The Settings page has no translated title at "settings.title".');
  }
  return [
    { path: '/', heading: 'Virutas' },
    { path: '/settings', heading: settings },
    ...toolPages(TOOLS, translations),
  ];
}

const LANGUAGES = [
  { locale: 'en-US', lang: 'en', pages: offlinePages(en) },
  { locale: 'es-ES', lang: 'es', pages: offlinePages(es) },
] as const;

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
  expect(files).toEqual(
    expect.arrayContaining([
      '/manifest.webmanifest',
      '/icon-192.png',
      '/icon-512.png',
      '/icon-maskable-192.png',
      '/icon-maskable-512.png',
    ]),
  );
  expect(files).not.toContain('/og-image.png');
  expect(files).not.toContain('/sitemap.xml');
  expect(files).not.toContain('/robots.txt');
});

for (const { locale, lang, pages } of LANGUAGES) {
  test.describe(`${locale} browser`, () => {
    test.use({ locale });

    test(`opens the home page, Settings and every Tool offline in ${lang} after one visit`, async ({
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

test.describe('a Job Link', () => {
  // Read by its English names, in millimetres.
  test.use({ locale: 'en-GB' });

  test('opens offline after one visit', async ({ context, page, request }) => {
    // Only the home page is visited online: the Cut Optimizer has not been opened yet.
    await page.goto('/');
    await waitUntilPrecached(page, await precachedFiles(request));

    await context.setOffline(true);
    await page.goto(jobLinkTo());

    await expect(page.getByRole('radio', { name: 'Sheet' })).toBeChecked();
    await expect(
      page
        .getByRole('region', { name: 'Cut List' })
        .getByRole('group', { name: 'Part 1' })
        .getByLabel('Name (optional)'),
    ).toHaveValue('shelf');
    await expect(page.getByRole('region', { name: 'Cutting Plan' })).toContainText('1 in total');
    await expect(page).toHaveURL(/\/cut-optimizer$/);
  });
});
