import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { otherTool, testTool } from '../../testing/test-tool/test-tool';
import { TestToolSettings } from '../../testing/test-tool/test-tool-settings';
import { expectNoAxeViolations } from '../../testing/expect-no-axe-violations';
import { translocoTesting } from '../../testing/transloco-testing';
import { App } from '../app';
import { appRoutes } from '../app.routes';
import type { ToolEntry } from '../core/tool-registry/tool-entry';
import { SettingsStore } from '../core/settings/settings-store';
import { TOOL_REGISTRY } from '../core/tool-registry/tool-registry';

async function navigate(fixture: ComponentFixture<App>, url: string): Promise<void> {
  await TestBed.inject(Router).navigateByUrl(url);
  await fixture.whenStable();
}

/** The whole app at `url` (the settings page unless given), with only `tools` registered. */
async function openSettings(
  tools: readonly ToolEntry[] = [testTool()],
  url = '/settings',
): Promise<{ page: HTMLElement; fixture: ComponentFixture<App> }> {
  // An en-GB browser starts in Metric.
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  TestBed.configureTestingModule({
    imports: [translocoTesting()],
    providers: [provideRouter(appRoutes(tools)), { provide: TOOL_REGISTRY, useValue: tools }],
  });
  const fixture = TestBed.createComponent(App);
  await navigate(fixture, url);
  return { page: fixture.nativeElement as HTMLElement, fixture };
}

/** The text of the elements an element's `aria-labelledby` points at. */
function accessibleName(page: HTMLElement, element: Element): string {
  return (element.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => page.querySelector(`#${id}`)?.textContent.trim())
    .join(' ');
}

/** The radio buttons inside the group named `name`, as `[label, checked]` pairs. */
function radios(page: HTMLElement, name: string): [string, boolean][] {
  const group = [...page.querySelectorAll('[role="radiogroup"]')].find(
    (candidate) => accessibleName(page, candidate) === name,
  );
  return [...(group?.querySelectorAll('label') ?? [])].map((label) => [
    label.textContent.trim(),
    label.querySelector('input')?.checked ?? false,
  ]);
}

function radio(page: HTMLElement, label: string): HTMLInputElement {
  const match = [...page.querySelectorAll('label')].find(
    (candidate) => candidate.textContent.trim() === label,
  );
  const input = match?.querySelector('input');
  if (!input) {
    throw new Error(`No radio button labelled "${label}".`);
  }
  return input;
}

/** The select whose `<label>` reads `label`. */
function select(page: HTMLElement, label: string): HTMLSelectElement {
  const match = [...page.querySelectorAll('main label')].find(
    (candidate) => candidate.textContent.trim() === label,
  );
  const control = page.querySelector(`#${match?.getAttribute('for') ?? 'missing'}`);
  if (!(control instanceof HTMLSelectElement)) {
    throw new Error(`No select labelled "${label}".`);
  }
  return control;
}

/** Picks the option of `control` whose text reads `label`, as a user would. */
async function choose(
  fixture: ComponentFixture<App>,
  control: HTMLSelectElement,
  label: string,
): Promise<void> {
  const option = [...control.options].find((candidate) => candidate.textContent.trim() === label);
  if (!option) {
    throw new Error(`No option "${label}".`);
  }
  control.value = option.value;
  control.dispatchEvent(new Event('change'));
  await fixture.whenStable();
}

/** A test Tool with a settings section, plus one without. */
function toolsWithSettings(
  loadSettingsSection = async (): Promise<typeof TestToolSettings> =>
    Promise.resolve(TestToolSettings),
): ToolEntry[] {
  return [testTool({ loadSettingsSection }), otherTool()];
}

/** Each section of the page as its heading and the labels of its controls. */
function sections(page: HTMLElement): { heading: string; labels: string[] }[] {
  return [...page.querySelectorAll('main section')].map((section) => ({
    heading: section.querySelector('h2')?.textContent.trim() ?? '',
    labels: [...section.querySelectorAll('label')].map((label) => label.textContent.trim()),
  }));
}

/** The text field of the test Tool's settings section. */
function testSetting(page: HTMLElement): HTMLInputElement {
  const field = page.querySelector<HTMLInputElement>('#test-setting');
  if (!field) {
    throw new Error('The test Tool section has no field.');
  }
  return field;
}

