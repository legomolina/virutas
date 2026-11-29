import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { translocoTesting } from '../../../../testing/transloco-testing';
import { Toast } from './toast';
import type { ToastAction, ToastActions, ToastText, ToastVariant } from './toast';
import es from '../../../../../public/i18n/es.json';

const RESET: ToastAction = { label: { key: 'settings.reset.button' } };
const CANCEL: ToastAction = { label: { key: 'confirm.cancel' } };

@Component({
  selector: 'wt-host',
  imports: [Toast],
  template: `
    <button type="button">Elsewhere</button>
    <wt-toast
      [title]="title()"
      [description]="description()"
      [actions]="actions()"
      [variant]="variant()"
      (action)="chosen.push($event)"
      (dismiss)="dismissals = dismissals + 1"
    />
  `,
})
class Host {
  readonly title = signal<ToastText>({ key: 'settings.reset.confirmHeading' });
  readonly description = signal<ToastText | undefined>({ key: 'settings.reset.confirmMessage' });
  readonly actions = signal<ToastActions>([]);
  readonly variant = signal<ToastVariant | undefined>(undefined);
  readonly chosen: ToastAction[] = [];
  dismissals = 0;
}

@Component({ selector: 'wt-settings-page', template: '' })
class SettingsPage {}

async function render(): Promise<{ fixture: ComponentFixture<Host>; root: HTMLElement }> {
  TestBed.configureTestingModule({
    imports: [translocoTesting()],
    providers: [provideRouter([{ path: 'settings', component: SettingsPage }])],
  });
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

function toast(root: HTMLElement): HTMLElement {
  const match = root.querySelector<HTMLElement>('wt-toast');
  if (!match) {
    throw new Error('No toast rendered.');
  }
  return match;
}

/** The toast's buttons and links, by accessible name (its aria-label or its text). */
function control(root: HTMLElement, name: string): HTMLElement {
  const match = [...toast(root).querySelectorAll<HTMLElement>('button, a')].find(
    (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent.trim()) === name,
  );
  if (!match) {
    throw new Error(`No control named "${name}".`);
  }
  return match;
}

function texts(root: HTMLElement): string[] {
  return [...toast(root).querySelectorAll('p')].map((p) => p.textContent.trim());
}

function actionNames(root: HTMLElement): string[] {
  return [...toast(root).querySelectorAll('[toast-action]')].map((action) =>
    action.textContent.trim(),
  );
}

describe('Toast', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('shows its title and description, translated', async () => {
    const { root } = await render();

    expect(texts(root)).toEqual([
      'Reset all settings?',
      'Every Setting goes back to its default and nothing stays saved. This cannot be undone.',
    ]);
  });

  it('passes the params of its translation keys', async () => {
    const { fixture, root } = await render();

    fixture.componentInstance.title.set({
      key: 'shell.opensInNewTab',
      params: { name: 'GitHub' },
    });
    await fixture.whenStable();

    expect(texts(root)[0]).toBe('GitHub (opens in a new tab)');
  });

  it('shows only its title when it has no description', async () => {
    const { fixture, root } = await render();

    fixture.componentInstance.description.set(undefined);
    await fixture.whenStable();

    expect(texts(root)).toEqual(['Reset all settings?']);
  });

  it('follows a change of language while it is open', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.actions.set([RESET]);
    await fixture.whenStable();

    TestBed.inject(TranslocoService).setActiveLang('es');
    await fixture.whenStable();

    expect(texts(root)).toEqual([
      '¿Restablecer todos los ajustes?',
      es.settings.reset.confirmMessage,
    ]);
    expect(actionNames(root)).toEqual(['Restablecer todos los ajustes']);
    expect(control(root, 'Cerrar').tagName).toBe('BUTTON');
  });

  it('is an info toast by default, reflected on its host', async () => {
    const { root } = await render();

    expect(toast(root).getAttribute('variant')).toBe('info');
  });

  it('reflects its variant on its host', async () => {
    const { fixture, root } = await render();
    const reflected: (string | null)[] = [];

    for (const variant of ['success', 'warning', 'error', 'info'] as const) {
      fixture.componentInstance.variant.set(variant);
      await fixture.whenStable();
      reflected.push(toast(root).getAttribute('variant'));
    }

    expect(reflected).toEqual(['success', 'warning', 'error', 'info']);
  });

  // The design system's icon for each variant, by its Lucide name.
  it.each([
    ['info', 'info'],
    ['success', 'circle-check'],
    ['warning', 'triangle-exclamation-point'],
    ['error', 'octagon-x'],
  ] as const)('draws the decorative %s icon, Lucide %s', async (variant, lucideName) => {
    const { fixture, root } = await render();

    fixture.componentInstance.variant.set(variant);
    await fixture.whenStable();

    const icon = toast(root).querySelector('wt-icon[toast-icon]');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.querySelector('svg')?.classList.contains(`lucide-${lucideName}`)).toBe(true);
  });

  it('has no hidden prefix in front of its title, which carries the meaning on its own', async () => {
    const { fixture, root } = await render();

    fixture.componentInstance.variant.set('error');
    await fixture.whenStable();

    expect(toast(root).textContent.trim().startsWith('Reset all settings?')).toBe(true);
  });

  it('always has a close button, described by its title', async () => {
    const { root } = await render();

    const close = control(root, 'Close');
    const describedBy = close.getAttribute('aria-describedby') ?? '';
    expect(close.getAttribute('type')).toBe('button');
    expect(document.getElementById(describedBy)?.textContent.trim()).toBe('Reset all settings?');
  });

  it('gives each toast its own title id', async () => {
    const { root } = await render();
    const other = TestBed.createComponent(Host);
    document.body.append(other.nativeElement as HTMLElement);
    await other.whenStable();

    const ids = [root, other.nativeElement as HTMLElement].map((container) =>
      control(container, 'Close').getAttribute('aria-describedby'),
    );
    expect(new Set(ids).size).toBe(2);
  });

  it('emits dismiss from its close button', async () => {
    const { fixture, root } = await render();

    control(root, 'Close').click();
    await fixture.whenStable();

    expect(fixture.componentInstance.dismissals).toBe(1);
    expect(fixture.componentInstance.chosen).toEqual([]);
  });

  it('has no actions unless it is given some', async () => {
    const { root } = await render();

    expect(actionNames(root)).toEqual([]);
    expect(toast(root).querySelectorAll('button')).toHaveLength(1);
  });

  it('shows its actions in order, as buttons', async () => {
    const { fixture, root } = await render();

    fixture.componentInstance.actions.set([CANCEL, RESET]);
    await fixture.whenStable();

    expect(actionNames(root)).toEqual(['Cancel', 'Reset all settings']);
    expect(control(root, 'Cancel').getAttribute('type')).toBe('button');
    expect(control(root, 'Reset all settings').getAttribute('type')).toBe('button');
  });

  it('emits the action that is chosen, without dismissing on its own', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.actions.set([CANCEL, RESET]);
    await fixture.whenStable();

    control(root, 'Reset all settings').click();
    await fixture.whenStable();

    expect(fixture.componentInstance.chosen).toEqual([RESET]);
    expect(fixture.componentInstance.dismissals).toBe(0);
  });

  it('shows an action that navigates as a link, routed inside the app', async () => {
    const { fixture, root } = await render();
    const settings: ToastAction = { label: { key: 'settings.title' }, href: '/settings' };
    fixture.componentInstance.actions.set([settings]);
    await fixture.whenStable();

    const link = control(root, 'Settings');
    link.click();
    await fixture.whenStable();

    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/settings');
    expect(TestBed.inject(Router).url).toBe('/settings');
    expect(fixture.componentInstance.chosen).toEqual([settings]);
  });

  it('does nothing on Escape', async () => {
    const { fixture, root } = await render();
    const close = control(root, 'Close');
    close.focus();

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    close.dispatchEvent(escape);
    await fixture.whenStable();

    expect(escape.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.dismissals).toBe(0);
    expect(document.activeElement).toBe(close);
  });

  it('never takes focus when it appears', async () => {
    TestBed.configureTestingModule({ imports: [translocoTesting()] });
    const fixture = TestBed.createComponent(Host);
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    const elsewhere = root.querySelector('button');
    elsewhere?.focus();

    await fixture.whenStable();

    expect(toast(root).isConnected).toBe(true);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('has no axe violations in any variant, with two actions', async () => {
    const { fixture, root } = await render();
    fixture.componentInstance.actions.set([CANCEL, RESET]);

    for (const variant of ['info', 'success', 'warning', 'error'] as const) {
      fixture.componentInstance.variant.set(variant);
      await fixture.whenStable();
      await expectNoAxeViolations(root);
    }
  });
});
