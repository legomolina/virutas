import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { SettingsStore } from '../../core/settings/settings-store';
import optimizerEn from '../../../../public/i18n/cut-optimizer/en.json';
import optimizerEs from '../../../../public/i18n/cut-optimizer/es.json';
import { expectNoAxeViolations } from '../../../testing/expect-no-axe-violations';
import { translocoTesting } from '../../../testing/transloco-testing';
import CutOptimizerPage from './cut-optimizer.page';
import { CutOptimizerStore } from './cut-optimizer.store';
import type { SheetCuttingPlanner } from './cutting-planner';
import { CUTTING_PLANNER, SHEET_CUTTING_PLANNER } from './cutting-planner';
import { planSheetCuts } from './sheet-cutting.calc';

/** Runs the Sheet engine in-process: jsdom has no Web Worker. */
const planSheetCutsInProcess: SheetCuttingPlanner = async (input) =>
  Promise.resolve(planSheetCuts(input));

/** Fails if the page asks for a Linear plan in a Sheet job. */
const noLinearPlans = async (): Promise<never> =>
  Promise.reject(new Error('A Sheet job asked for a Linear Cutting Plan.'));

async function render(
  planner: SheetCuttingPlanner = planSheetCutsInProcess,
): Promise<ComponentFixture<CutOptimizerPage>> {
  TestBed.configureTestingModule({
    imports: [
      translocoTesting({
        'cut-optimizer/en': optimizerEn,
        'cut-optimizer/es': optimizerEs,
      }),
    ],
    providers: [
      provideRouter([]),
      { provide: CUTTING_PLANNER, useValue: noLinearPlans },
      { provide: SHEET_CUTTING_PLANNER, useValue: planner },
    ],
  });
  TestBed.inject(SettingsStore).setUnitSystem('metric');
  TestBed.inject(CutOptimizerStore).startJob('sheet');
  const fixture = TestBed.createComponent(CutOptimizerPage);
  await fixture.whenStable();
  return fixture;
}

function root(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function textOf(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

function entry(
  fixture: ComponentFixture<CutOptimizerPage>,
  section: string,
  legend: string,
): HTMLFieldSetElement {
  const found = [
    ...root(fixture).querySelectorAll<HTMLFieldSetElement>(`section#${section} fieldset`),
  ].find((fieldset) => textOf(fieldset.querySelector('legend')) === legend);
  if (!found) {
    throw new Error(`No entry "${legend}".`);
  }
  return found;
}

/** The input inside `container` whose visible label is `label`. */
function field(container: HTMLElement, label: string): HTMLInputElement {
  const found = [...container.querySelectorAll('input')].find((input) =>
    [...(input.labels ?? [])].some((l) => l.textContent.trim() === label),
  );
  if (!found) {
    throw new Error(`No field labelled "${label}".`);
  }
  return found;
}

function button(container: HTMLElement, name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent.trim()) === name,
  );
  if (!found) {
    throw new Error(`No button "${name}".`);
  }
  return found;
}

