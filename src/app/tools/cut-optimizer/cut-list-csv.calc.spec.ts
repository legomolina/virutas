import { describe, expect, it } from 'vitest';
import type { CutListEntryTexts, TypedCutListEntry } from './cut-list-entry.calc';
import { readCutListCsv, readSheetCutListCsv, writeCutListCsv } from './cut-list-csv.calc';
import type { SheetCutListEntryTexts, TypedSheetCutListEntry } from './sheet-cut-list-entry.calc';

const BOM = '﻿';

function linear(name: string, length: string, quantity: string): TypedCutListEntry {
  return { id: 1, name, length, quantity };
}

/** `measures` are the Length, the Width and the quantity, as typed. */
function sheet(
  name: string,
  measures: readonly [string, string, string],
  followsGrain: boolean,
): TypedSheetCutListEntry {
  const [length, width, quantity] = measures;
  return { id: 1, name, length, width, quantity, followsGrain };
}

describe('writeCutListCsv, Linear', () => {
  it('writes English with commas, headers and the file name', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear('Shelf', '600', '2'), linear('Leg', '60 cm', '4')],
      language: 'en',
    });
    expect(file).toEqual({
      fileName: 'cut-list.csv',
      content: `${BOM}Name,Length,Quantity\r\nShelf,600,2\r\nLeg,60 cm,4\r\n`,
    });
  });

  it('writes Spanish with semicolons, headers and the file name', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear('Balda', '3 1/2"', '2')],
      language: 'es',
    });
    expect(file).toEqual({
      fileName: 'lista-de-piezas.csv',
      content: `${BOM}Nombre;Longitud;Cantidad\r\nBalda;"3 1/2""";2\r\n`,
    });
  });

  it('leaves out completely blank entries and keeps entries with errors as typed', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear('', '', ''), linear('', 'abc', '-1'), linear('  ', ' ', '')],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Quantity\r\n,abc,-1\r\n`);
  });

  it('writes only the header when every entry is blank', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear('', '', '')],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Quantity\r\n`);
  });

  it('quotes a field that holds the delimiter, a quote or a line break', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [
        linear('a,b', '1', '1'),
        linear('say "hi"', '1', '1'),
        linear('two\nlines', '1', '1'),
        linear('one\rtwo', '1', '1'),
      ],
      language: 'en',
    });
    expect(file.content).toBe(
      `${BOM}Name,Length,Quantity\r\n"a,b",1,1\r\n"say ""hi""",1,1\r\n"two\nlines",1,1\r\n"one\rtwo",1,1\r\n`,
    );
  });

  it('quotes by the delimiter of the language: a comma is plain in Spanish, a semicolon is not', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear('a,b', '2,5', '1'), linear('a;b', '1', '1')],
      language: 'es',
    });
    expect(file.content).toBe(`${BOM}Nombre;Longitud;Cantidad\r\na,b;2,5;1\r\n"a;b";1;1\r\n`);
  });

  it.each(['=', '+', '-', '@'])('writes a name starting with %s with a leading quote', (sign) => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear(`${sign}SUM(A1)`, '1', '1')],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Quantity\r\n'${sign}SUM(A1),1,1\r\n`);
  });

  it('does not touch a name that merely contains such a sign, or lengths and quantities', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear("it's a-b", '-5', '+1')],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Quantity\r\nit's a-b,-5,+1\r\n`);
  });

  it('writes a name already starting with quotes before such a sign with one more quote', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear("'=x", '1', '1'), linear("''+y", '1', '1'), linear("'z", '1', '1')],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Quantity\r\n''=x,1,1\r\n'''+y,1,1\r\n'z,1,1\r\n`);
  });

  it('protects a quoted name too', () => {
    const file = writeCutListCsv({
      cuttingType: 'linear',
      entries: [linear('=a,b', '1', '1')],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Quantity\r\n"'=a,b",1,1\r\n`);
  });
});

describe('writeCutListCsv, Sheet', () => {
  it('writes English with Width and Follows Grain as yes or empty', () => {
    const file = writeCutListCsv({
      cuttingType: 'sheet',
      entries: [
        sheet('Side', ['720', '560', '2'], true),
        sheet('Back', ['60 cm', '40 cm', '1'], false),
      ],
      language: 'en',
    });
    expect(file).toEqual({
      fileName: 'cut-list.csv',
      content: `${BOM}Name,Length,Width,Quantity,Follows Grain\r\nSide,720,560,2,yes\r\nBack,60 cm,40 cm,1,\r\n`,
    });
  });

  it('writes Spanish with sí for Follows Grain', () => {
    const file = writeCutListCsv({
      cuttingType: 'sheet',
      entries: [
        sheet('Lateral', ['720', '560', '2'], true),
        sheet('Fondo', ['1', '2', '3'], false),
      ],
      language: 'es',
    });
    expect(file).toEqual({
      fileName: 'lista-de-piezas.csv',
      content: `${BOM}Nombre;Longitud;Anchura;Cantidad;Sigue la veta\r\nLateral;720;560;2;sí\r\nFondo;1;2;3;\r\n`,
    });
  });

  it('leaves out blank entries (Follows Grain alone is not typed) and keeps entries with errors', () => {
    const file = writeCutListCsv({
      cuttingType: 'sheet',
      entries: [sheet('', ['', '', ''], true), sheet('', ['x', '', ''], false)],
      language: 'en',
    });
    expect(file.content).toBe(`${BOM}Name,Length,Width,Quantity,Follows Grain\r\n,x,,,\r\n`);
  });

  it('protects names and quotes fields as in Linear', () => {
    const file = writeCutListCsv({
      cuttingType: 'sheet',
      entries: [sheet('-x "y"', ['1', '2', '3'], false)],
      language: 'en',
    });
    expect(file.content).toBe(
      `${BOM}Name,Length,Width,Quantity,Follows Grain\r\n"'-x ""y""",1,2,3,\r\n`,
    );
  });
});

/** A Linear entry as read: name, Length and quantity. */
function read(name: string, length: string, quantity: string): CutListEntryTexts {
  return { name, length, quantity };
}

/** A Sheet entry as read; `measures` are the Length, the Width and the quantity. */
function readSheet(
  name: string,
  measures: readonly [string, string, string],
  followsGrain = false,
): SheetCutListEntryTexts {
  const [length, width, quantity] = measures;
  return { name, length, width, quantity, followsGrain };
}

describe('readCutListCsv, delimiter', () => {
  it('reads cells pasted from a spreadsheet, separated by tabs, with decimal commas', () => {
    expect(readCutListCsv('Name\tLength\tQuantity\nShelf\t2,5 cm\t2\n')).toEqual([
      read('Shelf', '2,5 cm', '2'),
    ]);
  });

  it('reads semicolons, with decimal commas', () => {
    expect(readCutListCsv('Nombre;Longitud;Cantidad\r\nBalda;2,5;3\r\n')).toEqual([
      read('Balda', '2,5', '3'),
    ]);
  });

  it('reads commas, with decimal commas in quoted fields', () => {
    expect(readCutListCsv('Name,Length,Quantity\nShelf,"2,5",2')).toEqual([
      read('Shelf', '2,5', '2'),
    ]);
  });

  it('takes tabs over semicolons and commas', () => {
    expect(readCutListCsv('Shelf; top, left\t600\t2')).toEqual([
      read('Shelf; top, left', '600', '2'),
    ]);
  });

  it('takes semicolons over commas', () => {
    expect(readCutListCsv('Balda, alta;2,5;3')).toEqual([read('Balda, alta', '2,5', '3')]);
  });

  it('detects it after blank lines, even lines of empty cells', () => {
    expect(readCutListCsv('\t\t\n  \nName;Length\nShelf;2,5')).toEqual([read('Shelf', '2,5', '1')]);
  });

  it('detects it on the first line only, ended by CR too', () => {
    expect(readCutListCsv('Shelf,600\rLeg\t700')).toEqual([
      read('Shelf', '600', '1'),
      read('Leg\t700', '', '1'),
    ]);
  });

  it('detects it on the first line that is not empty, outside quotes', () => {
    expect(readCutListCsv('\n  \n"Name;Part",Length\nShelf;top,600')).toEqual([
      read('', '600', '1'),
    ]);
  });
});

describe('readCutListCsv, quoting (RFC 4180)', () => {
  it('reads a quoted field holding the delimiter, doubled quotes and line breaks', () => {
    expect(readCutListCsv('Name,Length,Quantity\r\n"a,b ""c""\r\nd",600,2\r\n')).toEqual([
      read('a,b "c"\r\nd', '600', '2'),
    ]);
  });

  it('reads an empty quoted field and quoted headers', () => {
    expect(readCutListCsv('"Name","Length","Quantity"\n"Shelf",600,""\n"",700,2')).toEqual([
      read('Shelf', '600', ''),
      read('', '700', '2'),
    ]);
  });

  it('reads a doubled quote at the end of a quoted field', () => {
    expect(readCutListCsv('Name,Length\n"x""",600')).toEqual([read('x"', '600', '1')]);
  });

  it('reads a quoted field that never closes to the end of the text', () => {
    expect(readCutListCsv('Length,Name\n600,"shelf\nleg,700')).toEqual([
      read('shelf\nleg,700', '600', '1'),
    ]);
  });

  it('keeps a quote inside an unquoted field, as in inches', () => {
    expect(readCutListCsv('Shelf\t3 1/2"\t2')).toEqual([read('Shelf', '3 1/2"', '2')]);
  });

  it('keeps what follows a closing quote in the same field', () => {
    expect(readCutListCsv('Name,Length\n"3 1/2"" wide" top,600')).toEqual([
      read('3 1/2" wide top', '600', '1'),
    ]);
  });

  it('reads lines ended by CR LF, LF or CR', () => {
    expect(readCutListCsv('Name,Length\rA,1\nB,2\r\nC,3\r')).toEqual([
      read('A', '1', '1'),
      read('B', '2', '1'),
      read('C', '3', '1'),
    ]);
  });

  it('ignores a byte order mark at the start', () => {
    expect(readCutListCsv('﻿Name,Length\nA,1')).toEqual([read('A', '1', '1')]);
    expect(readCutListCsv('﻿Shelf,600')).toEqual([read('Shelf', '600', '1')]);
  });
});

describe('readCutListCsv, columns', () => {
  it.each(['name', 'part', 'nombre', 'pieza'])('recognises %s as the name', (header) => {
    expect(readCutListCsv(`Length,${header}\n600,Shelf`)).toEqual([read('Shelf', '600', '1')]);
  });

  it.each(['length', 'longitud', 'largo'])('recognises %s as the Length', (header) => {
    expect(readCutListCsv(`Name,${header}\nShelf,600`)).toEqual([read('Shelf', '600', '1')]);
  });

  it.each(['quantity', 'qty', 'cantidad', 'uds'])('recognises %s as the quantity', (header) => {
    expect(readCutListCsv(`${header},Length\n3,600`)).toEqual([read('', '600', '3')]);
  });

  it('recognises headers whatever their case and surrounding blanks', () => {
    expect(readCutListCsv(' PIEZA ;  Largo;UDS \nBalda;600;2')).toEqual([
      read('Balda', '600', '2'),
    ]);
  });

  it('reads the first of two columns with the same header', () => {
    expect(readCutListCsv('Length,Name,Largo\n600,Shelf,700')).toEqual([read('Shelf', '600', '1')]);
  });

  it('ignores unknown columns', () => {
    expect(
      readCutListCsv('Material,Name,Thickness,Length,Quantity,Notes\nOak,Shelf,18,600,2,x'),
    ).toEqual([read('Shelf', '600', '2')]);
  });

  it('ignores the Width and Follows Grain columns', () => {
    expect(readCutListCsv('Name,Length,Width,Quantity,Follows Grain\nA,1,2,3,yes')).toEqual([
      read('A', '1', '3'),
    ]);
  });

  it('reads columns by position when no header is recognised: name, Length, quantity', () => {
    expect(readCutListCsv('Shelf,600,2,ignored\nLeg,700,4')).toEqual([
      read('Shelf', '600', '2'),
      read('Leg', '700', '4'),
    ]);
  });

  it('reads an unrecognised first row as a Part', () => {
    expect(readCutListCsv('Item,Size\nShelf,600')).toEqual([
      read('Item', 'Size', '1'),
      read('Shelf', '600', '1'),
    ]);
  });
});

describe('readCutListCsv, cells', () => {
  it('keeps Length cells as typed, even those that cannot be read', () => {
    expect(readCutListCsv('Name,Length,Quantity\nA,3 1/2",2\nB,abc,-1\nC, 60 cm ,x')).toEqual([
      read('A', '3 1/2"', '2'),
      read('B', 'abc', '-1'),
      read('C', ' 60 cm ', 'x'),
    ]);
  });

  it('counts every row as 1 when there is no quantity column', () => {
    expect(readCutListCsv('Name,Length\nA,600\nB,700')).toEqual([
      read('A', '600', '1'),
      read('B', '700', '1'),
    ]);
  });

  it('leaves the quantity empty for an empty or missing cell in a quantity column', () => {
    expect(readCutListCsv('Name,Length,Quantity\nA,600,\nB,700')).toEqual([
      read('A', '600', ''),
      read('B', '700', ''),
    ]);
  });

  it('has a quantity column by position when any row reaches it', () => {
    expect(readCutListCsv('A,600\nB,700,3')).toEqual([read('A', '600', ''), read('B', '700', '3')]);
  });

  it('skips empty rows, blank or of empty cells', () => {
    expect(readCutListCsv('Name,Length\n\nA,1\n,\n  ,  \n\t\nB,2\n\n')).toEqual([
      read('A', '1', '1'),
      read('B', '2', '1'),
    ]);
  });

  it('keeps a row with only a name', () => {
    expect(readCutListCsv('Name,Length,Quantity\nShelf,,')).toEqual([read('Shelf', '', '')]);
  });

  it.each(['=', '+', '-', '@'])('removes a leading quote before %s in a name', (sign) => {
    expect(readCutListCsv(`Name,Length\n'${sign}SUM(A1),600`)).toEqual([
      read(`${sign}SUM(A1)`, '600', '1'),
    ]);
  });

  it('keeps a leading quote before anything else, a second quote, and quotes in lengths', () => {
    expect(readCutListCsv("Name,Length,Quantity\n'top,'=1,'+2\n''=x,1,1\nx'=y,1,1")).toEqual([
      read("'top", "'=1", "'+2"),
      read("'=x", '1', '1'),
      read("x'=y", '1', '1'),
    ]);
  });
});

describe('readCutListCsv, unreadable', () => {
  it.each([
    ['nothing', ''],
    ['only blanks and empty rows', ' \n\t\n,,\n'],
    ['only a header', 'Name,Length,Quantity\r\n'],
    ['no Length column', 'Name,Quantity\nShelf,2'],
    ['a single column', 'Shelf\nLeg'],
  ])('is unreadable with %s', (_, text) => {
    expect(readCutListCsv(text)).toBeUndefined();
  });
});

describe('readSheetCutListCsv', () => {
  it('reads every column by header, in any order', () => {
    expect(
      readSheetCutListCsv('Follows Grain\tQuantity\tWidth\tLength\tName\nyes\t2\t560\t720\tSide'),
    ).toEqual([readSheet('Side', ['720', '560', '2'], true)]);
  });

  it('reads Spanish headers with decimal commas', () => {
    expect(
      readSheetCutListCsv('Nombre;Longitud;Anchura;Cantidad;Sigue la veta\nLateral;72,5;56;2;sí'),
    ).toEqual([readSheet('Lateral', ['72,5', '56', '2'], true)]);
  });

  it.each(['width', 'anchura', 'ancho'])('recognises %s as the Width', (header) => {
    expect(readSheetCutListCsv(`Length,${header}\n720,560`)).toEqual([
      readSheet('', ['720', '560', '1']),
    ]);
  });

  it.each(['grain', 'follows grain', 'veta', 'sigue la veta'])(
    'recognises %s as Follows Grain',
    (header) => {
      expect(readSheetCutListCsv(`Length,Width,${header}\n720,560,yes`)).toEqual([
        readSheet('', ['720', '560', '1'], true),
      ]);
    },
  );

  it.each(['sí', 'si', 'yes', 'y', 'true', '1', 'x', '✓', 'SÍ', 'Yes', 'TRUE', 'X', ' y '])(
    'reads %s as Follows Grain',
    (cell) => {
      expect(readSheetCutListCsv(`Length,Width,Grain\n720,560,${cell}`)).toEqual([
        readSheet('', ['720', '560', '1'], true),
      ]);
    },
  );

  it.each(['no', 'n', 'false', '0', '', 'yes!', 'xx', '2'])(
    'reads %s as not Following Grain',
    (cell) => {
      expect(readSheetCutListCsv(`Length,Width,Grain\n720,560,${cell}`)).toEqual([
        readSheet('', ['720', '560', '1'], false),
      ]);
    },
  );

  it('does not Follow Grain with no grain column, nor for a missing cell', () => {
    expect(readSheetCutListCsv('Name,Length,Width\nA,1,2')).toEqual([
      readSheet('A', ['1', '2', '1']),
    ]);
    expect(readSheetCutListCsv('Name,Length,Width,Quantity,Grain\nA,1,2,3')).toEqual([
      readSheet('A', ['1', '2', '3']),
    ]);
  });

  it('reads columns by position: name, Length, Width, quantity, Follows Grain', () => {
    expect(readSheetCutListCsv('Side,720,560,2,x\nBack,700,500')).toEqual([
      readSheet('Side', ['720', '560', '2'], true),
      readSheet('Back', ['700', '500', ''], false),
    ]);
  });

  it('counts every row as 1 when no row reaches the quantity by position', () => {
    expect(readSheetCutListCsv('Side,720,560')).toEqual([readSheet('Side', ['720', '560', '1'])]);
  });

  it('skips empty rows and removes a leading quote before a formula sign in a name', () => {
    expect(readSheetCutListCsv("Name,Length,Width\n,,\n'=Side,1,2\n")).toEqual([
      readSheet('=Side', ['1', '2', '1']),
    ]);
  });

  it.each([
    ['nothing', ''],
    ['only a header', 'Name,Length,Width,Quantity,Follows Grain\n'],
    ['no Length column', 'Name,Width\nA,2'],
    ['no Width column', 'Name,Length,Quantity\nA,1,2'],
    ['two columns by position', 'A,1\nB,2'],
  ])('is unreadable with %s', (_, text) => {
    expect(readSheetCutListCsv(text)).toBeUndefined();
  });
});

describe('the Cut List CSV, round trip', () => {
  const linearEntries: TypedCutListEntry[] = [
    { id: 1, name: '=leg', length: '60 cm', quantity: '2' },
    { id: 2, name: '', length: '', quantity: '' },
    { id: 3, name: 'rail, long; "top"\nleft', length: '2,5', quantity: '' },
    { id: 4, name: "'+x", length: '3 1/2"', quantity: '-1' },
    { id: 5, name: 'abc', length: 'abc', quantity: '4' },
  ];

  const sheetEntries: TypedSheetCutListEntry[] = [
    { id: 1, name: 'Side', length: '720', width: '560,5', quantity: '2', followsGrain: true },
    { id: 2, name: '', length: '', width: '', quantity: '', followsGrain: true },
    { id: 3, name: '@back', length: '3\' 4"', width: 'x', quantity: '', followsGrain: false },
  ];

  it.each(['en', 'es'] as const)('gives back the same Linear Cut List in %s', (language) => {
    const file = writeCutListCsv({ cuttingType: 'linear', entries: linearEntries, language });

    // The blank entry is left out.
    expect(readCutListCsv(file.content)).toEqual([
      read('=leg', '60 cm', '2'),
      read('rail, long; "top"\nleft', '2,5', ''),
      read("'+x", '3 1/2"', '-1'),
      read('abc', 'abc', '4'),
    ]);
  });

  it.each(['en', 'es'] as const)('gives back the same Sheet Cut List in %s', (language) => {
    const file = writeCutListCsv({ cuttingType: 'sheet', entries: sheetEntries, language });

    // The blank entry, which only Follows Grain, is left out.
    expect(readSheetCutListCsv(file.content)).toEqual([
      readSheet('Side', ['720', '560,5', '2'], true),
      readSheet('@back', ['3\' 4"', 'x', ''], false),
    ]);
  });
});
