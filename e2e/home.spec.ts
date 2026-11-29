import { expect, test } from '@playwright/test';
import { TOOLS } from '../src/app/core/tool-registry/tools';

test.use({ locale: 'en-US' });

test('each Tool card shows its illustration in the 112×40 reserved for it, so nothing shifts as it loads', async ({
  page,
}) => {
  // Hold back the illustrations' lazy-loaded scripts, found by their component selectors (chunk
  // names change with every build). If none matches, nothing is held and the count check below
  // goes red.
  let releaseIllustrations = (): void => undefined;
  const illustrationsHeld = new Promise<void>((resolve) => {
    releaseIllustrations = resolve;
  });
  let held = 0;
  await page.route('**/*.js', async (route) => {
    const response = await route.fetch();
    if (/wt-[a-z-]+-illustration/u.test(await response.text())) {
      held += 1;
      await illustrationsHeld;
    }
    await route.fulfill({ response });
  });

  const cards = page.getByRole('main').getByRole('listitem');
  const slots = cards.locator('a > div');
  let namesBefore: number[];
  try {
    await page.goto('/');
    await expect(cards).toHaveCount(TOOLS.length);
    await expect(slots.locator('svg')).toHaveCount(0);
    await expect.poll(() => held).toBeGreaterThan(0);
    namesBefore = await cards
      .getByRole('heading', { level: 2 })
      .evaluateAll((headings) => headings.map((heading) => heading.getBoundingClientRect().top));
  } finally {
    // Never leave the held scripts hanging, even when a check above fails.
    releaseIllustrations();
  }

  await expect(slots.locator('svg')).toHaveCount(TOOLS.length);
  const namesAfter = await cards
    .getByRole('heading', { level: 2 })
    .evaluateAll((headings) => headings.map((heading) => heading.getBoundingClientRect().top));
  expect(namesAfter).toEqual(namesBefore);
  for (const svg of await slots.locator('svg').all()) {
    expect(await svg.boundingBox()).toMatchObject({ width: 112, height: 40 });
  }
  // Scripts still in flight when the test ends would otherwise be read after they are disposed.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a Tool card puts its illustration 16px above the name, and the name 8px above the description', async ({
  page,
}) => {
  await page.goto('/');
  const card = page.getByRole('main').getByRole('listitem').first().getByRole('link');
  // The illustration's slot, not the arrow icon by "Open".
  const drawing = card.locator(':scope > div svg');
  await expect(drawing).toBeVisible();

  const [illustration, name, description] = await Promise.all(
    [drawing, card.getByRole('heading', { level: 2 }), card.locator('p')].map(async (part) =>
      part.boundingBox(),
    ),
  );

  // Within half a pixel: text boxes can land on fractional pixels.
  expect(name!.y - (illustration!.y + illustration!.height)).toBeCloseTo(16, 0);
  expect(description!.y - (name!.y + name!.height)).toBeCloseTo(8, 0);
});
