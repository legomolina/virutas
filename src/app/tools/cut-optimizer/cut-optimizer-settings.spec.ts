import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import optimizerEn from '../../../../public/i18n/cut-optimizer/en.json';
import optimizerEs from '../../../../public/i18n/cut-optimizer/es.json';
import { expectNoAxeViolations } from '../../../testing/expect-no-axe-violations';
import { translocoTesting } from '../../../testing/transloco-testing';
import { SettingsStore } from '../../core/settings/settings-store';
import { CutOptimizerSettings } from './cut-optimizer-settings';

async function render(
  unitSystem: 'metric' | 'imperial' = 'metric',
): Promise<{ fixture: ComponentFixture<CutOptimizerSettings>; store: SettingsStore }> {
  TestBed.configureTestingModule({
    imports: [
      translocoTesting({ 'cut-optimizer/en': optimizerEn, 'cut-optimizer/es': optimizerEs }),
    ],
  });
  const store = TestBed.inject(SettingsStore);
  store.setUnitSystem(unitSystem);
  const fixture = TestBed.createComponent(CutOptimizerSettings);
  await fixture.whenStable();
  return { fixture, store };
}

function root(fixture: ComponentFixture<CutOptimizerSettings>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

/** The group of defaults whose heading is `heading` (`Linear` or `Sheet`), named by that heading. */
function group(fixture: ComponentFixture<CutOptimizerSettings>, heading: string): HTMLElement {
  const match = [...root(fixture).querySelectorAll<HTMLElement>('[aria-labelledby]')].find(
    (candidate) =>
      root(fixture)
        .querySelector(`#${candidate.getAttribute('aria-labelledby')}`)
        ?.textContent.trim() === heading,
  );
  if (!match) {
    throw new Error(`No group "${heading}".`);
  }
  return match;
}

function linear(fixture: ComponentFixture<CutOptimizerSettings>): HTMLElement {
  return group(fixture, 'Linear');
}

function sheet(fixture: ComponentFixture<CutOptimizerSettings>): HTMLElement {
  return group(fixture, 'Sheet');
}

function labels(container: HTMLElement): string[] {
  return [...container.querySelectorAll('label')].map((l) => l.textContent.trim());
}

function field(container: HTMLElement, label: string): HTMLInputElement {
  const match = [...container.querySelectorAll('label')].find(
    (candidate) => candidate.textContent.trim() === label,
  );
  const input = container.querySelector(`#${match?.getAttribute('for') ?? 'missing'}`);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`No field labelled "${label}".`);
  }
  return input;
}

