import type { Language } from '../../shared/measurement/show-length.calc';
import type { TypedCutListEntry } from './cut-list-entry.calc';
import type { TypedSheetCutListEntry } from './sheet-cut-list-entry.calc';
import { isBlank } from './typed-entry.calc';

/** What is exported: the Cut List of a Job as typed, written in the app's language. */
export type CutListCsvSource =
  | {
      readonly cuttingType: 'linear';
      readonly entries: readonly TypedCutListEntry[];
      readonly language: Language;
    }
  | {
      readonly cuttingType: 'sheet';
      readonly entries: readonly TypedSheetCutListEntry[];
      readonly language: Language;
    };

/** The file to download. */
export interface CutListCsvFile {
  readonly fileName: string;
  /** UTF-8 text starting with a byte order mark, so Excel shows accents on double-click. */
  readonly content: string;
}

/** The format of one language: delimiter, file name, and the words in headers and cells. */
interface CsvFormat {
  readonly delimiter: string;
  readonly fileName: string;
  readonly name: string;
  readonly length: string;
  readonly width: string;
  readonly quantity: string;
  readonly followsGrain: string;
  readonly yes: string;
}

const FORMATS: Readonly<Record<Language, CsvFormat>> = {
  en: {
    delimiter: ',',
    fileName: 'cut-list.csv',
    name: 'Name',
    length: 'Length',
    width: 'Width',
    quantity: 'Quantity',
    followsGrain: 'Follows Grain',
    yes: 'yes',
  },
  es: {
    delimiter: ';',
    fileName: 'lista-de-piezas.csv',
    name: 'Nombre',
    length: 'Longitud',
    width: 'Anchura',
    quantity: 'Cantidad',
    followsGrain: 'Sigue la veta',
    yes: 'sí',
  },
};

const BYTE_ORDER_MARK = '﻿';
const LINE_BREAK = '\r\n';

/** A spreadsheet may run a name starting with one of these as a formula (CSV injection). */
const FORMULA_START = /^[=+\-@]/u;

/** A name as written: one that could run as a formula as a spreadsheet opens it gets a leading `'`. */
function protectName(name: string): string {
  return FORMULA_START.test(name) ? `'${name}` : name;
}

/** A field as written (RFC 4180): quoted, with its quotes doubled, when it needs to be. */
function quoteField(field: string, delimiter: string): string {
  return field.includes(delimiter) || /["\r\n]/u.test(field)
    ? `"${field.replaceAll('"', '""')}"`
    : field;
}

/**
 * Writes the Cut List as a CSV file, exactly as typed: lengths are not converted, entries that are
 * completely blank are left out, and entries with errors are kept with their text.
 */
export function writeCutListCsv(source: CutListCsvSource): CutListCsvFile {
  const format = FORMATS[source.language];
  const [header, rows] =
    source.cuttingType === 'sheet'
      ? [
          [format.name, format.length, format.width, format.quantity, format.followsGrain],
          source.entries
            .filter((entry) => !isBlank(entry))
            .map((entry) => [
              protectName(entry.name),
              entry.length,
              entry.width,
              entry.quantity,
              entry.followsGrain ? format.yes : '',
            ]),
        ]
      : [
          [format.name, format.length, format.quantity],
          source.entries
            .filter((entry) => !isBlank(entry))
            .map((entry) => [protectName(entry.name), entry.length, entry.quantity]),
        ];
  const lines = [header, ...rows].map((fields) =>
    fields.map((field) => quoteField(field, format.delimiter)).join(format.delimiter),
  );
  return {
    fileName: format.fileName,
    content: `${BYTE_ORDER_MARK}${lines.map((line) => line + LINE_BREAK).join('')}`,
  };
}
