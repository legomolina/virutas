import { Service, signal } from '@angular/core';
import type { Assembly, GivenLength } from './polygon.calc';

/**
 * The Job on the Polygon Calculator page: what was typed and the length chosen. It lives in
 * memory for the browser session: it survives leaving the Tool and coming back, not a reload, and
 * nothing is written to browser storage. It opens on a closed figure of 6 Segments.
 */
@Service()
export class PolygonCalculatorStore {
  private readonly assemblyState = signal<Assembly>('flat');
  private readonly arcAngleState = signal('360');
  private readonly segmentsState = signal('6');
  private readonly givenLengthState = signal<GivenLength>('outer');
  private readonly lengthState = signal('');
  private readonly widthState = signal('');

  /** How the Segments are joined: lying in one plane, or standing as the walls of a box. */
  readonly assembly = this.assemblyState.asReadonly();
  readonly arcAngle = this.arcAngleState.asReadonly();
  readonly segments = this.segmentsState.asReadonly();
  /** The length whose value is typed: the Outer Length or the Inner Length. */
  readonly givenLength = this.givenLengthState.asReadonly();
  readonly length = this.lengthState.asReadonly();
  readonly width = this.widthState.asReadonly();

  setAssembly(assembly: Assembly): void {
    this.assemblyState.set(assembly);
  }

  setArcAngle(text: string): void {
    this.arcAngleState.set(text);
  }

  setSegments(text: string): void {
    this.segmentsState.set(text);
  }

  setGivenLength(length: GivenLength): void {
    this.givenLengthState.set(length);
  }

  setLength(text: string): void {
    this.lengthState.set(text);
  }

  setWidth(text: string): void {
    this.widthState.set(text);
  }
}
