import { Component, computed, inject, linkedSignal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { SettingsStore } from '../../core/settings/settings-store';
import { resultCopy } from '../../shared/clipboard/result-copy';
import {
  ImperialPrecisionChoice,
  imperialPrecisionOptions,
} from '../../shared/measurement/imperial-precision-choice';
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
import { readPolygonForm } from './polygon-form.calc';
import type { PolygonFormResult } from './polygon-form.calc';
import { FULL_TURN_DEGREES, mitreAngle, showMitreAngle } from './polygon.calc';
import type { Assembly, Figure, GivenLength } from './polygon.calc';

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

function assemblyOptions(
  labels: Readonly<Record<Assembly, string>>,
): readonly SegmentedOption<Assembly>[] {
  return [
    { value: 'flat', label: labels.flat },
    { value: 'upright', label: labels.upright },
  ];
}

/** The Polygon Calculator's page: a Polygon's figure and sizes in, its angle and lengths out. */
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

  private readonly form = computed(() =>
    readPolygonForm(
      {
        arcAngle: this.store.arcAngle(),
        segments: this.store.segments(),
        givenLength: this.store.givenLength(),
        length: this.store.length(),
        width: this.store.width(),
      },
      this.settings.unitSystem(),
    ),
  );

  protected readonly errors = computed(() => this.form().errors);

  /** The worked-out figure, `undefined` while there is none. */
  protected readonly result = computed(() => this.form().result);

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
    const result = this.result();
    return result === undefined
      ? undefined
      : showMitreAngle(result.mitreAngleDegrees, this.settings.language());
  });

  private readonly copier = resultCopy(this.result);

  protected readonly copyOutcomes = this.copier.outcomes;

  /** The largest Width allowed, for the message, rounded down; empty when not needed. */
  protected readonly maximumWidth = computed(() => {
    const maximum = this.form().maximumWidthMillimetres;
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
   * drawing as it was; on opening it is a closed figure of 6 Segments.
   */
  protected readonly diagramState = linkedSignal<
    {
      form: PolygonFormResult;
      show: (millimetres: number) => ShownLength;
      language: Language;
    },
    PolygonDiagramState
  >({
    // Reads the unit settings here, so changing them redraws the labels.
    source: () => ({ form: this.form(), show: this.show(), language: this.settings.language() }),
    computation: ({ form, show, language }, previous) => {
      const { figure, result, errors } = form;
      if (figure === undefined || Object.keys(errors).length > 0) {
        return previous?.value ?? figureOnly(OPENING_FIGURE, language);
      }
      if (result === undefined) {
        return figureOnly(figure, language);
      }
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

  /** Copies the Mitre Angle as shown, and confirms (or reports failure) by its name. */
  protected async copyAngle(text: string, copyName: string): Promise<void> {
    await this.copier.copy({ label: copyName, value: text });
  }

  /** Copies a result, without the `≈` marker, and confirms (or reports failure) by its name. */
  protected async copy(result: NamedResult): Promise<void> {
    await this.copier.copy({ ...result, label: result.copyName });
  }
}
