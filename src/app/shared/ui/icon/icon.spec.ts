import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { expectNoAxeViolations } from '../../../../testing/expect-no-axe-violations';
import { Icon } from './icon';
import type { IconName } from './icon';

@Component({
  selector: 'wt-host',
  imports: [Icon],
  template: `<button type="button"><wt-icon [name]="name()" [size]="size()" /> Menu</button>`,
})
class Host {
  readonly name = signal<IconName>('menu');
  readonly size = signal<'sm' | 'md'>('md');
}

function render(): { fixture: ComponentFixture<Host>; root: HTMLElement } {
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root };
}

describe('Icon', () => {
  it('draws exactly one SVG per name, each one different from the others', async () => {
    const { fixture, root } = render();
    const names: IconName[] = [
      'arrow-right',
      'chevron-down',
      'circle-check',
      'download',
      'ellipsis-vertical',
      'github',
      'info',
      'menu',
      'move-horizontal',
      'move-vertical',
      'octagon-x',
      'printer',
      'rotate-cw',
      'share',
      'sliders-horizontal',
      'square-plus',
      'triangle-exclamation-point',
      'upload',
      'x',
    ];
    const drawings: (string | undefined)[] = [];

    for (const name of names) {
      fixture.componentInstance.name.set(name);
      await fixture.whenStable();
      expect(root.querySelectorAll('svg')).toHaveLength(1);
      drawings.push(root.querySelector('svg')?.innerHTML);
    }

    expect(new Set(drawings).size).toBe(names.length);
    expect(drawings.every((drawing) => drawing !== undefined && drawing !== '')).toBe(true);
  });

  it("strokes a Lucide icon with the text colour on Lucide's 24-unit grid, with no outside image", async () => {
    const { fixture, root } = render();
    fixture.componentInstance.name.set('x');
    await fixture.whenStable();

    const svg = root.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.getAttribute('fill')).toBe('none');
    expect(svg?.getAttribute('stroke')).toBe('currentColor');
    expect(svg?.getAttribute('stroke-width')).toBe('2');
    expect(svg?.getAttribute('stroke-linecap')).toBe('round');
    expect(svg?.getAttribute('stroke-linejoin')).toBe('round');
    expect(svg?.classList.contains('lucide-x')).toBe(true);
    expect(
      Array.from(svg?.querySelectorAll('path') ?? [], (path) => path.getAttribute('d')),
    ).toEqual(['M18 6 6 18', 'm6 6 12 12']);
    expect(svg?.querySelector('image, use')).toBeNull();
  });

  // Each name draws its own Lucide icon, with the drawing published on lucide.dev.
  it('draws menu as Lucide menu', async () => {
    const { fixture, root } = render();
    fixture.componentInstance.name.set('menu');
    await fixture.whenStable();

    const svg = root.querySelector('svg');
    expect(svg?.classList.contains('lucide-menu')).toBe(true);
    expect(
      Array.from(svg?.querySelectorAll('path') ?? [], (path) => path.getAttribute('d')),
    ).toEqual(['M4 5h16', 'M4 12h16', 'M4 19h16']);
  });

  it("draws a Lucide icon's circles where Lucide places them", async () => {
    const { fixture, root } = render();
    fixture.componentInstance.name.set('ellipsis-vertical');
    await fixture.whenStable();

    const circles = Array.from(root.querySelectorAll('svg circle'), (circle) => ({
      cx: circle.getAttribute('cx'),
      cy: circle.getAttribute('cy'),
      r: circle.getAttribute('r'),
    }));
    expect(circles).toEqual([
      { cx: '12', cy: '12', r: '1' },
      { cx: '12', cy: '5', r: '1' },
      { cx: '12', cy: '19', r: '1' },
    ]);
  });

  it("draws a Lucide icon's rectangles where Lucide places them", async () => {
    const { fixture, root } = render();
    fixture.componentInstance.name.set('printer');
    await fixture.whenStable();

    const rects = Array.from(root.querySelectorAll('svg rect'), (rect) => ({
      x: rect.getAttribute('x'),
      y: rect.getAttribute('y'),
      width: rect.getAttribute('width'),
      height: rect.getAttribute('height'),
      rx: rect.getAttribute('rx'),
    }));
    expect(rects).toEqual([{ x: '6', y: '14', width: '12', height: '8', rx: '1' }]);
    expect(root.querySelectorAll('svg path')).toHaveLength(2);
  });

  it('draws the bundled github mark filled with the text colour, with no outside image', async () => {
    const { fixture, root } = render();
    fixture.componentInstance.name.set('github');
    await fixture.whenStable();

    const svg = root.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg?.getAttribute('fill')).toBe('currentColor');
    expect(svg?.querySelectorAll('path')).toHaveLength(1);
    expect(svg?.querySelector('image, use')).toBeNull();
  });

  it('is hidden from assistive technology next to its text label', async () => {
    const { fixture, root } = render();
    await fixture.whenStable();

    expect(root.querySelector('wt-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('button')?.textContent.trim()).toBe('Menu');
  });

  it('reflects its size on the host for styling', async () => {
    const { fixture, root } = render();
    fixture.componentInstance.size.set('sm');
    await fixture.whenStable();

    expect(root.querySelector('wt-icon')?.getAttribute('size')).toBe('sm');
  });

  it('is medium by default', async () => {
    const { fixture, root } = render();
    await fixture.whenStable();

    expect(root.querySelector('wt-icon')?.getAttribute('size')).toBe('md');
  });

  it('has no axe violations', async () => {
    const { fixture, root } = render();
    await fixture.whenStable();

    await expectNoAxeViolations(root);
  });
});
