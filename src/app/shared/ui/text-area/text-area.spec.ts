import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { TextArea } from './text-area';

@Component({
  selector: 'wt-host',
  imports: [TextArea],
  template: `
    <wt-text-area name="cells" label="Cells" [hint]="hint()" [error]="error()" [(value)]="cells" />
  `,
})
class Host {
  readonly textArea = viewChild.required(TextArea);
  readonly cells = signal('Name\tLength');
  readonly hint = signal<string | undefined>(undefined);
  readonly error = signal<string | undefined>(undefined);
}

async function render(setup: { hint?: string; error?: string } = {}): Promise<{
  fixture: ComponentFixture<Host>;
  root: HTMLElement;
  textarea: HTMLTextAreaElement;
}> {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.hint.set(setup.hint);
  fixture.componentInstance.error.set(setup.error);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const textarea = root.querySelector('textarea');
  if (!textarea) {
    throw new Error('No textarea rendered.');
  }
  return { fixture, root, textarea };
}

/** The texts the ids in `aria-describedby` point to, in order. */
function describedBy(root: HTMLElement, element: Element): string {
  return (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => root.querySelector(`#${id}`)?.textContent.trim())
    .join(' ');
}

describe('TextArea', () => {
  it('labels its textarea and shows the bound value', async () => {
    const { textarea } = await render();

    expect(textarea.id).toBe('cells');
    expect(Array.from(textarea.labels, (label) => label.textContent.trim())).toEqual(['Cells']);
    expect(textarea.value).toBe('Name\tLength');
  });

  it('sets the bound value when the user types or pastes', async () => {
    const { fixture, textarea } = await render();

    textarea.value = 'Shelf\t600\nLeg\t700';
    textarea.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(fixture.componentInstance.cells()).toBe('Shelf\t600\nLeg\t700');
  });

  it('shows the value that is set from outside', async () => {
    const { fixture, textarea } = await render();

    fixture.componentInstance.cells.set('Shelf,600');
    await fixture.whenStable();

    expect(textarea.value).toBe('Shelf,600');
  });

  it('is 8 rows tall, and turns off spelling, capitals and autocomplete', async () => {
    const { textarea } = await render();

    expect({
      rows: textarea.rows,
      spellcheck: textarea.getAttribute('spellcheck'),
      autocapitalize: textarea.getAttribute('autocapitalize'),
      autocomplete: textarea.getAttribute('autocomplete'),
    }).toEqual({ rows: 8, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' });
  });

  it('is described by its hint', async () => {
    const { root, textarea } = await render({ hint: 'Paste them with their header row.' });

    expect(describedBy(root, textarea)).toBe('Paste them with their header row.');
    expect(textarea.hasAttribute('aria-invalid')).toBe(false);
    expect(root.querySelector('wt-text-area')?.hasAttribute('invalid')).toBe(false);
  });

  it('shows no hint and has no description when it has neither hint nor error', async () => {
    const { root, textarea } = await render();

    expect(textarea.hasAttribute('aria-describedby')).toBe(false);
    expect(root.querySelector('p')).toBeNull();
  });

  it('shows its error in place of its hint, invalid and described by the error alone', async () => {
    const { root, textarea } = await render({
      hint: 'Paste them with their header row.',
      error: "Couldn't read a Cut List.",
    });

    expect(textarea.getAttribute('aria-invalid')).toBe('true');
    expect([...root.querySelectorAll('p')].map((p) => p.textContent.trim())).toEqual([
      "Couldn't read a Cut List.",
    ]);
    expect(root.querySelector('[role="alert"]')?.textContent.trim()).toBe(
      "Couldn't read a Cut List.",
    );
    expect(describedBy(root, textarea)).toBe("Couldn't read a Cut List.");
    expect(root.querySelector('wt-text-area')?.hasAttribute('invalid')).toBe(true);
  });

  it('falls back to its hint and is valid again when the error is cleared', async () => {
    const { fixture, root, textarea } = await render({
      hint: 'Paste them with their header row.',
      error: "Couldn't read a Cut List.",
    });

    fixture.componentInstance.error.set(undefined);
    await fixture.whenStable();

    expect(textarea.hasAttribute('aria-invalid')).toBe(false);
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(describedBy(root, textarea)).toBe('Paste them with their header row.');
    expect(root.querySelector('wt-text-area')?.hasAttribute('invalid')).toBe(false);
  });

  it('moves focus to its textarea on focus()', async () => {
    const { fixture, textarea } = await render();

    fixture.componentInstance.textArea().focus();

    expect(document.activeElement).toBe(textarea);
  });

  it('has no axe violations', async () => {
    const { root } = await render({ hint: 'Paste them with their header row.' });

    await expectNoAxeViolations(root);
  });

  it('has no axe violations with an error', async () => {
    const { root } = await render({ error: "Couldn't read a Cut List." });

    await expectNoAxeViolations(root);
  });
});
