import { readAngle } from '../../shared/angle/read-angle.calc';
import type { ReadAngleResult } from '../../shared/angle/read-angle.calc';
import { formatDecimal, roundToSteps } from '../../shared/measurement/show-length.calc';
import type { Language } from '../../shared/measurement/show-length.calc';

/** The Arc Angle of a closed figure. */
export const FULL_TURN_DEGREES = 360;

const HALF_TURN_DEGREES = 180;

export const QUARTER_TURN_DEGREES = 90;

/** Most saws stop here: above it, the Mitre Angle is shown with a warning and its complement. */
export const SAW_LIMIT_DEGREES = 45;

export const MAXIMUM_SEGMENTS = 100;

/** A closed figure needs at least this many Segments. */
export const MINIMUM_CLOSED_SEGMENTS = 3;

/** Absorbs floating-point noise when comparing lengths. */
const LENGTH_TOLERANCE_MILLIMETRES = 1e-9;

/** Reads an Arc Angle typed in decimal degrees: above 0° and at most 360°. */
export function readArcAngle(text: string): ReadAngleResult {
  return readAngle(text, {
    minimum: 0,
    maximum: FULL_TURN_DEGREES,
    minimumInclusive: false,
    maximumInclusive: true,
  });
}

export type ReadSegmentsResult =
  | { readonly ok: true; readonly count: number }
  | { readonly ok: false; readonly error: 'empty' | 'unreadable' | 'out-of-range' };

/** A number, whole or decimal, with `.` or `,` as separator. */
const NUMBER = /^\d+(?:[.,]\d+)?$/u;

/**
 * Reads the number of Segments: a whole number from 1 to 100. A number that is not whole is out
 * of range; anything that is not a number cannot be read.
 */
export function readSegments(text: string): ReadSegmentsResult {
  const normalised = text.trim();
  if (normalised === '') {
    return { ok: false, error: 'empty' };
  }
  if (!NUMBER.test(normalised)) {
    return { ok: false, error: 'unreadable' };
  }
  const count = Number(normalised.replace(',', '.'));
  if (!Number.isInteger(count) || count < 1 || count > MAXIMUM_SEGMENTS) {
    return { ok: false, error: 'out-of-range' };
  }
  return { ok: true, count };
}

export type FigureError = 'too-few-for-closed' | 'turn-too-large';

/** An Arc Angle and a number of Segments that make a figure. */
export interface Figure {
  readonly arcAngleDegrees: number;
  readonly segments: number;
}

export type ReadFigureResult =
  ({ readonly ok: true } & Figure) | { readonly ok: false; readonly error: FigureError };

/**
 * Checks that an Arc Angle and a number of Segments, each valid on its own, make a figure: a
 * closed figure needs at least 3 Segments, and each Segment must turn through less than 180°.
 */
export function readFigure(arcAngleDegrees: number, segments: number): ReadFigureResult {
  if (arcAngleDegrees === FULL_TURN_DEGREES && segments < MINIMUM_CLOSED_SEGMENTS) {
    return { ok: false, error: 'too-few-for-closed' };
  }
  if (arcAngleDegrees / segments >= HALF_TURN_DEGREES) {
    return { ok: false, error: 'turn-too-large' };
  }
  return { ok: true, arcAngleDegrees, segments };
}

/** What the figure is once made: the Polygon itself, or a Circle cut or turned out of it. */
export type FinishedShape = 'polygon' | 'circle';

/**
 * How the Segments are joined: `flat` lie in one plane, joined by Mitre Cuts; `upright` stand as
 * the walls of a box, joined by Bevel Cuts. The angle and the lengths are worked out the same.
 */
export type Assembly = 'flat' | 'upright';

/** Which of a Segment's lengths the woodworker gives. */
export type GivenLength = 'outer' | 'inner';

export interface FlatPolygonInput {
  readonly arcAngleDegrees: number;
  readonly segments: number;
  readonly givenLength: GivenLength;
  /** The Outer Length or the Inner Length, as `givenLength` says. */
  readonly lengthMillimetres: number;
  readonly widthMillimetres: number;
}

