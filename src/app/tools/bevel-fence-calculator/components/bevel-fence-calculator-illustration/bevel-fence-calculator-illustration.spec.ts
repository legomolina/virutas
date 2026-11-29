import { expectNoAxeViolations } from '../../../../../testing/expect-no-axe-violations';
import { hardCodedColours, renderIllustration } from '../../../../../testing/render-illustration';
import { BevelFenceCalculatorIllustration } from './bevel-fence-calculator-illustration';

describe('BevelFenceCalculatorIllustration', () => {
  it('is a 112×40 SVG, the size the Tool card reserves for it', async () => {
    const { svg } = await renderIllustration(BevelFenceCalculatorIllustration);

    expect(svg?.getAttribute('viewBox')).toBe('0 0 112 40');
    expect(svg?.getAttribute('width')).toBe('112');
    expect(svg?.getAttribute('height')).toBe('40');
  });

  it('is decorative: hidden from assistive technology, with no text alternative', async () => {
    const { svg } = await renderIllustration(BevelFenceCalculatorIllustration);

    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(svg?.querySelectorAll('title, desc, text')).toHaveLength(0);
  });

  // Stylelint keeps the stylesheet to colour tokens; this keeps colours out of the markup.
  it('sets no colour in its markup, leaving every colour to its stylesheet', async () => {
    const { svg } = await renderIllustration(BevelFenceCalculatorIllustration);

    expect(svg?.querySelectorAll('*').length).toBeGreaterThan(0);
    expect(hardCodedColours(svg!)).toEqual([]);
  });

  it('has no accessibility violations', async () => {
    const { root } = await renderIllustration(BevelFenceCalculatorIllustration);

    await expectNoAxeViolations(root);
  });
});
