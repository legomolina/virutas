import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import type { Routes } from '@angular/router';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoService } from '@jsverse/transloco';
import { SettingsStore } from '../../core/settings/settings-store';
import { ToastStore } from '../../core/toast/toast-store';
import optimizerEn from '../../../../public/i18n/cut-optimizer/en.json';
import optimizerEs from '../../../../public/i18n/cut-optimizer/es.json';
import { expectNoAxeViolations } from '../../../testing/expect-no-axe-violations';
import { FakeJobStorage, provideFakeJobStorage } from '../../../testing/fake-job-storage';
import { translocoTesting } from '../../../testing/transloco-testing';
import type { CutOptimizerInput, CuttingPlan } from './cut-optimizer.calc';
import { planCuts } from './cut-optimizer.calc';
import CutOptimizerPage from './cut-optimizer.page';
import { CutOptimizerStore } from './cut-optimizer.store';
import type { CuttingPlanner, SheetCuttingPlanner } from './cutting-planner';
import { CUTTING_PLANNER, SHEET_CUTTING_PLANNER } from './cutting-planner';
import type { JobToSave } from './job-document.calc';
import { readJobLink, writeJobLink } from './job-link.calc';
import { planSheetCuts } from './sheet-cutting.calc';

/** Runs the engine in-process: jsdom has no Web Worker. */
const planCutsInProcess: CuttingPlanner = async (input) => Promise.resolve(planCuts(input));

/** Runs the Sheet engine in-process too. */
const planSheetCutsInProcess: SheetCuttingPlanner = async (input) =>
  Promise.resolve(planSheetCuts(input));

interface HeldRequest {
  readonly input: CutOptimizerInput;
  readonly resolve: (plan: CuttingPlan) => void;
  readonly reject: (reason: Error) => void;
}

/** A planner that holds each request until the test answers it or makes it fail. */
class HeldPlanner {
  readonly requests: HeldRequest[] = [];

  readonly plan: CuttingPlanner = async (input) =>
    new Promise((resolve, reject) => {
      this.requests.push({ input, resolve, reject });
    });

  /** Answers the oldest request with the engine's plan. */
  answer(): void {
    const request = this.next();
    request.resolve(planCuts(request.input));
  }

  /** Makes the oldest request fail. */
  fail(): void {
    this.next().reject(new Error('The worker failed.'));
  }

  private next(): HeldRequest {
    const request = this.requests.shift();
    if (!request) {
      throw new Error('No request to answer.');
    }
    return request;
  }
}

/**
 * jsdom lacks `showModal()` and `close()`. This gives every `<dialog>` the browser's behaviour:
 * `showModal()` opens it and focuses its `autofocus` element, `close()` closes it and fires
 * `close`.
 * @returns a function that takes the stand-ins away again.
 */
function stubDialogApi(): () => void {
  const { prototype } = HTMLDialogElement;
  Object.assign(prototype, {
    showModal(this: HTMLDialogElement): void {
      this.setAttribute('open', '');
      this.querySelector<HTMLElement>('[autofocus]')?.focus();
    },
    close(this: HTMLDialogElement): void {
      if (this.hasAttribute('open')) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      }
    },
  });
  return (): void => {
    Reflect.deleteProperty(prototype, 'showModal');
    Reflect.deleteProperty(prototype, 'close');
  };
}

/** The open dialog, if any: a confirmation or the Import dialog. */
function dialog(): HTMLDialogElement | null {
  return document.querySelector('dialog[open]');
}

/** Answers the open dialog with the button labelled `label`. */
async function answer(fixture: ComponentFixture<CutOptimizerPage>, label: string): Promise<void> {
  const match = [...document.querySelectorAll('dialog[open] button')].find(
    (candidate) => candidate.textContent.trim() === label,
  );
  if (!(match instanceof HTMLButtonElement)) {
    throw new Error(`No dialog button "${label}".`);
  }
  match.click();
  await fixture.whenStable();
}

function render(planner: CuttingPlanner = planCutsInProcess): ComponentFixture<CutOptimizerPage> {
  TestBed.configureTestingModule({
    imports: [
      translocoTesting({
        'cut-optimizer/en': optimizerEn,
        'cut-optimizer/es': optimizerEs,
      }),
    ],
    providers: [provideRouter([]), { provide: CUTTING_PLANNER, useValue: planner }],
  });
  TestBed.inject(SettingsStore).setUnitSystem('metric');
  return TestBed.createComponent(CutOptimizerPage);
}

interface Opened {
  readonly fixture: ComponentFixture<CutOptimizerPage>;
  readonly router: Router;
}

/**
 * Opens `url` in the app, through the Cut Optimizer's routes and its resolver, with `storage`
 * holding what an earlier visit saved, on Metric unless `chooseSettings` chooses otherwise.
 */
async function openAt(
  url: string,
  storage: FakeJobStorage = new FakeJobStorage(),
  chooseSettings: (settings: SettingsStore) => void = (): void => undefined,
): Promise<Opened> {
  TestBed.configureTestingModule({
    imports: [
      translocoTesting({
        'cut-optimizer/en': optimizerEn,
        'cut-optimizer/es': optimizerEs,
      }),
    ],
    providers: [
      provideRouter([
        // The page the woodworker was on before opening the link.
        { path: '', children: [] },
        {
          path: 'cut-optimizer',
          loadChildren: async (): Promise<Routes> =>
            (await import('./cut-optimizer.routes')).default,
        },
      ]),
      provideFakeJobStorage(storage),
      { provide: CUTTING_PLANNER, useValue: planCutsInProcess },
      { provide: SHEET_CUTTING_PLANNER, useValue: planSheetCutsInProcess },
    ],
  });
  const settings = TestBed.inject(SettingsStore);
  settings.setUnitSystem('metric');
  chooseSettings(settings);
  const harness = await RouterTestingHarness.create('/');
  await harness.navigateByUrl(url, CutOptimizerPage);
  // The page is inside the harness's root, so the page's helpers can read it from there.
  const fixture =
    harness.fixture as ComponentFixture<unknown> as ComponentFixture<CutOptimizerPage>;
  await fixture.whenStable();
  return { fixture, router: TestBed.inject(Router) };
}

