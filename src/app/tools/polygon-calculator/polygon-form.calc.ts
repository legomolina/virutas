import { readLength } from '../../shared/measurement/read-length.calc';
import { readPositiveLength } from '../../shared/measurement/read-positive-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import {
  calculateFlatCircle,
  calculateFlatPolygon,
  readArcAngle,
  readFigure,
  readSegments,
} from './polygon.calc';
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

type FigureFieldErrors = Pick<PolygonFormErrors, 'arcAngle' | 'segments'>;

/**
 * Reads the Arc Angle and the Segments: the figure they make, or the errors on their fields. An
 * empty value is not an error, but makes no figure.
 */
function readFigureTexts(texts: { readonly arcAngle: string; readonly segments: string }): {
  readonly figure?: Figure;
  readonly errors: FigureFieldErrors;
} {
  const arcAngle = readArcAngle(texts.arcAngle);
  const segments = readSegments(texts.segments);
  const shape =
    arcAngle.ok && segments.ok ? readFigure(arcAngle.degrees, segments.count) : undefined;
  const errors: FigureFieldErrors = {
    ...(!arcAngle.ok && arcAngle.error !== 'empty' ? { arcAngle: arcAngle.error } : {}),
    ...(!segments.ok && segments.error !== 'empty' ? { segments: segments.error } : {}),
    ...(shape?.ok === false ? { segments: shape.error } : {}),
  };
  return shape?.ok === true
    ? { errors, figure: { arcAngleDegrees: shape.arcAngleDegrees, segments: shape.segments } }
    : { errors };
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
  const { figure, errors: figureErrors } = readFigureTexts(texts);
  const length = readPositiveLength(texts.length, unitSystem);
  const width = readPositiveLength(texts.width, unitSystem);

  const errors: PolygonFormErrors = {
    ...figureErrors,
    ...(length.state === 'error' ? { length: length.error } : {}),
    ...(width.state === 'error' ? { width: width.error } : {}),
  };

  if (figure === undefined) {
    return { errors };
  }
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

/** The Kerf a Job starts with: 3 mm under Metric, 1/8" under Imperial. */
export function defaultKerf(unitSystem: UnitSystem): string {
  return unitSystem === 'metric' ? '3 mm' : '1/8"';
}

/** What the woodworker typed for a Circle, exactly as typed. */
export interface CircleFormTexts {
  readonly arcAngle: string;
  readonly segments: string;
  readonly outerDiameter: string;
  /** Empty or 0 for a solid disc. */
  readonly innerDiameter: string;
}

export interface CircleFormErrors extends FigureFieldErrors {
  readonly outerDiameter?: 'unreadable' | 'not-positive';
  readonly innerDiameter?: 'unreadable' | 'negative' | 'not-smaller';
}

export interface CircleFormResult {
  readonly errors: CircleFormErrors;
  /** Set whenever the Arc Angle and the Segments make a figure, whatever the diameters hold. */
  readonly figure?: Figure;
  /** Set only when every value is present and usable. */
  readonly result?: {
    readonly mitreAngleDegrees: number;
    readonly outerDiameterMillimetres: number;
    /** 0 for a solid disc. */
    readonly innerDiameterMillimetres: number;
    readonly outerLengthMillimetres: number;
    readonly innerLengthMillimetres: number;
    readonly minimumWidthMillimetres: number;
  };
  /** Set with the inner diameter's `not-smaller` error: it must be smaller than this. */
  readonly outerDiameterMillimetres?: number;
}

/**
 * Reads the typed values of a Flat Circle and works it out. An empty or 0 inner diameter gives a
 * solid disc; while the outer diameter is empty there is no result. A value that cannot be used is
 * reported on its own field, whatever the others hold. A figure the Segments cannot make is
 * reported on the Segments, and an inner diameter not smaller than the outer one on the inner
 * diameter, with the outer diameter.
 */
export function readCircleForm(texts: CircleFormTexts, unitSystem: UnitSystem): CircleFormResult {
  const { figure, errors: figureErrors } = readFigureTexts(texts);
  const outer = readPositiveLength(texts.outerDiameter, unitSystem);
  const inner = readLength(texts.innerDiameter, unitSystem);
  const innerError = inner.ok || inner.error === 'empty' ? undefined : inner.error;

  const errors: CircleFormErrors = {
    ...figureErrors,
    ...(outer.state === 'error' ? { outerDiameter: outer.error } : {}),
    ...(innerError === undefined ? {} : { innerDiameter: innerError }),
  };

  if (figure === undefined) {
    return { errors };
  }
  if (outer.state !== 'ok' || innerError !== undefined) {
    return { errors, figure };
  }

  const innerDiameterMillimetres = inner.ok ? inner.millimetres : 0;
  const calculated = calculateFlatCircle({
    ...figure,
    outerDiameterMillimetres: outer.millimetres,
    innerDiameterMillimetres,
  });
  if (!calculated.ok) {
    return {
      errors: { innerDiameter: 'not-smaller' },
      figure,
      outerDiameterMillimetres: outer.millimetres,
    };
  }
  const { ok: _ok, ...result } = calculated;
  return {
    errors,
    figure,
    result: {
      outerDiameterMillimetres: outer.millimetres,
      innerDiameterMillimetres,
      ...result,
    },
  };
}
