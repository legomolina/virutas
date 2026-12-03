import type { ImperialPrecision } from '../../shared/measurement/show-length.calc';
import { IMPERIAL_PRECISIONS } from '../../shared/measurement/show-length.calc';
import type { UnitSystem } from '../../shared/measurement/unit-system';
import type { Lang } from '../i18n/langs';
import { isLang } from '../i18n/langs';
import type {
  CutOptimizerDefaults,
  CuttingType,
  LinearStrategy,
  SheetCutOptimizerDefaults,
  SheetStrategy,
} from './cut-optimizer-defaults.calc';
import { isCuttingType, isLinearStrategy, isSheetStrategy } from './cut-optimizer-defaults.calc';

/** A Theme the woodworker can choose and have saved: System is the lack of a choice, not one. */
export type ChosenTheme = 'light' | 'dark';

/** The version of the saved Settings format this app reads and writes. */
const VERSION = 2;

/** The version before the Cut Optimizer defaults were kept per Cutting Type: they sat directly in `cutOptimizer`. */
const FIRST_VERSION = 1;

/**
 * The Settings the woodworker chose. A value left out was never chosen and
 * follows its default: the browser for the Unit System and the language, the
 * Unit System for the Cut Optimizer defaults, Linear for the Cutting Type.
 */
export interface ChosenSettings {
  readonly unitSystem?: UnitSystem;
  readonly imperialPrecision?: ImperialPrecision;
  readonly language?: Lang;
  readonly theme?: ChosenTheme;
  /** The last Cutting Type chosen in the Cut Optimizer. */
  readonly cuttingType?: CuttingType;
  /** The Cut Optimizer defaults chosen for Linear. */
  readonly linear?: Partial<CutOptimizerDefaults>;
  /** The Cut Optimizer defaults chosen for Sheet. */
  readonly sheet?: Partial<SheetCutOptimizerDefaults>;
  /** The Strategy last chosen for Linear Jobs. */
  readonly linearStrategy?: LinearStrategy;
  /** The Strategy last chosen for Sheet Jobs. */
  readonly sheetStrategy?: SheetStrategy;
}

/** The chosen Settings as they are saved: versioned, each Tool's defaults grouped under the Tool. */
export interface SettingsDocument {
  readonly version: typeof VERSION;
  readonly unitSystem?: UnitSystem;
  readonly imperialPrecision?: ImperialPrecision;
  readonly language?: Lang;
  readonly theme?: ChosenTheme;
  readonly cutOptimizer?: {
    readonly cuttingType?: CuttingType;
    readonly linear?: Partial<CutOptimizerDefaults> & { readonly strategy?: LinearStrategy };
    readonly sheet?: Partial<SheetCutOptimizerDefaults> & { readonly strategy?: SheetStrategy };
  };
}

export function isTheme(value: unknown): value is ChosenTheme {
  return value === 'light' || value === 'dark';
}

export function isUnitSystem(value: unknown): value is UnitSystem {
  return value === 'metric' || value === 'imperial';
}

/** 8, 16, 32 or 64: the fractions of an inch Imperial lengths can be shown to. */
export function isImperialPrecision(value: unknown): value is ImperialPrecision {
  return (IMPERIAL_PRECISIONS as readonly unknown[]).includes(value);
}