async function type(
  fixture: ComponentFixture<CutOptimizerSettings>,
  input: HTMLInputElement,
  text: string,
): Promise<void> {
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

function messages(fixture: ComponentFixture<CutOptimizerSettings>): string[] {
  return [...root(fixture).querySelectorAll('[role="alert"]')].map((alert) =>
    alert.textContent.trim(),
  );
}

function describedBy(
  fixture: ComponentFixture<CutOptimizerSettings>,
  input: HTMLInputElement,
): string {
  return (input.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => root(fixture).querySelector(`#${id}`)?.textContent.trim())
    .join(' ');
}

describe('CutOptimizerSettings', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('explains that each Cutting Type has its own defaults', async () => {
    const { fixture } = await render();

    expect(root(fixture).querySelector('p')?.textContent.trim()).toBe(
      'Defaults for every new job, one set per Cutting Type, because the two usually mean different saws. The Cut Optimizer opens on the Cutting Type you used last.',
    );
    expect([...root(fixture).querySelectorAll('h3')].map((h) => h.textContent.trim())).toEqual([
      'Linear',
      'Sheet',
    ]);
  });

  it('has a Linear group with the Kerf, the Trim and the minimum Offcut Length', async () => {
    const { fixture } = await render();

    expect(labels(linear(fixture))).toEqual(['Kerf', 'Trim', 'Minimum Offcut Length']);
  });

  it('has a Sheet group with those and the minimum Offcut Width', async () => {
    const { fixture } = await render();

    expect(labels(sheet(fixture))).toEqual([
      'Kerf',
      'Trim',
      'Minimum Offcut Length',
      'Minimum Offcut Width',
    ]);
  });

  it.each([
    ['metric', ['3 mm', '0 mm', '300 mm'], '300 mm'],
    ['imperial', ['1/8"', '0"', '12"'], '12"'],
  ] as const)('tells the %s defaults on the fields', async (unitSystem, defaults, width) => {
    const { fixture } = await render(unitSystem);

    const shared = ['Kerf', 'Trim', 'Minimum Offcut Length'];
    for (const container of [linear(fixture), sheet(fixture)]) {
      shared.forEach((label, index) => {
        expect(describedBy(fixture, field(container, label))).toContain(defaults[index]);
      });
      expect(shared.map((label) => field(container, label).value)).toEqual(['', '', '']);
    }
    expect(describedBy(fixture, field(sheet(fixture), 'Minimum Offcut Width'))).toBe(
      `Leave empty to use the default, ${width}.`,
    );
  });

  it('keeps a valid value in the store as millimetres, read under the Unit System', async () => {
    const { fixture, store } = await render('metric');

    await type(fixture, field(linear(fixture), 'Kerf'), '2.5');
    await type(fixture, field(linear(fixture), 'Trim'), '1 cm');
    await type(fixture, field(linear(fixture), 'Minimum Offcut Length'), '2"');

    expect(store.cutOptimizerDefaults()).toEqual({
      kerfMillimetres: 2.5,
      trimMillimetres: 10,
      minimumOffcutLengthMillimetres: 50.8,
    });
    expect(messages(fixture)).toEqual([]);
  });

  it('keeps the Sheet defaults apart from the Linear ones', async () => {
    const { fixture, store } = await render('metric');

    await type(fixture, field(sheet(fixture), 'Kerf'), '4');
    await type(fixture, field(sheet(fixture), 'Trim'), '10');
    await type(fixture, field(sheet(fixture), 'Minimum Offcut Length'), '400');
    await type(fixture, field(sheet(fixture), 'Minimum Offcut Width'), '20 cm');

    expect(store.sheetCutOptimizerDefaults()).toEqual({
      kerfMillimetres: 4,
      trimMillimetres: 10,
      minimumOffcutLengthMillimetres: 400,
      minimumOffcutWidthMillimetres: 200,
    });
    expect(store.cutOptimizerSetByUser()).toEqual({
      kerf: false,
      trim: false,
      minimumOffcutLength: false,
    });
    expect(field(linear(fixture), 'Kerf').value).toBe('');
  });

  it('puts a Sheet default back to the one for the Unit System when its field is emptied', async () => {
    const { fixture, store } = await render('metric');
    await type(fixture, field(sheet(fixture), 'Minimum Offcut Width'), '200');

    await type(fixture, field(sheet(fixture), 'Minimum Offcut Width'), '');

    expect(store.sheetCutOptimizerSetByUser().minimumOffcutWidth).toBe(false);
    expect(store.sheetCutOptimizerDefaults().minimumOffcutWidthMillimetres).toBe(300);
    expect(messages(fixture)).toEqual([]);
  });

  it('shows a message on a Sheet field that cannot be read, and keeps the store as it was', async () => {
    const { fixture, store } = await render('metric');

    await type(fixture, field(sheet(fixture), 'Minimum Offcut Width'), 'wide');

    expect(messages(fixture)).toEqual(['That isn\'t a length. Try 3 mm, 1/8" or 2 1/2".']);
    expect(field(sheet(fixture), 'Minimum Offcut Width').getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(fixture, field(sheet(fixture), 'Minimum Offcut Width'))).toContain(
      "That isn't a length",
    );
    expect(store.sheetCutOptimizerSetByUser().minimumOffcutWidth).toBe(false);
  });

  it('shows a Sheet value the user set again when the section is opened anew', async () => {
    const { store } = await render('metric');
    store.setSheetCutOptimizerDefault('minimumOffcutWidth', 250);
    const again = TestBed.createComponent(CutOptimizerSettings);
    await again.whenStable();

    expect(field(sheet(again), 'Minimum Offcut Width').value).toBe('250 mm');
    expect(field(sheet(again), 'Kerf').value).toBe('');
  });

  it('reads a bare number as inches under Imperial', async () => {
    const { fixture, store } = await render('imperial');

    await type(fixture, field(linear(fixture), 'Kerf'), '1/4');

    expect(store.cutOptimizerDefaults().kerfMillimetres).toBe(6.35);
  });

  it('goes back to the default when the field is emptied', async () => {
    const { fixture, store } = await render('metric');
    await type(fixture, field(linear(fixture), 'Kerf'), '2');

    await type(fixture, field(linear(fixture), 'Kerf'), '');

    expect(store.cutOptimizerSetByUser().kerf).toBe(false);
    expect(store.cutOptimizerDefaults().kerfMillimetres).toBe(3);
    expect(messages(fixture)).toEqual([]);
  });

  it('accepts zero', async () => {
    const { fixture, store } = await render('metric');

    await type(fixture, field(linear(fixture), 'Kerf'), '0');

    expect(store.cutOptimizerDefaults().kerfMillimetres).toBe(0);
    expect(messages(fixture)).toEqual([]);
  });

  it('shows a message on the field of a value that cannot be read, and keeps the store as it was', async () => {
    const { fixture, store } = await render('metric');
    await type(fixture, field(linear(fixture), 'Trim'), '5');

    await type(fixture, field(linear(fixture), 'Trim'), 'abc');

    expect(messages(fixture)).toEqual(['That isn\'t a length. Try 3 mm, 1/8" or 2 1/2".']);
    expect(field(linear(fixture), 'Trim').getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(fixture, field(linear(fixture), 'Trim'))).toContain("That isn't a length");
    expect(store.cutOptimizerDefaults().trimMillimetres).toBe(5);
  });

  it('shows a message on the field of a negative value, and keeps the store as it was', async () => {
    const { fixture, store } = await render('metric');

    await type(fixture, field(linear(fixture), 'Kerf'), '-1');

    expect(messages(fixture)).toEqual(['A length cannot be negative.']);
    expect(field(linear(fixture), 'Kerf').getAttribute('aria-invalid')).toBe('true');
    expect(store.cutOptimizerSetByUser().kerf).toBe(false);
  });

  it('clears the message once the value is fixed', async () => {
    const { fixture } = await render('metric');
    await type(fixture, field(linear(fixture), 'Kerf'), 'abc');

    await type(fixture, field(linear(fixture), 'Kerf'), '3');

    expect(messages(fixture)).toEqual([]);
    expect(field(linear(fixture), 'Kerf').getAttribute('aria-invalid')).toBeNull();
  });

  it('shows a value the user set again when the section is opened anew', async () => {
    const { store } = await render('metric');
    store.setCutOptimizerKerf(2);
    const again = TestBed.createComponent(CutOptimizerSettings);
    await again.whenStable();

    expect(field(linear(again), 'Kerf').value).toBe('2 mm');
    expect(field(linear(again), 'Trim').value).toBe('');
    expect(field(sheet(again), 'Kerf').value).toBe('');
  });

  it('shows a value the user set in the new Unit System when it changes', async () => {
    const { fixture, store } = await render('metric');
    await type(fixture, field(linear(fixture), 'Minimum Offcut Length'), '254');
    await type(fixture, field(sheet(fixture), 'Minimum Offcut Width'), '127');

    store.setUnitSystem('imperial');
    await fixture.whenStable();

    expect(field(linear(fixture), 'Minimum Offcut Length').value).toBe('10"');
    expect(field(sheet(fixture), 'Minimum Offcut Width').value).toBe('5"');
    expect(describedBy(fixture, field(linear(fixture), 'Kerf'))).toContain('1/8"');
  });

  it('shows a value that has to be rounded in the new Unit System without the approximate mark, so it still reads', async () => {
    const { fixture, store } = await render('metric');
    await type(fixture, field(linear(fixture), 'Kerf'), '2.5');

    store.setUnitSystem('imperial');
    await fixture.whenStable();

    expect(field(linear(fixture), 'Kerf').value).toBe('1/8"');
    expect(messages(fixture)).toEqual([]);
  });

  it('accepts zero for the Trim and the minimum Offcut length', async () => {
    const { fixture, store } = await render('metric');

    await type(fixture, field(linear(fixture), 'Trim'), '0');
    await type(fixture, field(linear(fixture), 'Minimum Offcut Length'), '0');

    expect(store.cutOptimizerDefaults()).toMatchObject({
      trimMillimetres: 0,
      minimumOffcutLengthMillimetres: 0,
    });
    expect(store.cutOptimizerSetByUser()).toMatchObject({ trim: true, minimumOffcutLength: true });
  });

  it('is translated to Spanish', async () => {
    const { fixture } = await render('metric');

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();
    await type(fixture, field(group(fixture, 'Lineal'), 'Grosor de corte'), 'abc');

    expect([...root(fixture).querySelectorAll('h3')].map((h) => h.textContent.trim())).toEqual([
      'Lineal',
      'Tableros',
    ]);
    expect(labels(group(fixture, 'Tableros'))).toEqual([
      'Grosor de corte',
      'Saneado',
      'Longitud mínima de retal',
      'Anchura mínima de retal',
    ]);
    expect(describedBy(fixture, field(group(fixture, 'Lineal'), 'Grosor de corte'))).toContain(
      'Déjalo vacío para usar el valor por defecto, 3 mm.',
    );
    expect(messages(fixture)[0]).toContain('No es una longitud');
  });

  it('has no accessibility violations, with and without a message', async () => {
    const { fixture } = await render('metric');
    await expectNoAxeViolations(root(fixture));

    await type(fixture, field(sheet(fixture), 'Kerf'), 'abc');

    await expectNoAxeViolations(root(fixture));
  });
});
