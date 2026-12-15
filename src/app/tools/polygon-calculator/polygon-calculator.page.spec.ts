import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { SettingsStore } from '../../core/settings/settings-store';
import polygonEn from '../../../../public/i18n/polygon-calculator/en.json';
import polygonEs from '../../../../public/i18n/polygon-calculator/es.json';
import { expectNoAxeViolations } from '../../../testing/expect-no-axe-violations';
import { translocoTesting } from '../../../testing/transloco-testing';
import PolygonCalculatorPage from './polygon-calculator.page';

type Fixture = ComponentFixture<PolygonCalculatorPage>;

function render(): Fixture {
  TestBed.configureTestingModule({
    imports: [
      translocoTesting({
        'polygon-calculator/en': polygonEn,
        'polygon-calculator/es': polygonEs,
      }),
    ],
  });
  TestBed.inject(SettingsStore).setUnitSystem('metric');
  return TestBed.createComponent(PolygonCalculatorPage);
}

function root(fixture: Fixture): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function input(fixture: Fixture, name: string): HTMLInputElement {
  return root(fixture).querySelector<HTMLInputElement>(`#${name}`)!;
}

async function type(fixture: Fixture, name: string, text: string): Promise<void> {
  await fixture.whenStable();
  const field = input(fixture, name);
  field.value = text;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

async function choose(
  fixture: Fixture,
  value: 'outer' | 'inner' | 'polygon' | 'circle',
): Promise<void> {
  await fixture.whenStable();
  root(fixture).querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!.click();
  await fixture.whenStable();
}

/** The hexagonal frame of #275: Outer Length 300, Width 50. */
async function hexagon(fixture: Fixture): Promise<void> {
  await type(fixture, 'length', '300');
  await type(fixture, 'width', '50');
}

/** Each result section with rows, as its heading and the label/value pairs under it. */
function rows(fixture: Fixture): Record<string, string[][]> {
  return Object.fromEntries(
    [...root(fixture).querySelectorAll('section')]
      .filter((section) => section.querySelector('dl') !== null)
      .map((section) => [
        section.querySelector('h2')?.textContent.trim() ?? '',
        [...section.querySelectorAll('dl > div')].map((row) => [
          row.querySelector('dt')!.textContent.trim(),
          row.querySelector('dd')!.textContent.trim(),
        ]),
      ]),
  );
}

/**
 * The heading and paragraphs of the region named after the Mitre Angle, in order; empty while
 * there is no such region.
 */
function anglePanel(fixture: Fixture): string[] {
  return [
    ...root(fixture).querySelectorAll('section[aria-labelledby="mitre-angle-heading"] :is(h2, p)'),
  ].map((element) => element.textContent.replace(/\s+/gu, ' ').trim());
}

function copyButtonNames(fixture: Fixture): string[] {
  return [...root(fixture).querySelectorAll('button')].map(
    (button) => button.getAttribute('aria-label') ?? '',
  );
}

function alerts(fixture: Fixture): string[] {
  return [...root(fixture).querySelectorAll('[role="alert"]')].map((a) => a.textContent.trim());
}

function hint(fixture: Fixture, name: string): string | undefined {
  return root(fixture).querySelector(`#${name}-hint`)?.textContent.trim();
}

function drawing(fixture: Fixture): SVGElement {
  return root(fixture).querySelector('figure svg')!;
}

/** The outlined Segment's thickness in the drawing, across its outer and inner sides. */
function drawnThickness(fixture: Fixture): number {
  const [, outerLeft, innerLeft] = drawing(fixture)
    .querySelector('polygon.outlined')!
    .getAttribute('points')!
    .split(' ')
    .map((pair) => Number(pair.split(',')[1]));
  return outerLeft - innerLeft;
}

function drawnTexts(fixture: Fixture): string[] {
  return [...drawing(fixture).querySelectorAll('text')].map((text) => text.textContent.trim());
}

function caption(fixture: Fixture): string {
  return root(fixture).querySelector('figcaption')!.textContent.trim();
}

function setLanguage(language: 'en' | 'es'): void {
  TestBed.inject(TranslocoService).setActiveLang(language);
}

describe('PolygonCalculatorPage', () => {
  it("shows the Tool's name as its only h1, in English and Spanish", async () => {
    const fixture = render();
    await fixture.whenStable();
    const headings = (): string[] =>
      [...root(fixture).querySelectorAll('h1')].map((h1) => h1.textContent.trim());

    expect(headings()).toEqual(['Polygon Calculator']);

    setLanguage('es');
    await fixture.whenStable();

    expect(headings()).toEqual(['Calculadora de polígonos']);
  });

  it('introduces the Tool', async () => {
    const fixture = render();
    await fixture.whenStable();

    expect(root(fixture).textContent).toContain(
      'Work out the angle and the size of identical Segments joined end to end',
    );
  });

  it('opens on 360° and 6 Segments, the Outer Length given and the lengths empty', async () => {
    const fixture = render();
    await fixture.whenStable();

    expect(
      ['arc-angle', 'segments', 'length', 'width'].map((name) => input(fixture, name).value),
    ).toEqual(['360', '6', '', '']);
    expect(
      root(fixture).querySelector<HTMLInputElement>('input[type="radio"][value="outer"]')!.checked,
    ).toBe(true);
    expect(root(fixture).querySelector('label[for="length"]')!.textContent.trim()).toBe(
      'Outer Length',
    );
  });

  it('shows no result and no message while either length is empty', async () => {
    const fixture = render();
    const nothingShown = (): unknown => ({
      angle: anglePanel(fixture),
      rows: root(fixture).querySelectorAll('dl > div').length,
      headings: root(fixture).querySelectorAll('h2:not(#job-settings-title)').length,
      copy: copyButtonNames(fixture),
      alerts: alerts(fixture),
    });
    const nothing = { angle: [], rows: 0, headings: 0, copy: [], alerts: [] };

    await type(fixture, 'length', '300');
    expect(nothingShown()).toEqual(nothing);

    await type(fixture, 'length', '');
    await type(fixture, 'width', '50');
    expect(nothingShown()).toEqual(nothing);
  });

  it('works out the hexagonal frame from its Outer Length', async () => {
    const fixture = render();
    await hexagon(fixture);

    expect(anglePanel(fixture)).toEqual([
      'Mitre Angle',
      '30°',
      'Set it on your saw’s mitre scale, where 0° is a square Cut. Cut both ends of every Segment at it.',
    ]);
    expect(rows(fixture)).toEqual({
      'Each Segment': [['Inner Length', '≈ 242.3 mm']],
      'The whole figure': [
        ['Diameter through the outer corners', '600 mm'],
        ['Size across flats', '≈ 519.6 mm'],
      ],
      'Board length': [['One board', '≈ 1679.9 mm']],
    });
  });

  it('works out the same frame from its Inner Length', async () => {
    const fixture = render();
    await choose(fixture, 'inner');
    await type(fixture, 'length', '242.26');
    await type(fixture, 'width', '50');

    expect(root(fixture).querySelector('label[for="length"]')!.textContent.trim()).toBe(
      'Inner Length',
    );
    // 242.26 is itself rounded, so the Outer Length is not exactly 300.
    expect(rows(fixture)['Each Segment']).toEqual([['Outer Length', '≈ 300 mm']]);
  });

  it('has no size across flats for an arch or an odd number of Segments', async () => {
    const fixture = render();
    await hexagon(fixture);
    await type(fixture, 'arc-angle', '180');
    await type(fixture, 'segments', '4');

    expect(anglePanel(fixture)[1]).toBe('22.5°');
    expect(rows(fixture)['The whole figure'].map(([label]) => label)).toEqual([
      'Diameter through the outer corners',
    ]);

    await type(fixture, 'arc-angle', '360');
    await type(fixture, 'segments', '5');

    expect(rows(fixture)['The whole figure']).toHaveLength(1);
  });

  it('shows the exact angle when one decimal rounds it', async () => {
    const fixture = render();
    await hexagon(fixture);
    await type(fixture, 'segments', '16');

    expect(anglePanel(fixture).slice(1, 3)).toEqual(['11.3°', 'Exactly 11.25°']);
  });

  it('warns above 45° and gives the complement', async () => {
    const fixture = render();
    await type(fixture, 'segments', '3');
    await type(fixture, 'length', '300');
    await type(fixture, 'width', '10');

    expect(anglePanel(fixture)).toEqual([
      'Mitre Angle',
      '60°',
      'Set it on your saw’s mitre scale, where 0° is a square Cut. Cut both ends of every Segment at it.',
      'Most saws stop at 45°. Cut it at the complement, 30°, with the Segment standing on edge, or use a jig.',
    ]);
  });

  it('shows lengths in the Unit System from Settings, with the Imperial precision', async () => {
    const fixture = render();
    TestBed.inject(SettingsStore).setUnitSystem('imperial');
    TestBed.inject(SettingsStore).setImperialPrecision(16);
    await type(fixture, 'length', '12');
    await type(fixture, 'width', '2');

    // 12" across a hexagon's corners is 24"; across flats 20.78", ≈ 20 13/16".
    expect(rows(fixture)['The whole figure']).toEqual([
      ['Diameter through the outer corners', '24"'],
      ['Size across flats', '≈ 20 13/16"'],
    ]);
  });

  it('shows results with a decimal comma in Spanish', async () => {
    const fixture = render();
    setLanguage('es');
    await hexagon(fixture);
    await type(fixture, 'segments', '16');

    expect(anglePanel(fixture).slice(0, 3)).toEqual([
      'Ángulo de inglete',
      '11,3°',
      'Exactamente 11,25°',
    ]);
    expect(Object.keys(rows(fixture))).toEqual([
      'Cada segmento',
      'La figura entera',
      'Longitud de tabla',
    ]);
  });

  describe('the Upright Assembly', () => {
    async function assemble(fixture: Fixture, value: 'flat' | 'upright'): Promise<void> {
      await fixture.whenStable();
      root(fixture)
        .querySelector<HTMLInputElement>(`input[type="radio"][name="assembly"][value="${value}"]`)!
        .click();
      await fixture.whenStable();
    }

    function labelOf(fixture: Fixture, name: string): string | undefined {
      return root(fixture).querySelector(`label[for="${name}"]`)?.textContent.trim();
    }

    it('opens on Flat and offers Flat and Upright with a hint for each', async () => {
      const fixture = render();
      await fixture.whenStable();
      const radios = [
        ...root(fixture).querySelectorAll<HTMLInputElement>('input[type="radio"][name="assembly"]'),
      ];

      expect(radios.map((radio) => [radio.value, radio.checked])).toEqual([
        ['flat', true],
        ['upright', false],
      ]);
      expect(hint(fixture, 'assembly')).toBe(
        'Flat: the Segments lie in one plane, joined by Mitre Cuts, like a frame or a ring.',
      );

      await assemble(fixture, 'upright');

      expect(hint(fixture, 'assembly')).toBe(
        'Upright: the Segments are the walls, joined by Bevel Cuts, like a box. Circle is only for Flat.',
      );
    });

    it('takes the Thickness in place of the Width', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');

      expect(labelOf(fixture, 'width')).toBe('Thickness');
      expect(hint(fixture, 'width')).toBe('Of the board: the walls of the box.');
    });

    it('keeps the typed values when the Assembly changes', async () => {
      const fixture = render();
      await hexagon(fixture);
      await assemble(fixture, 'upright');

      expect(input(fixture, 'width').value).toBe('50');
      expect(rows(fixture)['Each Segment']).toEqual([['Inner Length', '≈ 242.3 mm']]);
    });

    it('gives a Bevel Angle with its own hint, in place of the Mitre Angle', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await type(fixture, 'segments', '8');
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '19');

      expect(anglePanel(fixture)).toEqual([
        'Bevel Angle',
        '22.5°',
        'Set it on your saw’s bevel scale, where 0° is an upright blade. Cut both ends of every Segment at it.',
      ]);
      expect(copyButtonNames(fixture)[0]).toBe('Copy the Bevel Angle');
    });

    it('shows the exact value and the warning above 45° like the Mitre Angle', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await type(fixture, 'segments', '16');
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '19');

      expect(anglePanel(fixture).slice(0, 3)).toEqual(['Bevel Angle', '11.3°', 'Exactly 11.25°']);

      await type(fixture, 'segments', '3');

      expect(anglePanel(fixture).at(-1)).toBe(
        'Most saws stop at 45°. Cut it at the complement, 30°, with the Segment standing on edge, or use a jig.',
      );
    });

    it('works out the other length, the corner diameter and the size across flats', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await hexagon(fixture);

      expect(rows(fixture)).toEqual({
        'Each Segment': [['Inner Length', '≈ 242.3 mm']],
        'The whole figure': [
          ['Diameter through the outer corners', '600 mm'],
          ['Size across flats', '≈ 519.6 mm'],
        ],
        'Board length': [['One board', '≈ 1679.9 mm']],
      });
    });

    it('works out the Outer Length from the Inner Length given', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await choose(fixture, 'inner');
      await type(fixture, 'segments', '8');
      await type(fixture, 'length', '200');
      await type(fixture, 'width', '19');

      // Outer = Inner + 2 × 19 × tan 22.5° = 200 + 15.74.
      expect(rows(fixture)['Each Segment']).toEqual([['Outer Length', '≈ 215.7 mm']]);
    });

    it('reports a Thickness that is too large in Spanish', async () => {
      const fixture = render();
      setLanguage('es');
      await assemble(fixture, 'upright');
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '260');

      expect(alerts(fixture)).toEqual([
        'Con esta longitud exterior el grosor debe ser menor que 259,8 mm, o no queda longitud interior.',
      ]);
    });

    it('rejects a Thickness that leaves no Inner Length, on the Thickness', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '260');

      expect(alerts(fixture)).toEqual([
        'With this Outer Length the Thickness must be less than 259.8 mm, or there is no Inner Length.',
      ]);
      expect(input(fixture, 'width').getAttribute('aria-invalid')).toBe('true');
    });

    it('names the Thickness in the drawing and its caption', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await hexagon(fixture);

      expect(drawnTexts(fixture)).toContain('Thickness');
      expect(drawnTexts(fixture)).not.toContain('Width');
      expect(caption(fixture)).toBe(
        'Seen from above. The outlined Segment shows the angle, its Outer and Inner Length and its Thickness.',
      );
    });

    it('goes back to the Width and the Mitre Angle with Flat', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await hexagon(fixture);
      await assemble(fixture, 'flat');

      expect(labelOf(fixture, 'width')).toBe('Width');
      expect(anglePanel(fixture)[0]).toBe('Mitre Angle');
    });

    it('is in Spanish', async () => {
      const fixture = render();
      setLanguage('es');
      await assemble(fixture, 'upright');
      await type(fixture, 'segments', '8');
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '19');

      expect(labelOf(fixture, 'width')).toBe('Grosor');
      expect(anglePanel(fixture).slice(0, 2)).toEqual(['Ángulo de bisel', '22,5°']);
      expect(hint(fixture, 'assembly')).toBe(
        'De pie: los segmentos son las paredes, unidas con cortes a bisel, como una caja. Círculo solo existe con Tumbado.',
      );
    });

    it('has no accessibility violations', async () => {
      const fixture = render();
      await assemble(fixture, 'upright');
      await hexagon(fixture);

      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('field errors', () => {
    it('replaces the hint of the field at fault with its message', async () => {
      const fixture = render();
      await fixture.whenStable();
      expect(hint(fixture, 'arc-angle')).toBe('360° for a closed figure, less for an arch.');

      await type(fixture, 'arc-angle', '361');

      expect(alerts(fixture)).toEqual(['The Arc Angle must be above 0° and at most 360°.']);
      expect(hint(fixture, 'arc-angle')).toBeUndefined();
      expect(input(fixture, 'arc-angle').getAttribute('aria-invalid')).toBe('true');
      expect(input(fixture, 'arc-angle').getAttribute('aria-describedby')).toContain(
        'arc-angle-error',
      );
      expect(input(fixture, 'segments').getAttribute('aria-invalid')).toBeNull();
    });

    it('reports a 0° Arc Angle and one that cannot be read', async () => {
      const fixture = render();
      await type(fixture, 'arc-angle', '0');

      expect(alerts(fixture)).toEqual(['The Arc Angle must be above 0° and at most 360°.']);

      await type(fixture, 'arc-angle', 'round');

      expect(alerts(fixture)).toEqual(["That angle can't be read. Type degrees, like 180."]);
    });

    it('reports Segments that are not a whole number up to 100', async () => {
      const fixture = render();
      await type(fixture, 'segments', '101');

      expect(alerts(fixture)).toEqual(['The Segments must be a whole number from 1 to 100.']);
      expect(input(fixture, 'segments').getAttribute('aria-invalid')).toBe('true');

      await type(fixture, 'segments', 'six');

      expect(alerts(fixture)).toEqual([
        "That number can't be read. Type the number of Segments, like 6.",
      ]);
    });

    it('needs 3 Segments for a closed figure', async () => {
      const fixture = render();
      await type(fixture, 'segments', '2');

      expect(alerts(fixture)).toEqual(['A closed figure needs at least 3 Segments.']);
      expect(hint(fixture, 'segments')).toBeUndefined();
    });

    it('rejects Segments that turn through 180° or more', async () => {
      const fixture = render();
      await type(fixture, 'arc-angle', '180');
      await type(fixture, 'segments', '1');

      expect(alerts(fixture)).toEqual([
        'Each Segment would turn through 180° or more. Use more Segments or a smaller Arc Angle.',
      ]);
      expect(input(fixture, 'segments').getAttribute('aria-invalid')).toBe('true');
    });

    it('rejects a Width that leaves no Inner Length, with the limit', async () => {
      const fixture = render();
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '260');

      expect(alerts(fixture)).toEqual([
        'With this Outer Length the Width must be less than 259.8 mm, or there is no Inner Length.',
      ]);
      expect(input(fixture, 'width').getAttribute('aria-invalid')).toBe('true');
      expect(anglePanel(fixture)).toEqual([]);
      expect(rows(fixture)).toEqual({ '': [] });
    });

    it('reports a length that cannot be read or is not positive', async () => {
      const fixture = render();
      await type(fixture, 'length', 'long');
      await type(fixture, 'width', '0');

      expect(alerts(fixture)).toEqual([
        'That length can\'t be read. Try something like 89 mm, 3 1/2" or 6\' 4 1/4".',
        'A length must be greater than zero.',
      ]);
    });

    it('shows messages in Spanish', async () => {
      const fixture = render();
      setLanguage('es');
      await type(fixture, 'segments', '2');

      expect(alerts(fixture)).toEqual(['Una figura cerrada necesita al menos 3 segmentos.']);
    });

    it('has no accessibility violations with a message', async () => {
      const fixture = render();
      await type(fixture, 'length', '300');
      await type(fixture, 'width', '260');

      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('the drawing', () => {
    it('draws the board in proportion to the figure: twice the Width, twice as thick', async () => {
      const fixture = render();
      await hexagon(fixture);
      const narrow = drawnThickness(fixture);

      await type(fixture, 'width', '100');

      expect(drawnThickness(fixture)).toBeCloseTo(narrow * 2, 0);
    });

    it('shows the opening figure with dashes while the lengths are empty', async () => {
      const fixture = render();
      await fixture.whenStable();

      expect(drawing(fixture).querySelectorAll('polygon')).toHaveLength(6);
      expect(drawnTexts(fixture).filter((text) => text === '—')).toHaveLength(3);
      expect(caption(fixture)).toBe(
        'Seen from above. Type the figure’s sizes to see its Segments measured.',
      );
    });

    it('measures the outlined Segment once the figure is worked out', async () => {
      const fixture = render();
      await hexagon(fixture);

      expect(drawnTexts(fixture)).toEqual(
        expect.arrayContaining(['30°', '300 mm', '≈ 242.3 mm', '50 mm']),
      );
      expect(caption(fixture)).toBe(
        'Seen from above. The outlined Segment shows the angle, its Outer and Inner Length and its Width.',
      );
    });

    it('follows the figure as it changes', async () => {
      const fixture = render();
      await type(fixture, 'segments', '8');

      expect(drawing(fixture).querySelectorAll('polygon')).toHaveLength(8);
    });

    it('keeps the last valid figure while a value cannot be used', async () => {
      const fixture = render();
      await hexagon(fixture);
      const valid = drawnTexts(fixture);

      await type(fixture, 'segments', '2');
      expect(drawnTexts(fixture)).toEqual(valid);

      await type(fixture, 'segments', '6');
      await type(fixture, 'width', '260');
      expect(drawnTexts(fixture)).toEqual(valid);
    });

    it('keeps the opening figure when the first values typed cannot be used', async () => {
      const fixture = render();
      await type(fixture, 'segments', '200');

      expect(drawing(fixture).querySelectorAll('polygon')).toHaveLength(6);
    });
  });

  describe('copying', () => {
    function stubClipboard(writeText = vi.fn().mockResolvedValue(undefined)): typeof writeText {
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      return writeText;
    }

    function copyButton(fixture: Fixture, name: string): HTMLElement {
      return [...root(fixture).querySelectorAll<HTMLElement>('button')].find(
        (button) => button.getAttribute('aria-label') === name,
      )!;
    }

    function status(fixture: Fixture): string {
      return root(fixture).querySelector('[role="status"]')!.textContent.trim();
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('names a Copy button for every value', async () => {
      const fixture = render();
      await hexagon(fixture);

      expect(copyButtonNames(fixture)).toEqual([
        'Copy the Mitre Angle',
        'Copy the Inner Length',
        'Copy the diameter through the outer corners',
        'Copy the size across flats',
        'Copy the board length',
      ]);
    });

    it('has no Copy button while there is no result', async () => {
      const fixture = render();
      await fixture.whenStable();

      expect(copyButtonNames(fixture)).toEqual([]);
    });

    it('copies each value of the whole figure as shown, without the ≈ marker', async () => {
      const writeText = stubClipboard();
      const fixture = render();
      await hexagon(fixture);

      copyButton(fixture, 'Copy the diameter through the outer corners').click();
      await fixture.whenStable();
      copyButton(fixture, 'Copy the size across flats').click();
      await fixture.whenStable();

      expect(writeText.mock.calls).toEqual([['600 mm'], ['519.6 mm']]);
    });

    it('copies a rounded Mitre Angle as shown, to one decimal', async () => {
      const writeText = stubClipboard();
      const fixture = render();
      await hexagon(fixture);
      await type(fixture, 'segments', '16');

      copyButton(fixture, 'Copy the Mitre Angle').click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledExactlyOnceWith('11.3°');
    });

    it('copies the Mitre Angle as shown and confirms it', async () => {
      const writeText = stubClipboard();
      const fixture = render();
      await hexagon(fixture);

      copyButton(fixture, 'Copy the Mitre Angle').click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledExactlyOnceWith('30°');
      expect(status(fixture)).toBe('Copied the Mitre Angle');
    });

    it('copies a length without the ≈ marker', async () => {
      const writeText = stubClipboard();
      const fixture = render();
      await hexagon(fixture);

      copyButton(fixture, 'Copy the Inner Length').click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledExactlyOnceWith('242.3 mm');
      expect(status(fixture)).toBe('Copied the Inner Length');
    });

    it('says so when the clipboard refuses', async () => {
      stubClipboard(vi.fn().mockRejectedValue(new Error('denied')));
      const fixture = render();
      await hexagon(fixture);

      copyButton(fixture, 'Copy the size across flats').click();
      await fixture.whenStable();

      expect(status(fixture)).toBe("Couldn't copy the size across flats");
    });

    it('is named and confirmed in Spanish', async () => {
      stubClipboard();
      const fixture = render();
      setLanguage('es');
      await hexagon(fixture);

      copyButton(fixture, 'Copiar el diámetro por las esquinas exteriores').click();
      await fixture.whenStable();

      expect(status(fixture)).toBe('Copiado: el diámetro por las esquinas exteriores');
    });
  });

  it('shows the typed values, the chosen length and the results again when the page is shown anew', async () => {
    const first = render();
    await choose(first, 'inner');
    await type(first, 'segments', '8');
    await hexagon(first);
    first.destroy();

    const second = TestBed.createComponent(PolygonCalculatorPage);
    await second.whenStable();

    expect(
      ['arc-angle', 'segments', 'length', 'width'].map((name) => input(second, name).value),
    ).toEqual(['360', '8', '300', '50']);
    expect(rows(second)['Each Segment'][0][0]).toBe('Outer Length');
  });

  it('changes the Imperial precision from the page, for the results and the setting', async () => {
    const fixture = render();
    TestBed.inject(SettingsStore).setUnitSystem('imperial');
    TestBed.inject(SettingsStore).setImperialPrecision(16);
    await type(fixture, 'length', '12');
    await type(fixture, 'width', '2');
    const select = root(fixture).querySelector<HTMLSelectElement>('#imperial-precision')!;

    select.value = '64';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    // Across flats: 12" ÷ tan 30° = 20.785", ≈ 20 25/32" to the nearest 64th (20 50/64").
    expect(rows(fixture)['The whole figure'][1]).toEqual(['Size across flats', '≈ 20 25/32"']);
    expect(TestBed.inject(SettingsStore).imperialPrecision()).toBe(64);
  });

  describe('Circle', () => {
    /** The segmented ring of #275: 12 Segments, diameters 300 and 200. */
    async function ring(fixture: Fixture): Promise<void> {
      await choose(fixture, 'circle');
      await type(fixture, 'segments', '12');
      await type(fixture, 'outer-diameter', '300');
      await type(fixture, 'inner-diameter', '200');
    }

    function radio(fixture: Fixture, value: string): HTMLInputElement {
      return root(fixture).querySelector<HTMLInputElement>(
        `input[type="radio"][value="${value}"]`,
      )!;
    }

    function fieldNames(fixture: Fixture): string[] {
      return [...root(fixture).querySelectorAll('input[type="text"]')].map((field) => field.id);
    }

    function circles(fixture: Fixture): number {
      return drawing(fixture).querySelectorAll('circle.finished').length;
    }

    /** The drawn radii of the finished circles, outer first. */
    function radii(fixture: Fixture): number[] {
      return [...drawing(fixture).querySelectorAll('circle.finished')].map((circle) =>
        Number(circle.getAttribute('r')),
      );
    }

    it('offers the Finished Shape, Polygon or Circle, with Polygon chosen on opening', async () => {
      const fixture = render();
      await fixture.whenStable();

      expect(radio(fixture, 'polygon').checked).toBe(true);
      expect(radio(fixture, 'circle').checked).toBe(false);
      expect(root(fixture).textContent).toContain('Finished Shape');
      expect(root(fixture).textContent).toContain(
        'Circle: a ring or a disc you turn or cut out of the polygon.',
      );
    });

    it('asks for the diameters of the finished circle instead of a length and a Width', async () => {
      const fixture = render();
      await fixture.whenStable();
      expect(fieldNames(fixture)).toEqual(['arc-angle', 'segments', 'length', 'width', 'kerf']);

      await choose(fixture, 'circle');

      expect(fieldNames(fixture)).toEqual([
        'arc-angle',
        'segments',
        'outer-diameter',
        'inner-diameter',
        'kerf',
      ]);
      expect(root(fixture).querySelector('input[value="outer"]')).toBeNull();
      expect(root(fixture).querySelector('label[for="outer-diameter"]')!.textContent.trim()).toBe(
        'Outer diameter',
      );
      expect(hint(fixture, 'outer-diameter')).toBe('Of the finished circle.');
      expect(root(fixture).querySelector('label[for="inner-diameter"]')!.textContent.trim()).toBe(
        'Inner diameter',
      );
      expect(hint(fixture, 'inner-diameter')).toBe('Leave it empty for a solid disc.');
    });

    it('says to add any turning margin to the diameters', async () => {
      const fixture = render();
      await fixture.whenStable();
      const note = 'Turning or trimming it round? Add your margin to both diameters';
      expect(root(fixture).textContent).not.toContain(note);

      await choose(fixture, 'circle');

      expect(root(fixture).textContent.replace(/\s+/gu, ' ')).toContain(
        `${note}: the Segments are worked out to hold exactly these.`,
      );
    });

    it('works out the segmented ring: angle, Outer and Inner Length and minimum Width', async () => {
      const fixture = render();
      await ring(fixture);

      expect(anglePanel(fixture).slice(0, 2)).toEqual(['Mitre Angle', '15°']);
      expect(rows(fixture)).toEqual({
        'Each Segment': [
          ['Outer Length', '≈ 80.4 mm'],
          ['Inner Length', '≈ 51.8 mm'],
          ['Minimum Width', '≈ 53.4 mm'],
        ],
        'Board length': [['One board', '≈ 847.6 mm']],
      });
      expect(root(fixture).textContent).not.toContain('wedges');
    });

    it('works out a solid disc of wedges when the inner diameter is empty or 0', async () => {
      const fixture = render();
      await ring(fixture);
      await type(fixture, 'inner-diameter', '');

      const disc = {
        'Each Segment': [
          ['Outer Length', '≈ 80.4 mm'],
          ['Inner Length', '0 mm'],
          ['Minimum Width', '150 mm'],
        ],
        'Board length': [['One board', '≈ 562.9 mm']],
      };
      const wedges = 'The Segments are wedges: their inner ends meet at the centre.';
      expect(rows(fixture)).toEqual(disc);
      expect(root(fixture).textContent).toContain(wedges);

      await type(fixture, 'inner-diameter', '0');

      expect(rows(fixture)).toEqual(disc);
      expect(root(fixture).textContent).toContain(wedges);
    });

    it('works out a partial figure', async () => {
      const fixture = render();
      await ring(fixture);
      await type(fixture, 'arc-angle', '180');
      await type(fixture, 'segments', '4');

      // 300 × tan 22.5° = 124.26; 200 × sin 22.5° = 76.54; 150 − 100 × cos 22.5° = 57.61
      expect(anglePanel(fixture)[1]).toBe('22.5°');
      expect(rows(fixture)['Each Segment']).toEqual([
        ['Outer Length', '≈ 124.3 mm'],
        ['Inner Length', '≈ 76.5 mm'],
        ['Minimum Width', '≈ 57.6 mm'],
      ]);
    });

    it('rejects an inner diameter not smaller than the outer one, on the inner diameter', async () => {
      const fixture = render();
      await ring(fixture);
      await type(fixture, 'inner-diameter', '300');

      expect(alerts(fixture)).toEqual([
        'The inner diameter must be smaller than the outer diameter, 300 mm.',
      ]);
      expect(input(fixture, 'inner-diameter').getAttribute('aria-invalid')).toBe('true');
      expect(hint(fixture, 'inner-diameter')).toBeUndefined();
      expect(anglePanel(fixture)).toEqual([]);
    });

    it('reports diameters that cannot be used', async () => {
      const fixture = render();
      await choose(fixture, 'circle');
      await type(fixture, 'outer-diameter', '0');
      await type(fixture, 'inner-diameter', '-5');

      expect(alerts(fixture)).toEqual([
        'A length must be greater than zero.',
        "A length can't be negative. Use 0 or more.",
      ]);

      await type(fixture, 'outer-diameter', 'wide');

      expect(alerts(fixture)[0]).toBe(
        'That length can\'t be read. Try something like 89 mm, 3 1/2" or 6\' 4 1/4".',
      );
    });

    it('names a Copy button for every value', async () => {
      const fixture = render();
      await ring(fixture);

      expect(copyButtonNames(fixture)).toEqual([
        'Copy the Mitre Angle',
        'Copy the Outer Length',
        'Copy the Inner Length',
        'Copy the Minimum Width',
        'Copy the board length',
      ]);
    });

    it('draws the finished circles over the Segments, named with their diameters', async () => {
      const fixture = render();
      await ring(fixture);

      expect(circles(fixture)).toBe(2);
      expect(drawnTexts(fixture)).toEqual(
        expect.arrayContaining([
          'Outer Ø',
          '300 mm',
          'Inner Ø',
          '200 mm',
          '≈ 80.4 mm',
          '≈ 51.8 mm',
          '≈ 53.4 mm',
        ]),
      );
    });

    it('draws the finished circles in proportion to their diameters', async () => {
      const fixture = render();
      await ring(fixture);
      const [outer, inner] = radii(fixture);

      expect(inner / outer).toBeCloseTo(200 / 300, 2);

      await type(fixture, 'inner-diameter', '100');
      const [wider, narrower] = radii(fixture);

      expect(narrower / wider).toBeCloseTo(100 / 300, 2);
    });

    it('draws circles once on a Circle, even while a value cannot be used', async () => {
      const fixture = render();
      await hexagon(fixture);
      await type(fixture, 'segments', '2');
      await choose(fixture, 'circle');

      expect(circles(fixture)).toBe(2);
    });

    it('draws no circles once back on a Polygon, even while a value cannot be used', async () => {
      const fixture = render();
      await ring(fixture);
      await choose(fixture, 'polygon');

      expect(circles(fixture)).toBe(0);

      await choose(fixture, 'circle');
      await type(fixture, 'inner-diameter', '400');
      await choose(fixture, 'polygon');

      expect(circles(fixture)).toBe(0);
    });

    it('keeps the Polygon values and results through a trip to Circle', async () => {
      const fixture = render();
      await hexagon(fixture);
      await choose(fixture, 'circle');
      await choose(fixture, 'polygon');

      expect(['length', 'width'].map((name) => input(fixture, name).value)).toEqual(['300', '50']);
      expect(rows(fixture)['Each Segment']).toEqual([['Inner Length', '≈ 242.3 mm']]);
    });

    it('draws only the outer circle for a solid disc', async () => {
      const fixture = render();
      await ring(fixture);
      await type(fixture, 'inner-diameter', '');

      expect(circles(fixture)).toBe(1);
      expect(drawnTexts(fixture)).not.toContain('Inner Ø');
    });

    it('draws no circle for a Polygon', async () => {
      const fixture = render();
      await hexagon(fixture);

      expect(circles(fixture)).toBe(0);
    });

    it('draws the circles with dashes while the diameters are empty', async () => {
      const fixture = render();
      await choose(fixture, 'circle');

      expect(circles(fixture)).toBe(2);
      expect(drawnTexts(fixture).filter((text) => text === '—')).toHaveLength(5);
    });

    it('is in Spanish too', async () => {
      const fixture = render();
      setLanguage('es');
      await ring(fixture);

      expect(rows(fixture)).toEqual({
        'Cada segmento': [
          ['Longitud exterior', '≈ 80,4 mm'],
          ['Longitud interior', '≈ 51,8 mm'],
          ['Anchura mínima', '≈ 53,4 mm'],
        ],
        'Longitud de tabla': [['Una tabla', '≈ 847,6 mm']],
      });
      expect(drawnTexts(fixture)).toEqual(expect.arrayContaining(['Ø exterior', 'Ø interior']));

      await type(fixture, 'inner-diameter', '300');

      expect(alerts(fixture)).toEqual([
        'El diámetro interior debe ser menor que el exterior, 300 mm.',
      ]);
    });

    it('shows the Finished Shape and the diameters again when the page is shown anew', async () => {
      const first = render();
      await ring(first);
      first.destroy();

      const second = TestBed.createComponent(PolygonCalculatorPage);
      await second.whenStable();

      expect(radio(second, 'circle').checked).toBe(true);
      expect(['outer-diameter', 'inner-diameter'].map((name) => input(second, name).value)).toEqual(
        ['300', '200'],
      );
    });

    it('has no accessibility violations, with results and with a message', async () => {
      const fixture = render();
      await ring(fixture);
      await expectNoAxeViolations(root(fixture));

      await type(fixture, 'inner-diameter', '');
      await expectNoAxeViolations(root(fixture));

      await type(fixture, 'inner-diameter', '400');
      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('board length', () => {
    it('has a Kerf field of its own, 3 mm under Metric and 1/8" under Imperial', async () => {
      const fixture = render();
      await fixture.whenStable();
      expect(input(fixture, 'kerf').value).toBe('3 mm');
      expect(hint(fixture, 'kerf')).toBe('Material lost in every Cut.');
      expect(root(fixture).querySelector('#job-settings-title')?.textContent).toBe('Job settings');

      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();
      expect(input(fixture, 'kerf').value).toBe('1/8"');
    });

    it('shows no board length until the figure is worked out', async () => {
      const fixture = render();
      await fixture.whenStable();
      expect(rows(fixture)['Board length']).toBeUndefined();
      expect(root(fixture).querySelector('#board-length-heading')).toBeNull();
    });

    it('measures the hexagonal frame: 1679.91 mm, flipping every other Segment', async () => {
      const fixture = render();
      await hexagon(fixture);

      expect(rows(fixture)['Board length']).toEqual([['One board', '≈ 1679.9 mm']]);
      expect(root(fixture).textContent).toContain(
        'To cut all 6 Segments from one board, flipping every other Segment so neighbours share a Cut. Includes 7 Kerfs.',
      );
    });

    it('follows the Kerf typed', async () => {
      const fixture = render();
      await hexagon(fixture);
      await type(fixture, 'kerf', '0');

      // 1679.91 less 7 Kerfs of 3 ÷ cos 30°.
      expect(rows(fixture)['Board length']).toEqual([['One board', '≈ 1655.7 mm']]);
    });

    it('measures in the Unit System from Settings, with the 1/8" Kerf under Imperial', async () => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      TestBed.inject(SettingsStore).setImperialPrecision(16);
      await type(fixture, 'length', '12');
      await type(fixture, 'width', '2');

      // 12" Outer Length and 2" Width, 6 Segments, Kerf 1/8": 1707.8 mm, ≈ 67 1/4".
      expect(rows(fixture)['Board length']).toEqual([['One board', '≈ 67 1/4"']]);
    });

    it('keeps the Kerf typed when the Unit System changes', async () => {
      const fixture = render();
      await type(fixture, 'kerf', '5');
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();

      expect(input(fixture, 'kerf').value).toBe('5');
    });

    it('measures an Upright box by its Thickness', async () => {
      const fixture = render();
      await type(fixture, 'segments', '8');
      root(fixture)
        .querySelector<HTMLInputElement>('input[type="radio"][value="upright"]')!
        .click();
      await type(fixture, 'length', '200');
      await type(fixture, 'width', '20');

      expect(rows(fixture)['Board length']).toEqual([['One board', '≈ 1571.2 mm']]);
    });

    it('measures a segmented ring by its minimum Width', async () => {
      const fixture = render();
      await type(fixture, 'segments', '12');
      await choose(fixture, 'circle');
      await type(fixture, 'outer-diameter', '300');
      await type(fixture, 'inner-diameter', '200');

      expect(rows(fixture)['Board length']).toEqual([['One board', '≈ 847.6 mm']]);
    });

    it('names its Copy button', async () => {
      const fixture = render();
      await hexagon(fixture);

      expect(copyButtonNames(fixture)).toContain('Copy the board length');
    });

    it('reports a Kerf that is empty, cannot be read or is negative, and hides the board length', async () => {
      const fixture = render();
      await hexagon(fixture);

      await type(fixture, 'kerf', '');
      expect(alerts(fixture)).toEqual(['Type the Kerf, like 3 mm or 1/8". Use 0 for none.']);
      expect(rows(fixture)['Board length']).toBeUndefined();

      await type(fixture, 'kerf', 'abc');
      expect(alerts(fixture)).toHaveLength(1);
      expect(alerts(fixture)[0]).toContain("can't be read");
      expect(rows(fixture)['Board length']).toBeUndefined();

      await type(fixture, 'kerf', '-1');
      expect(alerts(fixture)).toEqual(["A length can't be negative. Use 0 or more."]);
      expect(hint(fixture, 'kerf')).toBeUndefined();
      expect(rows(fixture)['Board length']).toBeUndefined();
    });

    it('is in Spanish', async () => {
      const fixture = render();
      setLanguage('es');
      await hexagon(fixture);

      expect(root(fixture).querySelector('#job-settings-title')?.textContent).toBe(
        'Ajustes del trabajo',
      );
      expect(rows(fixture)['Longitud de tabla']).toEqual([['Una tabla', '≈ 1679,9 mm']]);
    });

    it('has no accessibility violations, with a result and with a message', async () => {
      const fixture = render();
      await hexagon(fixture);
      await expectNoAxeViolations(root(fixture));

      await type(fixture, 'kerf', '-1');
      await expectNoAxeViolations(root(fixture));
    });
  });

  it('has no accessibility violations, on opening and with results', async () => {
    const fixture = render();
    await fixture.whenStable();
    await expectNoAxeViolations(root(fixture));

    await type(fixture, 'segments', '3');
    await hexagon(fixture);
    await type(fixture, 'width', '10');
    await expectNoAxeViolations(root(fixture));
  });
});
