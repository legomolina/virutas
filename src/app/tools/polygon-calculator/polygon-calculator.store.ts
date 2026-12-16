import { Service, signal } from '@angular/core';
import type { Assembly, FinishedShape, GivenLength } from './polygon.calc';

/**
 * The Job on the Polygon Calculator page: what was typed, the Finished Shape and the length
 * chosen. It lives in memory for the browser session: it survives leaving the Tool and coming
 * back, not a reload, and nothing is written to browser storage. It opens on a closed Polygon of
 * 6 Segments.
 */
@Service()
export class PolygonCalculatorStore {
  private readonly assemblyState = signal<Assembly>('flat');
  private readonly finishedShapeState = signal<FinishedShape>('polygon');
  private readonly arcAngleState = signal('360');
  private readonly segmentsState = signal('6');
  private readonly givenLengthState = signal<GivenLength>('outer');
  private readonly lengthState = signal('');
  private readonly widthState = signal('');
  private readonly outerDiameterState = signal('');
  private readonly innerDiameterState = signal('');
  private readonly kerfState = signal<string | undefined>(undefined);

  /** How the Segments are joined: lying in one plane, or standing as the walls of a box. */
  readonly assembly = this.assemblyState.asReadonly();
  /** What the figure is once made: the Polygon, or a Circle out of it. */
  readonly finishedShape = this.finishedShapeState.asReadonly();
  readonly arcAngle = this.arcAngleState.asReadonly();
  readonly segments = this.segmentsState.asReadonly();
  /** The length whose value is typed: the Outer Length or the Inner Length. */
  readonly givenLength = this.givenLengthState.asReadonly();
  readonly length = this.lengthState.asReadonly();
  readonly width = this.widthState.asReadonly();
  /** The finished circle's outer diameter, for a Circle. */
  readonly outerDiameter = this.outerDiameterState.asReadonly();
  /** The finished circle's inner diameter, for a Circle; empty for a solid disc. */
  readonly innerDiameter = this.innerDiameterState.asReadonly();

  /** The Kerf as typed; `undefined` until it is edited, so it follows the Unit System. */
  readonly kerf = this.kerfState.asReadonly();

  setKerf(text: string): void {
    this.kerfState.set(text);
  }

  setFinishedShape(shape: FinishedShape): void {
    this.finishedShapeState.set(shape);
  }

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

  setOuterDiameter(text: string): void {
    this.outerDiameterState.set(text);
  }

  setInnerDiameter(text: string): void {
    this.innerDiameterState.set(text);
  }
}
