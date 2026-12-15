import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { FULL_TURN_DEGREES, QUARTER_TURN_DEGREES, mitreAngle, radians } from '../../polygon.calc';
import type { Figure } from '../../polygon.calc';

/** The sizes the diagram labels, once every value is known. */
export interface PolygonDiagramSizes {
  /** The Outer Length, already formatted for display. */
  readonly outerLength: string;
  /** The Inner Length, already formatted for display. */
  readonly innerLength: string;
  /** The Width, already formatted for display. */
  readonly width: string;
  /**
   * The Width as a fraction of the radius through the outer corners: how thick to draw it. Unset
   * for a Circle, which is drawn from its diameters.
   */
  readonly widthRatio?: number;
}

/** For a Circle: the finished circle drawn over the Segments. */
export interface PolygonDiagramCircle {
  /**
   * The inner diameter as a fraction of the outer one: 0 for a solid disc, whose Segments meet at
   * the centre. Unset while the diameters are not known: a ring is drawn.
   */
  readonly innerRatio?: number;
  /** The outer diameter, already formatted for display; unset while not known. */
  readonly outerDiameter?: string;
  /** The inner diameter, already formatted for display; unset while not known. */
  readonly innerDiameter?: string;
}

/** What the diagram draws: the figure, and its sizes once they are known. */
export interface PolygonDiagramState extends Figure {
  /** The Mitre Angle, already formatted for display, with its degree sign. */
  readonly angle: string;
  /** Unset while the lengths are not known: the labels show dashes. */
  readonly sizes?: PolygonDiagramSizes;
  /** Set for a Circle: the finished circle is drawn over the Segments. */
  readonly circle?: PolygonDiagramCircle;
}

/** The words drawn on the diagram, already translated. */
export interface PolygonDiagramLabels {
  readonly outerLength: string;
  readonly innerLength: string;
  readonly width: string;
  readonly outerDiameter: string;
  readonly innerDiameter: string;
}

/** Shown in place of a value while it is not known. */
const NEUTRAL_TEXT = '—';

/** Straight down, in SVG coordinates (whose y points down). */
const QUARTER_TURN = radians(QUARTER_TURN_DEGREES);

/** A margin on each side of the figure. */
const MARGINS_PER_AXIS = 2;

/** Phone-size screens get a smaller drawing, so its text stays legible when scaled to fit. */
const COMPACT_QUERY = '(max-width: 40rem)';

interface Size {
  readonly width: number;
  readonly height: number;
  /** Room kept around the figure for the labels. */
  readonly margin: number;
}

const FULL: Size = { width: 640, height: 480, margin: 72 };
const COMPACT: Size = { width: 340, height: 300, margin: 56 };

/** Distances and proportions of the drawing that do not depend on its size. */
const LAYOUT = {
  /** The Width drawn while the lengths are not known, as a fraction of the radius. */
  neutralWidthRatio: 0.18,
  minimumWidthRatio: 0.06,
  /** The inside never closes completely, so the Inner Length always has room. */
  maximumInsideRatio: 0.85,
  labelOffset: 30,
  nameRise: 8,
  valueDrop: 12,
  squareLine: 44,
  arcRatio: 0.6,
  angleLabelOffset: 34,
  widthLabelOffset: 36,
  /** The outer circle is named beyond the figure's outer corners, up and to the left. */
  diameterLabelOffset: 40,
  diameterLabelDegrees: -135,
  /** The inner diameter drawn while the diameters are not known, as a fraction of the outer. */
  neutralInnerRatio: 0.6,
  roundingScale: 10,
  half: 0.5,
};

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Label {
  readonly x: number;
  readonly nameY: number;
  readonly valueY: number;
  readonly value: string;
}

function round(value: number): number {
  return Math.round(value * LAYOUT.roundingScale) / LAYOUT.roundingScale;
}

/** The point at `angle` (in radians) and `radius` from the centre. */
function polar(angle: number, radius: number): Point {
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

function add(a: Point, b: Point, scale = 1): Point {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale };
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) * LAYOUT.half, y: (a.y + b.y) * LAYOUT.half };
}

