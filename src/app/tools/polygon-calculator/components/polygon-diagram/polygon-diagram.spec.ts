import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoAxeViolations } from '../../../../../testing/expect-no-axe-violations';
import { PolygonDiagram } from './polygon-diagram';
import type { PolygonDiagramLabels, PolygonDiagramState } from './polygon-diagram';

const LABELS: PolygonDiagramLabels = {
  outerLength: 'Outer Length',
  innerLength: 'Inner Length',
  width: 'Width',
};

const HEXAGON: PolygonDiagramState = {
  arcAngleDegrees: 360,
  segments: 6,
  angle: '30°',
  sizes: { outerLength: '300 mm', innerLength: '≈ 242.3 mm', width: '50 mm', widthRatio: 1 / 6 },
};

@Component({
  selector: 'wt-host',
  imports: [PolygonDiagram],
  template: `<wt-polygon-diagram [state]="state()" [labels]="labels" />`,
})
class Host {
  readonly state = signal<PolygonDiagramState>(HEXAGON);
  readonly labels = LABELS;
}

async function render(): Promise<{ host: Host; root: HTMLElement; settle: () => Promise<void> }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return {
    host: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    settle: async (): Promise<void> => {
      await fixture.whenStable();
    },
  };
}

function texts(root: HTMLElement): string[] {
  return [...root.querySelectorAll('text')].map((text) => text.textContent.trim());
}

function points(polygon: Element): { x: number; y: number }[] {
  return polygon
    .getAttribute('points')!
    .trim()
    .split(/\s+/u)
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number);
      return { x, y };
    });
}

function segments(root: HTMLElement): Element[] {
  return [...root.querySelectorAll('polygon.segment')];
}

function outlined(root: HTMLElement): Element {
  return root.querySelector('polygon.outlined')!;
}

describe('PolygonDiagram', () => {
  it('is decorative: hidden from assistive technology', async () => {
    const { root } = await render();

    const svg = root.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
  });

  it('draws one Segment per Segment, each with four corners', async () => {
    const { host, root, settle } = await render();

    expect(segments(root)).toHaveLength(6);
    expect(segments(root).map((segment) => points(segment).length)).toEqual([4, 4, 4, 4, 4, 4]);

    host.state.set({ ...HEXAGON, segments: 12, angle: '15°' });
    await settle();

    expect(segments(root)).toHaveLength(12);
  });

  it('puts a Segment of a closed figure flat at the bottom and outlines it', async () => {
    const { root } = await render();

    const corners = points(outlined(root));
    const lowest = Math.max(
      ...segments(root).flatMap((segment) => points(segment).map((p) => p.y)),
    );
    // Its two outer corners are level, at the bottom of the figure.
    expect(corners[0].y).toBeCloseTo(corners[1].y, 1);
    expect(corners[0].y).toBeCloseTo(lowest, 1);
  });

  it('stands an arch on its free ends, opening downwards, with radial lines to the centre', async () => {
    const { host, root, settle } = await render();
    expect(root.querySelectorAll('.radial')).toHaveLength(0);

    host.state.set({ ...HEXAGON, arcAngleDegrees: 180, segments: 4, angle: '22.5°' });
    await settle();

    expect(segments(root)).toHaveLength(4);
    expect(root.querySelectorAll('.radial')).toHaveLength(2);
    // The outlined Segment is at the top: above every free end.
    const top = Math.min(...points(outlined(root)).map((p) => p.y));
    const ends = [...root.querySelectorAll('.radial')].map((line) =>
      Number(line.getAttribute('y1')),
    );
    expect(ends.every((y) => y > top)).toBe(true);
  });

  it('labels the outlined Segment with its lengths, its Width and the angle', async () => {
    const { root } = await render();

    expect(texts(root)).toEqual(
      expect.arrayContaining([
        'Outer Length',
        '300 mm',
        'Inner Length',
        '≈ 242.3 mm',
        'Width',
        '50 mm',
        '30°',
      ]),
    );
  });

  it('shows dashes in place of the lengths while they are not known', async () => {
    const { host, root, settle } = await render();
    host.state.set({ arcAngleDegrees: 360, segments: 6, angle: '30°' });
    await settle();

    expect(texts(root).filter((text) => text === '—')).toHaveLength(3);
    expect(segments(root)).toHaveLength(6);
    expect(texts(root)).toContain('30°');
  });

  it('draws a wider board as a thicker frame', async () => {
    const { host, root, settle } = await render();
    const thickness = (): number => {
      const [outerRight, outerLeft, innerLeft] = points(outlined(root));
      expect(outerRight.y).toBeCloseTo(outerLeft.y, 1);
      return outerLeft.y - innerLeft.y;
    };
    const narrow = thickness();

    host.state.set({ ...HEXAGON, sizes: { ...HEXAGON.sizes!, widthRatio: 1 / 3 } });
    await settle();

    expect(thickness()).toBeGreaterThan(narrow * 1.5);
  });

  it('has no accessibility violations', async () => {
    const { root } = await render();

    await expectNoAxeViolations(root);
  });
});
