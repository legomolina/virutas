import { Component, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import type { SheetDiagramCut, SheetDiagramPiece } from './sheet-diagram';
import { SheetDiagram } from './sheet-diagram';

/**
 * A 2 000 × 1 000 sheet with no Trim: side panel A (800 × 500) in the corner, shelf B turned
 * (400 × 300, lying 300 along and 400 across) beside it, an Offcut and a strip of Waste.
 */
const PIECES: readonly SheetDiagramPiece[] = [
  {
    kind: 'part',
    x: 0,
    y: 0,
    length: 800,
    width: 500,
    key: 'A',
    turned: false,
    name: 'side panel',
    label: '800 × 500 mm',
  },
  {
    kind: 'part',
    x: 800,
    y: 0,
    length: 300,
    width: 400,
    key: 'B',
    turned: true,
    label: '400 × 300 mm',
  },
  { kind: 'offcut', x: 1100, y: 0, length: 900, width: 1000, label: '900 × 1000 mm' },
  { kind: 'waste', x: 0, y: 500, length: 1100, width: 500 },
];

/**
 * The Cuts of that sheet, in order: first along the Length, 500 from the top, entering at the left
 * edge; then across the Width, 800 from the left, entering at the top.
 */
const CUTS: readonly SheetDiagramCut[] = [
  { number: 1, direction: 'along', line: 500, start: 0 },
  { number: 2, direction: 'across', line: 800, start: 0 },
];

@Component({
  selector: 'wt-host',
  imports: [SheetDiagram],
  template: `<wt-sheet-diagram
    [length]="2000"
    [width]="1000"
    [trim]="trim()"
    [pieces]="pieces"
    [cuts]="cuts"
    offcutTerm="Offcut"
    grainCaption="Grain runs along the Length"
  />`,
})
class Host {
  readonly trim = signal(0);
  readonly pieces = PIECES;
  readonly cuts = CUTS;
}

async function render(trim = 0): Promise<HTMLElement> {
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  fixture.componentInstance.trim.set(trim);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

function diagram(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('wt-sheet-diagram');
  if (!found) {
    throw new Error('No sheet diagram rendered.');
  }
  return found;
}

function textOf(element: Element): string {
  return element.textContent.replace(/\s+/gu, ' ').trim();
}

function pieces(root: HTMLElement): HTMLElement[] {
  return [...diagram(root).querySelectorAll<HTMLElement>('[data-kind]')];
}

/** Where a piece is drawn with the Length across: `[x, y, length, width]` in % of the sheet. */
function across(piece: HTMLElement): string[] {
  return ['--x', '--y', '--l', '--w'].map((name) => piece.style.getPropertyValue(name));
}

/** Where a piece is drawn with the Length down: `[x, y, across, down]` in % of the sheet. */
function down(piece: HTMLElement): string[] {
  return ['--down-x', '--down-y', '--down-l', '--down-w'].map((name) =>
    piece.style.getPropertyValue(name),
  );
}

function badges(root: HTMLElement): HTMLElement[] {
  return [...diagram(root).querySelectorAll<HTMLElement>('[data-cut]')];
}

describe('SheetDiagram', () => {
  it('numbers each Cut with a badge, in the order of the Cuts', async () => {
    const root = await render();

    expect(badges(root).map((badge) => textOf(badge))).toEqual(['1', '2']);
  });

  it('puts each badge on its Cut line, where the saw enters, with the Length across', async () => {
    const root = await render();

    expect(
      badges(root).map((badge) => [
        badge.getAttribute('data-cut'),
        badge.style.getPropertyValue('--x'),
        badge.style.getPropertyValue('--y'),
      ]),
    ).toEqual([
      ['along', '0%', '50%'],
      ['across', '40%', '0%'],
    ]);
  });

  it('turns the badges with the diagram when the Length runs down', async () => {
    const root = await render();

    expect(
      badges(root).map((badge) => [
        badge.style.getPropertyValue('--down-x'),
        badge.style.getPropertyValue('--down-y'),
      ]),
    ).toEqual([
      ['50%', '0%'],
      ['100%', '40%'],
    ]);
  });

  it('draws each piece with its kind, in order', async () => {
    const root = await render();

    expect(pieces(root).map((piece) => piece.getAttribute('data-kind'))).toEqual([
      'part',
      'part',
      'offcut',
      'waste',
    ]);
  });

  it('labels Parts with their key, name and measurements, and Offcuts with the term', async () => {
    const root = await render();

    // Each part of a piece's text is a line of its own.
    const labels = pieces(root).map((piece) =>
      [...(piece.querySelector('.text')?.children ?? [])]
        .map(textOf)
        .filter((text) => text !== '')
        .join(' | '),
    );

    expect(labels).toEqual([
      'A | side panel | 800 × 500 mm',
      'B | 400 × 300 mm',
      'Offcut | 900 × 1000 mm',
      '',
    ]);
  });

  it('marks only the turned Part with the rotate icon', async () => {
    const root = await render();

    expect(
      pieces(root).map((piece) => piece.querySelector('wt-icon[name="rotate-cw"]') !== null),
    ).toEqual([false, true, false, false]);
  });

  it('hatches the Waste across both ways', async () => {
    const root = await render();

    expect(pieces(root)[3].querySelector('wt-hatch')?.getAttribute('pattern')).toBe('cross');
  });

  it('places each piece to scale with the Length across the page', async () => {
    const root = await render();

    expect(pieces(root).map(across)).toEqual([
      ['0%', '0%', '40%', '50%'],
      ['40%', '0%', '15%', '40%'],
      ['55%', '0%', '45%', '100%'],
      ['0%', '50%', '55%', '50%'],
    ]);
  });

  it('turns the drawing a quarter turn clockwise with the Length down the page', async () => {
    const root = await render();

    // The start of the Length goes to the top, the start of the Width to the right.
    expect(pieces(root).map(down)).toEqual([
      ['50%', '0%', '50%', '40%'],
      ['60%', '40%', '40%', '15%'],
      ['0%', '55%', '100%', '45%'],
      ['0%', '0%', '50%', '55%'],
    ]);
  });

  it('keeps the proportions of the sheet in both orientations', async () => {
    const root = await render();
    const sheet = diagram(root).querySelector<HTMLElement>('.sheet')!;

    expect(sheet.style.getPropertyValue('--across-ratio')).toBe('2000 / 1000');
    expect(sheet.style.getPropertyValue('--down-ratio')).toBe('1000 / 2000');
  });

  it('draws no Trim when there is none', async () => {
    const root = await render();

    expect(diagram(root).querySelector('.sheet > wt-hatch')).toBeNull();
  });

  it('frames the usable area with a hatched Trim on every edge', async () => {
    const root = await render(100);
    const usable = diagram(root).querySelector<HTMLElement>('.usable')!;

    expect(diagram(root).querySelector('.sheet > wt-hatch')?.getAttribute('pattern')).toBe(
      'single',
    );
    expect(across(usable)).toEqual(['5%', '10%', '90%', '80%']);
  });

  it('says which way the grain runs', async () => {
    const root = await render();

    expect(textOf(diagram(root).querySelector('p')!)).toBe('Grain runs along the Length');
  });

  it('is hidden from assistive technology, since the text next to it says the same', async () => {
    const root = await render();

    expect(diagram(root).getAttribute('aria-hidden')).toBe('true');
  });

  it('has no axe violations', async () => {
    const root = await render(10);

    await expectNoAxeViolations(root);
  });
});