/** A length a Setting can hold: a finite number of millimetres, zero or more. */
export function isSettingLength(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The lengths a Setting group holds that were chosen: every key of `group` that is a valid length. */
function chosenLengths<Key extends string>(
  group: Readonly<Partial<Record<Key, unknown>>>,
  keys: readonly Key[],
): Partial<Record<Key, number>> {
  const lengths: Partial<Record<Key, number>> = {};
  for (const key of keys) {
    const length = group[key];
    if (isSettingLength(length)) {
      lengths[key] = length;
    }
  }
  return lengths;
}

function hasKeys(group: object): boolean {
  return Object.keys(group).length > 0;
}

const LINEAR_KEYS = [
  'kerfMillimetres',
  'trimMillimetres',
  'minimumOffcutLengthMillimetres',
] as const;

const SHEET_KEYS = [...LINEAR_KEYS, 'minimumOffcutWidthMillimetres'] as const;

/** The document to save for the Settings the woodworker chose, leaving out every value they did not. */
export function settingsDocument(chosen: ChosenSettings): SettingsDocument {
  const { unitSystem, imperialPrecision, language, theme, cuttingType } = chosen;
  const { linearStrategy, sheetStrategy } = chosen;
  const linear = {
    ...chosenLengths({ ...chosen.linear }, LINEAR_KEYS),
    ...(isLinearStrategy(linearStrategy) ? { strategy: linearStrategy } : {}),
  };
  const sheet = {
    ...chosenLengths({ ...chosen.sheet }, SHEET_KEYS),
    ...(isSheetStrategy(sheetStrategy) ? { strategy: sheetStrategy } : {}),
  };
  const cutOptimizer = {
    ...(cuttingType === undefined ? {} : { cuttingType }),
    ...(hasKeys(linear) ? { linear } : {}),
    ...(hasKeys(sheet) ? { sheet } : {}),
  };
  return {
    version: VERSION,
    ...(unitSystem === undefined ? {} : { unitSystem }),
    ...(imperialPrecision === undefined ? {} : { imperialPrecision }),
    ...(language === undefined ? {} : { language }),
    ...(theme === undefined ? {} : { theme }),
    ...(Object.keys(cutOptimizer).length > 0 ? { cutOptimizer } : {}),
  };
}

/** True for a document saved by the previous version, which the app saves again in the current one. */
export function isOutdatedDocument(saved: unknown): boolean {
  return isRecord(saved) && saved['version'] === FIRST_VERSION;
}

/**
 * The chosen Settings in what was saved, each field checked with the same
 * rules as the settings store's setters. An invalid field is left out, so it
 * falls back to its default, and the others are kept. A document of the first
 * version is migrated: its Cut Optimizer defaults become the Linear ones. Data
 * in an unknown version, or that is not a document at all, gives nothing.
 */
export function chosenSettings(saved: unknown): ChosenSettings {
  if (!isRecord(saved) || (saved['version'] !== VERSION && !isOutdatedDocument(saved))) {
    return {};
  }
  const { unitSystem, imperialPrecision, language, theme } = saved;
  const group = (value: unknown): Readonly<Record<string, unknown>> =>
    isRecord(value) ? value : {};
  const cutOptimizer = group(saved['cutOptimizer']);
  const outdated = isOutdatedDocument(saved);
  const cuttingType = outdated ? undefined : cutOptimizer['cuttingType'];
  const linear = chosenLengths(
    outdated ? cutOptimizer : group(cutOptimizer['linear']),
    LINEAR_KEYS,
  );
  const sheetGroup = outdated ? {} : group(cutOptimizer['sheet']);
  const sheet = chosenLengths(sheetGroup, SHEET_KEYS);
  const linearStrategy = outdated ? undefined : group(cutOptimizer['linear'])['strategy'];
  const sheetStrategy = sheetGroup['strategy'];
  return {
    ...(isUnitSystem(unitSystem) ? { unitSystem } : {}),
    ...(isImperialPrecision(imperialPrecision) ? { imperialPrecision } : {}),
    ...(typeof language === 'string' && isLang(language) ? { language } : {}),
    ...(isTheme(theme) ? { theme } : {}),
    ...(isCuttingType(cuttingType) ? { cuttingType } : {}),
    ...(hasKeys(linear) ? { linear } : {}),
    ...(hasKeys(sheet) ? { sheet } : {}),
    ...(isLinearStrategy(linearStrategy) ? { linearStrategy } : {}),
    ...(isSheetStrategy(sheetStrategy) ? { sheetStrategy } : {}),
  };
}
