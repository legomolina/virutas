import { expectNoAxeViolations } from '../../../../../testing/expect-no-axe-violations';
import { hardCodedColours, renderIllustration } from '../../../../../testing/render-illustration';
import { UnitConverterIllustration } from './unit-converter-illustration';

describe('UnitConverterIllustration', () => {
  it('draws a tape measure at the 112×40 the Tool card reserves for it', async () => {
    const { svg } = await renderIllustration(UnitConverterIllustration);

    expect(svg?.getAttribute('viewBox')).toBe('0 0 112 40');
    expect(svg?.getAttribute('width')).toBe('112');
    expect(svg?.getAttribute('height')).toBe('40');
  });

  it('is decorative: hidden from assistive technology, with no text alternative', async () => {
    const { svg } = await renderIllustration(UnitConverterIllustration);

    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(svg?.querySelectorAll('title, desc, text')).toHaveLength(0);
  });

  it('takes every colour from a token, so it follows the theme', async () => {
    const { svg } = await renderIllustration(UnitConverterIllustration);

    expect(svg?.querySelectorAll('*').length).toBeGreaterThan(0);
    expect(hardCodedColours(svg!)).toEqual([]);
  });

  it('has no accessibility violations', async () => {
    const { root } = await renderIllustration(UnitConverterIllustration);

    await expectNoAxeViolations(root);
  });
});
