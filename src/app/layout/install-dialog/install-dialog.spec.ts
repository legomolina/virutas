import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import en from '../../../../public/i18n/en.json';
import es from '../../../../public/i18n/es.json';
import { expectNoAxeViolations } from '../../../testing/expect-no-axe-violations';
import { translationAt } from '../../../testing/tool-pages';
import { translocoTesting } from '../../../testing/transloco-testing';
import type { Lang } from '../../core/i18n/langs';
import { LANGS } from '../../core/i18n/langs';
import { provideInstall } from '../../core/install/provide-install';
import { ToastStore } from '../../core/toast/toast-store';
import { InstallDialog } from './install-dialog';

const TRANSLATIONS: Readonly<Record<Lang, unknown>> = { en, es };

@Component({
  selector: 'wt-host',
  imports: [InstallDialog],
  template: `
    <button type="button" (click)="open.set(true)">Open the Install dialog</button>
    <wt-install-dialog [(open)]="open" (installed)="installs.set(installs() + 1)" />
  `,
})
class Host {
  readonly open = signal(false);
  readonly installs = signal(0);
}

/** What real browsers report about themselves: user agent, platform and touch points. */
const BROWSERS = {
  iPhoneSafari: [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    'iPhone',
    5,
  ],
  iPadSafariDesktopSite: [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    'MacIntel',
    5,
  ],
  macSafari: [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    'MacIntel',
    0,
  ],
  androidFirefox: [
    'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
    'Linux armv8l',
    5,
  ],
  androidChrome: [
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    'Linux armv8l',
    5,
  ],
  windowsFirefox: [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
    'Win32',
    0,
  ],
} as const;

type Browser = keyof typeof BROWSERS;

/** Runs the page in `browser`. Call it before the dialog is rendered. */
function runIn(browser: Browser): void {
  const [userAgent, platform, maxTouchPoints] = BROWSERS[browser];
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      userAgent: { value: userAgent },
      platform: { value: platform },
      maxTouchPoints: { value: maxTouchPoints },
    }) as Navigator,
  );
}

/** Fires `beforeinstallprompt`, as a browser that can install Virutas does, answered with `outcome`. */
function offerPrompt(outcome: 'accepted' | 'dismissed'): void {
  window.dispatchEvent(
    Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async (): Promise<void> => Promise.resolve(),
      userChoice: Promise.resolve({ outcome, platform: 'web' }),
    }),
  );
}

/**
 * Gives a `<dialog>` the part of the dialog API jsdom lacks: `showModal()` and
 * `close()`, which set `open` and fire `close` like the browser does.
 */
function fakeDialog(element: HTMLDialogElement): void {
  Object.assign(element, {
    showModal: (): void => {
      element.setAttribute('open', '');
    },
    close: (): void => {
      if (element.hasAttribute('open')) {
        element.removeAttribute('open');
        element.dispatchEvent(new Event('close'));
      }
    },
  });
}

function dialog(root: HTMLElement): HTMLDialogElement {
  const match = root.querySelector('dialog');
  if (!match) {
    throw new Error('No dialog rendered.');
  }
  return match;
}

/** The dialog's own buttons, leaving out its close button. */
function actions(root: HTMLElement): HTMLButtonElement[] {
  return [...dialog(root).querySelectorAll('button')].filter(
    (button) => button.getAttribute('aria-label') === null,
  );
}

function actionNamed(root: HTMLElement, name: string): HTMLButtonElement {
  const button = actions(root).find((candidate) => candidate.textContent.trim() === name);
  if (!button) {
    throw new Error(`No ${name} button in the dialog.`);
  }
  return button;
}

function installButton(root: HTMLElement): HTMLButtonElement {
  return actionNamed(root, 'Install');
}

function text(element: Element): string {
  return element.textContent.replace(/\s+/g, ' ').trim();
}

/** The paragraphs of the dialog's body, as text. */
function paragraphs(root: HTMLElement): string[] {
  return [...dialog(root).querySelectorAll('p')].map(text);
}

/** The numbered steps, as text. */
function steps(root: HTMLElement): string[] {
  return [...dialog(root).querySelectorAll('ol > li')].map(text);
}

/** The browser controls the steps name, each with the icon it starts with, if any. */
function chips(root: HTMLElement): { label: string; icon: string | null }[] {
  return [...dialog(root).querySelectorAll('kbd')].map((chip) => ({
    label: text(chip),
    icon: chip.querySelector('wt-icon')?.getAttribute('name') ?? null,
  }));
}

