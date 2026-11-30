import { emptySheetCutListEntry, readSheetCutListEntry } from './sheet-cut-list-entry.calc';

const SIDE = {
  name: 'side',
  length: '720 mm',
  width: '560 mm',
  quantity: '2',
  followsGrain: false,
};

describe('readSheetCutListEntry', () => {
  it('reads a named Part with its Length, Width and quantity, free to turn', () => {
    expect(readSheetCutListEntry(SIDE, 'metric')).toStrictEqual({
      errors: {},
      entry: {
        name: 'side',
        lengthMillimetres: 720,
        widthMillimetres: 560,
        quantity: 2,
        followsGrain: false,
      },
    });
  });

  it('reads a Part that Follows Grain', () => {
    expect(readSheetCutListEntry({ ...SIDE, followsGrain: true }, 'metric').entry).toStrictEqual({
      name: 'side',
      lengthMillimetres: 720,
      widthMillimetres: 560,
      quantity: 2,
      followsGrain: true,
    });
  });

  it('reads a Part without a name, and trims the blanks around one', () => {
    expect(readSheetCutListEntry({ ...SIDE, name: '  ' }, 'metric').entry).toStrictEqual({
      lengthMillimetres: 720,
      widthMillimetres: 560,
      quantity: 2,
      followsGrain: false,
    });
    expect(readSheetCutListEntry({ ...SIDE, name: ' shelf ' }, 'metric').entry?.name).toBe('shelf');
  });

  it('reads bare numbers in the preferred Unit System', () => {
    expect(
      readSheetCutListEntry({ ...SIDE, length: '30', width: '11 1/4' }, 'imperial').entry,
    ).toMatchObject({ lengthMillimetres: 762, widthMillimetres: 285.75 });
  });

  it.each([
    ['5oo', 'unreadable'],
    ['0', 'not-positive'],
    ['-560', 'not-positive'],
  ] as const)('flags the Width %j as %s, on the Width only', (width, error) => {
    expect(readSheetCutListEntry({ ...SIDE, width }, 'metric')).toStrictEqual({
      errors: { width: error },
    });
  });

  it('flags the Length, the Width and the quantity each on its own field', () => {
    expect(
      readSheetCutListEntry({ ...SIDE, length: '0', width: 'wide', quantity: '1.5' }, 'metric'),
    ).toStrictEqual({
      errors: { length: 'not-positive', width: 'unreadable', quantity: 'not-positive-integer' },
    });
  });

  it.each(['length', 'width', 'quantity'] as const)(
    'has no entry and no error while the %s is empty',
    (key) => {
      expect(readSheetCutListEntry({ ...SIDE, [key]: '' }, 'metric')).toStrictEqual({
        errors: {},
      });
    },
  );
});

describe('emptySheetCutListEntry', () => {
  it('is the first entry, with id 1, when there is none, and does not Follow Grain', () => {
    expect(emptySheetCutListEntry([])).toStrictEqual({
      id: 1,
      name: '',
      length: '',
      width: '',
      quantity: '',
      followsGrain: false,
    });
  });

  it('takes an id after the highest in use, so no id is reused', () => {
    expect(emptySheetCutListEntry([{ ...SIDE, id: 7 }]).id).toBe(8);
  });
});
