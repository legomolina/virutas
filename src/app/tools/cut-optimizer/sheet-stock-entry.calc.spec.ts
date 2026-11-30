import { emptySheetStockEntry, readSheetStockEntry } from './sheet-stock-entry.calc';

describe('readSheetStockEntry', () => {
  it('reads a Length and a Width with an empty quantity as unlimited Stock', () => {
    expect(
      readSheetStockEntry({ length: '2440 mm', width: '1220 mm', quantity: '' }, 'metric'),
    ).toStrictEqual({
      errors: {},
      entry: { lengthMillimetres: 2440, widthMillimetres: 1220 },
    });
  });

  it('reads bare numbers in the preferred Unit System', () => {
    const reading = readSheetStockEntry({ length: '96', width: '48', quantity: '' }, 'imperial');

    expect(reading.errors).toStrictEqual({});
    expect(reading.entry?.lengthMillimetres).toBeCloseTo(2438.4, 9);
    expect(reading.entry?.widthMillimetres).toBeCloseTo(1219.2, 9);
    expect(reading.entry?.quantity).toBeUndefined();
  });

  it('reads a quantity as how many of that Stock there are', () => {
    expect(
      readSheetStockEntry({ length: '2440', width: '1220', quantity: ' 2 ' }, 'metric'),
    ).toStrictEqual({
      errors: {},
      entry: { lengthMillimetres: 2440, widthMillimetres: 1220, quantity: 2 },
    });
  });

  it('reads a Width longer than the Length, since the Length is along the grain', () => {
    expect(
      readSheetStockEntry({ length: '600', width: '1200', quantity: '' }, 'metric'),
    ).toStrictEqual({
      errors: {},
      entry: { lengthMillimetres: 600, widthMillimetres: 1200 },
    });
  });

  it.each([
    ['12oo', 'unreadable'],
    ['0', 'not-positive'],
    ['-1220', 'not-positive'],
  ] as const)('flags the Width %j as %s, on the Width only', (width, error) => {
    expect(readSheetStockEntry({ length: '2440', width, quantity: '1' }, 'metric')).toStrictEqual({
      errors: { width: error },
    });
  });

  it.each([
    ['24oo', 'unreadable'],
    ['0', 'not-positive'],
  ] as const)('flags the Length %j as %s, on the Length only', (length, error) => {
    expect(readSheetStockEntry({ length, width: '1220', quantity: '1' }, 'metric')).toStrictEqual({
      errors: { length: error },
    });
  });

  it('flags a quantity that is not a positive integer, on the quantity only', () => {
    expect(
      readSheetStockEntry({ length: '2440', width: '1220', quantity: '1.5' }, 'metric'),
    ).toStrictEqual({ errors: { quantity: 'not-positive-integer' } });
  });

  it('flags the Length, the Width and the quantity each on its own field', () => {
    expect(
      readSheetStockEntry({ length: 'abc', width: '0', quantity: '-2' }, 'metric'),
    ).toStrictEqual({
      errors: { length: 'unreadable', width: 'not-positive', quantity: 'not-positive-integer' },
    });
  });

  it('has no entry and no error while the Width is empty', () => {
    expect(
      readSheetStockEntry({ length: '2440', width: ' ', quantity: '' }, 'metric'),
    ).toStrictEqual({ errors: {} });
  });

  it('has no entry and no error while the Length is empty', () => {
    expect(
      readSheetStockEntry({ length: '', width: '1220', quantity: '' }, 'metric'),
    ).toStrictEqual({ errors: {} });
  });
});

describe('emptySheetStockEntry', () => {
  it('is the first entry, with id 1, when there is none', () => {
    expect(emptySheetStockEntry([])).toStrictEqual({ id: 1, length: '', width: '', quantity: '' });
  });

  it('takes an id after the highest in use, so no id is reused', () => {
    const entries = [
      { id: 3, length: '2440', width: '1220', quantity: '' },
      { id: 1, length: '1220', width: '610', quantity: '2' },
    ];

    expect(emptySheetStockEntry(entries)).toStrictEqual({
      id: 4,
      length: '',
      width: '',
      quantity: '',
    });
  });
});