export type FlatPolygonResult =
  | {
      readonly ok: true;
      readonly mitreAngleDegrees: number;
      readonly outerLengthMillimetres: number;
      readonly innerLengthMillimetres: number;
      /** The diameter of the circle through the outer corners. */
      readonly cornerDiameterMillimetres: number;
      /** Only for a closed figure with an even number of Segments. */
      readonly acrossFlatsMillimetres?: number;
    }
  | {
      readonly ok: false;
      readonly error: 'width-too-large';
      /** The Width must be less than this, or there is no Inner Length. */
      readonly maximumWidthMillimetres: number;
    };

/** A Segment has two ends, and each takes half of its turn. */
const ENDS_PER_SEGMENT = 2;

/** A size across flats runs between two opposite flats. */
const FLATS_PER_ACROSS = 2;

/**
 * The Mitre Angle of every Cut: `Arc Angle ÷ (2 × Segments)`, read as on the saw's scale, where 0°
 * is a square Cut.
 */
export function mitreAngle(arcAngleDegrees: number, segments: number): number {
  return arcAngleDegrees / (ENDS_PER_SEGMENT * segments);
}

/** Degrees in radians, for `Math`'s trigonometry. */
export function radians(degrees: number): number {
  return (degrees * Math.PI) / HALF_TURN_DEGREES;
}

/**
 * A Flat Polygon of identical Segments, for an Arc Angle and number of Segments that `readFigure`
 * accepts. The Mitre Angle is `Arc Angle ÷ (2 × Segments)`, and the Outer Length is
 * `2 × Width × tan(Mitre Angle)` longer than the Inner Length. The outer corners lie on a circle
 * of diameter `Outer Length ÷ sin(Mitre Angle)`; a closed figure with an even number of Segments
 * measures `Outer Length ÷ tan(Mitre Angle)` across flats. A Width that would leave an Inner
 * Length of 0 or less is rejected with the limit.
 */
export function calculateFlatPolygon(input: FlatPolygonInput): FlatPolygonResult {
  const mitreAngleDegrees = mitreAngle(input.arcAngleDegrees, input.segments);
  const tan = Math.tan(radians(mitreAngleDegrees));
  // Each end of a Segment makes its outer side `Width × tan(Mitre Angle)` longer.
  const difference = ENDS_PER_SEGMENT * input.widthMillimetres * tan;

  const outer =
    input.givenLength === 'outer' ? input.lengthMillimetres : input.lengthMillimetres + difference;
  const inner = outer - difference;
  if (inner < LENGTH_TOLERANCE_MILLIMETRES) {
    return {
      ok: false,
      error: 'width-too-large',
      maximumWidthMillimetres: outer / (ENDS_PER_SEGMENT * tan),
    };
  }

  const closed = input.arcAngleDegrees === FULL_TURN_DEGREES;
  // Only an even number of Segments puts a flat opposite each flat.
  const even = Number.isInteger(input.segments / FLATS_PER_ACROSS);
  return {
    ok: true,
    mitreAngleDegrees,
    outerLengthMillimetres: outer,
    innerLengthMillimetres: input.givenLength === 'inner' ? input.lengthMillimetres : inner,
    cornerDiameterMillimetres: outer / Math.sin(radians(mitreAngleDegrees)),
    ...(closed && even ? { acrossFlatsMillimetres: outer / tan } : {}),
  };
}

export interface FlatCircleInput {
  readonly arcAngleDegrees: number;
  readonly segments: number;
  /** The outer diameter of the finished circle. */
  readonly outerDiameterMillimetres: number;
  /** The inner diameter of the finished circle; 0 for a solid disc. */
  readonly innerDiameterMillimetres: number;
}

export type FlatCircleResult =
  | {
      readonly ok: true;
      readonly mitreAngleDegrees: number;
      readonly outerLengthMillimetres: number;
      /** 0 for a solid disc: the Segments are wedges. */
      readonly innerLengthMillimetres: number;
      /** The narrowest board the Segments can be cut from. */
      readonly minimumWidthMillimetres: number;
    }
  | { readonly ok: false; readonly error: 'inner-not-smaller' };

