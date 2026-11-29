import { expect, test } from '@playwright/test';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

interface Manifest {
  name: string;
  short_name: string;
  description: string;
  display: string;
  start_url: string;
  scope: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
}

/** A PNG's size, read from its IHDR chunk. */
function pngSize(body: Buffer): { width: number; height: number } {
  return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

test('index.html links the web app manifest', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    'manifest.webmanifest',
  );
});

test('the manifest makes Virutas installable and standalone', async ({ page, request }) => {
  await page.goto('/');
  const description = await page.locator('meta[name="description"]').getAttribute('content');

  const response = await request.get('/manifest.webmanifest');

  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as Manifest;
  expect(manifest).toMatchObject({
    name: 'Virutas',
    short_name: 'Virutas',
    display: 'standalone',
    start_url: '/',
    scope: '/',
    background_color: '#f7f1e8',
    theme_color: '#f7f1e8',
  });
  // index.html is served before the app replaces its description on other pages; on `/` they match.
  expect(manifest.description).toBe(description);
});

test('the manifest lists the 192, 512 and maskable icons, and each is served at its size', async ({
  request,
}) => {
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as Manifest;

  const icons = manifest.icons.map(({ src, sizes, type, purpose }) => ({
    src,
    sizes,
    type,
    purpose,
  }));
  expect(icons).toEqual([
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ]);
  for (const { src, sizes } of manifest.icons) {
    const icon = await request.get(src);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()['content-type'], src).toMatch(/^image\/png/);
    const [width, height] = sizes.split('x').map(Number);
    expect(pngSize(await icon.body()), src).toEqual({ width, height });
  }
});

test('the theme colour follows the colour scheme', async ({ page }) => {
  await page.goto('/');

  const light = page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]');
  const dark = page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]');
  await expect(light).toHaveAttribute('content', '#f7f1e8');
  await expect(dark).toHaveAttribute('content', '#1b1713');
});