function root(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

/** The entries of the section `section` (`stock` or `cut-list`), in order. */
function entries(
  fixture: ComponentFixture<CutOptimizerPage>,
  section: string,
): HTMLFieldSetElement[] {
  return [...root(fixture).querySelectorAll<HTMLFieldSetElement>(`section#${section} fieldset`)];
}

function entryIn(
  fixture: ComponentFixture<CutOptimizerPage>,
  section: string,
  legend: string,
): HTMLFieldSetElement {
  const found = entries(fixture, section).find(
    (fieldset) => fieldset.querySelector('legend')?.textContent.trim() === legend,
  );
  if (!found) {
    throw new Error(`No entry "${legend}".`);
  }
  return found;
}

function stockEntry(
  fixture: ComponentFixture<CutOptimizerPage>,
  legend: string,
): HTMLFieldSetElement {
  return entryIn(fixture, 'stock', legend);
}

function part(fixture: ComponentFixture<CutOptimizerPage>, legend: string): HTMLFieldSetElement {
  return entryIn(fixture, 'cut-list', legend);
}

/** The input inside `entry` whose visible label is `label`. */
function field(entry: HTMLElement, label: string): HTMLInputElement {
  const found = [...entry.querySelectorAll('input')].find((input) =>
    [...(input.labels ?? [])].some((l) => l.textContent.trim() === label),
  );
  if (!found) {
    throw new Error(`No field labelled "${label}".`);
  }
  return found;
}

/** What the woodworker sees in each entry of `section`: its legend and its field values. */
function shown(fixture: ComponentFixture<CutOptimizerPage>, section: string): string[][] {
  return entries(fixture, section).map((fieldset) => [
    fieldset.querySelector('legend')!.textContent.trim(),
    ...[...fieldset.querySelectorAll('input')].map((input) => input.value),
  ]);
}

function shownStock(fixture: ComponentFixture<CutOptimizerPage>): string[][] {
  return shown(fixture, 'stock');
}

function shownParts(fixture: ComponentFixture<CutOptimizerPage>): string[][] {
  return shown(fixture, 'cut-list');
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
  target: HTMLButtonElement,
): Promise<void> {
  target.click();
  await fixture.whenStable();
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

/** The texts that describe `input`, in order. */
function description(fixture: ComponentFixture<CutOptimizerPage>, input: HTMLElement): string[] {
  return (input.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => root(fixture).querySelector(`#${id}`)?.textContent.trim() ?? '');
}

function alerts(fixture: ComponentFixture<CutOptimizerPage>): string[] {
  return [...root(fixture).querySelectorAll('[role="alert"]')].map((a) => a.textContent.trim());
}

/** The job settings section. */
function jobSettings(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
  const section = root(fixture).querySelector<HTMLElement>('section#job-settings');
  if (!section) {
    throw new Error('No job settings section.');
  }
  return section;
}

/** The Strategy selector of the job settings. */
function strategySelect(fixture: ComponentFixture<CutOptimizerPage>): HTMLSelectElement {
  const found = jobSettings(fixture).querySelector('select');
  if (!found) {
    throw new Error('No Strategy selector.');
  }
  return found;
}

/** Chooses the Strategy `value` in the selector, as the woodworker would. */
async function chooseStrategy(
  fixture: ComponentFixture<CutOptimizerPage>,
  value: string,
): Promise<void> {
  const select = strategySelect(fixture);
  select.value = value;
  select.dispatchEvent(new Event('change'));
  await fixture.whenStable();
}

/** The value of each job setting, in order: Kerf, Trim, minimum Offcut length. */
function shownJobSettings(fixture: ComponentFixture<CutOptimizerPage>): string[] {
  return [...jobSettings(fixture).querySelectorAll('input')].map((input) => input.value);
}

function headings(fixture: ComponentFixture<CutOptimizerPage>): string[] {
  return [...root(fixture).querySelectorAll('h1')].map((h1) => h1.textContent.trim());
}

/** Fills the Stock entries, then the Parts, adding entries as needed. Each Stock is `[length, quantity]`. */
async function fill(
  fixture: ComponentFixture<CutOptimizerPage>,
  stockEntries: readonly (readonly [string, string])[],
  parts: readonly (readonly [string, string, string])[],
): Promise<void> {
  for (const [index, [length, quantity]] of stockEntries.entries()) {
    if (index > 0) {
      await press(fixture, button(root(fixture), 'Add Stock'));
    }
    const entry = stockEntry(fixture, `Stock ${index + 1}`);
    await type(fixture, field(entry, 'Length'), length);
    await type(fixture, field(entry, 'Quantity'), quantity);
  }
  for (const [index, [name, length, quantity]] of parts.entries()) {
    if (index > 0) {
      await press(fixture, button(root(fixture), 'Add Part'));
    }
    const entry = part(fixture, `Part ${index + 1}`);
    await type(fixture, field(entry, 'Name (optional)'), name);
    await type(fixture, field(entry, 'Length'), length);
    await type(fixture, field(entry, 'Quantity'), quantity);
  }
}

function generateButton(
  fixture: ComponentFixture<CutOptimizerPage>,
  name = 'Generate Cutting Plan',
): HTMLButtonElement {
  return button(root(fixture), name);
}

/** The Cutting Plan section, shown once generated. */
function plan(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
  const found = root(fixture).querySelector<HTMLElement>('section#cutting-plan');
  if (!found) {
    throw new Error('No Cutting Plan.');
  }
  return found;
}

function textOf(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

/** Each term of the plan's totals followed by its descriptions. */
function totals(fixture: ComponentFixture<CutOptimizerPage>): string[][] {
  return [...plan(fixture).querySelectorAll('#plan-summary dl > div')].map((group) =>
    [...group.children].map((child) => textOf(child)),
  );
}

/** Each layout's heading, its Cut order, then its Cuts, Trim and Leftover. */
function layouts(fixture: ComponentFixture<CutOptimizerPage>): string[][] {
  return [...plan(fixture).querySelectorAll('article')].map((article) => [
    textOf(article.querySelector('h4')),
    ...[...article.querySelectorAll('ol > li, dl > div')].map((item) =>
      [...item.children].map((child) => textOf(child)).join(' '),
    ),
  ]);
}

/** Each layout's bar, as its segments `[kind, flex-grow, labels]`. */
function bars(fixture: ComponentFixture<CutOptimizerPage>): [string | null, string, string][][] {
  return [...plan(fixture).querySelectorAll('article wt-stock-bar')].map((bar) =>
    [...bar.querySelectorAll<HTMLElement>('[data-kind]')].map((segment) => [
      segment.getAttribute('data-kind'),
      segment.style.flexGrow,
      [...segment.children].map((child) => textOf(child)).join(' | '),
    ]),
  );
}

function unplacedParts(fixture: ComponentFixture<CutOptimizerPage>): string[] {
  return [...plan(fixture).querySelectorAll('section#unplaced-parts li')].map((li) => textOf(li));
}

describe('CutOptimizerPage', () => {
  it("shows the Tool's name as its only h1 in English", async () => {
    const fixture = render();
    await fixture.whenStable();

    expect(headings(fixture)).toEqual(['Cut Optimizer']);
  });

  it("shows the Tool's name as its only h1 in Spanish", async () => {
    const fixture = render();
    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(headings(fixture)).toEqual(['Optimizador de cortes']);
  });

  it('introduces the Tool in English', async () => {
    const fixture = render();
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('p')?.textContent.trim()).toBe(
      'Plan how to cut your Parts out of your Stock with the least Waste.',
    );
  });

  it('introduces the Tool in Spanish', async () => {
    const fixture = render();
    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('p')?.textContent.trim()).toBe(
      'Planifica cómo cortar tus piezas del material con el mínimo desperdicio.',
    );
  });

  it('has no accessibility violations', async () => {
    const fixture = render();
    await fixture.whenStable();

    await expectNoAxeViolations(fixture.nativeElement as HTMLElement);
  });

  describe('Stock', () => {
    it('starts with one empty Stock entry with a labelled length and quantity', async () => {
      const fixture = render();
      await fixture.whenStable();

      expect(shownStock(fixture)).toEqual([['Stock 1', '', '']]);
      const entry = stockEntry(fixture, 'Stock 1');
      expect(field(entry, 'Length').value).toBe('');
      expect(description(fixture, field(entry, 'Quantity'))).toEqual([
        'Empty means as many as needed.',
      ]);
    });

    it('adds an empty Stock entry at the end and moves focus to its length', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');

      await press(fixture, button(root(fixture), 'Add Stock'));

      expect(shownStock(fixture)).toEqual([
        ['Stock 1', '2400', ''],
        ['Stock 2', '', ''],
      ]);
      expect(document.activeElement).toBe(field(stockEntry(fixture, 'Stock 2'), 'Length'));
    });

    it('keeps what is typed in each entry', async () => {
      const fixture = render();
      await fixture.whenStable();
      await press(fixture, button(root(fixture), 'Add Stock'));

      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400 mm');
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Quantity'), '3');
      await type(fixture, field(stockEntry(fixture, 'Stock 2'), 'Length'), '94 1/2"');
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '1800 mm');

      expect(shownStock(fixture)).toEqual([
        ['Stock 1', '1800 mm', '3'],
        ['Stock 2', '94 1/2"', ''],
      ]);
    });

    it('removes an entry, numbers the rest in order and focuses the entry that took its place', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');
      await press(fixture, button(root(fixture), 'Add Stock'));
      await type(fixture, field(stockEntry(fixture, 'Stock 2'), 'Length'), '1800');
      await press(fixture, button(root(fixture), 'Add Stock'));
      await type(fixture, field(stockEntry(fixture, 'Stock 3'), 'Length'), '1200');

      await press(fixture, button(root(fixture), 'Remove Stock 2'));

      expect(shownStock(fixture)).toEqual([
        ['Stock 1', '2400', ''],
        ['Stock 2', '1200', ''],
      ]);
      expect(document.activeElement).toBe(field(stockEntry(fixture, 'Stock 2'), 'Length'));
    });

    it('focuses the entry before when the last one is removed', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');
      await press(fixture, button(root(fixture), 'Add Stock'));

      await press(fixture, button(root(fixture), 'Remove Stock 2'));

      expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(document.activeElement).toBe(field(stockEntry(fixture, 'Stock 1'), 'Length'));
    });

    it('focuses "Add Stock" when the only entry is removed', async () => {
      const fixture = render();
      await fixture.whenStable();

      await press(fixture, button(root(fixture), 'Remove Stock 1'));

      expect(shownStock(fixture)).toEqual([]);
      expect(document.activeElement).toBe(button(root(fixture), 'Add Stock'));
    });

    it('shows each Remove button as "Remove" and names it after its entry', async () => {
      const fixture = render();
      await fixture.whenStable();

      const remove = button(stockEntry(fixture, 'Stock 1'), 'Remove Stock 1');
      expect(remove.textContent.trim()).toBe('Remove');
    });

    it('accepts an empty quantity as as many as needed, with no message', async () => {
      const fixture = render();
      await fixture.whenStable();
      const entry = stockEntry(fixture, 'Stock 1');

      await type(fixture, field(entry, 'Length'), '2400');
      await type(fixture, field(entry, 'Quantity'), '');

      expect(alerts(fixture)).toEqual([]);
      expect(field(entry, 'Quantity').getAttribute('aria-invalid')).toBeNull();
    });

    it('shows no length message while the length is empty', async () => {
      const fixture = render();
      await fixture.whenStable();
      const entry = stockEntry(fixture, 'Stock 1');

      await type(fixture, field(entry, 'Quantity'), '0');

      expect(alerts(fixture)).toEqual([
        'The quantity must be a whole number greater than zero, or empty for as many as needed.',
      ]);
      expect(field(entry, 'Length').getAttribute('aria-invalid')).toBeNull();
    });

    it.each([
      ['24oo', 'That length can\'t be read. Try something like 2400, 94 1/2" or 2400 mm.'],
      ['0', 'A length must be greater than zero.'],
      ['-2400 mm', 'A length must be greater than zero.'],
    ])('shows a message for the length %j on the length only', async (length, message) => {
      const fixture = render();
      await fixture.whenStable();
      const entry = stockEntry(fixture, 'Stock 1');

      await type(fixture, field(entry, 'Length'), length);

      expect(alerts(fixture)).toEqual([message]);
      expect(field(entry, 'Length').getAttribute('aria-invalid')).toBe('true');
      expect(description(fixture, field(entry, 'Length'))).toEqual([message]);
      expect(field(entry, 'Quantity').getAttribute('aria-invalid')).toBeNull();
    });

    it.each(['0', '-1', '1.5', 'two'])(
      'shows a message for the quantity %j on the quantity only',
      async (quantity) => {
        const fixture = render();
        await fixture.whenStable();
        const entry = stockEntry(fixture, 'Stock 1');
        const message =
          'The quantity must be a whole number greater than zero, or empty for as many as needed.';

        await type(fixture, field(entry, 'Length'), '2400');
        await type(fixture, field(entry, 'Quantity'), quantity);

        expect(alerts(fixture)).toEqual([message]);
        expect(field(entry, 'Quantity').getAttribute('aria-invalid')).toBe('true');
        expect(description(fixture, field(entry, 'Quantity'))).toEqual([
          'Empty means as many as needed.',
          message,
        ]);
        expect(field(entry, 'Length').getAttribute('aria-invalid')).toBeNull();
      },
    );

    it('shows each message in the entry it belongs to', async () => {
      const fixture = render();
      await fixture.whenStable();
      await press(fixture, button(root(fixture), 'Add Stock'));

      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');
      await type(fixture, field(stockEntry(fixture, 'Stock 2'), 'Length'), '0');

      const first = field(stockEntry(fixture, 'Stock 1'), 'Length');
      const second = field(stockEntry(fixture, 'Stock 2'), 'Length');
      expect(first.getAttribute('aria-invalid')).toBeNull();
      expect(description(fixture, first)).toEqual([]);
      expect(second.getAttribute('aria-invalid')).toBe('true');
      expect(description(fixture, second)).toEqual(['A length must be greater than zero.']);
    });

    it('reads a bare length in the preferred Unit System', async () => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();
      const entry = stockEntry(fixture, 'Stock 1');

      await type(fixture, field(entry, 'Length'), '94 1/2');
      expect(alerts(fixture)).toEqual([]);
    });

    it('converts a length to the new Unit System when it changes', async () => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '94 1/2');

      TestBed.inject(SettingsStore).setUnitSystem('metric');
      await fixture.whenStable();

      // 94 1/2" = 2400.3 mm.
      expect(field(stockEntry(fixture, 'Stock 1'), 'Length').value).toBe('2400.3 mm');
      expect(alerts(fixture)).toEqual([]);
    });

    it('is in Spanish, with its messages', async () => {
      const fixture = render();
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();
      const entry = stockEntry(fixture, 'Material 1');

      await type(fixture, field(entry, 'Longitud'), 'abc');
      await type(fixture, field(entry, 'Cantidad'), '1,5');

      expect(root(fixture).querySelector('section#stock h2')?.textContent.trim()).toBe('Material');
      expect(description(fixture, field(entry, 'Cantidad'))[0]).toBe(
        'Vacía: tanto material como haga falta.',
      );
      expect(alerts(fixture)).toEqual([
        'No se puede leer esa longitud. Prueba con algo como 2400, 94 1/2" o 2400 mm.',
        'La cantidad debe ser un número entero mayor que cero, o quedar vacía para usar tanto material como haga falta.',
      ]);
      expect(button(entry, 'Quitar material 1').textContent.trim()).toBe('Quitar');
      expect(button(root(fixture), 'Añadir material')).toBeTruthy();
    });

    it('has no accessibility violations with several entries', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');
      await press(fixture, button(root(fixture), 'Add Stock'));

      await expectNoAxeViolations(root(fixture));
    });

    it('has no accessibility violations with a message shown', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), 'abc');
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Quantity'), '0');

      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('Cut List', () => {
    const quantityMessage = 'The quantity must be a whole number greater than zero.';

    it('starts with one empty Part with a labelled name, length and quantity', async () => {
      const fixture = render();
      await fixture.whenStable();

      expect(root(fixture).querySelector('section#cut-list h2')?.textContent.trim()).toBe(
        'Cut List',
      );
      expect(shownParts(fixture)).toEqual([['Part 1', '', '', '']]);
      const first = part(fixture, 'Part 1');
      expect(field(first, 'Name (optional)').value).toBe('');
      expect(field(first, 'Length').value).toBe('');
      expect(field(first, 'Quantity').value).toBe('');
    });

    it('adds a Part at the end and moves focus to its name', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), '720 mm');
      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '6');

      await press(fixture, button(root(fixture), 'Add Part'));

      expect(shownParts(fixture)).toEqual([
        ['Part 1', '', '720 mm', '6'],
        ['Part 2', '', '', ''],
      ]);
      expect(document.activeElement).toBe(field(part(fixture, 'Part 2'), 'Name (optional)'));
    });

    it('keeps what is typed in each Part, with and without a name', async () => {
      const fixture = render();
      await fixture.whenStable();
      await press(fixture, button(root(fixture), 'Add Part'));

      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), '720 mm');
      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '6');
      await type(fixture, field(part(fixture, 'Part 2'), 'Name (optional)'), 'rail');
      await type(fixture, field(part(fixture, 'Part 2'), 'Length'), '21 1/4"');
      await type(fixture, field(part(fixture, 'Part 2'), 'Quantity'), '4');

      expect(shownParts(fixture)).toEqual([
        ['Part 1', '', '720 mm', '6'],
        ['Part 2', 'rail', '21 1/4"', '4'],
      ]);
      expect(alerts(fixture)).toEqual([]);
    });

    it('edits a Part, adding and clearing its name', async () => {
      const fixture = render();
      await fixture.whenStable();
      const first = part(fixture, 'Part 1');
      await type(fixture, field(first, 'Length'), '720');
      await type(fixture, field(first, 'Quantity'), '6');

      await type(fixture, field(first, 'Name (optional)'), 'leg');
      expect(shownParts(fixture)).toEqual([['Part 1', 'leg', '720', '6']]);

      await type(fixture, field(first, 'Name (optional)'), '');
      await type(fixture, field(first, 'Length'), '700');
      await type(fixture, field(first, 'Quantity'), '4');
      expect(shownParts(fixture)).toEqual([['Part 1', '', '700', '4']]);
      expect(alerts(fixture)).toEqual([]);
    });

    it('keeps the Cut List apart from the Stock', async () => {
      const fixture = render();
      await fixture.whenStable();

      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');
      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), '720');

      expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(shownParts(fixture)).toEqual([['Part 1', '', '720', '']]);
    });

    it('removes a Part, numbers the rest in order and focuses the Part that took its place', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'leg');
      await press(fixture, button(root(fixture), 'Add Part'));
      await type(fixture, field(part(fixture, 'Part 2'), 'Name (optional)'), 'rail');
      await press(fixture, button(root(fixture), 'Add Part'));
      await type(fixture, field(part(fixture, 'Part 3'), 'Name (optional)'), 'shelf');

      await press(fixture, button(root(fixture), 'Remove Part 2'));

      expect(shownParts(fixture)).toEqual([
        ['Part 1', 'leg', '', ''],
        ['Part 2', 'shelf', '', ''],
      ]);
      expect(document.activeElement).toBe(field(part(fixture, 'Part 2'), 'Name (optional)'));
    });

    it('focuses the Part before when the last one is removed', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'leg');
      await press(fixture, button(root(fixture), 'Add Part'));

      await press(fixture, button(root(fixture), 'Remove Part 2'));

      expect(shownParts(fixture)).toEqual([['Part 1', 'leg', '', '']]);
      expect(document.activeElement).toBe(field(part(fixture, 'Part 1'), 'Name (optional)'));
    });

    it('focuses "Add Part" when the only Part is removed', async () => {
      const fixture = render();
      await fixture.whenStable();

      await press(fixture, button(root(fixture), 'Remove Part 1'));

      expect(shownParts(fixture)).toEqual([]);
      expect(document.activeElement).toBe(button(root(fixture), 'Add Part'));
    });

    it('shows each Remove button as "Remove" and names it after its Part', async () => {
      const fixture = render();
      await fixture.whenStable();

      expect(button(part(fixture, 'Part 1'), 'Remove Part 1').textContent.trim()).toBe('Remove');
    });

    it('shows no message while the length and the quantity are empty', async () => {
      const fixture = render();
      await fixture.whenStable();
      const first = part(fixture, 'Part 1');

      await type(fixture, field(first, 'Name (optional)'), 'leg');

      expect(alerts(fixture)).toEqual([]);
      expect(field(first, 'Length').getAttribute('aria-invalid')).toBeNull();
      expect(field(first, 'Quantity').getAttribute('aria-invalid')).toBeNull();
    });

    it.each([
      ['72o', 'That length can\'t be read. Try something like 2400, 94 1/2" or 2400 mm.'],
      ['0', 'A length must be greater than zero.'],
      ['-720 mm', 'A length must be greater than zero.'],
    ])('shows a message for the length %j on the length only', async (length, message) => {
      const fixture = render();
      await fixture.whenStable();
      const first = part(fixture, 'Part 1');

      await type(fixture, field(first, 'Quantity'), '2');
      await type(fixture, field(first, 'Length'), length);

      expect(alerts(fixture)).toEqual([message]);
      expect(field(first, 'Length').getAttribute('aria-invalid')).toBe('true');
      expect(description(fixture, field(first, 'Length'))).toEqual([message]);
      expect(field(first, 'Quantity').getAttribute('aria-invalid')).toBeNull();
      expect(field(first, 'Name (optional)').getAttribute('aria-invalid')).toBeNull();
    });

    it.each(['0', '-1', '1.5', 'two'])(
      'shows a message for the quantity %j on the quantity only',
      async (quantity) => {
        const fixture = render();
        await fixture.whenStable();
        const first = part(fixture, 'Part 1');

        await type(fixture, field(first, 'Length'), '720');
        await type(fixture, field(first, 'Quantity'), quantity);

        expect(alerts(fixture)).toEqual([quantityMessage]);
        expect(field(first, 'Quantity').getAttribute('aria-invalid')).toBe('true');
        expect(description(fixture, field(first, 'Quantity'))).toEqual([quantityMessage]);
        expect(field(first, 'Length').getAttribute('aria-invalid')).toBeNull();
      },
    );

    it('shows each message in the Part it belongs to', async () => {
      const fixture = render();
      await fixture.whenStable();
      await press(fixture, button(root(fixture), 'Add Part'));

      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '2');
      await type(fixture, field(part(fixture, 'Part 2'), 'Quantity'), '0');

      const first = field(part(fixture, 'Part 1'), 'Quantity');
      const second = field(part(fixture, 'Part 2'), 'Quantity');
      expect(first.getAttribute('aria-invalid')).toBeNull();
      expect(description(fixture, first)).toEqual([]);
      expect(second.getAttribute('aria-invalid')).toBe('true');
      expect(description(fixture, second)).toEqual([quantityMessage]);
    });

    it('shows a message on a field while the other one is still empty', async () => {
      const fixture = render();
      await fixture.whenStable();
      await press(fixture, button(root(fixture), 'Add Part'));

      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), 'abc');
      await type(fixture, field(part(fixture, 'Part 2'), 'Quantity'), '0');

      expect(alerts(fixture)).toEqual([
        'That length can\'t be read. Try something like 2400, 94 1/2" or 2400 mm.',
        quantityMessage,
      ]);
      expect(field(part(fixture, 'Part 1'), 'Length').getAttribute('aria-invalid')).toBe('true');
      expect(field(part(fixture, 'Part 2'), 'Quantity').getAttribute('aria-invalid')).toBe('true');
    });

    it('keeps a message with its Part when a Part before it is removed', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '2');
      await press(fixture, button(root(fixture), 'Add Part'));
      await type(fixture, field(part(fixture, 'Part 2'), 'Quantity'), '0');

      await press(fixture, button(root(fixture), 'Remove Part 1'));

      expect(shownParts(fixture)).toEqual([['Part 1', '', '', '0']]);
      const quantity = field(part(fixture, 'Part 1'), 'Quantity');
      expect(quantity.getAttribute('aria-invalid')).toBe('true');
      expect(description(fixture, quantity)).toEqual([quantityMessage]);
    });

    it('adds an empty Part after a removal, leaving the others as they were', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'leg');
      await press(fixture, button(root(fixture), 'Add Part'));
      await type(fixture, field(part(fixture, 'Part 2'), 'Name (optional)'), 'rail');
      await press(fixture, button(root(fixture), 'Add Part'));
      await type(fixture, field(part(fixture, 'Part 3'), 'Name (optional)'), 'shelf');
      await press(fixture, button(root(fixture), 'Remove Part 2'));

      await press(fixture, button(root(fixture), 'Add Part'));

      expect(shownParts(fixture)).toEqual([
        ['Part 1', 'leg', '', ''],
        ['Part 2', 'shelf', '', ''],
        ['Part 3', '', '', ''],
      ]);
      expect(document.activeElement).toBe(field(part(fixture, 'Part 3'), 'Name (optional)'));
    });

    it('reads a bare length in the preferred Unit System', async () => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();
      const first = part(fixture, 'Part 1');

      await type(fixture, field(first, 'Length'), '28 3/8');
      expect(alerts(fixture)).toEqual([]);
    });

    it('converts a length to the new Unit System when it changes', async () => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), '28 3/8');

      TestBed.inject(SettingsStore).setUnitSystem('metric');
      await fixture.whenStable();

      // 28 3/8" = 720.725 mm, to the nearest tenth of a millimetre.
      expect(field(part(fixture, 'Part 1'), 'Length').value).toBe('720.7 mm');
      expect(alerts(fixture)).toEqual([]);
    });

    it('is in Spanish, with its messages', async () => {
      const fixture = render();
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();
      const first = part(fixture, 'Pieza 1');

      await type(fixture, field(first, 'Nombre (opcional)'), 'pata');
      await type(fixture, field(first, 'Longitud'), 'abc');
      await type(fixture, field(first, 'Cantidad'), '1,5');

      expect(root(fixture).querySelector('section#cut-list h2')?.textContent.trim()).toBe(
        'Lista de piezas',
      );
      expect(alerts(fixture)).toEqual([
        'No se puede leer esa longitud. Prueba con algo como 2400, 94 1/2" o 2400 mm.',
        'La cantidad debe ser un número entero mayor que cero.',
      ]);
      expect(button(first, 'Quitar pieza 1').textContent.trim()).toBe('Quitar');
      expect(button(root(fixture), 'Añadir pieza')).toBeTruthy();
    });

    it('has no accessibility violations with several Parts', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'leg');
      await press(fixture, button(root(fixture), 'Add Part'));

      await expectNoAxeViolations(root(fixture));
    });

    it('has no accessibility violations with a message shown', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), 'abc');
      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '0');

      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('Job settings', () => {
    const kerfLabel = 'Kerf';
    const trimLabel = 'Trim at each end';
    const minimumOffcutLengthLabel = 'Minimum Offcut Length';

    it('shows labelled Kerf, Trim and minimum Offcut length under a heading', async () => {
      const fixture = render();
      await fixture.whenStable();
      const section = jobSettings(fixture);

      expect(section.querySelector('h2')?.textContent.trim()).toBe('Job settings');
      expect(
        [kerfLabel, trimLabel, minimumOffcutLengthLabel].map((label) =>
          description(fixture, field(section, label)),
        ),
      ).toEqual([
        ['Material lost in every Cut.'],
        ['Cut off both ends of every Stock before placing Parts.'],
        ['Shorter leftovers count as Waste.'],
      ]);
    });

    it.each([
      ['metric', ['3 mm', '0 mm', '300 mm']],
      ['imperial', ['1/8"', '0"', '12"']],
    ] as const)('starts from the %s defaults', async (unitSystem, defaults) => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem(unitSystem);
      await fixture.whenStable();

      expect(shownJobSettings(fixture)).toEqual(defaults);
    });

    it('starts from the defaults the woodworker set', async () => {
      const fixture = render();
      const store = TestBed.inject(SettingsStore);
      store.setCutOptimizerKerf(2);
      store.setCutOptimizerTrim(5);
      store.setCutOptimizerMinimumOffcutLength(500);
      await fixture.whenStable();

      expect(shownJobSettings(fixture)).toEqual(['2 mm', '5 mm', '500 mm']);
    });

    it('changes only the current job, never the defaults', async () => {
      const fixture = render();
      await fixture.whenStable();
      const store = TestBed.inject(SettingsStore);

      await type(fixture, field(jobSettings(fixture), kerfLabel), '2.5 mm');
      await type(fixture, field(jobSettings(fixture), trimLabel), '10 mm');
      await type(fixture, field(jobSettings(fixture), minimumOffcutLengthLabel), '150 mm');

      expect(shownJobSettings(fixture)).toEqual(['2.5 mm', '10 mm', '150 mm']);
      expect(store.cutOptimizerDefaults()).toEqual({
        kerfMillimetres: 3,
        trimMillimetres: 0,
        minimumOffcutLengthMillimetres: 300,
      });
      expect(store.cutOptimizerSetByUser()).toEqual({
        kerf: false,
        trim: false,
        minimumOffcutLength: false,
      });
    });

    it('converts a changed value when the Unit System changes, and follows it elsewhere', async () => {
      const fixture = render();
      await fixture.whenStable();

      await type(fixture, field(jobSettings(fixture), kerfLabel), '2.5 mm');
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();

      // 2.5 mm = 0.098" = 1.57 sixteenths, so 1/8".
      expect(shownJobSettings(fixture)).toEqual(['1/8"', '0"', '12"']);
      expect(alerts(fixture)).toEqual([]);
    });

    it('keeps the Imperial defaults when a value is changed in Imperial', async () => {
      const fixture = render();
      const store = TestBed.inject(SettingsStore);
      store.setUnitSystem('imperial');
      await fixture.whenStable();

      await type(fixture, field(jobSettings(fixture), kerfLabel), '1/4');

      expect(shownJobSettings(fixture)).toEqual(['1/4', '0"', '12"']);
      expect(alerts(fixture)).toEqual([]);
      expect(store.cutOptimizerDefaults()).toEqual({
        kerfMillimetres: 3.175,
        trimMillimetres: 0,
        minimumOffcutLengthMillimetres: 304.8,
      });
      expect(store.cutOptimizerSetByUser().kerf).toBe(false);
    });

    it.each([kerfLabel, trimLabel, minimumOffcutLengthLabel])(
      'accepts zero for %s with no message',
      async (label) => {
        const fixture = render();
        await fixture.whenStable();

        await type(fixture, field(jobSettings(fixture), label), '0');

        expect(alerts(fixture)).toEqual([]);
        expect(field(jobSettings(fixture), label).getAttribute('aria-invalid')).toBeNull();
      },
    );

    it.each([
      {
        label: kerfLabel,
        name: 'a negative Kerf',
        text: '-1 mm',
        message: "A length can't be negative. Use 0 or more.",
        hint: 'Material lost in every Cut.',
      },
      {
        label: trimLabel,
        name: 'an unreadable Trim',
        text: '5oo',
        message: 'That length can\'t be read. Try something like 5 mm, 1/8" or 0.',
        hint: 'Cut off both ends of every Stock before placing Parts.',
      },
      {
        name: 'an empty minimum Offcut length',
        label: minimumOffcutLengthLabel,
        text: '',
        message: 'Enter a length, or 0 for none.',
        hint: 'Shorter leftovers count as Waste.',
      },
    ])('shows a message for $name on its field only', async ({ label, text, message, hint }) => {
      const fixture = render();
      await fixture.whenStable();
      const section = jobSettings(fixture);

      await type(fixture, field(section, label), text);

      expect(alerts(fixture)).toEqual([message]);
      expect(field(section, label).getAttribute('aria-invalid')).toBe('true');
      expect(description(fixture, field(section, label))).toEqual([hint, message]);
      expect(section.querySelectorAll('[aria-invalid="true"]')).toHaveLength(1);
    });

    it('links to the settings, where the defaults are changed', async () => {
      const fixture = render();
      await fixture.whenStable();

      const link = jobSettings(fixture).querySelector('a');
      expect(link?.textContent.trim()).toBe('Change your defaults in Settings');
      expect(link?.getAttribute('href')).toBe('/settings');
    });

    it('is in Spanish, with its messages', async () => {
      const fixture = render();
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();
      const section = jobSettings(fixture);

      await type(fixture, field(section, 'Grosor de corte'), '-1');
      await type(fixture, field(section, 'Saneado en cada extremo'), 'abc');
      await type(fixture, field(section, 'Longitud mínima de retal'), '');

      expect(section.querySelector('h2')?.textContent.trim()).toBe('Ajustes del trabajo');
      expect(description(fixture, field(section, 'Grosor de corte'))[0]).toBe(
        'Material que se pierde en cada corte.',
      );
      expect(alerts(fixture)).toEqual([
        'Una longitud no puede ser negativa. Usa 0 o más.',
        'No se puede leer esa longitud. Prueba con algo como 5 mm, 1/8" o 0.',
        'Escribe una longitud, o 0 para ninguna.',
      ]);
      expect(section.querySelector('a')?.textContent.trim()).toBe(
        'Cambia tus valores por defecto en Ajustes',
      );
    });

    it('has no accessibility violations with a message shown', async () => {
      const fixture = render();
      await fixture.whenStable();
      await type(fixture, field(jobSettings(fixture), kerfLabel), '-1');

      await expectNoAxeViolations(root(fixture));
    });

    it('offers the Linear Strategies, starting on Fewest Stock with what it optimizes', async () => {
      const fixture = render();
      await fixture.whenStable();

      const strategy = strategySelect(fixture);
      expect(strategy.labels[0].textContent.trim()).toBe('Strategy');
      expect([...strategy.options].map((option) => option.textContent.trim())).toEqual([
        'Fewest Stock',
        'Largest Offcut',
      ]);
      expect(strategy.value).toBe('fewest-stock');
      expect(description(fixture, strategy)).toEqual([
        'Uses as few Stock as possible, then the least total Stock length, then keeps the longest Offcuts.',
      ]);
    });

    it('describes the Strategy chosen, and the one chosen back', async () => {
      const fixture = render();
      await fixture.whenStable();

      await chooseStrategy(fixture, 'largest-offcut');
      expect(strategySelect(fixture).value).toBe('largest-offcut');
      expect(description(fixture, strategySelect(fixture))).toEqual([
        'Uses as few Stock as possible, then keeps the single longest Offcut, even if that takes longer Stock.',
      ]);

      await chooseStrategy(fixture, 'fewest-stock');
      expect(description(fixture, strategySelect(fixture))).toEqual([
        'Uses as few Stock as possible, then the least total Stock length, then keeps the longest Offcuts.',
      ]);
    });

    it('offers the Strategies in Spanish', async () => {
      const fixture = render();
      await fixture.whenStable();
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      await chooseStrategy(fixture, 'largest-offcut');

      const strategy = strategySelect(fixture);
      expect([...strategy.options].map((option) => option.textContent.trim())).toEqual([
        'Menos material',
        'Retal más grande',
      ]);
      expect(description(fixture, strategy)).toEqual([
        'Usa el menor número de materiales posible y después conserva el retal más largo, aunque sea de un material más largo.',
      ]);
    });

    it('has no accessibility violations with Largest Offcut chosen', async () => {
      const fixture = render();
      await fixture.whenStable();

      await chooseStrategy(fixture, 'largest-offcut');

      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('Cutting Plan', () => {
    /** Two Stock of three legs with Waste, and one with the shelf and an Offcut. */
    const legsAndShelf = [
      [['2400', '']],
      [
        ['leg', '720', '6'],
        ['shelf', '2000', '1'],
      ],
    ] as const;

    /** One rail fits the only Stock; the second runs out of Stock and the top is too long. */
    const withUnplacedParts = [
      [['1800', '1']],
      [
        ['rail', '1000', '2'],
        ['top', '2000', '1'],
      ],
    ] as const;

    const notEnoughStock =
      'Not enough Stock: the limited Stock that fits is used up, and no unlimited Stock fits. Add more Stock.';

    it('cannot be generated until there is Stock and a Part, and says so', async () => {
      const fixture = render();
      await fixture.whenStable();

      const generate = generateButton(fixture);
      expect(generate.disabled).toBe(true);
      expect(description(fixture, generate)).toEqual([
        'Add at least one Stock and one Part to generate the Cutting Plan.',
      ]);
      expect(root(fixture).querySelector('section#cutting-plan')).toBeNull();
      expect(textOf(root(fixture).querySelector('#plan-placeholder'))).toBe(
        'Your Cutting Plan appears here once you generate it.',
      );
    });

    it('can be generated once the input is valid, ignoring blank entries', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['2400', '']], [['leg', '720', '6']]);
      await press(fixture, button(root(fixture), 'Add Stock'));

      const generate = generateButton(fixture);
      expect(generate.disabled).toBe(false);
      expect(generate.getAttribute('aria-describedby')).toBeNull();
    });

    it('is built with the Strategy chosen, and names it', async () => {
      // Two 2000 mm Parts need two Stock: Fewest Stock takes two 2400s, Largest Offcut two 3000s.
      const fixture = render();
      await fixture.whenStable();
      await fill(
        fixture,
        [
          ['2400', ''],
          ['3000', ''],
        ],
        [['side', '2000', '2']],
      );

      await chooseStrategy(fixture, 'largest-offcut');
      await press(fixture, generateButton(fixture));

      expect(totals(fixture)).toEqual([
        ['Stock used', '2 in total', '2 × 3000 mm'],
        ['Waste', '6 mm', 'Leftover Waste, Trim and Kerf added up.'],
        ['Offcuts to keep', '997 mm, 997 mm'],
      ]);
      expect(textOf(plan(fixture).querySelector('#plan-settings'))).toBe(
        'Kerf 3 mm · Trim 0 mm at each end · Minimum Offcut Length 300 mm · Strategy: Largest Offcut',
      );
    });

    it('cannot be generated while a field is invalid, and says so', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['2400', '']], [['leg', '720', '6']]);

      await type(fixture, field(jobSettings(fixture), 'Kerf'), '-1');

      expect(generateButton(fixture).disabled).toBe(true);
      expect(description(fixture, generateButton(fixture))).toEqual([
        'Fix the fields marked above to generate the Cutting Plan.',
      ]);
    });

    it('cannot be generated while an entry is filled in only in part, and says so', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['2400', '']], [['leg', '720', '']]);

      expect(generateButton(fixture).disabled).toBe(true);
      expect(description(fixture, generateButton(fixture))).toEqual([
        "Fill in the length of every Stock and the length and quantity of every Part, or remove the ones you don't need.",
      ]);
    });

    it('shows the totals, the settings it used and the grouped layouts', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);

      await press(fixture, generateButton(fixture));

      expect(textOf(plan(fixture).querySelector('h2'))).toBe('Cutting Plan');
      expect(totals(fixture)).toEqual([
        ['Stock used', '3 in total', '3 × 2400 mm'],
        ['Waste', '483 mm', 'Leftover Waste, Trim and Kerf added up.'],
        ['Offcuts to keep', '397 mm'],
      ]);
      expect(textOf(plan(fixture).querySelector('#plan-settings'))).toBe(
        'Kerf 3 mm · Trim 0 mm at each end · Minimum Offcut Length 300 mm · Strategy: Fewest Stock',
      );
      expect(textOf(plan(fixture).querySelector('section#layouts h3'))).toBe('Layouts');
      expect(layouts(fixture)).toEqual([
        [
          '1× Stock 2400 mm',
          'shelf 2000 mm',
          'Cuts 1',
          'Trim None',
          'Leftover Offcut 397 mm, keep it',
        ],
        [
          '2× Stock 2400 mm',
          'leg 720 mm',
          'leg 720 mm',
          'leg 720 mm',
          'Cuts 3',
          'Trim None',
          'Leftover Waste 231 mm',
        ],
      ]);
      expect(plan(fixture).querySelector('section#unplaced-parts')).toBeNull();
    });

    it('shows the Trim and a Stock with nothing left, and unnamed Parts by length', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['2410', '']], [['', '1198.5', '2']]);
      await type(fixture, field(jobSettings(fixture), 'Trim at each end'), '5');

      await press(fixture, generateButton(fixture));

      expect(layouts(fixture)).toEqual([
        [
          '1× Stock 2410 mm',
          '1198.5 mm',
          '1198.5 mm',
          'Cuts 1',
          'Trim 5 mm at each end',
          'Leftover None, the Parts use the whole Stock',
        ],
      ]);
      expect(totals(fixture)[2]).toEqual(['Offcuts to keep', 'None']);
    });

    it('draws a bar of each layout under its heading, sized and labelled like its text', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);

      await press(fixture, generateButton(fixture));

      for (const article of plan(fixture).querySelectorAll('article')) {
        expect(article.querySelector('h4 + wt-stock-bar')).not.toBeNull();
      }
      expect(bars(fixture)).toEqual([
        [
          ['part', '2000', '1 | 2000 mm'],
          ['kerf', '3', ''],
          ['offcut', '397', 'Offcut | 397 mm'],
        ],
        [
          ['part', '720', '1 | 720 mm'],
          ['kerf', '3', ''],
          ['part', '720', '2 | 720 mm'],
          ['kerf', '3', ''],
          ['part', '720', '3 | 720 mm'],
          ['kerf', '3', ''],
          ['waste', '231', ''],
        ],
      ]);
    });

    it('draws the Trim at both ends and moves the number of a very short Part under the bar', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(
        fixture,
        [['2400', '']],
        [
          ['rail', '900', '2'],
          ['stile', '540', '1'],
          ['spacer', '30', '1'],
        ],
      );
      await type(fixture, field(jobSettings(fixture), 'Trim at each end'), '5');

      await press(fixture, generateButton(fixture));

      // 5 + 900 + 3 + 900 + 3 + 540 + 3 + 30 + 3 + 8 + 5 = 2 400 mm; the spacer is 1.25 % of it.
      expect(bars(fixture)).toEqual([
        [
          ['trim', '5', ''],
          ['part', '900', '1 | 900 mm'],
          ['kerf', '3', ''],
          ['part', '900', '2 | 900 mm'],
          ['kerf', '3', ''],
          ['part', '540', '3 | 540 mm'],
          ['kerf', '3', ''],
          ['part', '30', ''],
          ['kerf', '3', ''],
          ['waste', '8', ''],
          ['trim', '5', ''],
        ],
      ]);
      expect(textOf(plan(fixture).querySelector('article wt-stock-bar [data-marker]'))).toBe('4');
      expect(layouts(fixture)[0]).toContain('spacer 30 mm');
    });

    it('keeps drawing the Trim the plan was generated with when the Trim changes', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['2400', '']], [['leg', '720', '1']]);
      await type(fixture, field(jobSettings(fixture), 'Trim at each end'), '5');
      await press(fixture, generateButton(fixture));

      await type(fixture, field(jobSettings(fixture), 'Trim at each end'), '10');

      expect(bars(fixture)[0].filter(([kind]) => kind === 'trim')).toEqual([
        ['trim', '5', ''],
        ['trim', '5', ''],
      ]);
    });

    it('explains the bars once, above the layouts', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);

      await press(fixture, generateButton(fixture));

      const legends = plan(fixture).querySelectorAll('section#layouts wt-stock-bar-legend');
      expect(legends).toHaveLength(1);
      expect([...legends[0].querySelectorAll('li')].map((item) => textOf(item))).toEqual([
        '1 Part, numbered in Cut order',
        'Kerf',
        'Trim',
        'Offcut, keep it',
        'Waste',
      ]);
      expect(legends[0].nextElementSibling?.tagName).toBe('ARTICLE');
    });

    it('labels the bars and their legend in Spanish', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);
      await press(fixture, generateButton(fixture));

      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(bars(fixture)[0][2]).toEqual(['offcut', '397', 'Retal | 397 mm']);
      expect(
        [...plan(fixture).querySelectorAll('wt-stock-bar-legend li')].map((item) => textOf(item)),
      ).toEqual([
        '1 Pieza, numerada en orden de corte',
        'Grosor de corte',
        'Saneado',
        'Retal, guárdalo',
        'Desperdicio',
      ]);
    });

    it('lists the Unplaced Parts with their reason above a partial plan', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...withUnplacedParts);

      await press(fixture, generateButton(fixture));

      expect(textOf(plan(fixture).querySelector('section#unplaced-parts h3'))).toBe(
        'Unplaced Parts (2)',
      );
      expect(unplacedParts(fixture)).toEqual([
        `1× rail, 1000 mm. ${notEnoughStock}`,
        '1× top, 2000 mm. Longer than the usable length of every Stock (1800 mm at most). Add longer Stock.',
      ]);
      expect(layouts(fixture)).toEqual([
        [
          '1× Stock 1800 mm',
          'rail 1000 mm',
          'Cuts 1',
          'Trim None',
          'Leftover Offcut 797 mm, keep it',
        ],
      ]);
      const sections = [...plan(fixture).querySelectorAll('section')].map((section) => section.id);
      expect(sections.indexOf('unplaced-parts')).toBeLessThan(sections.indexOf('layouts'));
    });

    it('counts identical Unplaced Parts once per reason', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(
        fixture,
        [['1800', '1']],
        [
          ['shelf', '1100', '3'],
          ['', '900', '1'],
        ],
      );

      await press(fixture, generateButton(fixture));

      expect(unplacedParts(fixture)).toEqual([`2× shelf, 1100 mm; 1× 900 mm. ${notEnoughStock}`]);
    });

    it('moves focus to the Cutting Plan summary', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);

      await press(fixture, generateButton(fixture));

      const summary = plan(fixture).querySelector('#plan-summary');
      expect(document.activeElement).toBe(summary);
      expect(summary?.getAttribute('role')).toBe('group');
      const name = summary?.getAttribute('aria-labelledby') ?? '';
      expect(textOf(root(fixture).querySelector(`#${name}`))).toBe('Cutting Plan');
    });

    /** The page with a planner that holds each Cutting Plan, its input already typed. */
    async function renderHeld(): Promise<{
      fixture: ComponentFixture<CutOptimizerPage>;
      planner: HeldPlanner;
    }> {
      const planner = new HeldPlanner();
      const fixture = render(planner.plan);
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);
      return { fixture, planner };
    }

    /** Presses Generate from the keyboard's point of view, without waiting for the plan. */
    function startGenerating(fixture: ComponentFixture<CutOptimizerPage>, name?: string): void {
      const generate = generateButton(fixture, name);
      generate.focus();
      generate.click();
      fixture.detectChanges();
    }

    function status(fixture: ComponentFixture<CutOptimizerPage>): string {
      return textOf(root(fixture).querySelector('#generate [role="status"]'));
    }

    it('says the Cutting Plan is being built, and cannot be generated again meanwhile', async () => {
      const { fixture, planner } = await renderHeld();
      expect(status(fixture)).toBe('');

      startGenerating(fixture);

      const generate = generateButton(fixture);
      expect(generate.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(generate);
      expect(status(fixture)).toBe('Building the Cutting Plan…');
      generate.click();
      fixture.detectChanges();
      expect(planner.requests).toHaveLength(1);

      planner.answer();
      await fixture.whenStable();

      expect(generateButton(fixture).getAttribute('aria-disabled')).toBeNull();
      expect(status(fixture)).toBe('');
      expect(totals(fixture)[0]).toEqual(['Stock used', '3 in total', '3 × 2400 mm']);
      expect(document.activeElement).toBe(plan(fixture).querySelector('#plan-summary'));
    });

    it('marks the plan out of date when the input changes while it is built', async () => {
      const { fixture, planner } = await renderHeld();
      startGenerating(fixture);

      // The page is not stable while the plan is built, so the change is not awaited.
      const kerf = field(jobSettings(fixture), 'Kerf');
      kerf.value = '4';
      kerf.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      planner.answer();
      await fixture.whenStable();

      expect(totals(fixture)[0]).toEqual(['Stock used', '3 in total', '3 × 2400 mm']);
      expect(textOf(plan(fixture).querySelector('#plan-out-of-date'))).toBe('Out of date');
    });

    it('says when the Cutting Plan could not be built, and can be generated again', async () => {
      const { fixture, planner } = await renderHeld();

      startGenerating(fixture);
      planner.fail();
      await fixture.whenStable();

      const generate = generateButton(fixture);
      expect(generate.getAttribute('aria-disabled')).toBeNull();
      expect(document.activeElement).toBe(generate);
      expect(alerts(fixture)).toEqual(['The Cutting Plan could not be built. Try again.']);
      expect(description(fixture, generate)).toEqual([
        'The Cutting Plan could not be built. Try again.',
      ]);
      expect(status(fixture)).toBe('');
      expect(root(fixture).querySelector('section#cutting-plan')).toBeNull();

      startGenerating(fixture);
      planner.answer();
      await fixture.whenStable();

      expect(alerts(fixture)).toEqual([]);
      expect(generateButton(fixture).getAttribute('aria-describedby')).toBeNull();
      expect(totals(fixture)[0]).toEqual(['Stock used', '3 in total', '3 × 2400 mm']);
    });

    it('drops the previous Cutting Plan when the next one could not be built', async () => {
      const { fixture, planner } = await renderHeld();
      startGenerating(fixture);
      planner.answer();
      await fixture.whenStable();

      startGenerating(fixture);
      planner.fail();
      await fixture.whenStable();

      expect(alerts(fixture)).toEqual(['The Cutting Plan could not be built. Try again.']);
      expect(root(fixture).querySelector('section#cutting-plan')).toBeNull();
      expect(textOf(root(fixture).querySelector('#plan-placeholder'))).toBe(
        'Your Cutting Plan appears here once you generate it.',
      );
    });

    it('says in Spanish that the Cutting Plan is being built, or could not be', async () => {
      const { fixture, planner } = await renderHeld();
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      startGenerating(fixture, 'Generar plan de corte');
      expect(status(fixture)).toBe('Generando el plan de corte…');
      planner.fail();
      await fixture.whenStable();

      expect(alerts(fixture)).toEqual([
        'No se ha podido generar el plan de corte. Vuelve a intentarlo.',
      ]);
    });

    it('has no accessibility violations while the Cutting Plan is being built', async () => {
      const { fixture } = await renderHeld();

      startGenerating(fixture);

      await expectNoAxeViolations(root(fixture));
    });

    it('separates each Part name from its length in the Cut order', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['2400', '']], [['leg', '720', '1']]);

      await press(fixture, generateButton(fixture));

      expect(textOf(plan(fixture).querySelector('ol > li'))).toBe('leg 720 mm');
    });

    it('shows no layouts when every Part is Unplaced', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, [['1800', '']], [['top', '2000', '1']]);

      await press(fixture, generateButton(fixture));

      expect(unplacedParts(fixture)).toHaveLength(1);
      expect(totals(fixture)[0]).toEqual(['Stock used', '0 in total']);
      expect(plan(fixture).querySelector('section#layouts')).toBeNull();
    });

    it('says in Spanish why it cannot be generated', async () => {
      const fixture = render();
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(description(fixture, generateButton(fixture, 'Generar plan de corte'))).toEqual([
        'Añade al menos un material y una pieza para generar el plan de corte.',
      ]);
    });

    it('shows Imperial lengths with ≈ when they are rounded', async () => {
      const fixture = render();
      TestBed.inject(SettingsStore).setUnitSystem('imperial');
      await fixture.whenStable();
      await fill(fixture, [['96', '']], [['', '250 mm', '1']]);

      await press(fixture, generateButton(fixture));

      expect(layouts(fixture)).toEqual([
        [
          '1× Stock 96"',
          '≈ 9 13/16"',
          'Cuts 1',
          'Trim None',
          'Leftover Offcut ≈ 86 1/16", keep it',
        ],
      ]);
      expect(totals(fixture)[1]).toEqual([
        'Waste',
        '1/8"',
        'Leftover Waste, Trim and Kerf added up.',
      ]);
    });

    it('is in Spanish, using the glossary terms', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...withUnplacedParts);
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      await press(fixture, generateButton(fixture, 'Generar plan de corte'));

      expect(textOf(plan(fixture).querySelector('h2'))).toBe('Plan de corte');
      expect(totals(fixture)).toEqual([
        ['Material usado', '1 en total', '1 × 1800 mm'],
        ['Desperdicio', '3 mm', 'Suma de sobrantes desperdiciados, saneado y grosor de corte.'],
        ['Retales para guardar', '797 mm'],
      ]);
      expect(textOf(plan(fixture).querySelector('#plan-settings'))).toBe(
        'Grosor de corte 3 mm · Saneado 0 mm en cada extremo · Longitud mínima de retal 300 mm · Estrategia: Menos material',
      );
      expect(textOf(plan(fixture).querySelector('section#unplaced-parts h3'))).toBe(
        'Piezas sin colocar (2)',
      );
      expect(unplacedParts(fixture)).toEqual([
        '1× rail, 1000 mm. No hay material suficiente: el material limitado en el que cabe se ha agotado y ningún material ilimitado sirve. Añade más material.',
        '1× top, 2000 mm. Más larga que la longitud útil de todo el material (1800 mm como máximo). Añade material más largo.',
      ]);
      expect(layouts(fixture)).toEqual([
        [
          '1× material de 1800 mm',
          'rail 1000 mm',
          'Cortes 1',
          'Saneado Ninguno',
          'Sobrante Retal de 797 mm, guárdalo',
        ],
      ]);
    });

    it('has no accessibility violations with a plan', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...legsAndShelf);
      await press(fixture, generateButton(fixture));

      await expectNoAxeViolations(root(fixture));
    });

    describe('Print Cutting Plan', () => {
      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('opens the browser print dialog from the summary', async () => {
        const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndShelf);
        await press(fixture, generateButton(fixture));

        await press(fixture, button(plan(fixture), 'Print Cutting Plan'));

        expect(print).toHaveBeenCalledOnce();
      });

      it('is in Spanish', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndShelf);
        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();
        await press(fixture, generateButton(fixture, 'Generar plan de corte'));

        expect(button(plan(fixture), 'Imprimir plan de corte').type).toBe('button');
      });
    });

    describe('Show every Stock', () => {
      /** Three identical Stock of leg, leg, rail: two legs and a rail fill a Stock, three legs don't fit. */
      const legsAndRails = [
        [['2400', '']],
        [
          ['leg', '800', '6'],
          ['rail', '700', '3'],
        ],
      ] as const;

      const legLegRail = ['leg 800 mm', 'leg 800 mm', 'rail 700 mm', 'Cuts 3', 'Trim None'];

      function toggle(
        fixture: ComponentFixture<CutOptimizerPage>,
        name = 'Show every Stock',
      ): HTMLInputElement {
        return field(plan(fixture), name);
      }

      async function click(
        fixture: ComponentFixture<CutOptimizerPage>,
        input: HTMLInputElement,
      ): Promise<void> {
        input.click();
        await fixture.whenStable();
      }

      it('is an unchecked, labelled checkbox: the layouts start grouped', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndRails);

        await press(fixture, generateButton(fixture));

        expect(toggle(fixture).type).toBe('checkbox');
        expect(toggle(fixture).checked).toBe(false);
        expect(layouts(fixture).map(([heading]) => heading)).toEqual(['3× Stock 2400 mm']);
        expect(layouts(fixture)[0]?.slice(1, 6)).toEqual(legLegRail);
      });

      it('expands a group into its individual Stock and collapses them back', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndRails);
        await press(fixture, generateButton(fixture));

        await click(fixture, toggle(fixture));

        expect(toggle(fixture).checked).toBe(true);
        expect(layouts(fixture).map(([heading]) => heading)).toEqual([
          'Stock 1 of 3 · 2400 mm',
          'Stock 2 of 3 · 2400 mm',
          'Stock 3 of 3 · 2400 mm',
        ]);
        for (const layout of layouts(fixture)) {
          expect(layout.slice(1, 6)).toEqual(legLegRail);
        }

        await click(fixture, toggle(fixture));

        expect(toggle(fixture).checked).toBe(false);
        expect(layouts(fixture).map(([heading]) => heading)).toEqual(['3× Stock 2400 mm']);
      });

      it('numbers every Stock across the groups, in group order', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndShelf);
        await press(fixture, generateButton(fixture));

        await click(fixture, toggle(fixture));

        expect(layouts(fixture).map(([heading, firstPart]) => [heading, firstPart])).toEqual([
          ['Stock 1 of 3 · 2400 mm', 'shelf 2000 mm'],
          ['Stock 2 of 3 · 2400 mm', 'leg 720 mm'],
          ['Stock 3 of 3 · 2400 mm', 'leg 720 mm'],
        ]);
      });

      it('gives every layout its own heading and Cut order', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndRails);
        await press(fixture, generateButton(fixture));

        await click(fixture, toggle(fixture));

        const articles = [...plan(fixture).querySelectorAll('article')];
        const ids = articles.flatMap((article) => [
          article.getAttribute('aria-labelledby'),
          article.querySelector('ol')?.getAttribute('aria-labelledby'),
        ]);
        expect(new Set(ids).size).toBe(6);
        expect(
          articles.map((article) =>
            textOf(root(fixture).querySelector(`#${article.getAttribute('aria-labelledby')}`)),
          ),
        ).toEqual(['Stock 1 of 3 · 2400 mm', 'Stock 2 of 3 · 2400 mm', 'Stock 3 of 3 · 2400 mm']);
      });

      it('stays as it is when the plan is generated again', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndRails);
        await press(fixture, generateButton(fixture));
        await click(fixture, toggle(fixture));

        await press(fixture, generateButton(fixture));

        expect(toggle(fixture).checked).toBe(true);
        expect(layouts(fixture)).toHaveLength(3);
      });

      it('is in Spanish', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndRails);
        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();
        await press(fixture, generateButton(fixture, 'Generar plan de corte'));

        await click(fixture, toggle(fixture, 'Mostrar cada material por separado'));

        expect(layouts(fixture).map(([heading]) => heading)).toEqual([
          'Material 1 de 3 · 2400 mm',
          'Material 2 de 3 · 2400 mm',
          'Material 3 de 3 · 2400 mm',
        ]);
      });

      it('has no accessibility violations grouped or expanded', async () => {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndRails);
        await press(fixture, generateButton(fixture));

        await expectNoAxeViolations(root(fixture));
        await click(fixture, toggle(fixture));
        await expectNoAxeViolations(root(fixture));
      });
    });

    it('has no accessibility violations with Unplaced Parts', async () => {
      const fixture = render();
      await fixture.whenStable();
      await fill(fixture, ...withUnplacedParts);
      await press(fixture, generateButton(fixture));

      await expectNoAxeViolations(root(fixture));
    });

    describe('out of date', () => {
      const outOfDateMessage =
        'Out of date. You changed the Stock, Cut List or job settings after generating this Cutting Plan. Generate it again before you cut.';

      /** The polite live region of the Cutting Plan. */
      function planStatus(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
        const found = plan(fixture).querySelector<HTMLElement>('[role="status"]');
        if (!found) {
          throw new Error('No status in the Cutting Plan.');
        }
        return found;
      }

      /** What says the plan is out of date: the live region's text and the mark by the heading. */
      function outOfDate(fixture: ComponentFixture<CutOptimizerPage>): string[] {
        return [
          textOf(planStatus(fixture)),
          textOf(plan(fixture).querySelector('#plan-out-of-date')),
        ];
      }

      const marked = [outOfDateMessage, 'Out of date'];
      const unmarked = ['', ''];

      async function generated(): Promise<ComponentFixture<CutOptimizerPage>> {
        const fixture = render();
        await fixture.whenStable();
        await fill(fixture, ...legsAndShelf);
        await press(fixture, generateButton(fixture));
        return fixture;
      }

      const edits: readonly [
        string,
        (fixture: ComponentFixture<CutOptimizerPage>) => Promise<void>,
      ][] = [
        [
          'changing a Stock length',
          async (fixture): Promise<void> =>
            type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2440'),
        ],
        [
          'changing a Stock quantity',
          async (fixture): Promise<void> =>
            type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Quantity'), '5'),
        ],
        [
          'adding Stock',
          async (fixture): Promise<void> => press(fixture, button(root(fixture), 'Add Stock')),
        ],
        [
          'removing Stock',
          async (fixture): Promise<void> => press(fixture, button(root(fixture), 'Remove Stock 1')),
        ],
        [
          'adding a Part',
          async (fixture): Promise<void> => press(fixture, button(root(fixture), 'Add Part')),
        ],
        [
          'changing a Part name',
          async (fixture): Promise<void> =>
            type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'stile'),
        ],
        [
          'changing a Part length',
          async (fixture): Promise<void> =>
            type(fixture, field(part(fixture, 'Part 2'), 'Length'), '1900'),
        ],
        [
          'changing a Part quantity',
          async (fixture): Promise<void> =>
            type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '4'),
        ],
        [
          'removing a Part',
          async (fixture): Promise<void> => press(fixture, button(root(fixture), 'Remove Part 2')),
        ],
        [
          'changing the Kerf default in the settings, which the Kerf field shows',
          async (fixture): Promise<void> => {
            TestBed.inject(SettingsStore).setCutOptimizerKerf(4);
            await fixture.whenStable();
          },
        ],
        [
          'changing the Kerf',
          async (fixture): Promise<void> => type(fixture, field(jobSettings(fixture), 'Kerf'), '4'),
        ],
        [
          'changing the Trim',
          async (fixture): Promise<void> =>
            type(fixture, field(jobSettings(fixture), 'Trim at each end'), '5'),
        ],
        [
          'changing the minimum Offcut length',
          async (fixture): Promise<void> =>
            type(fixture, field(jobSettings(fixture), 'Minimum Offcut Length'), '200'),
        ],
        [
          'changing the Strategy',
          async (fixture): Promise<void> => chooseStrategy(fixture, 'largest-offcut'),
        ],
        [
          'changing the preferred Unit System, which changes how bare lengths are read',
          async (fixture): Promise<void> => {
            TestBed.inject(SettingsStore).setUnitSystem('imperial');
            await fixture.whenStable();
          },
        ],
      ];

      it('is not marked right after generating', async () => {
        const fixture = await generated();

        expect(outOfDate(fixture)).toEqual(unmarked);
      });

      it.each(edits)('is marked after %s', async (_, edit) => {
        const fixture = await generated();

        await edit(fixture);

        expect(outOfDate(fixture)).toEqual(marked);
      });

      it('is not marked by a change of language or precision, which change no input', async () => {
        const fixture = await generated();

        TestBed.inject(SettingsStore).setImperialPrecision(32);
        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();
        TestBed.inject(TranslocoService).setActiveLang('en');
        await fixture.whenStable();

        expect(outOfDate(fixture)).toEqual(unmarked);
      });

      it('stays marked when the change is undone, until the plan is generated again', async () => {
        const fixture = await generated();
        const kerf = field(jobSettings(fixture), 'Kerf');
        const original = kerf.value;

        await type(fixture, kerf, '4');
        await type(fixture, kerf, original);
        expect(outOfDate(fixture)).toEqual(marked);

        await press(fixture, generateButton(fixture));
        expect(outOfDate(fixture)).toEqual(unmarked);
      });

      it('clears the mark when the plan is generated again with the change', async () => {
        const fixture = await generated();
        await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '3');

        await press(fixture, generateButton(fixture));

        expect(outOfDate(fixture)).toEqual(unmarked);
        expect(totals(fixture)[0]).toEqual(['Stock used', '2 in total', '2 × 2400 mm']);
      });

      it('keeps the out-of-date plan on the page while the input is invalid', async () => {
        const fixture = await generated();

        await type(fixture, field(jobSettings(fixture), 'Kerf'), '-1');

        expect(generateButton(fixture).disabled).toBe(true);
        expect(outOfDate(fixture)).toEqual(marked);
        expect(totals(fixture)[0]).toEqual(['Stock used', '3 in total', '3 × 2400 mm']);
      });

      it('is announced politely from a live region that is on the page before the change', async () => {
        const fixture = await generated();
        const region = planStatus(fixture);
        // A status is polite unless it says otherwise.
        expect(region.getAttribute('aria-live')).toBeNull();
        expect(textOf(region)).toBe('');

        await type(fixture, field(jobSettings(fixture), 'Kerf'), '4');

        expect(planStatus(fixture)).toBe(region);
        expect(textOf(region)).toBe(outOfDateMessage);
      });

      it('is in Spanish', async () => {
        const fixture = await generated();
        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();

        await type(fixture, field(jobSettings(fixture), 'Grosor de corte'), '4');

        expect(outOfDate(fixture)).toEqual([
          'Desactualizado. Has cambiado el material, la lista de piezas o los ajustes del trabajo después de generar este plan de corte. Vuelve a generarlo antes de cortar.',
          'Desactualizado',
        ]);
      });

      it('has no accessibility violations when marked', async () => {
        const fixture = await generated();
        await type(fixture, field(jobSettings(fixture), 'Kerf'), '4');

        await expectNoAxeViolations(root(fixture));
      });
    });
  });

  describe('coming back during the session', () => {
    /** Three Stock: two of three legs, one with the shelf. */
    const legsAndShelfInput = [
      [['2400', '']],
      [
        ['leg', '720', '6'],
        ['shelf', '2000', '1'],
      ],
    ] as const;

    /** The mark by the Cutting Plan's heading: "Out of date", or empty. */
    function outOfDateMark(fixture: ComponentFixture<CutOptimizerPage>): string {
      return textOf(plan(fixture).querySelector('#plan-out-of-date'));
    }

    it('shows the Stock, the Cut List, the job settings and the Cutting Plan again', async () => {
      const first = render();
      await first.whenStable();
      await fill(first, ...legsAndShelfInput);
      await type(first, field(jobSettings(first), 'Trim at each end'), '10 mm');
      await press(first, generateButton(first));
      first.destroy();

      const second = TestBed.createComponent(CutOptimizerPage);
      await second.whenStable();

      expect(shownStock(second)).toEqual([['Stock 1', '2400', '']]);
      expect(shownParts(second)).toEqual([
        ['Part 1', 'leg', '720', '6'],
        ['Part 2', 'shelf', '2000', '1'],
      ]);
      expect(shownJobSettings(second)).toEqual(['3 mm', '10 mm', '300 mm']);
      expect(totals(second)[0]).toEqual(['Stock used', '3 in total', '3 × 2400 mm']);
    });

    it('shows the Cutting Plan with the settings it was generated from, not the new defaults', async () => {
      const first = render();
      await first.whenStable();
      await fill(first, ...legsAndShelfInput);
      await press(first, generateButton(first));
      first.destroy();
      TestBed.inject(SettingsStore).setCutOptimizerKerf(2);

      const second = TestBed.createComponent(CutOptimizerPage);
      await second.whenStable();

      expect(shownJobSettings(second)).toEqual(['2 mm', '0 mm', '300 mm']);
      expect(textOf(plan(second).querySelector('#plan-settings'))).toBe(
        'Kerf 3 mm · Trim 0 mm at each end · Minimum Offcut Length 300 mm · Strategy: Fewest Stock',
      );
      expect(outOfDateMark(second)).toBe('Out of date');
    });

    it('shows an untouched Cutting Plan as up to date', async () => {
      const first = render();
      await first.whenStable();
      await fill(first, ...legsAndShelfInput);
      await press(first, generateButton(first));
      first.destroy();

      const second = TestBed.createComponent(CutOptimizerPage);
      await second.whenStable();

      expect(outOfDateMark(second)).toBe('');
    });

    it('still shows the Cutting Plan as out of date when the input changed before leaving', async () => {
      const first = render();
      await first.whenStable();
      await fill(first, ...legsAndShelfInput);
      await press(first, generateButton(first));
      await type(first, field(part(first, 'Part 1'), 'Quantity'), '4');
      first.destroy();

      const second = TestBed.createComponent(CutOptimizerPage);
      await second.whenStable();

      expect(outOfDateMark(second)).toBe('Out of date');
    });

    it('keeps adding entries after the ones already there', async () => {
      const first = render();
      await first.whenStable();
      await fill(first, [['2400', '']], [['leg', '720', '6']]);
      first.destroy();

      const second = TestBed.createComponent(CutOptimizerPage);
      await second.whenStable();
      await press(second, button(root(second), 'Add Stock'));
      await type(second, field(stockEntry(second, 'Stock 2'), 'Length'), '1200');
      await press(second, button(root(second), 'Add Part'));
      await type(second, field(part(second, 'Part 2'), 'Name (optional)'), 'rail');

      expect(shownStock(second)).toEqual([
        ['Stock 1', '2400', ''],
        ['Stock 2', '1200', ''],
      ]);
      expect(shownParts(second)).toEqual([
        ['Part 1', 'leg', '720', '6'],
        ['Part 2', 'rail', '', ''],
      ]);
    });
  });

  describe('opening a saved Job', () => {
    /** A Linear Job saved by an earlier visit: three legs fit a 2400 board, so six need two. */
    const saved = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '2400', quantity: '' }],
      cutList: [{ name: 'leg', length: '720', quantity: '6' }],
      jobSettings: {},
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: true,
    } as const;

    function open(
      job: object,
      planner: CuttingPlanner = planCutsInProcess,
      chooseSettings: (settings: SettingsStore) => void = (): void => undefined,
    ): ComponentFixture<CutOptimizerPage> {
      TestBed.configureTestingModule({
        imports: [
          translocoTesting({
            'cut-optimizer/en': optimizerEn,
            'cut-optimizer/es': optimizerEs,
          }),
        ],
        providers: [
          provideRouter([]),
          provideFakeJobStorage(new FakeJobStorage(job)),
          { provide: CUTTING_PLANNER, useValue: planner },
        ],
      });
      const settings = TestBed.inject(SettingsStore);
      settings.setUnitSystem('metric');
      chooseSettings(settings);
      return TestBed.createComponent(CutOptimizerPage);
    }

    it('generates the Cutting Plan again when the Job left with an up-to-date one', async () => {
      const fixture = open(saved);
      await fixture.whenStable();

      expect(totals(fixture)[0]).toEqual(['Stock used', '2 in total', '2 × 2400 mm']);
      expect(textOf(plan(fixture).querySelector('#plan-out-of-date'))).toBe('');
    });

    it('does not move focus to the plan it generated again', async () => {
      const fixture = open(saved);
      await fixture.whenStable();

      expect(document.activeElement).not.toBe(plan(fixture).querySelector('#plan-summary'));
    });

    it('builds it like Generate does, saying so while it is built', async () => {
      const planner = new HeldPlanner();
      const fixture = open(saved, planner.plan);
      fixture.detectChanges();

      expect(planner.requests).toHaveLength(1);
      expect(generateButton(fixture).getAttribute('aria-disabled')).toBe('true');
      expect(textOf(root(fixture).querySelector('[role="status"]:not(#new-job-status)'))).toBe(
        'Building the Cutting Plan…',
      );

      planner.answer();
      await fixture.whenStable();

      expect(totals(fixture)[0]).toEqual(['Stock used', '2 in total', '2 × 2400 mm']);
    });

    it('says so when it could not be built, and can be generated again', async () => {
      const planner = new HeldPlanner();
      const fixture = open(saved, planner.plan);
      fixture.detectChanges();

      planner.fail();
      await fixture.whenStable();

      expect(alerts(fixture)).toEqual(['The Cutting Plan could not be built. Try again.']);
      expect(root(fixture).querySelector('#plan-summary')).toBeNull();
    });

    it('comes back without a plan when the Job left without one', async () => {
      const fixture = open({ ...saved, cuttingPlanUpToDate: false });
      await fixture.whenStable();

      expect(root(fixture).querySelector('#plan-summary')).toBeNull();
      expect(root(fixture).querySelector('#plan-placeholder')).not.toBeNull();
    });

    it('generates the plan with a default changed in Settings meanwhile', async () => {
      const fixture = open(saved, planCutsInProcess, (settings) => {
        settings.setCutOptimizerKerf(2);
      });
      await fixture.whenStable();

      expect(textOf(plan(fixture).querySelector('#plan-settings'))).toContain('Kerf 2 mm');
    });
  });

  describe('opening a Job Link', () => {
    let restoreDialogApi: () => void;

    beforeEach(() => {
      restoreDialogApi = stubDialogApi();
    });

    afterEach(() => {
      // A confirmation left open would block the next test's.
      document.querySelector<HTMLButtonElement>('dialog button[autofocus]')?.click();
      restoreDialogApi();
    });

    /** A Sheet Job shared with an up-to-date Cutting Plan: four shelves from one sheet. */
    const sharedJob = {
      unitSystem: 'metric',
      cuttingType: 'sheet',
      stock: [{ length: '2440', width: '1220', quantity: '1' }],
      cutList: [{ name: 'shelf', length: '800', width: '300', quantity: '4', followsGrain: false }],
      jobSettings: {},
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: true,
    } as const;

    /** The defaults of whoever shared the Job, which the Job Link carries. */
    const sharerDefaults = {
      kerf: '5 mm',
      trim: '0 mm',
      minimumOffcutLength: '300 mm',
      minimumOffcutWidth: '300 mm',
    };

    /** The address of the Job Link of `job`. */
    async function jobLink(job: JobToSave = sharedJob): Promise<string> {
      return `/cut-optimizer?job=${await writeJobLink(job, sharerDefaults)}`;
    }

    /** A Linear Job in progress, saved by an earlier visit: two legs from a 2400 board. */
    const jobInProgress = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '2400', quantity: '' }],
      cutList: [{ name: 'leg', length: '720', quantity: '2' }],
      jobSettings: {},
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: true,
    } as const;

    /** The toasts that say a Job Link could not be opened. */
    function unreadableToasts(): readonly unknown[] {
      return TestBed.inject(ToastStore)
        .toasts()
        .filter((toast) => toast.title.key === 'app.jobLinkUnreadable.title');
    }

    /** What the live region beside New Job says. */
    function announcement(fixture: ComponentFixture<CutOptimizerPage>): string {
      return textOf(root(fixture).querySelector('#new-job-status[role="status"]'));
    }

    /** The Sheet entries the woodworker sees: its Stock and Cut List. */
    function shownSheetJob(fixture: ComponentFixture<CutOptimizerPage>): string[][][] {
      return [shownStock(fixture), shownParts(fixture)];
    }

    const sharedJobShown = [
      [['Stock 1', '2440', '1220', '1']],
      [['Part 1', 'shelf', '800', '300', '4', 'on']],
    ];

    it("opens the link's Job straight away when the Job in progress has no entries", async () => {
      const { fixture, router } = await openAt(await jobLink());

      expect(dialog()).toBeNull();
      expect(shownSheetJob(fixture)).toEqual(sharedJobShown);
      expect(shownJobSettings(fixture)).toEqual(['5 mm', '0 mm', '300 mm', '300 mm']);
      expect(announcement(fixture)).toBe('Shared Job opened.');
      expect(router.url).toBe('/cut-optimizer');
    });

    it('generates the Cutting Plan again when the shared Job had an up-to-date one', async () => {
      const { fixture } = await openAt(await jobLink());

      expect(totals(fixture)[0]).toEqual(['Stock used', '1 in total', '1 × 2440 mm × 1220 mm']);
      expect(textOf(plan(fixture).querySelector('#plan-settings'))).toContain('Kerf 5 mm');
    });

    it('comes without a Cutting Plan when the shared Job had none', async () => {
      const { fixture } = await openAt(await jobLink({ ...sharedJob, cuttingPlanUpToDate: false }));

      expect(root(fixture).querySelector('#plan-placeholder')).not.toBeNull();
    });

    it('saves the Job opened, changing no Setting', async () => {
      const storage = new FakeJobStorage();
      const { fixture } = await openAt(await jobLink(), storage);
      const settings = TestBed.inject(SettingsStore);

      expect(storage.lastSaved).toMatchObject({
        cuttingType: 'sheet',
        stock: sharedJob.stock,
        cuttingPlanUpToDate: true,
      });
      expect(settings.cuttingType()).toBe('linear');
      expect(settings.sheetCutOptimizerDefaults().kerfMillimetres).toBe(3);
      expect(shownJobSettings(fixture)).toEqual(['5 mm', '0 mm', '300 mm', '300 mm']);
    });

    it('asks first, on the Job in progress, when that Job has entries', async () => {
      const { fixture, router } = await openAt(await jobLink(), new FakeJobStorage(jobInProgress));

      expect(dialog()?.getAttribute('role')).toBe('alertdialog');
      expect(textOf(dialog()?.querySelector('h2'))).toBe('Open the shared Job?');
      expect(textOf(dialog())).toContain(
        'It replaces the Job in progress: your Stock, Cut List and Cutting Plan are cleared. This cannot be undone.',
      );
      expect(document.activeElement?.textContent.trim()).toBe('Cancel');
      // The danger variant, as New Job asks.
      expect(button(dialog()!, 'Open Job').getAttribute('variant')).toBe('danger');
      expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(router.url).toBe('/cut-optimizer');
    });

    it("replaces the Job in progress with the link's Job when confirmed", async () => {
      const storage = new FakeJobStorage(jobInProgress);
      const { fixture } = await openAt(await jobLink(), storage);

      await answer(fixture, 'Open Job');

      expect(dialog()).toBeNull();
      expect(shownSheetJob(fixture)).toEqual(sharedJobShown);
      expect(totals(fixture)[0]).toEqual(['Stock used', '1 in total', '1 × 2440 mm × 1220 mm']);
      expect(announcement(fixture)).toBe('Shared Job opened.');
      expect(storage.lastSaved).toMatchObject({ cuttingType: 'sheet' });
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('linear');
    });

    it('keeps the Job in progress, saying nothing, when cancelled', async () => {
      const storage = new FakeJobStorage(jobInProgress);
      const { fixture, router } = await openAt(await jobLink(), storage);

      await answer(fixture, 'Cancel');

      expect(dialog()).toBeNull();
      expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(shownParts(fixture)).toEqual([['Part 1', 'leg', '720', '2']]);
      // Its up-to-date Cutting Plan comes back, as when the link is not there.
      expect(totals(fixture)[0]).toEqual(['Stock used', '1 in total', '1 × 2400 mm']);
      expect(announcement(fixture)).toBe('');
      expect(storage.saves).toEqual([]);
      expect(router.url).toBe('/cut-optimizer');
    });

    it.each([
      ['cannot be read', '/cut-optimizer?job=not-a-job'],
      ['is empty', '/cut-optimizer?job='],
    ])('keeps the Job in progress and says so in a toast when the link %s', async (_, url) => {
      const storage = new FakeJobStorage(jobInProgress);
      const { fixture, router } = await openAt(url, storage);

      expect(dialog()).toBeNull();
      expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(totals(fixture)[0]).toEqual(['Stock used', '1 in total', '1 × 2400 mm']);
      expect(announcement(fixture)).toBe('');
      expect(router.url).toBe('/cut-optimizer');
      expect(unreadableToasts()).toHaveLength(1);
      expect(storage.saves).toEqual([]);
    });

    it('says in an error toast, with no actions, that the link could not be opened', async () => {
      await openAt('/cut-optimizer?job=not-a-job', new FakeJobStorage(jobInProgress));

      expect(TestBed.inject(ToastStore).toasts()).toMatchObject([
        {
          variant: 'error',
          title: { key: 'app.jobLinkUnreadable.title' },
          description: { key: 'app.jobLinkUnreadable.description' },
        },
      ]);
      expect(TestBed.inject(ToastStore).toasts()[0].actions).toBeUndefined();
    });

    it.each([
      ['whole', {}, undefined],
      [
        'in part',
        {
          cutList: [
            ...sharedJob.cutList,
            { name: 'broken', length: 'abc', width: '300', quantity: '4', followsGrain: false },
          ],
        },
        undefined,
      ],
      ['over a Job in progress', {}, jobInProgress],
    ])('says nothing when the link is read %s', async (_, changes, inProgress) => {
      await openAt(await jobLink({ ...sharedJob, ...changes }), new FakeJobStorage(inProgress));

      expect(unreadableToasts()).toHaveLength(0);
    });

    it('removes only the Job Link from the address, leaving no history entry that holds it', async () => {
      const { fixture, router } = await openAt(`${await jobLink()}&from=chat#plan`);
      const location = TestBed.inject(Location);

      expect(router.url).toBe('/cut-optimizer?from=chat#plan');
      expect(location.path(true)).toBe('/cut-optimizer?from=chat#plan');

      // Back goes to the page before the link, not to the link again.
      location.back();
      await fixture.whenStable();

      expect(location.path(true)).toBe('');
    });

    it('converts the lengths to the Unit System of whoever opens it', async () => {
      const { fixture } = await openAt(
        await jobLink({
          ...sharedJob,
          unitSystem: 'imperial',
          stock: [{ length: '96"', width: '48"', quantity: '1' }],
        }),
      );

      // 96" = 2438.4 mm and 48" = 1219.2 mm.
      expect(shownStock(fixture)).toEqual([['Stock 1', '2438.4 mm', '1219.2 mm', '1']]);
    });

    it('is in Spanish', async () => {
      const { fixture } = await openAt(
        await jobLink(),
        new FakeJobStorage(jobInProgress),
        (settings) => {
          settings.setLanguage('es');
        },
      );

      expect(textOf(dialog()?.querySelector('h2'))).toBe('¿Abrir el trabajo compartido?');
      expect(textOf(dialog())).toContain(
        'Sustituye al trabajo en curso: se borran tu material, tu lista de piezas y tu plan de corte. No se puede deshacer.',
      );
      await answer(fixture, 'Abrir el trabajo');

      expect(announcement(fixture)).toBe('Has abierto el trabajo compartido.');
    });

    it('has no accessibility violations, announced or with the confirmation open', async () => {
      const opened = await openAt(await jobLink());
      expect(announcement(opened.fixture)).toBe('Shared Job opened.');
      await expectNoAxeViolations(root(opened.fixture));
      TestBed.resetTestingModule();

      const asking = await openAt(await jobLink(), new FakeJobStorage(jobInProgress));

      expect(dialog()).not.toBeNull();
      await expectNoAxeViolations(document.body);
      await answer(asking.fixture, 'Cancel');
    });
  });

  describe('Share', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /**
     * A Linear Job saved by an earlier visit, with an up-to-date Cutting Plan, its Kerf changed and
     * the Largest Offcut Strategy: two legs from a 2400 board.
     */
    const jobToShare = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '2400', quantity: '' }],
      cutList: [{ name: 'leg', length: '720', quantity: '2' }],
      jobSettings: { kerf: '4 mm' },
      strategy: 'largest-offcut',
      cuttingPlanUpToDate: true,
    } as const;

    /** A Sheet Job saved by an earlier visit, with an up-to-date Cutting Plan: four shelves. */
    const sheetJobToShare = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'sheet',
      stock: [{ length: '2440', width: '1220', quantity: '1' }],
      cutList: [{ name: 'shelf', length: '800', width: '300', quantity: '4', followsGrain: false }],
      jobSettings: {},
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: true,
    } as const;

    /** The Share action beside New Job. */
    function jobRowShare(
      fixture: ComponentFixture<CutOptimizerPage>,
      name = 'Share',
    ): HTMLButtonElement {
      return button(root(fixture).querySelector<HTMLElement>('#job-start')!, name);
    }

    /** The browser's own navigator with `features` laid over it, such as a clipboard. */
    function stubNavigator(features: object): void {
      vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as Navigator, features));
    }

    /** A browser without the Web Share API, whose clipboard writes with `writeText`. */
    function stubClipboard(
      writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    ): typeof writeText {
      stubNavigator({ share: undefined, clipboard: { writeText } });
      return writeText;
    }

    /** The toasts open, as the woodworker reads them. */
    function toasts(): { variant?: string; title: string; description?: string }[] {
      const transloco = TestBed.inject(TranslocoService);
      return TestBed.inject(ToastStore)
        .toasts()
        .map((toast) => ({
          variant: toast.variant,
          title: transloco.translate(toast.title.key),
          description:
            toast.description === undefined
              ? undefined
              : transloco.translate(toast.description.key),
        }));
    }

    const copied = {
      variant: 'success',
      title: 'Job Link copied',
      description: 'Paste it anywhere to open this Job on another device.',
    };

    const copyFailed = {
      variant: 'error',
      title: "Couldn't copy the Job Link",
      description: "Your browser didn't allow it. Try Share again.",
    };

    /** The Job a Job Link holds, read as the Cut Optimizer reads it. */
    async function jobIn(link: string): Promise<unknown> {
      const url = new URL(link);
      expect(url.origin).toBe(document.location.origin);
      expect(url.pathname).toBe('/cut-optimizer');
      return readJobLink(url.searchParams.get('job') ?? '');
    }

    it('is disabled while the Job has no entries, as Generate is', async () => {
      const { fixture } = await openAt('/cut-optimizer');

      expect(jobRowShare(fixture).disabled).toBe(true);
    });

    it('is available once an entry has anything typed, even something that cannot be read', async () => {
      const { fixture } = await openAt('/cut-optimizer');

      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), 'plank');

      expect(jobRowShare(fixture).disabled).toBe(false);
      const writeText = stubClipboard();
      await press(fixture, jobRowShare(fixture));
      expect(await jobIn(writeText.mock.calls[0][0])).toMatchObject({
        stock: [{ length: 'plank', quantity: '' }],
      });
    });

    it('shares a Job whose Cutting Plan is out of date without one, so none comes back where it opens', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const writeText = stubClipboard();
      expect(totals(fixture)).not.toEqual([]);

      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '3');
      await press(fixture, jobRowShare(fixture));

      expect(await jobIn(writeText.mock.calls[0][0])).toMatchObject({
        cuttingPlanUpToDate: false,
      });
    });

    it('copies the Job Link, which opens the same Job and Cutting Plan on another device', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const sharerPlan = totals(fixture);
      const writeText = stubClipboard();

      await press(fixture, jobRowShare(fixture));

      expect(writeText).toHaveBeenCalledOnce();
      const [[link]] = writeText.mock.calls;
      vi.unstubAllGlobals();
      TestBed.resetTestingModule();
      // Another device, with nothing saved and its own defaults.
      const other = await openAt(
        new URL(link).pathname + new URL(link).search,
        new FakeJobStorage(),
        (settings) => {
          settings.setCutOptimizerKerf(2);
          settings.setCutOptimizerMinimumOffcutLength(500);
          settings.setLinearStrategy('fewest-stock');
        },
      );

      expect(shownStock(other.fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(shownParts(other.fixture)).toEqual([['Part 1', 'leg', '720', '2']]);
      // Every job setting in effect where it was shared, not the defaults where it opens.
      expect(shownJobSettings(other.fixture)).toEqual(['4 mm', '0 mm', '300 mm']);
      expect(strategySelect(other.fixture).value).toBe('largest-offcut');
      expect(totals(other.fixture)).toEqual(sharerPlan);
    });

    it('says the Job Link is copied in a toast, which pressing Share again replaces', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      stubClipboard();

      await press(fixture, jobRowShare(fixture));
      expect(toasts()).toEqual([copied]);

      await press(fixture, jobRowShare(fixture));
      expect(toasts()).toEqual([copied]);
    });

    it('says so in the same toast when the clipboard refuses', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const writeText = stubClipboard();
      await press(fixture, jobRowShare(fixture));

      writeText.mockRejectedValue(new DOMException('Denied.', 'NotAllowedError'));
      await press(fixture, jobRowShare(fixture));

      expect(toasts()).toEqual([copyFailed]);
    });

    it('says so when the browser has no clipboard', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      stubNavigator({ share: undefined, clipboard: undefined });

      await press(fixture, jobRowShare(fixture));

      expect(toasts()).toEqual([copyFailed]);
    });

    it('opens the share sheet with the Job Link when the browser offers it, and nothing more', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue(undefined);
      const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
      stubNavigator({ share, clipboard: { writeText } });

      await press(fixture, jobRowShare(fixture));

      expect(share).toHaveBeenCalledOnce();
      const [[data]] = share.mock.calls;
      expect(Object.keys(data)).toEqual(['url']);
      expect(await jobIn(data.url ?? '')).toMatchObject({
        cuttingType: 'linear',
        stock: jobToShare.stock,
        cutList: jobToShare.cutList,
      });
      expect(writeText).not.toHaveBeenCalled();
      expect(toasts()).toEqual([]);
    });

    it('shows nothing when the share sheet is cancelled', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
      stubNavigator({
        share: vi.fn().mockRejectedValue(new DOMException('Cancelled.', 'AbortError')),
        clipboard: { writeText },
      });

      await press(fixture, jobRowShare(fixture));

      expect(writeText).not.toHaveBeenCalled();
      expect(toasts()).toEqual([]);
    });

    it('copies the Job Link instead when the share sheet cannot open', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
      stubNavigator({
        share: vi.fn().mockRejectedValue(new DOMException('No activation.', 'NotAllowedError')),
        clipboard: { writeText },
      });

      await press(fixture, jobRowShare(fixture));

      expect(writeText).toHaveBeenCalledOnce();
      expect(toasts()).toEqual([copied]);
    });

    it('shares a change made just before Share is pressed', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      const writeText = stubClipboard();
      await fixture.whenStable();

      const quantity = field(part(fixture, 'Part 1'), 'Quantity');
      quantity.value = '3';
      quantity.dispatchEvent(new Event('input'));
      await press(fixture, jobRowShare(fixture));

      expect(await jobIn(writeText.mock.calls[0][0])).toMatchObject({
        cutList: [{ name: 'leg', length: '720', quantity: '3' }],
      });
    });

    it('leaves focus on the Share button pressed', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));
      stubClipboard();
      const share = jobRowShare(fixture);
      share.focus();

      await press(fixture, share);

      expect(document.activeElement).toBe(share);
    });

    it.each([
      ['Linear', jobToShare],
      ['Sheet', sheetJobToShare],
    ])('shares from the header of a %s Cutting Plan too', async (_, saved) => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(saved));
      const writeText = stubClipboard();

      await press(fixture, button(plan(fixture), 'Share'));

      expect(writeText).toHaveBeenCalledOnce();
      expect(await jobIn(writeText.mock.calls[0][0])).toMatchObject({
        cuttingType: saved.cuttingType,
        stock: saved.stock,
      });
      expect(toasts()).toEqual([copied]);
    });

    it('is in Spanish', async () => {
      const { fixture } = await openAt(
        '/cut-optimizer',
        new FakeJobStorage(jobToShare),
        (settings) => {
          settings.setLanguage('es');
        },
      );
      const writeText = stubClipboard();

      await press(fixture, jobRowShare(fixture, 'Compartir'));
      expect(toasts()).toEqual([
        {
          variant: 'success',
          title: 'Enlace del trabajo copiado',
          description: 'Pégalo donde quieras para abrir este trabajo en otro dispositivo.',
        },
      ]);

      writeText.mockRejectedValue(new DOMException('Denied.', 'NotAllowedError'));
      await press(fixture, button(plan(fixture), 'Compartir'));
      expect(toasts()).toEqual([
        {
          variant: 'error',
          title: 'No se ha podido copiar el enlace del trabajo',
          description: 'Tu navegador no lo ha permitido. Vuelve a pulsar Compartir.',
        },
      ]);
    });

    it('has no accessibility violations, with the Cutting Plan shown', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(jobToShare));

      expect(button(plan(fixture), 'Share').disabled).toBe(false);
      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('Export', () => {
    const BOM = '﻿';

    const { createObjectURL, revokeObjectURL } = URL;

    afterEach(() => {
      vi.restoreAllMocks();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    });

    /** The Export action of the Cut List section. */
    function exportButton(
      fixture: ComponentFixture<CutOptimizerPage>,
      name = 'Export',
    ): HTMLButtonElement {
      return button(root(fixture).querySelector<HTMLElement>('#cut-list')!, name);
    }

    /** Presses `exportButton` and returns the file it downloads, with what it asked the browser for. */
    async function download(
      fixture: ComponentFixture<CutOptimizerPage>,
      name?: string,
    ): Promise<{ fileName: string; content: string }> {
      let blob: Blob | undefined;
      let fileName: string | undefined;
      Object.assign(URL, {
        createObjectURL: (given: Blob) => {
          blob = given;
          return 'blob:cut-list';
        },
        revokeObjectURL: () => undefined,
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        fileName = this.download;
      });
      await press(fixture, exportButton(fixture, name));
      // `Blob.text()` drops a byte order mark; the bytes keep it, as a file does.
      const bytes = (await blob?.arrayBuffer()) ?? new ArrayBuffer(0);
      return {
        fileName: fileName ?? '',
        content: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
      };
    }

    const linearJob = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '2400', quantity: '' }],
      cutList: [
        { name: '=leg', length: '60 cm', quantity: '2' },
        { name: '', length: '', quantity: '' },
        { name: 'rail, long', length: 'abc', quantity: '' },
      ],
      jobSettings: {},
      strategy: 'largest-offcut',
      cuttingPlanUpToDate: false,
    } as const;

    const sheetJob = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'sheet',
      stock: [{ length: '2440', width: '1220', quantity: '1' }],
      cutList: [{ name: 'shelf', length: '800', width: '300', quantity: '4', followsGrain: true }],
      jobSettings: {},
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: false,
    } as const;

    it('is disabled while the Cut List has no entry that is not blank', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      expect(exportButton(fixture).disabled).toBe(true);

      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'leg');

      expect(exportButton(fixture).disabled).toBe(false);
    });

    it('is disabled in a Sheet Job until a Part has something typed, not just Follows Grain', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(sheetJob));
      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), '');
      await type(fixture, field(part(fixture, 'Part 1'), 'Length'), '');
      await type(fixture, field(part(fixture, 'Part 1'), 'Width'), '');
      await type(fixture, field(part(fixture, 'Part 1'), 'Quantity'), '');
      expect(exportButton(fixture).disabled).toBe(true);

      await type(fixture, field(part(fixture, 'Part 1'), 'Width'), '300');

      expect(exportButton(fixture).disabled).toBe(false);
    });

    it('downloads a Linear Cut List as typed, in English', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));

      expect(await download(fixture)).toEqual({
        fileName: 'cut-list.csv',
        content: `${BOM}Name,Length,Quantity\r\n'=leg,60 cm,2\r\n"rail, long",abc,\r\n`,
      });
    });

    it('downloads a Sheet Cut List as typed, in Spanish', async () => {
      const { fixture } = await openAt(
        '/cut-optimizer',
        new FakeJobStorage(sheetJob),
        (settings) => {
          settings.setLanguage('es');
        },
      );

      expect(await download(fixture, 'Exportar')).toEqual({
        fileName: 'lista-de-piezas.csv',
        content: `${BOM}Nombre;Longitud;Anchura;Cantidad;Sigue la veta\r\nshelf;800;300;4;sí\r\n`,
      });
    });

    it('changes nothing in the Job', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      const before = TestBed.inject(CutOptimizerStore).jobToSave();

      await download(fixture);

      expect(TestBed.inject(CutOptimizerStore).jobToSave()).toEqual(before);
      expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
    });

    it('has no accessibility violations', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));

      expect(exportButton(fixture).disabled).toBe(false);
      await expectNoAxeViolations(root(fixture));
    });
  });

  describe('Import', () => {
    let restoreDialogApi: () => void;

    beforeEach(() => {
      restoreDialogApi = stubDialogApi();
    });

    afterEach(() => {
      // An Import dialog left open would stay open in the next test.
      dialog()?.close();
      restoreDialogApi();
    });

    const linearJob = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '2400', quantity: '' }],
      cutList: [
        { name: 'leg', length: '720', quantity: '4' },
        { name: '', length: '', quantity: '' },
        { name: 'rail', length: '600', quantity: '2' },
      ],
      jobSettings: { kerf: '4' },
      strategy: 'largest-offcut',
      cuttingPlanUpToDate: false,
    } as const;

    const sheetJob = {
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'sheet',
      stock: [{ length: '2440', width: '1220', quantity: '1' }],
      cutList: [{ name: '', length: '', width: '', quantity: '', followsGrain: false }],
      jobSettings: {},
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: false,
    } as const;

    /** The actions of the Cut List section, in order. */
    function cutListActions(fixture: ComponentFixture<CutOptimizerPage>): string[] {
      return [...root(fixture).querySelectorAll('#cut-list > div > button')].map((b) =>
        b.textContent.trim(),
      );
    }

    /** The Import action of the Cut List section. */
    function importButton(
      fixture: ComponentFixture<CutOptimizerPage>,
      name = 'Import',
    ): HTMLButtonElement {
      return button(root(fixture).querySelector<HTMLElement>('#cut-list')!, name);
    }

    /** The open Import dialog. */
    function importDialog(): HTMLDialogElement {
      const open = dialog();
      if (!open) {
        throw new Error('No open dialog.');
      }
      return open;
    }

    /** The field of the open Import dialog. */
    function cells(): HTMLTextAreaElement {
      const found = importDialog().querySelector('textarea');
      if (!found) {
        throw new Error('No field in the dialog.');
      }
      return found;
    }

    /** Opens the Import dialog from its action, as the woodworker does. */
    async function openImport(
      fixture: ComponentFixture<CutOptimizerPage>,
      name = 'Import',
    ): Promise<void> {
      const action = importButton(fixture, name);
      action.focus();
      await press(fixture, action);
    }

    /** Pastes `text` into the field of the open Import dialog. */
    async function paste(fixture: ComponentFixture<CutOptimizerPage>, text: string): Promise<void> {
      cells().value = text;
      cells().dispatchEvent(new Event('input'));
      await fixture.whenStable();
    }

    /** The title and description of each open toast, in the active language. */
    function toastTexts(): string[] {
      const transloco = TestBed.inject(TranslocoService);
      return TestBed.inject(ToastStore)
        .toasts()
        .flatMap((toast) => [toast.title, ...(toast.description ? [toast.description] : [])])
        .map((text) => transloco.translate(text.key, text.params));
    }

    /** The texts the dialog or the field is described by. */
    function describedBy(element: Element): string[] {
      return (element.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .filter((id) => id !== '')
        .map((id) => document.getElementById(id)?.textContent.trim() ?? '');
    }

    it('sits before Export in the Cut List section, enabled with an empty Cut List', async () => {
      const { fixture } = await openAt('/cut-optimizer');

      expect(cutListActions(fixture)).toEqual(['Import', 'Export']);
      expect(importButton(fixture).disabled).toBe(false);
    });

    it('sits before Export in a Sheet Job too', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(sheetJob));

      expect(cutListActions(fixture)).toEqual(['Import', 'Export']);
    });

    it('opens the Import Cut List dialog with focus in its field, labelled and hinted', async () => {
      const { fixture } = await openAt('/cut-optimizer');

      await openImport(fixture);

      expect({
        heading: importDialog().querySelector('h2')?.textContent.trim(),
        role: importDialog().getAttribute('role'),
        label: [...cells().labels].map((label) => label.textContent.trim()),
        hint: describedBy(cells()),
        description: importDialog().hasAttribute('aria-describedby'),
        focused: document.activeElement === cells(),
        value: cells().value,
      }).toEqual({
        heading: 'Import Cut List',
        role: null,
        label: ['Cells from a spreadsheet or a CSV file'],
        hint: ['Paste them with their header row: Name, Length, Quantity.'],
        description: false,
        focused: true,
        value: '',
      });
    });

    it('hints the Sheet columns in a Sheet Job', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(sheetJob));

      await openImport(fixture);

      expect(describedBy(cells())).toEqual([
        'Paste them with their header row: Name, Length, Width, Quantity, Follows Grain.',
      ]);
    });

    it('disables Import while the field is empty, and makes it primary with an empty Cut List', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);
      expect(button(importDialog(), 'Import').disabled).toBe(true);

      await paste(fixture, '  \n');
      expect(button(importDialog(), 'Import').disabled).toBe(true);

      await paste(fixture, 'Shelf\t600');
      expect(button(importDialog(), 'Import').disabled).toBe(false);
      expect(button(importDialog(), 'Import').getAttribute('variant')).toBe('primary');
    });

    it('warns that it replaces the Parts of a Cut List with entries, with a danger Import', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));

      await openImport(fixture);

      expect(describedBy(importDialog())).toEqual([
        'It replaces the 2 Parts in your Cut List. This cannot be undone.',
      ]);
      expect(button(importDialog(), 'Import').getAttribute('variant')).toBe('danger');
    });

    it('replaces an empty Cut List, closes, gives focus back to Import and says so', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);

      await paste(fixture, 'Name\tLength\tQuantity\nleg\t720\t4\nrail\t60 cm\t2\n');
      await answer(fixture, 'Import');

      expect(shownParts(fixture)).toEqual([
        ['Part 1', 'leg', '720', '4'],
        ['Part 2', 'rail', '60 cm', '2'],
      ]);
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(importButton(fixture));
      expect(TestBed.inject(ToastStore).toasts()).toEqual([
        expect.objectContaining({
          variant: 'success',
          title: { key: 'cutListImport.title' },
          description: { key: 'cutListImport.description', params: { n: 2 } },
        }),
      ]);
      expect(toastTexts()).toEqual(['Cut List imported', '2 Parts imported.']);
    });

    it('replaces a Cut List with entries, and leaves the Stock and job settings alone', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      await openImport(fixture);

      await paste(fixture, 'Nombre;Longitud;Anchura;Cantidad\nbalda;2,5 cm;30;3');
      await answer(fixture, 'Import');

      expect(shownParts(fixture)).toEqual([['Part 1', 'balda', '2,5 cm', '3']]);
      expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
      expect(shownJobSettings(fixture)[0]).toBe('4');
    });

    it('replaces a Sheet Cut List', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(sheetJob));
      await openImport(fixture);

      await paste(fixture, 'Side\t720\t560\t2\tyes');
      await answer(fixture, 'Import');

      expect(shownParts(fixture)).toEqual([['Part 1', 'Side', '720', '560', '2', 'on']]);
      expect(field(part(fixture, 'Part 1'), 'Follows Grain').checked).toBe(true);
    });

    it('says to check the entries marked when any has an error, and marks them', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);

      await paste(fixture, 'Name,Length,Quantity\nleg,long,4\nrail,600,2');
      await answer(fixture, 'Import');

      expect(TestBed.inject(ToastStore).toasts()).toEqual([
        expect.objectContaining({
          variant: 'success',
          title: { key: 'cutListImport.title' },
          description: { key: 'cutListImport.descriptionWithErrors', params: { n: 2 } },
        }),
      ]);
      expect(toastTexts()).toEqual([
        'Cut List imported',
        '2 Parts imported. Check the ones marked.',
      ]);
      expect(alerts(fixture)).toEqual([
        'That length can\'t be read. Try something like 2400, 94 1/2" or 2400 mm.',
      ]);
    });

    it('makes the Cutting Plan out of date', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      await press(fixture, generateButton(fixture));
      await openImport(fixture);

      expect(textOf(plan(fixture))).not.toContain('Out of date.');

      await paste(fixture, 'Name,Length\nleg,700');
      await answer(fixture, 'Import');

      expect(textOf(plan(fixture))).toContain('Out of date.');
    });

    it('says in Spanish how many Parts came in', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(), (settings) => {
        settings.setLanguage('es');
      });
      await openImport(fixture, 'Importar');

      await paste(fixture, 'Nombre;Longitud\nbalda;abc\nlistón;600');
      await answer(fixture, 'Importar');

      expect(toastTexts()).toEqual([
        'Lista de piezas importada',
        'Se importaron 2 piezas. Revisa las marcadas.',
      ]);
    });

    it.each<[string, () => void]>([
      [
        'Cancel',
        (): void => {
          button(importDialog(), 'Cancel').click();
        },
      ],
      [
        'the close button',
        (): void => {
          button(importDialog(), 'Close').click();
        },
      ],
      [
        // jsdom has no Escape handling: this is the native close Escape triggers (e2e presses it).
        'the native close that Escape triggers',
        (): void => {
          importDialog().close();
        },
      ],
    ])('changes nothing when closed with %s', async (_, close) => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      const before = TestBed.inject(CutOptimizerStore).jobToSave();
      await openImport(fixture);
      await paste(fixture, 'Name,Length\nshelf,300');

      close();
      await fixture.whenStable();

      expect(dialog()).toBeNull();
      expect(TestBed.inject(CutOptimizerStore).jobToSave()).toBe(before);
      expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
      expect(document.activeElement).toBe(importButton(fixture));
    });

    it('opens again with an empty field after an import', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);
      await paste(fixture, 'Name,Length\nshelf,600');
      await answer(fixture, 'Import');

      await openImport(fixture);

      expect(cells().value).toBe('');
      expect(button(importDialog(), 'Import').disabled).toBe(true);
    });

    it('opens again with an empty field after being closed', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);
      await paste(fixture, 'Name\nshelf');
      await answer(fixture, 'Import');
      await answer(fixture, 'Cancel');

      await openImport(fixture);

      expect(cells().value).toBe('');
      expect(cells().hasAttribute('aria-invalid')).toBe(false);
    });

    it('keeps unreadable text, shows why on the field, moves focus to it and changes nothing', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      const before = TestBed.inject(CutOptimizerStore).jobToSave();
      await openImport(fixture);
      await paste(fixture, 'Name,Quantity\nshelf,2');

      await answer(fixture, 'Import');

      expect({
        open: dialog() !== null,
        value: cells().value,
        invalid: cells().getAttribute('aria-invalid'),
        description: describedBy(cells()),
        focused: document.activeElement === cells(),
      }).toEqual({
        open: true,
        value: 'Name,Quantity\nshelf,2',
        invalid: 'true',
        description: ["Couldn't read a Cut List: it needs a Length column and at least one row."],
        focused: true,
      });
      expect(TestBed.inject(CutOptimizerStore).jobToSave()).toBe(before);
      expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
    });

    it('says a Sheet Cut List needs a Width column too', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(sheetJob));
      await openImport(fixture);
      await paste(fixture, 'Name,Length\nshelf,600');

      await answer(fixture, 'Import');

      expect(describedBy(cells())).toEqual([
        "Couldn't read a Cut List: it needs a Length column, a Width column and at least one row.",
      ]);
    });

    /** Picks `bytes` as the file the woodworker chooses in the file picker. */
    async function chooseFile(
      fixture: ComponentFixture<CutOptimizerPage>,
      bytes: Uint8Array<ArrayBuffer>,
    ): Promise<void> {
      const picker = importDialog().querySelector<HTMLInputElement>('input[type="file"]');
      if (!picker) {
        throw new Error('No file picker in the dialog.');
      }
      const file = new File([bytes], 'parts.csv', { type: 'text/csv' });
      Object.defineProperty(picker, 'files', { configurable: true, value: [file] });
      picker.dispatchEvent(new Event('change'));
      await vi.waitFor(() => {
        expect(picker.value).toBe('');
      });
      await fixture.whenStable();
    }

    it('has a plain Choose CSV file button that opens the picker for CSV files', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);
      const picker = importDialog().querySelector<HTMLInputElement>('input[type="file"]')!;
      const opened = vi.spyOn(picker, 'click').mockImplementation(() => undefined);

      const choose = button(importDialog(), 'Choose CSV file');
      choose.click();

      expect({
        icon: choose.querySelector('wt-icon') !== null,
        variant: choose.getAttribute('variant'),
        accept: picker.accept,
        hidden: picker.hidden,
        opened: opened.mock.calls.length,
      }).toEqual({
        icon: false,
        variant: 'secondary',
        accept: '.csv,text/csv',
        hidden: true,
        opened: 1,
      });
    });

    it("puts the chosen file's text in the field, dropping a byte order mark, and imports nothing", async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      const before = TestBed.inject(CutOptimizerStore).jobToSave();
      await openImport(fixture);
      await paste(fixture, 'typed text');
      button(importDialog(), 'Close').focus();

      await chooseFile(fixture, new TextEncoder().encode('﻿Name,Length\nbalda,600\n'));

      expect({
        open: dialog() !== null,
        value: cells().value,
        focused: document.activeElement === cells(),
      }).toEqual({ open: true, value: 'Name,Length\nbalda,600\n', focused: true });
      expect(TestBed.inject(CutOptimizerStore).jobToSave()).toBe(before);
    });

    it('imports the chosen text as it does pasted text', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      await openImport(fixture);

      await chooseFile(fixture, new TextEncoder().encode('Name;Length;Quantity\nbalda;60 cm;3'));
      await answer(fixture, 'Import');

      expect(shownParts(fixture)).toEqual([['Part 1', 'balda', '60 cm', '3']]);
      expect(toastTexts()).toEqual(['Cut List imported', '1 Parts imported.']);
    });

    it('clears the error of an earlier import when a readable file is chosen', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);
      await paste(fixture, 'Name\nshelf');
      await answer(fixture, 'Import');
      expect(cells().getAttribute('aria-invalid')).toBe('true');

      await chooseFile(fixture, new TextEncoder().encode('Name,Length\nshelf,600'));

      expect(cells().hasAttribute('aria-invalid')).toBe(false);
    });

    it('leaves the field unchanged and shows its error for a file that is not text', async () => {
      const { fixture } = await openAt('/cut-optimizer');
      await openImport(fixture);
      await paste(fixture, 'Name,Length\nshelf,600');

      await chooseFile(fixture, new Uint8Array([0xff, 0xfe, 0x00, 0xc3, 0x28]));

      expect({
        value: cells().value,
        invalid: cells().getAttribute('aria-invalid'),
        description: describedBy(cells()),
        focused: document.activeElement === cells(),
      }).toEqual({
        value: 'Name,Length\nshelf,600',
        invalid: 'true',
        description: ["Couldn't read a Cut List: it needs a Length column and at least one row."],
        focused: true,
      });
    });

    it('is in Spanish', async () => {
      const { fixture } = await openAt(
        '/cut-optimizer',
        new FakeJobStorage(linearJob),
        (settings) => {
          settings.setLanguage('es');
        },
      );

      await openImport(fixture, 'Importar');

      expect({
        heading: importDialog().querySelector('h2')?.textContent.trim(),
        label: [...cells().labels].map((label) => label.textContent.trim()),
        hint: describedBy(cells()),
        description: describedBy(importDialog()),
        actions: [...importDialog().querySelectorAll('footer button')].map((b) =>
          b.textContent.trim(),
        ),
        chooseFile: button(importDialog(), 'Elegir archivo CSV').textContent.trim(),
      }).toEqual({
        chooseFile: 'Elegir archivo CSV',
        heading: 'Importar lista de piezas',
        label: ['Celdas de una hoja de cálculo o un archivo CSV'],
        hint: ['Pégalas con su fila de títulos: Nombre, Longitud, Cantidad.'],
        description: ['Sustituye las 2 piezas de tu lista. No se puede deshacer.'],
        actions: ['Cancelar', 'Importar'],
      });
    });

    it('has no accessibility violations with the dialog open, warning and showing an error', async () => {
      const { fixture } = await openAt('/cut-optimizer', new FakeJobStorage(linearJob));
      await openImport(fixture);
      await paste(fixture, 'Name\nshelf');
      await answer(fixture, 'Import');

      expect(cells().getAttribute('aria-invalid')).toBe('true');
      await expectNoAxeViolations(document.body);
    });
  });

  describe('Cutting Type', () => {
    let restoreDialogApi: () => void;

    beforeEach(() => {
      restoreDialogApi = stubDialogApi();
    });

    afterEach(() => {
      // A confirmation left open would block the next test's.
      document.querySelector<HTMLButtonElement>('dialog button[autofocus]')?.click();
      restoreDialogApi();
    });

    function cuttingTypeGroup(fixture: ComponentFixture<CutOptimizerPage>): HTMLElement {
      const group = root(fixture).querySelector<HTMLElement>('[role="radiogroup"]');
      if (!group) {
        throw new Error('No Cutting Type selector.');
      }
      return group;
    }

    function radio(fixture: ComponentFixture<CutOptimizerPage>, label: string): HTMLInputElement {
      return field(cuttingTypeGroup(fixture), label);
    }

    /** The label of the checked Cutting Type. */
    function checkedType(fixture: ComponentFixture<CutOptimizerPage>): string {
      return (
        [...cuttingTypeGroup(fixture).querySelectorAll('input')]
          .find((input) => input.checked)
          ?.labels?.[0]?.textContent.trim() ?? ''
      );
    }

    async function choose(
      fixture: ComponentFixture<CutOptimizerPage>,
      label: string,
    ): Promise<void> {
      radio(fixture, label).click();
      await fixture.whenStable();
    }

    /** The visible labels of the fields of an entry, in order, the checkbox included. */
    function labels(entry: HTMLElement): string[] {
      return [...entry.querySelectorAll('input')].map(
        (input) => input.labels?.[0]?.textContent.trim() ?? '',
      );
    }

    /** The visible labels of the job settings, in order. */
    function jobSettingLabels(fixture: ComponentFixture<CutOptimizerPage>): string[] {
      return labels(jobSettings(fixture));
    }

    function text(fixture: ComponentFixture<CutOptimizerPage>): string {
      return textOf(root(fixture));
    }

    async function renderOn(
      cuttingType: 'linear' | 'sheet',
    ): Promise<ComponentFixture<CutOptimizerPage>> {
      const fixture = render();
      if (cuttingType === 'sheet') {
        // As if the Cut Optimizer had opened on Sheet, the Cutting Type chosen last.
        TestBed.inject(CutOptimizerStore).startJob('sheet');
      }
      await fixture.whenStable();
      return fixture;
    }

    it('is chosen with a labelled, described group of radio buttons before the Stock', async () => {
      const fixture = await renderOn('linear');
      const group = cuttingTypeGroup(fixture);

      expect(
        root(fixture).querySelector(`#${group.getAttribute('aria-labelledby')}`)?.textContent,
      ).toBe('Cutting Type');
      expect(description(fixture, group)).toEqual([
        'Linear for boards and battens, Sheet for plywood, MDF and other sheet goods. Changing it starts a new Job.',
      ]);
      expect([...group.querySelectorAll('label')].map((l) => l.textContent.trim())).toEqual([
        'Linear',
        'Sheet',
      ]);
      expect(checkedType(fixture)).toBe('Linear');
      expect(
        group.compareDocumentPosition(root(fixture).querySelector('section#stock')!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('opens on the Cutting Type chosen last', async () => {
      const fixture = await renderOn('sheet');

      expect(checkedType(fixture)).toBe('Sheet');
      expect(labels(stockEntry(fixture, 'Stock 1'))).toEqual(['Length', 'Width', 'Quantity']);
    });

    it('switches an empty job straight away, and remembers the choice', async () => {
      const fixture = await renderOn('linear');

      await choose(fixture, 'Sheet');

      expect(dialog()).toBeNull();
      expect(checkedType(fixture)).toBe('Sheet');
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('sheet');
    });

    it('does not count job settings as typed entries', async () => {
      const fixture = await renderOn('linear');
      await type(fixture, field(jobSettings(fixture), 'Kerf'), '5');

      await choose(fixture, 'Sheet');

      expect(dialog()).toBeNull();
      expect(checkedType(fixture)).toBe('Sheet');
      expect(shownJobSettings(fixture)[0]).toBe('3 mm');
    });

    it('asks first when the job has an entry typed, and leaves the selection put meanwhile', async () => {
      const fixture = await renderOn('linear');
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');

      await choose(fixture, 'Sheet');

      expect(dialog()?.getAttribute('role')).toBe('alertdialog');
      expect(textOf(dialog()?.querySelector('h2'))).toBe('Switch to Sheet?');
      expect(textOf(dialog())).toContain(
        'Your Stock, Cut List and Cutting Plan are cleared and the job settings go back to your Sheet defaults. This cannot be undone.',
      );
      expect(document.activeElement?.textContent.trim()).toBe('Cancel');
      expect(checkedType(fixture)).toBe('Linear');
    });

    it('keeps the job and its Cutting Type when cancelled', async () => {
      const fixture = await renderOn('linear');
      await type(fixture, field(part(fixture, 'Part 1'), 'Name (optional)'), 'leg');

      await choose(fixture, 'Sheet');
      await answer(fixture, 'Cancel');

      expect(dialog()).toBeNull();
      expect(checkedType(fixture)).toBe('Linear');
      expect(document.activeElement).toBe(radio(fixture, 'Linear'));
      expect(shownParts(fixture)).toEqual([['Part 1', 'leg', '', '']]);
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('linear');
    });

    it('starts a new Sheet job from the Sheet defaults when confirmed', async () => {
      const fixture = await renderOn('linear');
      const settings = TestBed.inject(SettingsStore);
      settings.setCutOptimizerKerf(4);
      settings.setCutOptimizerTrim(5);
      settings.setCutOptimizerMinimumOffcutLength(500);
      settings.setSheetCutOptimizerDefault('kerf', 2);
      settings.setSheetCutOptimizerDefault('trim', 10);
      settings.setSheetCutOptimizerDefault('minimumOffcutLength', 400);
      settings.setSheetCutOptimizerDefault('minimumOffcutWidth', 150);
      await fill(fixture, [['2400', '']], [['leg', '720', '2']]);
      await type(fixture, field(jobSettings(fixture), 'Trim at each end'), '10');
      await press(fixture, generateButton(fixture));

      await choose(fixture, 'Sheet');
      await answer(fixture, 'Switch to Sheet');

      expect(checkedType(fixture)).toBe('Sheet');
      expect(shownStock(fixture)).toEqual([['Stock 1', '', '', '']]);
      expect(labels(part(fixture, 'Part 1'))).toEqual([
        'Name (optional)',
        'Length',
        'Width',
        'Quantity',
        'Follows Grain',
      ]);
      expect(jobSettingLabels(fixture)).toEqual([
        'Kerf',
        'Trim at each edge',
        'Minimum Offcut Length',
        'Minimum Offcut Width',
      ]);
      expect(shownJobSettings(fixture)).toEqual(['2 mm', '10 mm', '400 mm', '150 mm']);
      expect(root(fixture).querySelector('section#cutting-plan')).toBeNull();
      expect(settings.cuttingType()).toBe('sheet');
    });

    it('asks before going back to Linear, and starts it from the Linear defaults', async () => {
      const fixture = await renderOn('sheet');
      const settings = TestBed.inject(SettingsStore);
      settings.setCutOptimizerKerf(4);
      settings.setCutOptimizerTrim(5);
      settings.setCutOptimizerMinimumOffcutLength(500);
      settings.setSheetCutOptimizerDefault('trim', 10);
      settings.setSheetCutOptimizerDefault('minimumOffcutLength', 400);
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Width'), '1220');

      await choose(fixture, 'Linear');
      expect(textOf(dialog()?.querySelector('h2'))).toBe('Switch to Linear?');
      expect(textOf(dialog())).toContain('the job settings go back to your Linear defaults');
      await answer(fixture, 'Switch to Linear');

      expect(checkedType(fixture)).toBe('Linear');
      expect(shownStock(fixture)).toEqual([['Stock 1', '', '']]);
      expect(jobSettingLabels(fixture)).toEqual([
        'Kerf',
        'Trim at each end',
        'Minimum Offcut Length',
      ]);
      expect(shownJobSettings(fixture)).toEqual(['4 mm', '5 mm', '500 mm']);
    });

    it('offers to generate a Sheet Cutting Plan once there is Sheet Stock and a Part', async () => {
      const fixture = await renderOn('sheet');

      expect(generateButton(fixture).disabled).toBe(true);
      expect(description(fixture, generateButton(fixture))).toEqual([
        'Add at least one Stock and one Part to generate the Cutting Plan.',
      ]);
    });

    it('describes the Sheet Stock and the Sheet job settings', async () => {
      const fixture = await renderOn('sheet');

      expect(text(fixture)).toContain(
        'The sheets you can cut from. Length runs along the grain; for MDF and other material without grain, it is the longer side.',
      );
      expect(text(fixture)).toContain('Prefilled from your Sheet defaults.');
      expect(description(fixture, field(jobSettings(fixture), 'Trim at each edge'))).toEqual([
        'Cut off all four edges of every Stock before placing Parts.',
      ]);
      expect(description(fixture, field(jobSettings(fixture), 'Minimum Offcut Length'))).toEqual([
        'Leftovers shorter than this count as Waste.',
      ]);
      expect(description(fixture, field(jobSettings(fixture), 'Minimum Offcut Width'))).toEqual([
        'Leftovers narrower than this count as Waste.',
      ]);
      expect(textOf(jobSettings(fixture))).toContain(
        'Uses as few Stock as possible, then the least total Stock area, then keeps the largest Offcuts.',
      );
      expect(textOf(jobSettings(fixture))).not.toContain('least total Stock length');
    });

    it('offers the Sheet Strategies in a Sheet job, and starts it on Fewest Stock', async () => {
      const fixture = await renderOn('linear');
      await chooseStrategy(fixture, 'largest-offcut');

      await choose(fixture, 'Sheet');

      const strategy = strategySelect(fixture);
      expect([...strategy.options].map((option) => option.textContent.trim())).toEqual([
        'Fewest Stock',
        'Largest Offcut',
        'Simplest Cutting',
      ]);
      expect(strategy.value).toBe('fewest-stock');
      expect(description(fixture, strategy)).toEqual([
        'Uses as few Stock as possible, then the least total Stock area, then keeps the largest Offcuts.',
      ]);
    });

    it('describes Simplest Cutting when it is chosen in a Sheet job', async () => {
      const fixture = await renderOn('sheet');

      await chooseStrategy(fixture, 'simplest-cutting');

      expect(strategySelect(fixture).value).toBe('simplest-cutting');
      expect(description(fixture, strategySelect(fixture))).toEqual([
        'Cuts each Stock into Strips, each Strip across into pieces, and each piece at most once more to free its Part, using as few Stock and then as few Cuts as it can. It may use more Stock than Fewest Stock.',
      ]);
      await expectNoAxeViolations(root(fixture));
    });

    it('describes the Sheet Strategy chosen, and the one chosen back', async () => {
      const fixture = await renderOn('sheet');

      await chooseStrategy(fixture, 'largest-offcut');
      expect(strategySelect(fixture).value).toBe('largest-offcut');
      expect(description(fixture, strategySelect(fixture))).toEqual([
        'Uses as few Stock as possible, then keeps the single largest Offcut, even if that takes larger Stock.',
      ]);

      await chooseStrategy(fixture, 'fewest-stock');
      expect(strategySelect(fixture).value).toBe('fewest-stock');
      expect(description(fixture, strategySelect(fixture))).toEqual([
        'Uses as few Stock as possible, then the least total Stock area, then keeps the largest Offcuts.',
      ]);
    });

    it('offers the Sheet Strategies in Spanish', async () => {
      const fixture = await renderOn('sheet');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      await chooseStrategy(fixture, 'largest-offcut');

      const strategy = strategySelect(fixture);
      expect([...strategy.options].map((option) => option.textContent.trim())).toEqual([
        'Menos material',
        'Retal más grande',
        'Corte más sencillo',
      ]);
      expect(description(fixture, strategy)).toEqual([
        'Usa el menor número de materiales posible y después conserva el retal más grande, aunque sea de un material más grande.',
      ]);
    });

    it('has no accessibility violations with Largest Offcut chosen in a Sheet job', async () => {
      const fixture = await renderOn('sheet');

      await chooseStrategy(fixture, 'largest-offcut');

      await expectNoAxeViolations(root(fixture));
    });

    it('starts a new Sheet job on the Strategy chosen last for Sheet', async () => {
      const fixture = await renderOn('sheet');
      await chooseStrategy(fixture, 'simplest-cutting');

      await choose(fixture, 'Linear');
      await choose(fixture, 'Sheet');

      expect(strategySelect(fixture).value).toBe('simplest-cutting');
    });

    it('starts a new Linear job on the Strategy chosen last for Linear', async () => {
      const fixture = await renderOn('linear');
      await chooseStrategy(fixture, 'largest-offcut');

      await choose(fixture, 'Sheet');
      await choose(fixture, 'Linear');

      expect(strategySelect(fixture).value).toBe('largest-offcut');
    });

    it('says the Linear job settings come from the Linear defaults', async () => {
      const fixture = await renderOn('linear');

      expect(text(fixture)).toContain('Prefilled from your Linear defaults.');
    });

    describe('in a Sheet job', () => {
      it('shows a message on each Stock field that cannot be used, linked to its field', async () => {
        const fixture = await renderOn('sheet');
        const stock1 = stockEntry(fixture, 'Stock 1');

        await type(fixture, field(stock1, 'Length'), '0');
        expect(description(fixture, field(stock1, 'Length'))).toEqual([
          'A length must be greater than zero.',
        ]);
        await type(fixture, field(stock1, 'Length'), '2440');
        await type(fixture, field(stock1, 'Width'), 'wide');
        await type(fixture, field(stock1, 'Quantity'), '0');

        expect(description(fixture, field(stock1, 'Width'))).toEqual([
          'That width can\'t be read. Try something like 1220, 48" or 1220 mm.',
        ]);
        expect(field(stock1, 'Width').getAttribute('aria-invalid')).toBe('true');
        expect(field(stock1, 'Length').getAttribute('aria-invalid')).toBeNull();
        expect(description(fixture, field(stock1, 'Quantity'))).toContain(
          'The quantity must be a whole number greater than zero, or empty for as many as needed.',
        );

        await type(fixture, field(stock1, 'Width'), '0');

        expect(description(fixture, field(stock1, 'Width'))).toEqual([
          'A width must be greater than zero.',
        ]);
      });

      it('shows a message on each Part field that cannot be used, linked to its field', async () => {
        const fixture = await renderOn('sheet');
        const part1 = part(fixture, 'Part 1');

        await type(fixture, field(part1, 'Length'), '0');
        await type(fixture, field(part1, 'Width'), '5oo');
        await type(fixture, field(part1, 'Quantity'), '1.5');

        expect(alerts(fixture)).toEqual([
          'A length must be greater than zero.',
          'That width can\'t be read. Try something like 1220, 48" or 1220 mm.',
          'The quantity must be a whole number greater than zero.',
        ]);
        expect(description(fixture, field(part1, 'Width'))).toEqual([
          'That width can\'t be read. Try something like 1220, 48" or 1220 mm.',
        ]);
      });

      it('lets a Part Follow Grain, off by default, with a hint describing the checkbox', async () => {
        const fixture = await renderOn('sheet');
        const followsGrain = field(part(fixture, 'Part 1'), 'Follows Grain');

        expect(followsGrain.type).toBe('checkbox');
        expect(followsGrain.checked).toBe(false);
        expect(description(fixture, followsGrain)).toEqual([
          'Keep its Length along the grain of the Stock. Leave it off to let the Part turn for a better fit.',
        ]);

        followsGrain.click();
        await fixture.whenStable();

        expect(TestBed.inject(CutOptimizerStore).sheetCutList()[0].followsGrain).toBe(true);
        expect(field(part(fixture, 'Part 1'), 'Follows Grain').checked).toBe(true);
      });

      it('shows a message on a minimum Offcut Width that cannot be used', async () => {
        const fixture = await renderOn('sheet');
        const width = field(jobSettings(fixture), 'Minimum Offcut Width');

        await type(fixture, width, '-5');

        expect(description(fixture, width)).toEqual([
          'Leftovers narrower than this count as Waste.',
          "A width can't be negative. Use 0 or more.",
        ]);
        expect(width.getAttribute('aria-invalid')).toBe('true');

        await type(fixture, width, 'wide');
        expect(alerts(fixture)).toEqual([
          'That width can\'t be read. Try something like 300 mm, 12" or 0.',
        ]);
        await type(fixture, width, '');
        expect(alerts(fixture)).toEqual(['Enter a width, or 0 for none.']);
      });

      it('adds and removes Stock and Parts, moving focus as in Linear', async () => {
        const fixture = await renderOn('sheet');

        await press(fixture, button(root(fixture), 'Add Stock'));
        expect(document.activeElement).toBe(field(stockEntry(fixture, 'Stock 2'), 'Length'));
        await press(fixture, button(root(fixture), 'Add Part'));
        expect(document.activeElement).toBe(field(part(fixture, 'Part 2'), 'Name (optional)'));

        await press(fixture, button(root(fixture), 'Remove Part 2'));
        expect(document.activeElement).toBe(field(part(fixture, 'Part 1'), 'Name (optional)'));
        await press(fixture, button(root(fixture), 'Remove Stock 2'));
        expect(document.activeElement).toBe(field(stockEntry(fixture, 'Stock 1'), 'Length'));
        await press(fixture, button(root(fixture), 'Remove Stock 1'));
        expect(document.activeElement).toBe(button(root(fixture), 'Add Stock'));
      });

      it('is translated to Spanish with the glossary terms', async () => {
        const fixture = await renderOn('sheet');

        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();

        expect(
          [...cuttingTypeGroup(fixture).querySelectorAll('label')].map((l) => l.textContent.trim()),
        ).toEqual(['Lineal', 'Tableros']);
        expect(labels(part(fixture, 'Pieza 1'))).toEqual([
          'Nombre (opcional)',
          'Longitud',
          'Anchura',
          'Cantidad',
          'Sigue la veta',
        ]);
        expect(jobSettingLabels(fixture)).toEqual([
          'Grosor de corte',
          'Saneado en cada borde',
          'Longitud mínima de retal',
          'Anchura mínima de retal',
        ]);
      });

      it('asks in Spanish', async () => {
        const fixture = await renderOn('sheet');
        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();
        await type(fixture, field(stockEntry(fixture, 'Material 1'), 'Anchura'), '1220');

        await choose(fixture, 'Lineal');

        expect(textOf(dialog()?.querySelector('h2'))).toBe('¿Cambiar a Lineal?');
        await answer(fixture, 'Cambiar a Lineal');
        expect(checkedType(fixture)).toBe('Lineal');
      });

      it('has no accessibility violations, with messages shown', async () => {
        const fixture = await renderOn('sheet');
        await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Width'), 'wide');
        await type(fixture, field(part(fixture, 'Part 1'), 'Length'), '0');

        await expectNoAxeViolations(root(fixture));
      });
    });

    it('has no accessibility violations with the confirmation open', async () => {
      const fixture = await renderOn('linear');
      await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');

      await choose(fixture, 'Sheet');

      expect(dialog()).not.toBeNull();
      await expectNoAxeViolations(document.body);
    });

    describe('New Job', () => {
      function newJobButton(
        fixture: ComponentFixture<CutOptimizerPage>,
        name = 'New Job',
      ): HTMLButtonElement {
        return button(root(fixture), name);
      }

      /** What the live region beside New Job says. */
      function announcement(fixture: ComponentFixture<CutOptimizerPage>): string {
        const status = root(fixture).querySelector('#new-job-status[role="status"]');
        if (!status) {
          throw new Error('No New Job live region.');
        }
        return textOf(status);
      }

      async function startNewJob(fixture: ComponentFixture<CutOptimizerPage>): Promise<void> {
        const target = newJobButton(fixture);
        target.focus();
        await press(fixture, target);
      }

      it('sits beside the Cutting Type, described by the note that the Job is kept here', async () => {
        const fixture = await renderOn('linear');
        const action = newJobButton(fixture);

        expect(action.getAttribute('type')).toBe('button');
        expect(action.getAttribute('variant')).toBe('secondary');
        expect(description(fixture, action)).toEqual([
          'Your Job is kept in this browser until you start a new one.',
        ]);
        expect(
          cuttingTypeGroup(fixture).compareDocumentPosition(action) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(
          action.compareDocumentPosition(root(fixture).querySelector('section#stock')!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(announcement(fixture)).toBe('');
      });

      it('starts over at once on a Job with no entries, keeping focus and announcing it', async () => {
        const fixture = await renderOn('linear');
        await type(fixture, field(jobSettings(fixture), 'Kerf'), '5');
        await chooseStrategy(fixture, 'largest-offcut');

        await startNewJob(fixture);

        expect(dialog()).toBeNull();
        expect(shownJobSettings(fixture)).toEqual(['3 mm', '0 mm', '300 mm']);
        expect(strategySelect(fixture).value).toBe('largest-offcut');
        expect(document.activeElement).toBe(newJobButton(fixture));
        expect(announcement(fixture)).toBe('New Job started.');
      });

      it("asks first when the Job has an entry typed, with the Cutting Type's message", async () => {
        const fixture = await renderOn('sheet');
        await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Width'), '1220');

        await startNewJob(fixture);

        expect(dialog()?.getAttribute('role')).toBe('alertdialog');
        expect(textOf(dialog()?.querySelector('h2'))).toBe('Start a new Job?');
        expect(textOf(dialog())).toContain(
          'Your Stock, Cut List and Cutting Plan are cleared and the job settings go back to your Sheet defaults. This cannot be undone.',
        );
        expect(document.activeElement?.textContent.trim()).toBe('Cancel');
        expect(shownStock(fixture)).toEqual([['Stock 1', '', '1220', '']]);
      });

      it('leaves the Job untouched when cancelled', async () => {
        const fixture = await renderOn('linear');
        await fill(fixture, [['2400', '']], [['leg', '720', '2']]);
        await type(fixture, field(jobSettings(fixture), 'Trim at each end'), '10');
        await press(fixture, generateButton(fixture));

        await startNewJob(fixture);
        expect(textOf(dialog())).toContain(
          'Your Stock, Cut List and Cutting Plan are cleared and the job settings go back to your Linear defaults. This cannot be undone.',
        );
        await answer(fixture, 'Cancel');

        expect(dialog()).toBeNull();
        expect(root(fixture).querySelector('section#cutting-plan')).not.toBeNull();
        expect(shownStock(fixture)).toEqual([['Stock 1', '2400', '']]);
        expect(shownParts(fixture)).toEqual([['Part 1', 'leg', '720', '2']]);
        expect(shownJobSettings(fixture)).toEqual(['3 mm', '10', '300 mm']);
        expect(document.activeElement).toBe(newJobButton(fixture));
        expect(announcement(fixture)).toBe('');
      });

      it('empties the Job and keeps its Cutting Type when confirmed', async () => {
        const fixture = await renderOn('sheet');
        TestBed.inject(SettingsStore).setSheetCutOptimizerDefault('kerf', 2);
        await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2440');
        await type(fixture, field(jobSettings(fixture), 'Minimum Offcut Width'), '100');

        await startNewJob(fixture);
        await answer(fixture, 'Start a new Job');

        expect(dialog()).toBeNull();
        expect(checkedType(fixture)).toBe('Sheet');
        expect(shownStock(fixture)).toEqual([['Stock 1', '', '', '']]);
        expect(shownParts(fixture)).toEqual([['Part 1', '', '', '', '', 'on']]);
        expect(shownJobSettings(fixture)).toEqual(['2 mm', '0 mm', '300 mm', '300 mm']);
        expect(document.activeElement).toBe(newJobButton(fixture));
        expect(announcement(fixture)).toBe('New Job started.');
      });

      it('stops saying a new Job started once the Job changes', async () => {
        const fixture = await renderOn('linear');
        await startNewJob(fixture);
        expect(announcement(fixture)).toBe('New Job started.');

        await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');

        expect(announcement(fixture)).toBe('');
      });

      it('announces a second New Job in a row again, emptying the live region in between', async () => {
        const fixture = await renderOn('linear');
        await startNewJob(fixture);
        const region = root(fixture).querySelector('#new-job-status')!;
        // Each text the region lost and gained, in order: a region whose text stays put says nothing.
        const changes: string[] = [];
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            changes.push(
              ...[...record.removedNodes].map((node) => `- ${textOf(node as Element)}`),
              ...[...record.addedNodes].map((node) => `+ ${textOf(node as Element)}`),
            );
          }
        });
        observer.observe(region, { childList: true, subtree: true });

        await startNewJob(fixture);
        observer.disconnect();

        expect(changes.filter((change) => change.endsWith('New Job started.'))).toEqual([
          '- New Job started.',
          '+ New Job started.',
        ]);
        expect(announcement(fixture)).toBe('New Job started.');
      });

      it('drops the Cutting Plan when confirmed', async () => {
        const fixture = await renderOn('linear');
        await fill(fixture, [['2400', '']], [['leg', '720', '2']]);
        await press(fixture, generateButton(fixture));

        await startNewJob(fixture);
        await answer(fixture, 'Start a new Job');

        expect(root(fixture).querySelector('section#cutting-plan')).toBeNull();
        expect(shownParts(fixture)).toEqual([['Part 1', '', '', '']]);
      });

      it('is in Spanish', async () => {
        const fixture = await renderOn('linear');
        TestBed.inject(TranslocoService).setActiveLang('es');
        await fixture.whenStable();
        await type(fixture, field(stockEntry(fixture, 'Material 1'), 'Longitud'), '2400');

        const action = newJobButton(fixture, 'Nuevo trabajo');
        expect(description(fixture, action)).toEqual([
          'Tu trabajo se guarda en este navegador hasta que empieces otro.',
        ]);
        action.focus();
        await press(fixture, action);
        expect(textOf(dialog()?.querySelector('h2'))).toBe('¿Empezar un trabajo nuevo?');
        expect(textOf(dialog())).toContain(
          'Se borran tu material, tu lista de piezas y tu plan de corte, y los ajustes del trabajo vuelven a tus valores por defecto de Lineal. No se puede deshacer.',
        );
        await answer(fixture, 'Empezar un trabajo nuevo');

        expect(announcement(fixture)).toBe('Has empezado un trabajo nuevo.');
      });

      it('has no accessibility violations, announced or with the confirmation open', async () => {
        const fixture = await renderOn('linear');
        await startNewJob(fixture);
        expect(announcement(fixture)).toBe('New Job started.');
        await expectNoAxeViolations(root(fixture));

        await type(fixture, field(stockEntry(fixture, 'Stock 1'), 'Length'), '2400');
        await startNewJob(fixture);

        expect(dialog()).not.toBeNull();
        await expectNoAxeViolations(document.body);
      });
    });
  });
});
