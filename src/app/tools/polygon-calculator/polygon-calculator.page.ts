import { Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { SettingsStore } from '../../core/settings/settings-store';
import { resultCopy } from '../../shared/clipboard/result-copy';
import {
  ImperialPrecisionChoice,
  imperialPrecisionOptions,
} from '../../shared/measurement/imperial-precision-choice';
import { readLength } from '../../shared/measurement/read-length.calc';
import { defaultDisplayUnit, showLength } from '../../shared/measurement/show-length.calc';
import type { Language, ShownLength } from '../../shared/measurement/show-length.calc';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import type { Result } from '../../shared/ui/result-list/result-list';
import { ResultList } from '../../shared/ui/result-list/result-list';
import type { SegmentedOption } from '../../shared/ui/segmented-control/segmented-control';
import { SegmentedControl } from '../../shared/ui/segmented-control/segmented-control';
import { SelectField } from '../../shared/ui/select-field/select-field';
import { TextField } from '../../shared/ui/text-field/text-field';
import { PolygonDiagram } from './components/polygon-diagram/polygon-diagram';
import type { PolygonDiagramState } from './components/polygon-diagram/polygon-diagram';
import { PolygonCalculatorStore } from './polygon-calculator.store';
import { defaultKerf, readCircleForm, readPolygonForm } from './polygon-form.calc';
import type {
  CircleFormErrors,
  CircleFormResult,
  PolygonFormErrors,
  PolygonFormResult,
} from './polygon-form.calc';
import { boardLength, FULL_TURN_DEGREES, mitreAngle, showMitreAngle } from './polygon.calc';
import type { Assembly, Figure, FinishedShape, GivenLength } from './polygon.calc';

/** The form of the Finished Shape chosen, read. */
type ShapeForm =
  | ({ readonly shape: 'polygon' } & PolygonFormResult)
  | ({ readonly shape: 'circle' } & CircleFormResult);

const TENTHS_PER_MILLIMETRE = 10;

/** Absorbs floating-point noise before rounding down. */
const TOLERANCE = 1e-9;

/** A radius is half a diameter. */
const RADIUS_PER_DIAMETER = 0.5;

/** The figure drawn on opening, before anything valid is typed. */
const OPENING_FIGURE = { arcAngleDegrees: FULL_TURN_DEGREES, segments: 6 };

/** A result row, with how its Copy button names it. */
interface NamedResult extends Result {
  readonly copyName: string;
}

/** The translated words for a result row: its label and how its Copy button names it. */
interface RowWords {
  readonly label: string;
  readonly copyName: string;
}

/** A figure to draw without its sizes: the lengths show as dashes. */
function figureOnly(figure: Figure, language: Language): PolygonDiagramState {
  return {
    arcAngleDegrees: figure.arcAngleDegrees,
    segments: figure.segments,
    angle: showMitreAngle(mitreAngle(figure.arcAngleDegrees, figure.segments), language).text,
  };
}

function lengthOptions(
  labels: Readonly<Record<GivenLength, string>>,
): readonly SegmentedOption<GivenLength>[] {
  return [
    { value: 'outer', label: labels.outer },
    { value: 'inner', label: labels.inner },
  ];
}

function shapeOptions(
  labels: Readonly<Record<FinishedShape, string>>,
): readonly SegmentedOption<FinishedShape>[] {
  return [
    { value: 'polygon', label: labels.polygon },
    { value: 'circle', label: labels.circle },
  ];
}

function assemblyOptions(
  labels: Readonly<Record<Assembly, string>>,
): readonly SegmentedOption<Assembly>[] {
  return [
    { value: 'flat', label: labels.flat },
    { value: 'upright', label: labels.upright },
  ];
}

/**
 * The Polygon Calculator's page: a figure's Segments and sizes in (a Polygon's length and Width,
 * or, Flat, a Circle's diameters), its angle and lengths out.
 */
@Component({
  selector: 'wt-polygon-calculator-page',
  imports: [
    TranslocoPipe,
    TextField,
    SelectField,
    SegmentedControl,
    ResultList,
    Button,
    Icon,
    PolygonDiagram,
  ],
  templateUrl: './polygon-calculator.page.html',
  styleUrl: './polygon-calculator.page.css',
})
export default class PolygonCalculatorPage {
  private readonly settings = inject(SettingsStore);
  protected readonly precision = inject(ImperialPrecisionChoice);

  protected readonly store = inject(PolygonCalculatorStore);

  protected readonly precisionOptions = imperialPrecisionOptions;
  protected readonly lengthOptions = lengthOptions;
  protected readonly assemblyOptions = assemblyOptions;

  protected readonly shapeOptions = shapeOptions;

  /** Whether the Finished Shape is a Circle turned or cut out of the figure: only for Flat. */
  protected readonly isCircle = computed(
    () => this.store.assembly() === 'flat' && this.store.finishedShape() === 'circle',
  );

  private readonly form = computed((): ShapeForm => {
    const figure = { arcAngle: this.store.arcAngle(), segments: this.store.segments() };
    const unitSystem = this.settings.unitSystem();
    return this.isCircle()
      ? {
          shape: 'circle',
          ...readCircleForm(
            {
              ...figure,
              outerDiameter: this.store.outerDiameter(),
              innerDiameter: this.store.innerDiameter(),
            },
            unitSystem,
          ),
        }
      : {
          shape: 'polygon',
          ...readPolygonForm(
            {
              ...figure,
              givenLength: this.store.givenLength(),
              length: this.store.length(),
              width: this.store.width(),
            },
            unitSystem,
          ),
        };
  });

  protected readonly errors = computed(
    (): PolygonFormErrors & CircleFormErrors => this.form().errors,
  );

  /** The worked-out Polygon, `undefined` while there is none or the Finished Shape is a Circle. */
  protected readonly result = computed(() => {
    const form = this.form();
    return form.shape === 'polygon' ? form.result : undefined;
  });

  /** The worked-out Circle, `undefined` while there is none or the Finished Shape is a Polygon. */
  protected readonly circleResult = computed(() => {
    const form = this.form();
    return form.shape === 'circle' ? form.result : undefined;
  });

  /** The Kerf typed, or the default of the Unit System until it is edited. */
  protected readonly kerfText = computed(
    () => this.store.kerf() ?? defaultKerf(this.settings.unitSystem()),
  );

  private readonly kerf = computed(() => readLength(this.kerfText(), this.settings.unitSystem()));

  /** Whichever result the Finished Shape has, `undefined` while there is none. */
  private readonly anyResult = computed(() => this.result() ?? this.circleResult());

  /** Shows a length in the Unit System from Settings, with the Imperial precision. */
  private readonly show = computed(() => {
    const unit = defaultDisplayUnit(this.settings.unitSystem());
    const options = {
      precision: this.settings.imperialPrecision(),
      language: this.settings.language(),
    };
    return (millimetres: number): ShownLength => showLength(millimetres, unit, options);
  });

  /** The Mitre Angle as shown, `undefined` while there is no result. */
  protected readonly angle = computed(() => {
    const result = this.anyResult();
    return result === undefined
      ? undefined
      : showMitreAngle(result.mitreAngleDegrees, this.settings.language());
  });

  private readonly copier = resultCopy(this.anyResult);

  protected readonly copyOutcomes = this.copier.outcomes;

  /** The outer diameter the inner one must be smaller than, for the message; empty when not needed. */
  protected readonly outerDiameter = computed(() => {
    const form = this.form();
    const outer = form.shape === 'circle' ? form.outerDiameterMillimetres : undefined;
    return outer === undefined ? '' : this.show()(outer).text;
  });

  /** The largest Width allowed, for the message, rounded down; empty when not needed. */
  protected readonly maximumWidth = computed(() => {
    const form = this.form();
    const maximum = form.shape === 'polygon' ? form.maximumWidthMillimetres : undefined;
    if (maximum === undefined) {
      return '';
    }
    // Rounded down, so the limit shown is never above the true one.
    const roundedDown =
      Math.floor(maximum * TENTHS_PER_MILLIMETRE + TOLERANCE) / TENTHS_PER_MILLIMETRE;
    return this.show()(roundedDown).text;
  });

  /**
   * What the drawing shows: the last figure in which every value was usable, with its sizes, or
   * the figure alone while the lengths are not all typed. A value that cannot be used leaves the
   * drawing as it was; on opening it is a closed figure of 6 Segments. A Circle is drawn over its
   * Segments, without an inner circle for a solid disc.
   */
  protected readonly diagramState = linkedSignal<
    {
      form: ShapeForm;
      show: (millimetres: number) => ShownLength;
      language: Language;
    },
    PolygonDiagramState
  >({
    // Reads the unit settings here, so changing them redraws the labels.
    source: () => ({ form: this.form(), show: this.show(), language: this.settings.language() }),
    computation: ({ form, show, language }, previous) => {
      const { figure, errors } = form;
      const circle = form.shape === 'circle' ? {} : undefined;
      if (figure === undefined || Object.keys(errors).length > 0) {
        // The last figure is kept only while it is of the Finished Shape chosen.
        const sameShape = (previous?.value.circle === undefined) === (circle === undefined);
        return previous !== undefined && sameShape
          ? previous.value
          : { ...figureOnly(OPENING_FIGURE, language), circle };
      }
      if (form.result === undefined) {
        return { ...figureOnly(figure, language), circle };
      }
      if (form.shape === 'circle') {
        const { result } = form;
        return {
          ...figureOnly(figure, language),
          sizes: {
            outerLength: show(result.outerLengthMillimetres).text,
            innerLength: show(result.innerLengthMillimetres).text,
            width: show(result.minimumWidthMillimetres).text,
          },
          circle: {
            innerRatio: result.innerDiameterMillimetres / result.outerDiameterMillimetres,
            outerDiameter: show(result.outerDiameterMillimetres).text,
            innerDiameter: show(result.innerDiameterMillimetres).text,
          },
        };
      }
      const { result } = form;
      return {
        ...figureOnly(figure, language),
        sizes: {
          outerLength: show(result.outerLengthMillimetres).text,
          innerLength: show(result.innerLengthMillimetres).text,
          width: show(result.widthMillimetres).text,
          widthRatio:
            result.widthMillimetres / (result.cornerDiameterMillimetres * RADIUS_PER_DIAMETER),
        },
      };
    },
  });

  /** Whether the drawing shows sizes, or only the figure. */
  protected readonly measured = computed(() => this.diagramState().sizes !== undefined);

  private row(words: RowWords, millimetres: number): NamedResult {
    const shown = this.show()(millimetres);
    return { ...words, value: shown.text, approximate: shown.approximate };
  }

  /** Each Segment: the length that was not given. */
  protected segmentResults(words: Readonly<Record<GivenLength, RowWords>>): readonly NamedResult[] {
    const result = this.result();
    if (result === undefined) {
      return [];
    }
    return [
      result.givenLength === 'outer'
        ? this.row(words.inner, result.innerLengthMillimetres)
        : this.row(words.outer, result.outerLengthMillimetres),
    ];
  }

  /** Each Segment of a Circle: both lengths and the narrowest board to cut it from. */
  protected circleResults(
    words: Readonly<Record<'outer' | 'inner' | 'minimumWidth', RowWords>>,
  ): readonly NamedResult[] {
    const result = this.circleResult();
    if (result === undefined) {
      return [];
    }
    return [
      this.row(words.outer, result.outerLengthMillimetres),
      this.row(words.inner, result.innerLengthMillimetres),
      this.row(words.minimumWidth, result.minimumWidthMillimetres),
    ];
  }

  /** Whether the Circle worked out is a solid disc, whose Segments are wedges. */
  protected readonly solidDisc = computed(
    () => this.circleResult()?.innerDiameterMillimetres === 0,
  );

  /** The whole figure: through its outer corners and, when it has them, across its flats. */
  protected figureResults(
    words: Readonly<Record<'cornerDiameter' | 'acrossFlats', RowWords>>,
  ): readonly NamedResult[] {
    const result = this.result();
    if (result === undefined) {
      return [];
    }
    return [
      this.row(words.cornerDiameter, result.cornerDiameterMillimetres),
      ...(result.acrossFlatsMillimetres === undefined
        ? []
        : [this.row(words.acrossFlats, result.acrossFlatsMillimetres)]),
    ];
  }

  protected readonly kerfError = computed(() => {
    const kerf = this.kerf();
    return kerf.ok ? undefined : kerf.error;
  });

  /** The board length and the Segments it holds; `undefined` while a value is missing or wrong. */
  protected readonly boardResult = computed(() => {
    const kerf = this.kerf();
    const form = this.form();
    if (!kerf.ok || form.result === undefined || form.figure === undefined) {
      return undefined;
    }
    const { result } = form;
    const millimetres = boardLength({
      segments: form.figure.segments,
      outerLengthMillimetres: result.outerLengthMillimetres,
      innerLengthMillimetres: result.innerLengthMillimetres,
      widthMillimetres:
        'minimumWidthMillimetres' in result
          ? result.minimumWidthMillimetres
          : result.widthMillimetres,
      mitreAngleDegrees: result.mitreAngleDegrees,
      kerfMillimetres: kerf.millimetres,
    });
    return { segments: form.figure.segments, millimetres };
  });

  /** The board length: one row. */
  protected boardResults(words: RowWords): readonly NamedResult[] {
    const board = this.boardResult();
    return board === undefined ? [] : [this.row(words, board.millimetres)];
  }

  /** Copies the Mitre Angle as shown, and confirms (or reports failure) by its name. */
  protected async copyAngle(text: string, copyName: string): Promise<void> {
    await this.copier.copy({ label: copyName, value: text });
  }

  /** Copies a result, without the `≈` marker, and confirms (or reports failure) by its name. */
  protected async copy(result: NamedResult): Promise<void> {
    await this.copier.copy({ ...result, label: result.copyName });
  }
}
