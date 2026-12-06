import { Component, computed, input } from '@angular/core';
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
  'x': X,
} satisfies Record<string, IconNode>;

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
  readonly name = input.required<IconName>();
  readonly size = input<'sm' | 'md'>('md');

  /** The Lucide drawing for `name`, or `undefined` for a bundled brand mark. */
  protected readonly lucideIcon = computed(() => {
    const name = this.name();
    return name === 'github' ? undefined : LUCIDE_ICONS[name];
  });
}
