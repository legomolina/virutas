import { Component, input } from '@angular/core';
import {
  LucideArrowRight,
  LucideChevronDown,
  LucideCircleCheck,
  LucideDownload,
  LucideEllipsisVertical,
  LucideInfo,
  LucideMenu,
  LucideMoveHorizontal,
  LucideMoveVertical,
  LucideOctagonX,
  LucidePrinter,
  LucideRotateCw,
  LucideShare,
  LucideSlidersHorizontal,
  LucideSquarePlus,
  LucideTriangleExclamationPoint,
  LucideX,
} from '@lucide/angular';

/** The icons the app uses (Lucide names, plus bundled brand marks). Add a name here and a case in `icon.html` to use another. */
export type IconName =
  | 'arrow-right'
  | 'chevron-down'
  | 'circle-check'
  | 'download'
  | 'ellipsis-vertical'
  | 'github'
  | 'info'
  | 'menu'
  | 'move-horizontal'
  | 'move-vertical'
  | 'octagon-x'
  | 'printer'
  | 'rotate-cw'
  | 'share'
  | 'sliders-horizontal'
  | 'square-plus'
  | 'triangle-exclamation-point'
  | 'x';

/**
 * A decorative icon, Lucide's or, for a brand Lucide does not ship, a bundled
 * SVG (`docs/adr/0004-lucide-icons.md`). It is always
 * hidden from assistive technology, so use it next to a visible text label,
 * never as the only content of a control. It is sized by `size` and takes the
 * text colour (`currentcolor`).
 */
@Component({
  selector: 'wt-icon',
  imports: [
    LucideArrowRight,
    LucideChevronDown,
    LucideCircleCheck,
    LucideDownload,
    LucideEllipsisVertical,
    LucideInfo,
    LucideMenu,
    LucideMoveHorizontal,
    LucideMoveVertical,
    LucideOctagonX,
    LucidePrinter,
    LucideRotateCw,
    LucideShare,
    LucideSlidersHorizontal,
    LucideSquarePlus,
    LucideTriangleExclamationPoint,
    LucideX,
  ],
  templateUrl: './icon.html',
  styleUrl: './icon.css',
  host: { '[attr.size]': 'size()', 'aria-hidden': 'true' },
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input<'sm' | 'md'>('md');
}