describe('the settings page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is served at /settings with "Settings" as its one h1', async () => {
    const { page } = await openSettings();

    expect(page.querySelector('main h1')?.textContent.trim()).toBe('Settings');
    expect(page.querySelectorAll('h1')).toHaveLength(1);
  });

  it("shows the store's Unit System and changes it when the user picks another", async () => {
    const { page, fixture } = await openSettings();
    const store = TestBed.inject(SettingsStore);
    store.setUnitSystem('imperial');
    await fixture.whenStable();
    expect(radios(page, 'Unit System')).toEqual([
      ['Metric', false],
      ['Imperial', true],
    ]);

    radio(page, 'Metric').click();
    await fixture.whenStable();

    expect(store.unitSystem()).toBe('metric');
    expect(radios(page, 'Unit System')).toEqual([
      ['Metric', true],
      ['Imperial', false],
    ]);
  });

  it("shows the store's Imperial precision and changes it when the user picks another", async () => {
    const { page, fixture } = await openSettings();
    const precision = select(page, 'Imperial precision');
    expect([...precision.options].map((option) => option.textContent.trim())).toEqual([
      '1/8 in',
      '1/16 in',
      '1/32 in',
      '1/64 in',
    ]);
    const store = TestBed.inject(SettingsStore);
    store.setImperialPrecision(64);
    await fixture.whenStable();
    expect(precision.selectedOptions.item(0)?.textContent.trim()).toBe('1/64 in');

    await choose(fixture, precision, '1/32 in');

    expect(store.imperialPrecision()).toBe(32);
  });

  it('switches the language, translating the visible text in place', async () => {
    const { page, fixture } = await openSettings();
    const language = select(page, 'Language');
    expect([...language.options].map((option) => option.textContent.trim())).toEqual([
      'English',
      'Español',
    ]);

    await choose(fixture, language, 'Español');

    expect(TestBed.inject(SettingsStore).language()).toBe('es');
    expect(page.querySelector('main h1')?.textContent.trim()).toBe('Ajustes');
    expect(radios(page, 'Sistema de medida')).toEqual([
      ['Métrico', true],
      ['Imperial', false],
    ]);
    expect(select(page, 'Precisión imperial').selectedOptions.item(0)?.textContent.trim()).toBe(
      '1/16 pulg.',
    );
    expect(select(page, 'Idioma')).toBe(language);
  });

  it("shows the store's Theme, with its hint, and changes it when the user picks another", async () => {
    const { page, fixture } = await openSettings();
    const store = TestBed.inject(SettingsStore);
    expect(radios(page, 'Theme')).toEqual([
      ['System', true],
      ['Light', false],
      ['Dark', false],
    ]);
    expect(page.querySelector('main')?.textContent).toContain(
      "System follows your device's setting.",
    );

    radio(page, 'Dark').click();
    await fixture.whenStable();
    expect(store.theme()).toBe('dark');
    expect(radios(page, 'Theme')).toEqual([
      ['System', false],
      ['Light', false],
      ['Dark', true],
    ]);

    store.setTheme('light');
    await fixture.whenStable();
    expect(radios(page, 'Theme')[1]).toEqual(['Light', true]);

    radio(page, 'System').click();
    await fixture.whenStable();
    expect(store.theme()).toBe('system');
  });

  it('shows the Theme in Spanish', async () => {
    const { page, fixture } = await openSettings();

    await choose(fixture, select(page, 'Language'), 'Español');

    expect(radios(page, 'Tema')).toEqual([
      ['Sistema', true],
      ['Claro', false],
      ['Oscuro', false],
    ]);
  });

  it("renders each Tool's settings section, under the Tool's name, after the general settings", async () => {
    const { page } = await openSettings(toolsWithSettings());

    expect(sections(page)).toEqual([
      {
        heading: 'General',
        labels: ['Metric', 'Imperial', 'Imperial precision', 'Language', 'System', 'Light', 'Dark'],
      },
      { heading: 'Test Tool', labels: ['Test setting'] },
      { heading: 'Saved in this browser', labels: [] },
    ]);
  });

  it("loads a Tool's settings section only when the settings page is visited", async () => {
    const loadSettingsSection = vi.fn(async () => Promise.resolve(TestToolSettings));
    const { fixture } = await openSettings(toolsWithSettings(loadSettingsSection), '/');
    expect(loadSettingsSection).not.toHaveBeenCalled();

    await navigate(fixture, '/settings');

    expect(loadSettingsSection).toHaveBeenCalledOnce();
  });

  it('keeps what the user typed in a Tool section when the language changes', async () => {
    const { page, fixture } = await openSettings(toolsWithSettings());
    testSetting(page).value = '3.2';

    await choose(fixture, select(page, 'Language'), 'Español');

    expect(page.querySelector('main h1')?.textContent.trim()).toBe('Ajustes');
    expect(testSetting(page).value).toBe('3.2');
  });

  it('has no WCAG AA violations', async () => {
    const { page } = await openSettings(toolsWithSettings());

    await expectNoAxeViolations(page);
  });

  it('still shows the other sections when one Tool section fails to load', async () => {
    const tools = [
      testTool({ loadSettingsSection: async () => Promise.reject(new Error('Offline')) }),
      otherTool({ loadSettingsSection: async () => Promise.resolve(TestToolSettings) }),
    ];
    const { page } = await openSettings(tools);

    expect(sections(page).map(({ heading }) => heading)).toEqual([
      'General',
      'Other Tool',
      'Saved in this browser',
    ]);
  });

  describe('Reset all settings', () => {
    function resetButton(page: HTMLElement, label = 'Reset all settings'): HTMLButtonElement {
      const match = [...page.querySelectorAll('main button')].find(
        (candidate) => candidate.textContent.trim() === label,
      );
      if (!(match instanceof HTMLButtonElement)) {
        throw new Error(`No "${label}" button.`);
      }
      return match;
    }

    function dialogButton(label: string): HTMLButtonElement {
      // The confirmation's dialog: the shell also has the (closed) Install dialog.
      const match = [...document.querySelectorAll('wt-confirm-dialog dialog button')].find(
        (candidate) => candidate.textContent.trim() === label,
      );
      if (!(match instanceof HTMLButtonElement)) {
        throw new Error(`No dialog button "${label}".`);
      }
      return match;
    }

    /** Settings chosen, so a reset has something to undo. */
    function chooseSettings(store: SettingsStore): void {
      store.setUnitSystem('imperial');
      store.setImperialPrecision(64);
      store.setCutOptimizerKerf(5);
      store.setLanguage('es');
      store.setTheme('dark');
    }

    it('explains that Settings are kept only in this browser, next to a danger button', async () => {
      const { page } = await openSettings();

      expect(page.querySelector('main')?.textContent).toContain(
        'Settings are kept only in this browser.',
      );
      expect(resetButton(page).getAttribute('variant')).toBe('danger');
    });

    it('asks for confirmation and keeps every Setting when cancelled', async () => {
      const { page, fixture } = await openSettings();
      const store = TestBed.inject(SettingsStore);
      store.setUnitSystem('imperial');
      store.setImperialPrecision(64);
      store.setCutOptimizerKerf(5);
      await fixture.whenStable();

      resetButton(page).click();
      await fixture.whenStable();
      expect(document.querySelector('wt-confirm-dialog dialog h2')?.textContent.trim()).toBe(
        'Reset all settings?',
      );
      dialogButton('Cancel').click();
      await fixture.whenStable();

      expect(document.querySelector('wt-confirm-dialog dialog')).toBeNull();
      expect(store.unitSystem()).toBe('imperial');
      expect(store.imperialPrecision()).toBe(64);
      expect(store.cutOptimizerDefaults().kerfMillimetres).toBe(5);
    });

    it('resets every Setting, the language included, when confirmed', async () => {
      const { page, fixture } = await openSettings();
      const store = TestBed.inject(SettingsStore);
      chooseSettings(store);
      await fixture.whenStable();

      resetButton(page, 'Restablecer todos los ajustes').click();
      await fixture.whenStable();
      dialogButton('Restablecer todos los ajustes').click();
      await fixture.whenStable();

      expect(store.unitSystem()).toBe('metric');
      expect(store.imperialPrecision()).toBe(16);
      expect(store.cutOptimizerSetByUser().kerf).toBe(false);
      expect(store.theme()).toBe('system');
      expect(document.querySelector('wt-confirm-dialog dialog')).toBeNull();
      expect(store.language()).toBe('en');
      expect(page.querySelector('main h1')?.textContent.trim()).toBe('Settings');
    });

    it('has no WCAG AA violations with the confirmation open', async () => {
      const { page, fixture } = await openSettings();

      resetButton(page).click();
      await fixture.whenStable();

      expect(document.querySelector('wt-confirm-dialog dialog')).not.toBeNull();
      try {
        await expectNoAxeViolations(document.body);
      } finally {
        dialogButton('Cancel').click();
      }
    });
  });
});
