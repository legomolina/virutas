import { readAngle } from '../../shared/angle/read-angle.calc';
import type { ReadAngleError, ReadAngleResult } from '../../shared/angle/read-angle.calc';

export type ReadBevelAngleError = ReadAngleError;

export type ReadBevelAngleResult = ReadAngleResult;

const HALF_TURN_DEGREES = 180;

export const MAXIMUM_BEVEL_ANGLE_DEGREES = 45;

/** Reads a Bevel Angle typed in decimal degrees, from 0° to 45° inclusive. */
export function readBevelAngle(text: string): ReadBevelAngleResult {
  return readAngle(text, {
    minimum: 0,
    maximum: MAXIMUM_BEVEL_ANGLE_DEGREES,
    minimumInclusive: true,
    maximumInclusive: true,
  });
}

export type BevelFace = 'long' | 'short';

export interface FencePositionInput {
  readonly bevelAngleDegrees: number;
  readonly thicknessMillimetres: number;
  /** The face whose length is `lengthMillimetres`. */
  readonly givenFace: BevelFace;
  readonly lengthMillimetres: number;
}

export type FencePositionResult =
  | {
      readonly ok: true;
      readonly fencePositionMillimetres: number;
      readonly shortFaceMillimetres: number;
      readonly longFaceMillimetres: number;
    }
  | {
      readonly ok: false;
      readonly error: 'long-face-too-short';
      readonly minimumLongFaceMillimetres: number;
    };

/** Absorbs floating-point noise (`tan(45°)` is `0.9999999999999999`) when comparing lengths. */
const LENGTH_TOLERANCE_MILLIMETRES = 1e-9;

/**
 * The Long Face is `Thickness × tan(Bevel Angle)` longer than the Short Face, and the Fence
 * Position equals the Short Face. A given Long Face that is not longer than that difference
 * would put the Fence at zero or below, so it is rejected with the minimum Long Face.
 */
export function calculateFencePosition(input: FencePositionInput): FencePositionResult {
  const difference =
    input.thicknessMillimetres * Math.tan((input.bevelAngleDegrees * Math.PI) / HALF_TURN_DEGREES);

  if (input.givenFace === 'short') {
    return {
      ok: true,
      fencePositionMillimetres: input.lengthMillimetres,
      shortFaceMillimetres: input.lengthMillimetres,
      longFaceMillimetres: input.lengthMillimetres + difference,
    };
  }

  if (input.lengthMillimetres - difference < LENGTH_TOLERANCE_MILLIMETRES) {
    return { ok: false, error: 'long-face-too-short', minimumLongFaceMillimetres: difference };
  }
  const shortFace = input.lengthMillimetres - difference;
  return {
    ok: true,
    fencePositionMillimetres: shortFace,
    shortFaceMillimetres: shortFace,
    longFaceMillimetres: input.lengthMillimetres,
  };
}
