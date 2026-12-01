import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { SheetDiagramLegend } from './sheet-diagram-legend';

@Component({
  selector: 'wt-host',
  imports: [SheetDiagramLegend],
  template: `<wt-sheet-diagram-legend
    [labels]="{
      part: 'Part, lettered as in the Cut List',
      turned: 'Part turned a quarter turn',
      trim: 'Trim',
      offcut: 'Offcut, keep it',
      waste: 'Waste',
    }"
  />`,
})
class Host {}

async function render(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).querySelector('wt-sheet-diagram-legend')!;
}

function textOf(element: Element): string {
  return element.textContent.replace(/\s+/gu, ' ').trim();
}

describe('SheetDiagramLegend', () => {
  it('lists a swatch of each kind of piece with its label, in order', async () => {
    const legend = await render();

    expect(
      [...legend.querySelectorAll('li')].map((item) => [
        item.querySelector('[data-kind]')?.getAttribute('data-kind'),
        textOf(item),
      ]),
    ).toEqual([
      ['part', 'A Part, lettered as in the Cut List'],
      ['part', 'A Part turned a quarter turn'],
      ['trim', 'Trim'],
      ['offcut', 'Offcut, keep it'],
      ['waste', 'Waste'],
    ]);
  });

  it('marks the turned Part swatch with the rotate icon, as on the diagram', async () => {
    const legend = await render();
    const items = [...legend.querySelectorAll('li')];

    expect(items.map((item) => item.querySelector('wt-icon')?.getAttribute('name'))).toEqual([
      undefined,
      'rotate-cw',
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('hatches the Trim one way and the Waste both ways', async () => {
    const legend = await render();

    expect(
      [...legend.querySelectorAll('wt-hatch')].map((hatch) => hatch.getAttribute('pattern')),
    ).toEqual(['single', 'cross']);
  });

  it('is hidden from assistive technology', async () => {
    const legend = await render();

    expect(legend.getAttribute('aria-hidden')).toBe('true');
  });

  it('has no axe violations', async () => {
    const legend = await render();

    await expectNoAxeViolations(legend.parentElement!);
  });
});