async function type(
  fixture: ComponentFixture<CutOptimizerPage>,
  input: HTMLInputElement,
  text: string,
): Promise<void> {
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

async function press(
  fixture: ComponentFixture<CutOptimizerPage>,
  target: HTMLElement,
): Promise<void> {
  target.click();
  await fixture.whenStable();
}

interface SheetPart {
  readonly name: string;
  readonly length: string;
  readonly width: string;
  readonly quantity: string;
  readonly followsGrain?: boolean;
}

interface JobSettingsTyped {
  readonly kerf: string;
  readonly trim: string;
  readonly offcutLength: string;
  readonly offcutWidth: string;
}

/** Types the job settings. */
async function setJobSettings(
  fixture: ComponentFixture<CutOptimizerPage>,
  settings: JobSettingsTyped,
): Promise<void> {
  const jobSettings = root(fixture).querySelector<HTMLElement>('section#job-settings')!;
  await type(fixture, field(jobSettings, 'Kerf'), settings.kerf);
  await type(fixture, field(jobSettings, 'Trim at each edge'), settings.trim);
  await type(fixture, field(jobSettings, 'Minimum Offcut Length'), settings.offcutLength);
  await type(fixture, field(jobSettings, 'Minimum Offcut Width'), settings.offcutWidth);
}

/**
 * Types a 4 mm Kerf, no Trim and a 300 × 200 mm minimum Offcut, then each Stock
 * `[length, width, quantity]`, then each Part, adding entries as needed.
 */
async function fill(
  fixture: ComponentFixture<CutOptimizerPage>,
  stock: readonly (readonly [string, string, string])[],
  parts: readonly SheetPart[],
): Promise<void> {
  await setJobSettings(fixture, { kerf: '4', trim: '0', offcutLength: '300', offcutWidth: '200' });
  for (const [index, [length, width, quantity]] of stock.entries()) {
    if (index > 0) {
      await press(fixture, button(root(fixture), 'Add Stock'));
    }
    const sheet = entry(fixture, 'stock', `Stock ${index + 1}`);
    await type(fixture, field(sheet, 'Length'), length);
    await type(fixture, field(sheet, 'Width'), width);
    await type(fixture, field(sheet, 'Quantity'), quantity);
  }
  for (const [index, part] of parts.entries()) {
    if (index > 0) {
      await press(fixture, button(root(fixture), 'Add Part'));
    }
    const typed = entry(fixture, 'cut-list', `Part ${index + 1}`);
    await type(fixture, field(typed, 'Name (optional)'), part.name);
    await type(fixture, field(typed, 'Length'), part.length);
    await type(fixture, field(typed, 'Width'), part.width);
    await type(fixture, field(typed, 'Quantity'), part.quantity);
    if (part.followsGrain === true) {
      await press(fixture, field(typed, 'Follows Grain'));
    }
  }
}

async function generate(fixture: ComponentFixture<CutOptimizerPage>): Promise<void> {
  await press(fixture, button(root(fixture), 'Generate Cutting Plan'));
}

function plan(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
  const found = root(fixture).querySelector<HTMLElement>('wt-sheet-cutting-plan');
  if (!found) {
    throw new Error('No Sheet Cutting Plan.');
  }
  return found;
}

/** Each term of the plan's totals followed by its descriptions. */
function totals(fixture: ComponentFixture<CutOptimizerPage>): string[][] {
  return [...plan(fixture).querySelectorAll('#plan-summary dl > div')].map((group) =>
    [...group.children].map((child) => textOf(child)),
  );
}

/**
 * Each layout's heading, its Parts as read aloud, then its Cuts, Trim, Offcuts and Waste, each term
 * and description apart.
 */
function layouts(fixture: ComponentFixture<CutOptimizerPage>): string[][] {
  return [...plan(fixture).querySelectorAll('article')].map((article) => [
    textOf(article.querySelector('h4')),
    ...[...article.querySelectorAll('ul li')].map((item) => textOf(item)),
    ...[...article.querySelectorAll('dl > div')].map((item) =>
      [...item.children].map((child) => textOf(child)).join(' '),
    ),
  ]);
}

/** What each layout's diagram draws: `[kind, its labels]` for each piece. */
function diagrams(fixture: ComponentFixture<CutOptimizerPage>): [string | null, string][][] {
  return [...plan(fixture).querySelectorAll('article wt-sheet-diagram')].map((diagram) =>
    [...diagram.querySelectorAll('[data-kind]')].map((piece) => [
      piece.getAttribute('data-kind'),
      [...(piece.querySelector('.text')?.children ?? [])]
        .map((child) => textOf(child))
        .filter((text) => text !== '')
        .join(' | '),
    ]),
  );
}

function unplacedParts(fixture: ComponentFixture<CutOptimizerPage>): string[] {
  return [...plan(fixture).querySelectorAll('section#unplaced-parts li')].map((li) => textOf(li));
}

/**
 * A 1200 × 800 mm sheet with a 4 mm Kerf and no Trim: the side (500 × 1200, free to turn) only fits
 * turned, lying 1200 along and 500 across; the shelf (400 × 290, Follows Grain) goes in the 296 mm
 * strip left beside it, leaving a 796 × 296 Offcut and 2 mm of Waste after the last Cut.
 */
const SIDE_AND_SHELF: readonly SheetPart[] = [
  { name: 'side', length: '500', width: '1200', quantity: '1' },
  { name: 'shelf', length: '400', width: '290', quantity: '1', followsGrain: true },
];

describe('CutOptimizerPage, Sheet Cutting Plan', () => {
  it('cannot be generated until every Stock and Part has a Length and a Width, and says so', async () => {
    const fixture = await render();
    await type(fixture, field(entry(fixture, 'stock', 'Stock 1'), 'Length'), '2440');

    const generateButton = button(root(fixture), 'Generate Cutting Plan');
    expect(generateButton.disabled).toBe(true);
    expect(textOf(root(fixture).querySelector('#generate-blocked'))).toBe(
      "Fill in the Length and Width of every Stock and the Length, Width and quantity of every Part, or remove the ones you don't need.",
    );
  });

  it('shows the totals: Stock used per size, Waste as an area and a percentage, and the Offcuts', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    // Waste: the Kerf of three Cuts (1200 × 4 + 4 × 296 + 400 × 4) and the 400 × 2 strip left,
    // 8 384 mm², 0.87 % of the 960 000 mm² sheet.
    expect(totals(fixture)).toEqual([
      ['Stock used', '1 in total', '1 × 1200 mm × 800 mm'],
      ['Waste', '≈ 0.01 m²', '0.9 % of the Stock used', 'Leftover Waste, Trim and Kerf added up.'],
      ['Offcuts to keep', '1', '796 mm × 296 mm'],
    ]);
    expect(textOf(plan(fixture).querySelector('#plan-settings'))).toBe(
      'Kerf 4 mm · Trim 0 mm at each edge · Minimum Offcut 300 mm × 200 mm · Strategy: Fewest Stock',
    );
  });

  it('is built with Simplest Cutting when it is chosen, and names it', async () => {
    // A 1000 × 1000 sheet holds the four Parts only with two of them in one piece, which Simplest
    // Cutting never does, so it takes a second sheet.
    const fixture = await render();
    await fill(
      fixture,
      [['1000', '1000', '']],
      [
        { name: 'side', length: '400', width: '1000', quantity: '1', followsGrain: true },
        { name: 'top', length: '600', width: '500', quantity: '1', followsGrain: true },
        { name: 'door', length: '300', width: '500', quantity: '2', followsGrain: true },
      ],
    );
    await setJobSettings(fixture, {
      kerf: '0',
      trim: '0',
      offcutLength: '300',
      offcutWidth: '200',
    });
    const strategy = root(fixture).querySelector<HTMLSelectElement>('section#job-settings select')!;

    strategy.value = 'simplest-cutting';
    strategy.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await generate(fixture);

    expect(totals(fixture)[0]).toEqual(['Stock used', '2 in total', '2 × 1000 mm × 1000 mm']);
    expect(textOf(plan(fixture).querySelector('#plan-settings'))).toBe(
      'Kerf 0 mm · Trim 0 mm at each edge · Minimum Offcut 300 mm × 200 mm · Strategy: Simplest Cutting',
    );
  });

  it('is built with Largest Offcut when it is chosen, and names it', async () => {
    // One 900 × 900 Part: Fewest Stock takes the 1000 × 1000 sheet, Largest Offcut the 2000 × 1000
    // one, keeping 2000 − 900 − 4 = 1096 mm of its Length.
    const fixture = await render();
    await fill(
      fixture,
      [
        ['1000', '1000', ''],
        ['2000', '1000', ''],
      ],
      [{ name: 'top', length: '900', width: '900', quantity: '1' }],
    );
    const strategy = root(fixture).querySelector<HTMLSelectElement>('section#job-settings select')!;

    strategy.value = 'largest-offcut';
    strategy.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await generate(fixture);

    expect(totals(fixture)[0]).toEqual(['Stock used', '1 in total', '1 × 2000 mm × 1000 mm']);
    expect(totals(fixture)[2]).toEqual(['Offcuts to keep', '1', '1096 mm × 1000 mm']);
    expect(textOf(plan(fixture).querySelector('#plan-settings'))).toBe(
      'Kerf 4 mm · Trim 0 mm at each edge · Minimum Offcut 300 mm × 200 mm · Strategy: Largest Offcut',
    );
  });

  it('lists the Parts of each layout by letter in Cut List order, saying which are turned', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    expect(layouts(fixture)).toEqual([
      [
        '1× Stock 1200 mm × 800 mm',
        'A side 500 mm × 1200 mm, turned',
        'B shelf 400 mm × 290 mm',
        'Cuts 3',
        'Trim None',
        'Offcuts, keep them 796 mm × 296 mm',
        'Waste ≈ 0.01 m²',
      ],
    ]);
    expect(textOf(plan(fixture).querySelector('article h5'))).toBe('Parts');
  });

  it('draws each layout with its Parts, Offcut and Waste, labelled as in the text', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    expect(diagrams(fixture)).toEqual([
      [
        ['part', 'A | side | 500 mm × 1200 mm'],
        ['part', 'B | shelf | 400 mm × 290 mm'],
        ['waste', ''],
        ['offcut', 'Offcut | 796 mm × 296 mm'],
      ],
    ]);
    const parts = plan(fixture).querySelectorAll('article wt-sheet-diagram [data-kind="part"]');
    expect(
      [...parts].map((part) => part.querySelector('wt-icon[name="rotate-cw"]') !== null),
    ).toEqual([true, false]);
    expect(textOf(plan(fixture).querySelector('article wt-sheet-diagram p'))).toBe(
      'Grain runs along the Length',
    );
    expect(plan(fixture).querySelector('wt-sheet-diagram')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('numbers the Cuts of each diagram from 1, as many as the layout says it has', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    const badges = [...plan(fixture).querySelectorAll('article wt-sheet-diagram wt-cut-badge')];
    expect(badges.map((badge) => textOf(badge))).toEqual(['1', '2', '3']);
    expect(layouts(fixture)[0]).toContain('Cuts 3');
  });

  it('lists a step for each Cut, numbered like the diagram, for a screen reader without it', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    const article = plan(fixture).querySelector('article')!;
    expect(textOf(article.querySelector('[id$="-sequence"]'))).toBe('Cut Sequence');
    const steps = [...article.querySelectorAll('ol li')];
    expect(steps.map((step) => textOf(step))).toEqual([
      '1 Cut 1: Along the Length at 500 mm . 1200 mm × 800 mm into A side 1200 mm × 500 mm and 1200 mm × 296 mm',
      '2 Cut 2: Across at 400 mm . 1200 mm × 296 mm into 400 mm × 296 mm and Offcut 796 mm × 296 mm',
      '3 Cut 3: Along the Length at 290 mm . 400 mm × 296 mm into B shelf 400 mm × 290 mm and Waste 400 mm × 2 mm',
    ]);
    expect(article.querySelector('.trim-step')).toBeNull();
    expect(steps.map((step) => step.querySelector('.number')?.getAttribute('aria-hidden'))).toEqual(
      ['true', 'true', 'true'],
    );
    expect(article.querySelector('wt-sheet-diagram')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('says what to trim first, and that no other Cut is needed when the Part fills the sheet', async () => {
    const fixture = await render();
    await fill(
      fixture,
      [['1020', '520', '']],
      [{ name: '', length: '1000', width: '500', quantity: '1' }],
    );
    await setJobSettings(fixture, {
      kerf: '3',
      trim: '10',
      offcutLength: '300',
      offcutWidth: '200',
    });

    await generate(fixture);

    const article = plan(fixture).querySelector('article')!;
    expect(textOf(article.querySelector('.trim-step'))).toBe(
      'First trim 10 mm off each edge: 1020 mm × 520 mm becomes 1000 mm × 500 mm.',
    );
    expect(article.querySelector('ol')).toBeNull();
    expect(textOf(article.querySelector('.trim-step + p'))).toBe(
      'No other Cuts: the Part takes the whole usable sheet.',
    );
  });

  it('lists the steps in Spanish', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);
    await generate(fixture);

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    const article = plan(fixture).querySelector('article')!;
    expect(textOf(article.querySelector('[id$="-sequence"]'))).toBe('Secuencia de corte');
    expect(textOf(article.querySelector('ol li'))).toBe(
      '1 Corte 1: A lo largo de la longitud a 500 mm . 1200 mm × 800 mm en A side 1200 mm × 500 mm y 1200 mm × 296 mm',
    );
  });

  it('shows the fence setting in Imperial, rounded with ≈', async () => {
    const fixture = await render();
    TestBed.inject(SettingsStore).setUnitSystem('imperial');
    await fixture.whenStable();
    await fill(
      fixture,
      [['96', '48', '']],
      [{ name: '', length: '50.3', width: '48', quantity: '1', followsGrain: true }],
    );
    await setJobSettings(fixture, { kerf: '1/8', trim: '0', offcutLength: '12', offcutWidth: '6' });

    await generate(fixture);

    expect(textOf(plan(fixture).querySelector('article ol li'))).toBe(
      '1 Cut 1: Across at ≈ 50 5/16" . 96" × 48" into A ≈ 50 5/16" × 48" and Offcut ≈ 45 9/16" × 48"',
    );
  });

  it('explains the diagrams once, above the layouts', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    const legends = plan(fixture).querySelectorAll('wt-sheet-diagram-legend');
    expect(legends).toHaveLength(1);
    expect([...legends[0].querySelectorAll('li')].map((li) => textOf(li))).toEqual([
      'A Part, lettered as in the Cut List',
      'A Part turned a quarter turn',
      'Trim',
      'Offcut, keep it',
      'Waste',
    ]);
  });

  it('draws the Trim and says it is taken from each edge', async () => {
    const fixture = await render();
    await fill(
      fixture,
      [['1020', '520', '']],
      [{ name: '', length: '1000', width: '500', quantity: '1' }],
    );
    await setJobSettings(fixture, {
      kerf: '3',
      trim: '10',
      offcutLength: '300',
      offcutWidth: '200',
    });

    await generate(fixture);

    expect(layouts(fixture)).toEqual([
      [
        '1× Stock 1020 mm × 520 mm',
        'A 1000 mm × 500 mm',
        'Cuts 0',
        'Trim 10 mm at each edge',
        'Offcuts, keep them None',
        // The 10 mm frame: 1020 × 520 − 1000 × 500 = 30 400 mm².
        'Waste ≈ 0.03 m²',
      ],
    ]);
    expect(plan(fixture).querySelector('wt-sheet-diagram .sheet > wt-hatch')).not.toBeNull();
  });

  it('groups identical layouts with a count, and shows every Stock on request', async () => {
    const fixture = await render();
    await fill(
      fixture,
      [['1000', '500', '']],
      [{ name: 'door', length: '1000', width: '500', quantity: '2', followsGrain: true }],
    );

    await generate(fixture);

    expect(totals(fixture)).toEqual([
      ['Stock used', '2 in total', '2 × 1000 mm × 500 mm'],
      ['Waste', '0 m²', '0 % of the Stock used', 'Leftover Waste, Trim and Kerf added up.'],
      ['Offcuts to keep', 'None'],
    ]);
    expect(layouts(fixture).map((layout) => layout[0])).toEqual(['2× Stock 1000 mm × 500 mm']);

    await press(fixture, field(plan(fixture), 'Show every Stock'));

    expect(layouts(fixture).map((layout) => layout[0])).toEqual([
      'Stock 1 of 2 · 1000 mm × 500 mm',
      'Stock 2 of 2 · 1000 mm × 500 mm',
    ]);
  });

  it('counts the Parts of one entry on a Stock, and how many of them are turned', async () => {
    const fixture = await render();
    // Two 600 × 1000 Parts only fit turned, side by side on a 1200 × 1000 sheet.
    await fill(
      fixture,
      [['1200', '1000', '']],
      [{ name: 'side', length: '1000', width: '600', quantity: '2' }],
    );
    await setJobSettings(fixture, {
      kerf: '0',
      trim: '0',
      offcutLength: '300',
      offcutWidth: '200',
    });

    await generate(fixture);

    expect(layouts(fixture)[0][1]).toBe('A side 1000 mm × 600 mm × 2, turned');
  });

  it('lists the Unplaced Parts with their reason above a partial plan', async () => {
    const fixture = await render();
    await fill(
      fixture,
      [['1200', '800', '']],
      [
        { name: 'panel', length: '1300', width: '900', quantity: '1' },
        { name: 'door', length: '700', width: '1000', quantity: '1', followsGrain: true },
        { name: 'leg', length: '1201', width: '100', quantity: '2', followsGrain: true },
        { name: 'top', length: '1300', width: '900', quantity: '1', followsGrain: true },
        { name: 'shelf', length: '400', width: '300', quantity: '1', followsGrain: true },
      ],
    );

    await generate(fixture);

    expect(textOf(plan(fixture).querySelector('#unplaced-parts h3'))).toBe('Unplaced Parts (5)');
    expect(unplacedParts(fixture)).toEqual([
      '1× panel, 1300 mm × 900 mm. Larger than the usable size of every Stock, even turned (1200 mm × 800 mm at most). Add larger Stock.',
      "1× door, 700 mm × 1000 mm, Follows Grain. Wider than the usable Width of every Stock (800 mm at most), and it can't turn because it Follows Grain. Add wider Stock, or let it turn.",
      "2× leg, 1201 mm × 100 mm, Follows Grain. Longer than the usable Length of every Stock (1200 mm at most), and it can't turn because it Follows Grain. Add longer Stock, or let it turn.",
      "1× top, 1300 mm × 900 mm, Follows Grain. Larger than the usable size of every Stock (1200 mm × 800 mm at most), and it can't turn because it Follows Grain. Add larger Stock, or let it turn.",
    ]);
    expect(layouts(fixture).map((layout) => layout[1])).toEqual(['E shelf 400 mm × 300 mm']);
  });

  it('says when a Part fits no one Stock of mixed sizes, without a misleading largest size', async () => {
    const fixture = await render();
    // Usable at most 2440 long and 1220 wide, yet neither sheet holds 2000 × 1000, even turned.
    await fill(
      fixture,
      [
        ['2440', '600', ''],
        ['1220', '1220', ''],
      ],
      [
        { name: 'top', length: '2000', width: '1000', quantity: '1' },
        { name: 'door', length: '2000', width: '1000', quantity: '1', followsGrain: true },
      ],
    );

    await generate(fixture);

    expect(unplacedParts(fixture)).toEqual([
      '1× top, 2000 mm × 1000 mm. Fits no one Stock, even turned: each Stock is too short or too narrow for it. Add larger Stock.',
      "1× door, 2000 mm × 1000 mm, Follows Grain. Fits no one Stock: each Stock is too short or too narrow for it, and it can't turn because it Follows Grain. Add larger Stock, or let it turn.",
    ]);

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(textOf(plan(fixture).querySelector('#unplaced-parts h3'))).toBe(
      'Piezas sin colocar (2)',
    );
    expect(unplacedParts(fixture)).toEqual([
      '1× top, 2000 mm × 1000 mm. No cabe en ningún material, ni siquiera girada: cada uno es demasiado corto o demasiado estrecho. Añade material más grande.',
      '1× door, 2000 mm × 1000 mm, sigue la veta. No cabe en ningún material: cada uno es demasiado corto o demasiado estrecho, y no puede girar porque sigue la veta. Añade material más grande o deja que gire.',
    ]);
  });

  it('totals Stock of several sizes and lists layouts that differ apart', async () => {
    const fixture = await render();
    // The door takes the one 1000 × 500 sheet on hand; the panel needs a 600 × 500 sheet to buy.
    await fill(
      fixture,
      [
        ['1000', '500', '1'],
        ['600', '500', ''],
      ],
      [
        { name: 'door', length: '1000', width: '500', quantity: '1', followsGrain: true },
        { name: 'panel', length: '600', width: '500', quantity: '1', followsGrain: true },
      ],
    );

    await generate(fixture);

    expect(totals(fixture)[0]).toEqual([
      'Stock used',
      '2 in total',
      '1 × 600 mm × 500 mm',
      '1 × 1000 mm × 500 mm',
    ]);
    expect(layouts(fixture).map((layout) => layout.slice(0, 2))).toEqual([
      ['1× Stock 1000 mm × 500 mm', 'A door 1000 mm × 500 mm'],
      ['1× Stock 600 mm × 500 mm', 'B panel 600 mm × 500 mm'],
    ]);
  });

  it('says when the limited Stock runs out', async () => {
    const fixture = await render();
    await fill(
      fixture,
      [['1000', '500', '1']],
      [{ name: '', length: '1000', width: '500', quantity: '2' }],
    );

    await generate(fixture);

    expect(unplacedParts(fixture)).toEqual([
      '1× 1000 mm × 500 mm. Not enough Stock: the limited Stock that fits is used up, and no unlimited Stock fits. Add more Stock.',
    ]);
  });

  it('moves focus to the Cutting Plan summary', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    expect(document.activeElement).toBe(plan(fixture).querySelector('#plan-summary'));
  });

  it('builds the plan with the Sheet planner, from the Sheet input in millimetres', async () => {
    const requests: Parameters<SheetCuttingPlanner>[0][] = [];
    const fixture = await render(async (input) => {
      requests.push(input);
      return planSheetCutsInProcess(input);
    });
    await fill(
      fixture,
      [['2440', '1220', '']],
      [{ name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true }],
    );

    await generate(fixture);

    expect(requests).toEqual([
      {
        stock: [{ lengthMillimetres: 2440, widthMillimetres: 1220 }],
        cutList: [
          {
            name: 'side',
            lengthMillimetres: 720,
            widthMillimetres: 560,
            quantity: 2,
            followsGrain: true,
          },
        ],
        settings: {
          kerfMillimetres: 4,
          trimMillimetres: 0,
          minimumOffcutLengthMillimetres: 300,
          minimumOffcutWidthMillimetres: 200,
          strategy: 'fewest-stock',
        },
      },
    ]);
  });

  it('says when the plan could not be built, and drops it', async () => {
    const fixture = await render(async () => Promise.reject(new Error('The worker failed.')));
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);

    await generate(fixture);

    expect(textOf(root(fixture).querySelector('#generate-failed'))).toBe(
      'The Cutting Plan could not be built. Try again.',
    );
    expect(root(fixture).querySelector('wt-sheet-cutting-plan')).toBeNull();
  });

  describe('out of date', () => {
    it('is marked out of date once the Sheet Stock changes, and up to date once generated again', async () => {
      const fixture = await render();
      await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);
      await generate(fixture);

      await type(fixture, field(entry(fixture, 'stock', 'Stock 1'), 'Width'), '900');

      expect(textOf(plan(fixture).querySelector('#plan-out-of-date'))).toBe('Out of date');
      expect(textOf(plan(fixture).querySelector('[role="status"]'))).toBe(
        'Out of date. You changed the Stock, Cut List or job settings after generating this Cutting Plan. Generate it again before you cut.',
      );

      await generate(fixture);

      expect(plan(fixture).querySelector('#plan-out-of-date')).toBeNull();
      expect(totals(fixture)[0]).toEqual(['Stock used', '1 in total', '1 × 1200 mm × 900 mm']);
    });

    it('is marked out of date once a Part turns Follows Grain on', async () => {
      const fixture = await render();
      await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);
      await generate(fixture);

      await press(fixture, field(entry(fixture, 'cut-list', 'Part 1'), 'Follows Grain'));

      expect(textOf(plan(fixture).querySelector('#plan-out-of-date'))).toBe('Out of date');
    });
  });

  it('shows Imperial measurements and areas in square feet', async () => {
    const fixture = await render();
    TestBed.inject(SettingsStore).setUnitSystem('imperial');
    await fixture.whenStable();
    await fill(
      fixture,
      [['96', '48', '']],
      [{ name: '', length: '96', width: '48', quantity: '1' }],
    );
    await setJobSettings(fixture, { kerf: '1/8', trim: '0', offcutLength: '12', offcutWidth: '6' });

    await generate(fixture);

    // 96" × 48" is 8 ft × 4 ft: the Part fills the sheet, so nothing is wasted.
    expect(totals(fixture)).toEqual([
      ['Stock used', '1 in total', '1 × 96" × 48"'],
      ['Waste', '0 ft²', '0 % of the Stock used', 'Leftover Waste, Trim and Kerf added up.'],
      ['Offcuts to keep', 'None'],
    ]);
  });

  it('is in Spanish, using the glossary terms', async () => {
    const fixture = await render();
    await fill(fixture, [['1200', '800', '']], SIDE_AND_SHELF);
    await generate(fixture);

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(totals(fixture)).toEqual([
      ['Material usado', '1 en total', '1 × 1200 mm × 800 mm'],
      [
        'Desperdicio',
        '≈ 0,01 m²',
        '0,9 % del material usado',
        'Suma de sobrantes desperdiciados, saneado y grosor de corte.',
      ],
      ['Retales para guardar', '1', '796 mm × 296 mm'],
    ]);
    expect(layouts(fixture)[0]).toEqual([
      '1× material de 1200 mm × 800 mm',
      'A side 500 mm × 1200 mm, girada',
      'B shelf 400 mm × 290 mm',
      'Cortes 3',
      'Saneado Ninguno',
      'Retales, guárdalos 796 mm × 296 mm',
      'Desperdicio ≈ 0,01 m²',
    ]);
    expect(textOf(plan(fixture).querySelector('article wt-sheet-diagram p'))).toBe(
      'La veta va a lo largo de la longitud',
    );
  });

  it('has no accessibility violations with a plan and Unplaced Parts', async () => {
    const fixture = await render();
    await fill(
      fixture,
      [['1200', '800', '']],
      [...SIDE_AND_SHELF, { name: 'panel', length: '1300', width: '900', quantity: '1' }],
    );
    await generate(fixture);

    await expectNoAxeViolations(root(fixture));
  });
});
