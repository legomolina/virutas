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

/** The dialog's own buttons, by text, leaving out its close button. */
function actions(root: HTMLElement): HTMLButtonElement[] {
  return [...dialog(root).querySelectorAll('button')].filter(
    (button) => button.getAttribute('aria-label') === null,
  );
}

function installButton(root: HTMLElement): HTMLButtonElement {
  const button = actions(root).at(0);
  if (button?.textContent.trim() !== 'Install') {
    throw new Error('No Install button in the dialog.');
  }
  return button;
}

/** The paragraphs of the dialog's body, as text with collapsed spaces. */
function paragraphs(root: HTMLElement): string[] {
  return [...dialog(root).querySelectorAll('p')].map((p) =>
    p.textContent.replace(/\s+/g, ' ').trim(),
  );
}

/** Renders the dialog open, with the browser's prompt offered first when `prompt` is set. */
async function renderOpen(
  prompt?: 'accepted' | 'dismissed',
): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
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

const CANNOT_INSTALL = [
  'This browser cannot install apps. Virutas still works offline in it, in an ordinary tab.',
  'To install Virutas, open it in Chrome or Edge.',
];

describe('InstallDialog', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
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
    const { root } = await renderOpen('accepted');

    expect(dialog(root).open).toBe(true);
    expect(dialog(root).querySelector('h2')?.textContent.trim()).toBe('Install Virutas');
    expect(paragraphs(root)).toEqual([
      'Virutas opens in its own window, like any other app, and works offline in the shop.',
    ]);
  });

  it('offers one primary Install button, with the download icon, when the browser has a prompt', async () => {
    const { root } = await renderOpen('accepted');

    const button = installButton(root);
    expect(actions(root)).toEqual([button]);
    expect(button.getAttribute('variant')).toBe('primary');
    expect(button.querySelector('wt-icon')?.getAttribute('name')).toBe('download');
  });

  it('says this browser cannot install apps, still works offline and Chrome or Edge can, without a prompt', async () => {
    const { root } = await renderOpen();

    expect(paragraphs(root).slice(1)).toEqual(CANNOT_INSTALL);
    expect(dialog(root).querySelector('strong')?.textContent.trim()).toBe(
      'This browser cannot install apps.',
    );
    expect(actions(root)).toEqual([]);
  });

  it('says it as information, with no warning icon', async () => {
    const { root } = await renderOpen();

    // The only icon is the close button's.
    expect(
      [...dialog(root).querySelectorAll('wt-icon')].map((icon) => icon.getAttribute('name')),
    ).toEqual(['x']);
  });

  it('closes once the prompt is accepted, reporting it installed in a success toast', async () => {
    const { fixture, root } = await renderOpen('accepted');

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
    const { fixture, root } = await renderOpen('accepted');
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

  it('stays open once the prompt is dismissed, saying this browser cannot install apps', async () => {
    const { fixture, root } = await renderOpen('dismissed');

    installButton(root).click();
    await answered(fixture);

    expect(fixture.componentInstance.open()).toBe(true);
    expect(dialog(root).open).toBe(true);
    expect(fixture.componentInstance.installs()).toBe(0);
    expect(actions(root)).toEqual([]);
    expect(paragraphs(root).slice(1)).toEqual(CANNOT_INSTALL);
    expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
  });

  it('keeps the Install button, and focus on it, while the browser shows its prompt', async () => {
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
    expect(paragraphs(root)).toHaveLength(1);
  });

  it('moves focus from the Install button that went away to the text that replaced it', async () => {
    const { fixture, root } = await renderOpen('dismissed');
    installButton(root).focus();

    installButton(root).click();
    await answered(fixture);

    expect(document.activeElement?.textContent.replace(/\s+/g, ' ').trim()).toBe(
      CANNOT_INSTALL.join(' '),
    );
    expect(dialog(root).contains(document.activeElement)).toBe(true);
    // Named, so a screen reader announces what focus moved to.
    expect(document.activeElement?.getAttribute('role')).toBe('group');
    expect(
      document
        .getElementById(document.activeElement?.getAttribute('aria-labelledby') ?? 'missing')
        ?.textContent.trim(),
    ).toBe('This browser cannot install apps.');
  });

  it('offers the Install button again when the browser offers its prompt again', async () => {
    const { fixture, root } = await renderOpen('dismissed');
    installButton(root).click();
    await answered(fixture);

    offerPrompt('accepted');
    await fixture.whenStable();

    expect(installButton(root).textContent.trim()).toBe('Install');
  });

  it('reads in Spanish', async () => {
    const { fixture, root } = await renderOpen();
    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(dialog(root).querySelector('h2')?.textContent.trim()).toBe('Instalar Virutas');
    expect(paragraphs(root)).toEqual([
      'Virutas se abre en su propia ventana, como cualquier otra aplicación, y funciona sin conexión en el taller.',
      'Este navegador no puede instalar aplicaciones. Virutas sigue funcionando sin conexión en él, en una pestaña normal.',
      'Para instalar Virutas, ábrelo en Chrome o Edge.',
    ]);
  });

  it('reads "Instalar" on its Install button in Spanish', async () => {
    const { fixture, root } = await renderOpen('accepted');
    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(actions(root).map((button) => button.textContent.trim())).toEqual(['Instalar']);
  });

  it('has no axe violations with the Install button', async () => {
    const { root } = await renderOpen('accepted');

    await expectNoAxeViolations(root);
  });

  it('has no axe violations saying this browser cannot install apps', async () => {
    const { root } = await renderOpen();

    await expectNoAxeViolations(root);
  });
});