/** A radius is half a diameter. */
const RADIUS_PER_DIAMETER = 0.5;

/**
 * A circle turned or cut out of a Flat figure of identical Segments, for an Arc Angle and number
 * of Segments that `readFigure` accepts. Each Segment's outer side touches the outer circle, so
 * the Outer Length is `outer diameter × tan(Mitre Angle)`; its inner corners lie on the inner
 * circle, so the Inner Length is `inner diameter × sin(Mitre Angle)` (0 for a solid disc). The
 * board must reach from the outer side to the inner corners: the minimum Width is
 * `outer radius − inner radius × cos(Mitre Angle)`. An inner diameter not smaller than the outer
 * one is rejected.
 */
export function calculateFlatCircle(input: FlatCircleInput): FlatCircleResult {
  if (input.innerDiameterMillimetres >= input.outerDiameterMillimetres) {
    return { ok: false, error: 'inner-not-smaller' };
  }
  const mitreAngleDegrees = mitreAngle(input.arcAngleDegrees, input.segments);
  const angle = radians(mitreAngleDegrees);
  return {
    ok: true,
    mitreAngleDegrees,
    outerLengthMillimetres: input.outerDiameterMillimetres * Math.tan(angle),
    innerLengthMillimetres: input.innerDiameterMillimetres * Math.sin(angle),
    minimumWidthMillimetres:
      (input.outerDiameterMillimetres - input.innerDiameterMillimetres * Math.cos(angle)) *
      RADIUS_PER_DIAMETER,
  };
}

/** A Segment's average length is the mean of its Outer and Inner Length. */
const LENGTHS_AVERAGED = 2;

export interface BoardLengthInput {
  readonly segments: number;
  readonly outerLengthMillimetres: number;
  readonly innerLengthMillimetres: number;
  /** The Width (Flat, the minimum Width for a Circle) or the Thickness (Upright). */
  readonly widthMillimetres: number;
  readonly mitreAngleDegrees: number;
  readonly kerfMillimetres: number;
}

/**
 * The board needed to cut all the Segments from one board, flipping every other Segment so
 * neighbours share a Cut: `Segments × (Outer Length + Inner Length) ÷ 2 + W × tan(angle) +
 * (Segments + 1) × Kerf ÷ cos(angle)`.
 */
export function boardLength(input: BoardLengthInput): number {
  const angle = radians(input.mitreAngleDegrees);
  return (
    (input.segments * (input.outerLengthMillimetres + input.innerLengthMillimetres)) /
      LENGTHS_AVERAGED +
    input.widthMillimetres * Math.tan(angle) +
    ((input.segments + 1) * input.kerfMillimetres) / Math.cos(angle)
  );
}

/** A Mitre Angle as shown. */
export interface ShownMitreAngle {
  /** To one decimal, without a trailing `.0`. */
  readonly text: string;
  /** To two decimals; only when one decimal rounds the angle. */
  readonly exact?: string;
  /** Only above 45°: the complement, to one decimal, to cut with the Segment on edge. */
  readonly complement?: string;
}

const SHOWN_DECIMALS = 1;
const EXACT_DECIMALS = 2;
const DECIMAL_BASE = 10;

function showDegrees(degrees: number, decimals: number, language: Language): string {
  const { steps } = roundToSteps(degrees, DECIMAL_BASE ** decimals);
  return `${formatDecimal(steps, decimals, language)}°`;
}

/**
 * Shows a Mitre Angle to one decimal, plus the exact value to two decimals when one decimal
 * rounds it, and the complement when it is above 45°.
 */
export function showMitreAngle(degrees: number, language: Language): ShownMitreAngle {
  const { approximate } = roundToSteps(degrees, DECIMAL_BASE ** SHOWN_DECIMALS);
  return {
    text: showDegrees(degrees, SHOWN_DECIMALS, language),
    ...(approximate ? { exact: showDegrees(degrees, EXACT_DECIMALS, language) } : {}),
    ...(degrees > SAW_LIMIT_DEGREES
      ? { complement: showDegrees(QUARTER_TURN_DEGREES - degrees, SHOWN_DECIMALS, language) }
      : {}),
  };
}
