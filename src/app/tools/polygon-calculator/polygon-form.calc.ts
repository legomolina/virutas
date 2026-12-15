import { readPositiveLength } from '../../shared/measurement/read-positive-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import { calculateFlatPolygon, readArcAngle, readFigure, readSegments } from './polygon.calc';
import type { Figure, FigureError, GivenLength } from './polygon.calc';

/** What the woodworker typed, exactly as typed, and which length was given. */
export interface PolygonFormTexts {
  readonly arcAngle: string;
  readonly segments: string;
  readonly givenLength: GivenLength;
  readonly length: string;
  readonly width: string;
}

export interface PolygonFormErrors {
  readonly arcAngle?: 'unreadable' | 'out-of-range';
  readonly segments?: 'unreadable' | 'out-of-range' | FigureError;
  readonly length?: 'unreadable' | 'not-positive';
  readonly width?: 'unreadable' | 'not-positive' | 'too-large';
}

export interface PolygonFormResult {
  readonly errors: PolygonFormErrors;
  /** Set whenever the Arc Angle and the Segments make a figure, whatever the lengths hold. */
  readonly figure?: Figure;
  /** Set only when every value is present and usable. */
  readonly result?: {
    readonly givenLength: GivenLength;
    readonly mitreAngleDegrees: number;
    readonly widthMillimetres: number;
    readonly outerLengthMillimetres: number;
    readonly innerLengthMillimetres: number;
    readonly cornerDiameterMillimetres: number;
    /** Only for a closed figure with an even number of Segments. */
    readonly acrossFlatsMillimetres?: number;
  };
  /** Set with the Width's `too-large` error: the Width must be less than this. */
  readonly maximumWidthMillimetres?: number;
}

/**
 * Reads the typed values of a Flat Polygon and works it out. While any value is empty there is no
 * result; a value that cannot be used is reported on its own field, whatever the others hold. A
 * figure the Segments cannot make is reported on the Segments, and a Width that leaves no Inner
 * Length on the Width, with the limit.
 */
export function readPolygonForm(
  texts: PolygonFormTexts,
  unitSystem: UnitSystem,
): PolygonFormResult {
  const arcAngle = readArcAngle(texts.arcAngle);
  const segments = readSegments(texts.segments);
  const length = readPositiveLength(texts.length, unitSystem);
  const width = readPositiveLength(texts.width, unitSystem);

  const shape =
    arcAngle.ok && segments.ok ? readFigure(arcAngle.degrees, segments.count) : undefined;

  const errors: PolygonFormErrors = {
    ...(!arcAngle.ok && arcAngle.error !== 'empty' ? { arcAngle: arcAngle.error } : {}),
    ...(!segments.ok && segments.error !== 'empty' ? { segments: segments.error } : {}),
    ...(shape?.ok === false ? { segments: shape.error } : {}),
    ...(length.state === 'error' ? { length: length.error } : {}),
    ...(width.state === 'error' ? { width: width.error } : {}),
  };

  if (shape?.ok !== true) {
    return { errors };
  }
  const figure = { arcAngleDegrees: shape.arcAngleDegrees, segments: shape.segments };
  if (length.state !== 'ok' || width.state !== 'ok') {
    return { errors, figure };
  }

  const calculated = calculateFlatPolygon({
    ...figure,
    givenLength: texts.givenLength,
    lengthMillimetres: length.millimetres,
    widthMillimetres: width.millimetres,
  });
  if (!calculated.ok) {
    return {
      errors: { width: 'too-large' },
      figure,
      maximumWidthMillimetres: calculated.maximumWidthMillimetres,
    };
  }
  const { ok: _ok, ...result } = calculated;
  return {
    errors,
    figure,
    result: {
      givenLength: texts.givenLength,
      widthMillimetres: width.millimetres,
      ...result,
    },
  };
}