/** Renders the dialog open in `browser`, with the browser's prompt offered first when `prompt` is set. */
async function renderOpen(
  browser: Browser,
  prompt?: 'accepted' | 'dismissed',
): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
  runIn(browser);
  TestBed.configureTestingModule({ imports: [translocoTesting()], providers: [provideInstall()] });
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await fixture.whenStable();
  fakeDialog(dialog(root));
  if (prompt) {
    offerPrompt(prompt);
  }
  fixture.componentInstance.open.set(true);
  await fixture.whenStable();
  return { fixture, root };
}

/** Lets the prompt's answer come back, then updates the view. */
async function answered(fixture: ComponentFixture<Host>): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve);
  });
  await fixture.whenStable();
}

const BENEFIT =
  'Virutas opens in its own window, like any other app, and works offline in the shop.';

const CANNOT_INSTALL = [
  'This browser cannot install apps. Virutas still works offline in it, in an ordinary tab.',
  'To install Virutas, open it in Chrome or Edge.',
];

const BROWSER_MENU_STEPS = [
  'At the end of the address bar, open the browser menu: Menu.',
  'Choose Install Virutas… or Add to Home screen.',
];

describe('InstallDialog', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('stays closed until it is asked for', async () => {
    TestBed.configureTestingModule({
      imports: [translocoTesting()],
      providers: [provideInstall()],
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    expect(dialog(fixture.nativeElement as HTMLElement).open).toBe(false);
  });

  it('is the "Install Virutas" dialog, opening with what installing gives', async () => {
    const { root } = await renderOpen('androidChrome', 'accepted');

    expect(dialog(root).open).toBe(true);
    expect(dialog(root).querySelector('h2')?.textContent.trim()).toBe('Install Virutas');
    expect(paragraphs(root)).toEqual([BENEFIT]);
  });

  describe('with the browser prompt', () => {
    it('offers one primary Install button, with the download icon, and no steps', async () => {
      const { root } = await renderOpen('androidChrome', 'accepted');

      const button = installButton(root);
      expect(actions(root)).toEqual([button]);
      expect(button.getAttribute('variant')).toBe('primary');
      expect(button.querySelector('wt-icon')?.getAttribute('name')).toBe('download');
      expect(steps(root)).toEqual([]);
    });

    it('closes once the prompt is accepted, reporting it installed in a success toast', async () => {
      const { fixture, root } = await renderOpen('androidChrome', 'accepted');

      installButton(root).click();
      await answered(fixture);

      expect(fixture.componentInstance.open()).toBe(false);
      expect(dialog(root).open).toBe(false);
      expect(fixture.componentInstance.installs()).toBe(1);
      expect(
        TestBed.inject(ToastStore)
          .toasts()
          .map(({ variant, title, description }) => ({ variant, title, description })),
      ).toEqual([
        {
          variant: 'success',
          title: { key: 'install.installed.title' },
          description: { key: 'install.installed.description' },
        },
      ]);
    });

    // The toast's keys are plain strings, invisible to `pnpm i18n:check`: check them here.
    it("has the installed toast's text translated in every language", async () => {
      const { fixture, root } = await renderOpen('androidChrome', 'accepted');
      installButton(root).click();
      await answered(fixture);

      const keys = TestBed.inject(ToastStore)
        .toasts()
        .flatMap(({ title, description }) => [title.key, description?.key ?? 'missing']);
      const untranslated = keys
        .flatMap((key) => LANGS.map((lang) => ({ lang, key })))
        .filter(({ lang, key }) => translationAt(TRANSLATIONS[lang], key) === undefined)
        .map(({ lang, key }) => `${lang}: ${key}`);

      expect(keys).toHaveLength(2);
      expect(untranslated).toEqual([]);
    });

    it('stays open once the prompt is dismissed, showing the browser-menu steps and a Done button', async () => {
      const { fixture, root } = await renderOpen('androidChrome', 'dismissed');

      installButton(root).click();
      await answered(fixture);

      expect(fixture.componentInstance.open()).toBe(true);
      expect(dialog(root).open).toBe(true);
      expect(fixture.componentInstance.installs()).toBe(0);
      expect(steps(root)).toEqual(BROWSER_MENU_STEPS);
      expect(actions(root).map((button) => button.textContent.trim())).toEqual(['Done']);
      expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
    });

    it('moves focus from the Install button that went away to the heading', async () => {
      const { fixture, root } = await renderOpen('androidChrome', 'dismissed');
      installButton(root).focus();

      installButton(root).click();
      await answered(fixture);

      expect(document.activeElement).toBe(dialog(root).querySelector('h2'));
    });

    it('keeps the Install button, and focus on it, while the browser shows its prompt', async () => {
      runIn('androidChrome');
      TestBed.configureTestingModule({
        imports: [translocoTesting()],
        providers: [provideInstall()],
      });
      const fixture = TestBed.createComponent(Host);
      const root = fixture.nativeElement as HTMLElement;
      document.body.append(root);
      await fixture.whenStable();
      fakeDialog(dialog(root));
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt: async (): Promise<void> => Promise.resolve(),
          // The woodworker has not answered yet.
          userChoice: new Promise(() => undefined),
        }),
      );
      fixture.componentInstance.open.set(true);
      await fixture.whenStable();
      const button = installButton(root);
      button.focus();

      button.click();
      await answered(fixture);

      expect(installButton(root)).toBe(button);
      expect(document.activeElement).toBe(button);
      expect(steps(root)).toEqual([]);
    });

    it('offers the Install button again when the browser offers its prompt again', async () => {
      const { fixture, root } = await renderOpen('androidChrome', 'dismissed');
      installButton(root).click();
      await answered(fixture);

      offerPrompt('accepted');
      await fixture.whenStable();

      expect(actions(root).map((button) => button.textContent.trim())).toEqual(['Install']);
    });

    it('reads "Instalar" on its Install button in Spanish', async () => {
      const { fixture, root } = await renderOpen('androidChrome', 'accepted');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(actions(root).map((button) => button.textContent.trim())).toEqual(['Instalar']);
    });

    it('has no axe violations', async () => {
      const { root } = await renderOpen('androidChrome', 'accepted');

      await expectNoAxeViolations(root);
    });
  });

  describe('on iOS and iPadOS', () => {
    it('numbers the steps: Share, then "Add to Home Screen", then Add', async () => {
      const { root } = await renderOpen('iPhoneSafari');

      expect(dialog(root).querySelector('ol')?.getAttribute('role')).toBe('list');
      expect(steps(root)).toEqual([
        "In the browser's toolbar, tap Share.",
        'Scroll down and tap Add to Home Screen.',
        'To confirm, tap Add.',
      ]);
    });

    it('shows the icons the browser shows next to its controls', async () => {
      const { root } = await renderOpen('iPhoneSafari');

      expect(chips(root)).toEqual([
        { label: 'Share', icon: 'share' },
        { label: 'Add to Home Screen', icon: 'square-plus' },
        { label: 'Add', icon: null },
      ]);
    });

    it('shows the iOS steps on an iPad asking for the desktop site', async () => {
      const { root } = await renderOpen('iPadSafariDesktopSite');

      expect(chips(root).map(({ label }) => label)).toEqual(['Share', 'Add to Home Screen', 'Add']);
    });

    it('quotes the browser in Spanish, with a Hecho button', async () => {
      const { fixture, root } = await renderOpen('iPhoneSafari');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(steps(root)).toEqual([
        'En la barra del navegador, toca Compartir.',
        'Desliza hacia abajo y toca Añadir a pantalla de inicio.',
        'Para confirmar, toca Añadir.',
      ]);
      expect(actions(root).map((button) => button.textContent.trim())).toEqual(['Hecho']);
    });

    it('has no axe violations', async () => {
      const { root } = await renderOpen('iPhoneSafari');

      await expectNoAxeViolations(root);
    });
  });

  describe('in Safari on a Mac', () => {
    it('numbers the steps: File, then "Add to Dock…", then Add, with no icons', async () => {
      const { root } = await renderOpen('macSafari');

      expect(steps(root)).toEqual([
        'In the menu bar, open File.',
        'Choose Add to Dock….',
        'To confirm, click Add.',
      ]);
      expect(chips(root).map(({ icon }) => icon)).toEqual([null, null, null]);
    });

    it('quotes the browser in Spanish', async () => {
      const { fixture, root } = await renderOpen('macSafari');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(steps(root)).toEqual([
        'En la barra de menús, abre Archivo.',
        'Elige Añadir al Dock….',
        'Para confirmar, haz clic en Añadir.',
      ]);
    });

    it('has no axe violations', async () => {
      const { root } = await renderOpen('macSafari');

      await expectNoAxeViolations(root);
    });
  });

  describe('in Firefox for Android', () => {
    it('numbers the steps: the browser menu, then "Install" or "Add to Home screen"', async () => {
      const { root } = await renderOpen('androidFirefox');

      expect(steps(root)).toEqual([
        "In the browser's toolbar, tap the menu button: Menu.",
        'Tap Install or Add to Home screen.',
      ]);
      expect(chips(root)).toEqual([
        { label: 'Menu', icon: 'ellipsis-vertical' },
        { label: 'Install', icon: null },
        { label: 'Add to Home screen', icon: null },
      ]);
    });

    it('quotes the browser in Spanish', async () => {
      const { fixture, root } = await renderOpen('androidFirefox');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(steps(root)).toEqual([
        'En la barra del navegador, toca el botón de menú: Menú.',
        'Toca Instalar o Añadir a la pantalla de inicio.',
      ]);
    });

    it('has no axe violations', async () => {
      const { root } = await renderOpen('androidFirefox');

      await expectNoAxeViolations(root);
    });
  });

  describe('in Chromium without the prompt', () => {
    it('numbers the browser-menu steps, and says where the menu keeps it on a computer', async () => {
      const { root } = await renderOpen('androidChrome');

      expect(steps(root)).toEqual(BROWSER_MENU_STEPS);
      expect(paragraphs(root)).toEqual([
        BENEFIT,
        'On a computer, it is under Cast, save, and share in Chrome and under Apps in Edge.',
      ]);
      expect(chips(root)).toEqual([
        { label: 'Menu', icon: 'ellipsis-vertical' },
        { label: 'Install Virutas…', icon: null },
        { label: 'Add to Home screen', icon: null },
        { label: 'Cast, save, and share', icon: null },
        { label: 'Apps', icon: null },
      ]);
    });

    it('quotes the browsers in Spanish', async () => {
      const { fixture, root } = await renderOpen('androidChrome');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(steps(root)).toEqual([
        'Al final de la barra de direcciones, abre el menú del navegador: Menú.',
        'Elige Instalar Virutas… o Añadir a pantalla de inicio.',
      ]);
      expect(paragraphs(root).at(-1)).toBe(
        'En un ordenador, está en Enviar, guardar y compartir en Chrome y en Aplicaciones en Edge.',
      );
    });

    it('has no axe violations', async () => {
      const { root } = await renderOpen('androidChrome');

      await expectNoAxeViolations(root);
    });
  });

  describe('in a browser that cannot install apps', () => {
    it('says so, that Virutas still works offline and that Chrome or Edge can install it', async () => {
      const { root } = await renderOpen('windowsFirefox');

      expect(paragraphs(root).slice(1)).toEqual(CANNOT_INSTALL);
      expect(dialog(root).querySelector('strong')?.textContent.trim()).toBe(
        'This browser cannot install apps.',
      );
      expect(steps(root)).toEqual([]);
    });

    it('says it as information, with no warning icon', async () => {
      const { root } = await renderOpen('windowsFirefox');

      // The only icon is the close button's.
      expect(
        [...dialog(root).querySelectorAll('wt-icon')].map((icon) => icon.getAttribute('name')),
      ).toEqual(['x']);
    });

    it('reads in Spanish', async () => {
      const { fixture, root } = await renderOpen('windowsFirefox');
      TestBed.inject(TranslocoService).setActiveLang('es');
      await fixture.whenStable();

      expect(dialog(root).querySelector('h2')?.textContent.trim()).toBe('Instalar Virutas');
      expect(paragraphs(root)).toEqual([
        'Virutas se abre en su propia ventana, como cualquier otra aplicación, y funciona sin conexión en el taller.',
        'Este navegador no puede instalar aplicaciones. Virutas sigue funcionando sin conexión en él, en una pestaña normal.',
        'Para instalar Virutas, ábrelo en Chrome o Edge.',
      ]);
    });

    it('has no axe violations', async () => {
      const { root } = await renderOpen('windowsFirefox');

      await expectNoAxeViolations(root);
    });
  });

  describe('without the browser prompt', () => {
    it.each<Browser>([
      'iPhoneSafari',
      'macSafari',
      'androidFirefox',
      'androidChrome',
      'windowsFirefox',
    ])('has one Done button in %s, which closes the dialog', async (browser) => {
      const { fixture, root } = await renderOpen(browser);

      expect(actions(root)).toEqual([actionNamed(root, 'Done')]);
      actionNamed(root, 'Done').click();
      await fixture.whenStable();

      expect(fixture.componentInstance.open()).toBe(false);
      expect(dialog(root).open).toBe(false);
      expect(fixture.componentInstance.installs()).toBe(0);
    });

    // The role keeps the list announced in Safari once `list-style` is none.
    it.each<Browser>(['iPhoneSafari', 'macSafari', 'androidFirefox', 'androidChrome'])(
      'keeps its steps a list in %s',
      async (browser) => {
        const { root } = await renderOpen(browser);

        const lists = [...dialog(root).querySelectorAll('ol')];
        expect(lists).toHaveLength(1);
        expect(lists.map((list) => list.getAttribute('role'))).toEqual(['list']);
      },
    );
  });
});
