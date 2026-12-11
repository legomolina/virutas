import type { Language } from '../../shared/measurement/show-length.calc';
import type { CutListEntryTexts, TypedCutListEntry } from './cut-list-entry.calc';
import type { SheetCutListEntryTexts, TypedSheetCutListEntry } from './sheet-cut-list-entry.calc';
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

/**
 * A spreadsheet may run a name starting with `=`, `+`, `-` or `@` as a formula (CSV injection).
 * Names that already start with quotes before one of them match too, so that the quote the reader
 * removes is always the one the writer added.
 */
const FORMULA_START = /^'*[=+\-@]/u;

/** The `'` the writer adds before a name that could run as a formula. */
const FORMULA_PROTECTION = /^'(?='*[=+\-@])/u;

/**
 * A name as written: one that could run as a formula as a spreadsheet opens it gets a leading `'`,
 * which the reader removes.
 */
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

/** The columns a Cut List CSV can have. */
type Column = 'name' | 'length' | 'width' | 'quantity' | 'followsGrain';

/** The headers that name each column, in English and Spanish, in lower case. */
const HEADERS: Readonly<Record<Column, readonly string[]>> = {
  name: ['name', 'part', 'nombre', 'pieza'],
  length: ['length', 'longitud', 'largo'],
  width: ['width', 'anchura', 'ancho'],
  quantity: ['quantity', 'qty', 'cantidad', 'uds'],
  followsGrain: ['grain', 'follows grain', 'veta', 'sigue la veta'],
};

/** The cells, in lower case and without surrounding blanks, that mean a Part Follows Grain. */
const FOLLOWS_GRAIN = new Set(['sí', 'si', 'yes', 'y', 'true', '1', 'x', '✓']);

/** The columns of a Linear and of a Sheet Cut List, in the order they are read without a header. */
const LINEAR_COLUMNS: readonly Column[] = ['name', 'length', 'quantity'];
const SHEET_COLUMNS: readonly Column[] = ['name', 'length', 'width', 'quantity', 'followsGrain'];

/** Where each column is, by its index in a row; a column that is not there has none. */
type ColumnIndexes = Partial<Record<Column, number>>;

/** The data rows of a Cut List CSV, and where each of the columns asked for is in them. */
interface Table {
  readonly rows: readonly (readonly string[])[];
  readonly columns: ColumnIndexes;
}

/**
 * The delimiter: a tab (cells pasted from a spreadsheet), else `;`, else `,`, whichever the first
 * line that is not blank holds outside quotes. A decimal comma is then read inside a field of a
 * tab- or semicolon-separated text, and must be quoted in a comma-separated one.
 */
function detectDelimiter(text: string): string {
  let line = '';
  let quoted = false;
  for (const char of text) {
    if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (line.trim() !== '') {
        break;
      }
      line = '';
    } else if (!quoted) {
      line += char;
    }
  }
  return ['\t', ';'].find((delimiter) => line.includes(delimiter)) ?? ',';
}

/**
 * The rows of `text` and the fields of each, as RFC 4180 reads them: a field that starts with a
 * quote ends at the next single quote, with doubled quotes read as one and any delimiter or line
 * break kept. A quote anywhere else, such as in `3 1/2"`, is text. Lines end with LF or CR, so
 * CR LF also ends one with an empty row after it, which is skipped as any other empty row.
 */
function readRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let fieldStarted = false;
  let quoted = false;
  let index = 0;
  const endField = (): void => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  while (index < text.length) {
    const char = text.charAt(index);
    const next = text.charAt(index + 1);
    index += 1;
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (next === '"') {
        field += char;
        index += 1;
      } else {
        quoted = false;
      }
    } else if (char === '"' && !fieldStarted) {
      // A closing quote is never followed by another (that is a doubled quote), so the field
      // needs no marking as started here.
      quoted = true;
    } else if (char === delimiter) {
      endField();
    } else if (char === '\n' || char === '\r') {
      endField();
      rows.push(row);
      row = [];
    } else {
      field += char;
      fieldStarted = true;
    }
  }
  endField();
  rows.push(row);
  return rows;
}

