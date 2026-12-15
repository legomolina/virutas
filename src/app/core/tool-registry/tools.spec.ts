import { reflectComponentType } from '@angular/core';
import en from '../../../../public/i18n/en.json';
import es from '../../../../public/i18n/es.json';
import { translationAt } from '../../../testing/tool-pages';
import type { Lang } from '../i18n/langs';
import { LANGS } from '../i18n/langs';
import { toolRoutes } from './tool-routes';
import { TOOLS } from './tools';

const TRANSLATIONS: Readonly<Record<Lang, unknown>> = { en, es };

describe('the Tool registry', () => {
  // The keys are plain strings, invisible to `pnpm i18n:check`: check them here.
  it("has every Tool's name and description translated in every language", () => {
    const untranslated = TOOLS.flatMap(({ nameKey, descriptionKey }) => [nameKey, descriptionKey])
      .flatMap((key) => LANGS.map((lang) => ({ lang, key })))
      .filter(({ lang, key }) => translationAt(TRANSLATIONS[lang], key) === undefined)
      .map(({ lang, key }) => `${lang}: ${key}`);

    expect(untranslated).toEqual([]);
  });

  it('gives every Tool its own kebab-case route', () => {
    expect(() => toolRoutes(TOOLS)).not.toThrow();
  });

  it('gives every Tool its own illustration component, for its card on the home page', async () => {
    const illustrations = await Promise.all(
      TOOLS.map(async (tool) => ({
        path: tool.path,
        selector: reflectComponentType(await tool.loadIllustration())?.selector,
      })),
    );

    expect(illustrations).toEqual([
      { path: 'unit-converter', selector: 'wt-unit-converter-illustration' },
      { path: 'bevel-fence-calculator', selector: 'wt-bevel-fence-calculator-illustration' },
      { path: 'cut-optimizer', selector: 'wt-cut-optimizer-illustration' },
      { path: 'polygon-calculator', selector: 'wt-polygon-calculator-illustration' },
    ]);
  });
});
