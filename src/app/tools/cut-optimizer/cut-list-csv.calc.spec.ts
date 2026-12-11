import { describe, expect, it } from 'vitest';
import type { TypedCutListEntry } from './cut-list-entry.calc';
import { writeCutListCsv } from './cut-list-csv.calc';
import type { TypedSheetCutListEntry } from './sheet-cut-list-entry.calc';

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