/** Where the columns a header row names are; none when it names no column. */
function headerColumns(row: readonly string[]): ColumnIndexes | undefined {
  const columns: ColumnIndexes = {};
  row.forEach((text, index) => {
    const header = text.trim().toLowerCase();
    const column = SHEET_COLUMNS.find((candidate) => HEADERS[candidate].includes(header));
    if (column !== undefined && columns[column] === undefined) {
      columns[column] = index;
    }
  });
  return Object.keys(columns).length > 0 ? columns : undefined;
}

/**
 * The data rows of `text`, empty rows skipped, and where the columns in `order` are: by the header
 * in its first row, or, when that row names no column, by position in that order, as far as the
 * longest row reaches. Unreadable (`undefined`) with no data rows, no Length column, or, for a
 * Sheet Cut List, no Width column.
 */
function readTable(text: string, order: readonly Column[]): Table | undefined {
  const content = text.startsWith(BYTE_ORDER_MARK) ? text.slice(BYTE_ORDER_MARK.length) : text;
  const rows = readRows(content, detectDelimiter(content)).filter((row) =>
    row.some((field) => field.trim() !== ''),
  );
  const firstRow = rows.at(0);
  const header = firstRow === undefined ? undefined : headerColumns(firstRow);
  const dataRows = header === undefined ? rows : rows.slice(1);
  const columnCount = Math.max(0, ...dataRows.map((row) => row.length));
  const columns: ColumnIndexes =
    header ??
    Object.fromEntries(order.slice(0, columnCount).map((column, index) => [column, index]));
  const readable =
    dataRows.length > 0 &&
    columns.length !== undefined &&
    (!order.includes('width') || columns.width !== undefined);
  return readable ? { rows: dataRows, columns } : undefined;
}

/**
 * The cell of `row` in the column at `index`, as typed: empty when the row stops before it or there
 * is no such column.
 */
function cell(row: readonly string[], index: number | undefined): string {
  return index === undefined ? '' : (row[index] ?? '');
}

/** The name in the column at `index`, without the `'` the writer adds before a formula sign. */
function nameCell(row: readonly string[], index: number | undefined): string {
  return cell(row, index).replace(FORMULA_PROTECTION, '');
}

/** The quantity in the column at `index`; with no quantity column, every row counts as 1. */
function quantityCell(row: readonly string[], index: number | undefined): string {
  return index === undefined ? '1' : cell(row, index);
}

/**
 * Reads a Linear Cut List from CSV text or cells pasted from a spreadsheet (one entry per data
 * row), or `undefined` when it cannot be read: no data rows or no Length column. See `readTable`
 * for the delimiter, quoting and columns. Lengths and quantities are kept as typed, so the Cut List
 * shows the errors of those that cannot be read, as if mistyped. Width and grain columns are
 * ignored.
 */
export function readCutListCsv(text: string): readonly CutListEntryTexts[] | undefined {
  const table = readTable(text, LINEAR_COLUMNS);
  if (table === undefined) {
    return undefined;
  }
  const { rows, columns } = table;
  return rows.map((row) => ({
    name: nameCell(row, columns.name),
    length: cell(row, columns.length),
    quantity: quantityCell(row, columns.quantity),
  }));
}

/**
 * Reads a Sheet Cut List as `readCutListCsv` reads a Linear one, with a Width column too, needed,
 * and a Follows Grain column, where `sí`, `si`, `yes`, `y`, `true`, `1`, `x` and `✓` mean the Part
 * Follows Grain and anything else, or no column, means it does not.
 */
export function readSheetCutListCsv(text: string): readonly SheetCutListEntryTexts[] | undefined {
  const table = readTable(text, SHEET_COLUMNS);
  if (table === undefined) {
    return undefined;
  }
  const { rows, columns } = table;
  return rows.map((row) => ({
    name: nameCell(row, columns.name),
    length: cell(row, columns.length),
    width: cell(row, columns.width),
    quantity: quantityCell(row, columns.quantity),
    followsGrain: FOLLOWS_GRAIN.has(cell(row, columns.followsGrain).trim().toLowerCase()),
  }));
}