/** The unit vector from one point towards another. */
function unit(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

function pointsOf(corners: readonly Point[]): string {
  return corners.map((p) => `${round(p.x)},${round(p.y)}`).join(' ');
}

function label(at: Point, value: string): Label {
  return {
    x: round(at.x),
    nameY: round(at.y - LAYOUT.nameRise),
    valueY: round(at.y + LAYOUT.valueDrop),
    value,
  };
}

/**
 * The figure seen from above: its Segments, a closed figure with a Segment flat at the bottom, a
 * partial one standing on its free ends with dashed radial lines to the centre. One Segment is
 * outlined and carries the Outer Length, the Inner Length, the Width and the angle. Decorative:
 * the results repeat everything it shows, so it is hidden from assistive technology.
 */
@Component({
  selector: 'wt-polygon-diagram',
  templateUrl: './polygon-diagram.html',
  styleUrl: './polygon-diagram.css',
})
export class PolygonDiagram {
  private readonly compact = signal(false);

  readonly state = input.required<PolygonDiagramState>();
  readonly labels = input.required<PolygonDiagramLabels>();

  constructor() {
    const view = inject(DOCUMENT).defaultView;
    // Some environments (jsdom) have no `matchMedia`: the full-size drawing is used there.
    const query =
      typeof view?.matchMedia === 'function' ? view.matchMedia(COMPACT_QUERY) : undefined;
    if (query !== undefined) {
      this.compact.set(query.matches);
      const onChange = (event: MediaQueryListEvent): void => {
        this.compact.set(event.matches);
      };
      query.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => {
        query.removeEventListener('change', onChange);
      });
    }
  }

  protected readonly geometry = computed(() => {
    const size = this.compact() ? COMPACT : FULL;
    const { arcAngleDegrees, segments, angle, sizes, circle } = this.state();
    const closed = arcAngleDegrees === FULL_TURN_DEGREES;
    const arc = radians(arcAngleDegrees);
    // Each end of a Segment turns by the Mitre Angle, so each Segment spans twice it.
    const mitreRadians = radians(mitreAngle(arcAngleDegrees, segments));
    const span = arc / segments;
    const cos = Math.cos(mitreRadians);

    // In a unit circle through the outer corners. SVG's y points down, so π/2 is straight down.
    // A Circle's outer sides touch the outer circle, of radius `cos`, and its inner corners lie on
    // the inner circle; a Polygon's inner corners follow from its Width.
    const widthRatio = Math.min(
      Math.max(sizes?.widthRatio ?? LAYOUT.neutralWidthRatio, LAYOUT.minimumWidthRatio),
      cos * LAYOUT.maximumInsideRatio,
    );
    const innerRadius =
      circle === undefined
        ? (cos - widthRatio) / cos
        : Math.min(
            (circle.innerRatio ?? LAYOUT.neutralInnerRatio) * cos,
            (cos - LAYOUT.minimumWidthRatio) / cos,
          );
    const start = closed ? QUARTER_TURN - mitreRadians : -QUARTER_TURN - arc * LAYOUT.half;
    const outlinedIndex = closed ? 0 : Math.floor(segments * LAYOUT.half);

    const unitSegments = Array.from({ length: segments }, (_, index) => {
      const from = start + span * index;
      const to = from + span;
      return [polar(from, 1), polar(to, 1), polar(to, innerRadius), polar(from, innerRadius)];
    });

    // Fit the figure (and, for an arch, its centre) into the drawing, leaving room for labels.
    const extent = [...unitSegments.flat(), ...(closed ? [] : [{ x: 0, y: 0 }])];
    const xs = extent.map((p) => p.x);
    const ys = extent.map((p) => p.y);
    const [minX, maxX, minY, maxY] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    const scale = Math.min(
      (size.width - size.margin * MARGINS_PER_AXIS) / (maxX - minX),
      (size.height - size.margin * MARGINS_PER_AXIS) / (maxY - minY),
    );
    const centre = {
      x: size.width * LAYOUT.half - (minX + maxX) * LAYOUT.half * scale,
      y: size.height * LAYOUT.half - (minY + maxY) * LAYOUT.half * scale,
    };
    const place = (p: Point): Point => add(centre, p, scale);
    const drawn = unitSegments.map((corners) => corners.map(place));

    // The outlined Segment: its outward normal, and the midpoints of its sides and ends.
    const [outerNear, outerFar, innerFar, innerNear] = drawn[outlinedIndex];
    const middle = start + span * outlinedIndex + mitreRadians;
    const normal = polar(middle, 1);
    const outerMiddle = midpoint(outerNear, outerFar);
    const innerMiddle = midpoint(innerNear, innerFar);
    const segmentMiddle = midpoint(outerMiddle, innerMiddle);
    const farEnd = midpoint(outerFar, innerFar);

    // The angle at the near end: from the square line (across the Segment) to the end Cut.
    const across = { x: -normal.x, y: -normal.y };
    const endCut = unit(outerNear, innerNear);
    const radius = LAYOUT.squareLine * LAYOUT.arcRatio;
    const arcFrom = add(outerNear, across, radius);
    const arcTo = add(outerNear, endCut, radius);
    const sweep = across.x * endCut.y - across.y * endCut.x > 0 ? 1 : 0;
    const arcMiddle = add(outerNear, unit({ x: 0, y: 0 }, add(across, endCut)), radius);
    const away = unit(segmentMiddle, outerNear);
    const angleAt = add(
      add(outerNear, normal, LAYOUT.angleLabelOffset),
      away,
      LAYOUT.angleLabelOffset,
    );

    // A Circle: the finished outer circle, and the inner one unless it is a solid disc.
    const finished =
      circle === undefined
        ? []
        : [
            {
              radius: cos * scale,
              label: label(
                add(
                  centre,
                  polar(radians(LAYOUT.diameterLabelDegrees), scale + LAYOUT.diameterLabelOffset),
                ),
                circle.outerDiameter ?? NEUTRAL_TEXT,
              ),
              outer: true,
            },
            ...(circle.innerRatio === 0
              ? []
              : [
                  {
                    radius: innerRadius * scale,
                    // Off the centre, away from the outlined Segment and its Inner Length.
                    label: label(
                      add(centre, normal, -LAYOUT.labelOffset),
                      circle.innerDiameter ?? NEUTRAL_TEXT,
                    ),
                    outer: false,
                  },
                ]),
          ];

    return {
      width: size.width,
      height: size.height,
      centre: { x: round(centre.x), y: round(centre.y) },
      circles: finished.map((each) => ({ ...each, radius: round(each.radius) })),
      segments: drawn.map((corners, index) => ({
        points: pointsOf(corners),
        outlined: index === outlinedIndex,
      })),
      radials: closed
        ? []
        : [drawn[0][0], drawn[drawn.length - 1][1]].map((end) => ({
            x1: round(end.x),
            y1: round(end.y),
            x2: round(centre.x),
            y2: round(centre.y),
          })),
      squareLine: `M${round(outerNear.x)},${round(outerNear.y)} L${round(outerNear.x + across.x * LAYOUT.squareLine)},${round(outerNear.y + across.y * LAYOUT.squareLine)}`,
      angleArc: `M${round(arcFrom.x)},${round(arcFrom.y)} A${radius},${radius} 0 0 ${sweep} ${round(arcTo.x)},${round(arcTo.y)}`,
      leader: `M${round(arcMiddle.x)},${round(arcMiddle.y)} L${round(angleAt.x)},${round(angleAt.y)}`,
      angle: {
        x: round(angleAt.x),
        y: round(angleAt.y + LAYOUT.valueDrop * LAYOUT.half),
        value: angle,
      },
      outer: label(
        add(outerMiddle, normal, LAYOUT.labelOffset),
        sizes?.outerLength ?? NEUTRAL_TEXT,
      ),
      inner: label(
        add(innerMiddle, normal, -LAYOUT.labelOffset),
        sizes?.innerLength ?? NEUTRAL_TEXT,
      ),
      widthLabel: label(
        add(farEnd, unit(segmentMiddle, farEnd), LAYOUT.widthLabelOffset),
        sizes?.width ?? NEUTRAL_TEXT,
      ),
    };
  });
}
