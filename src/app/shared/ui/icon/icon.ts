import type { ElementRef } from '@angular/core';
import {
  afterRenderEffect,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  viewChild,
} from '@angular/core';
import type { IconNode } from 'lucide';
import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  Download,
  EllipsisVertical,
  Info,
  Menu,
  MoveHorizontal,
  MoveVertical,
  OctagonX,
  Printer,
  RotateCw,
  Share,
  SlidersHorizontal,
  SquarePlus,
  TriangleExclamationPoint,
  Upload,
  X,
} from 'lucide';

/**
 * The Lucide icons the app uses, by their Lucide name. Each value is only the icon's drawing
 * (its SVG elements), so the bundle keeps just these, and a spec loads them without compiling
 * a component per Lucide icon. Add an entry here to use another icon.
 */
const LUCIDE_ICONS = {
  'arrow-right': ArrowRight,
  'chevron-down': ChevronDown,
  'circle-check': CircleCheck,
  'download': Download,
  'ellipsis-vertical': EllipsisVertical,
  'info': Info,
  'menu': Menu,
  'move-horizontal': MoveHorizontal,
  'move-vertical': MoveVertical,
  'octagon-x': OctagonX,
  'printer': Printer,
  'rotate-cw': RotateCw,
  'share': Share,
  'sliders-horizontal': SlidersHorizontal,
  'square-plus': SquarePlus,
  'triangle-exclamation-point': TriangleExclamationPoint,
  'upload': Upload,
  'x': X,
} satisfies Record<string, IconNode>;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** The icons the app uses: Lucide's, plus bundled brand marks (drawn in `icon.html`). */
export type IconName = keyof typeof LUCIDE_ICONS | 'github';

/**
 * A decorative icon, Lucide's or, for a brand Lucide does not ship, a bundled
 * SVG (`docs/adr/0004-lucide-icons.md`). It is always
 * hidden from assistive technology, so use it next to a visible text label,
 * never as the only content of a control. It is sized by `size` and takes the
 * text colour (`currentcolor`).
 */
@Component({
  selector: 'wt-icon',
  templateUrl: './icon.html',
  styleUrl: './icon.css',
  host: { '[attr.size]': 'size()', 'aria-hidden': 'true' },
})
export class Icon {
  private readonly document = inject(DOCUMENT);

  private readonly lucideSvg = viewChild<ElementRef<SVGSVGElement>>('lucideSvg');

  readonly name = input.required<IconName>();
  readonly size = input<'sm' | 'md'>('md');

  /** The Lucide drawing for `name`, or `undefined` for a bundled brand mark. */
  protected readonly lucideDrawing = computed(() => {
    const name = this.name();
    return name === 'github' ? undefined : LUCIDE_ICONS[name];
  });

  constructor() {
    // Draw every element with all of its attributes, as Lucide does, so any Lucide icon draws
    // correctly whatever SVG elements and attributes it uses.
    afterRenderEffect({
      write: () => {
        const svg = this.lucideSvg()?.nativeElement;
        const drawing = this.lucideDrawing();
        if (svg === undefined || drawing === undefined) {
          return;
        }
        svg.replaceChildren(
          ...drawing.map(([tag, attributes]) => {
            const element = this.document.createElementNS(SVG_NAMESPACE, tag);
            for (const [attribute, value] of Object.entries(attributes)) {
              element.setAttribute(attribute, String(value));
            }
            return element;
          }),
        );
      },
    });
  }
}
