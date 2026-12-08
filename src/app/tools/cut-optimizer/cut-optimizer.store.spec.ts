import { TestBed } from '@angular/core/testing';
import { SettingsStore } from '../../core/settings/settings-store';
import { translocoTesting } from '../../../testing/transloco-testing';
import type { CutOptimizerInput } from './cut-optimizer.calc';
import { planCuts } from './cut-optimizer.calc';
import { CutOptimizerStore } from './cut-optimizer.store';
import type { SheetCutOptimizerInput } from './sheet-cutting.calc';
import { planSheetCuts } from './sheet-cutting.calc';

/** Two 720 mm legs from one 2400 mm Stock. */
const legs: CutOptimizerInput = {
  stock: [{ lengthMillimetres: 2400 }],
  cutList: [{ name: 'leg', lengthMillimetres: 720, quantity: 2 }],
  settings: {
    kerfMillimetres: 3,
    trimMillimetres: 0,
    minimumOffcutLengthMillimetres: 300,
    strategy: 'fewest-stock',
  },
};

describe('CutOptimizerStore', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [translocoTesting()] });
  });

  it('starts with one empty Stock entry, one empty Part, the defaults and no Cutting Plan', () => {
    const store = TestBed.inject(CutOptimizerStore);

    expect({
      stock: store.stock(),
      cutList: store.cutList(),
      jobSettingsEdits: store.jobSettingsEdits(),
      strategy: store.strategy(),
      generated: store.generated(),
    }).toEqual({
      stock: [{ id: 1, length: '', quantity: '' }],
      cutList: [{ id: 1, name: '', length: '', quantity: '' }],
      jobSettingsEdits: {},
      strategy: 'fewest-stock',
      generated: undefined,
    });
  });

  it('keeps the Stock, the Cut List and the job settings changed in this job', () => {
    const store = TestBed.inject(CutOptimizerStore);

    store.setStock([
      { id: 1, length: '2400', quantity: '' },
      { id: 3, length: '1200 mm', quantity: '2' },
    ]);
    store.setCutList([{ id: 2, name: 'leg', length: '720', quantity: '4' }]);
    store.setJobSettingsEdits({ kerf: '2.5 mm' });

    expect({
      stock: store.stock(),
      cutList: store.cutList(),
      jobSettingsEdits: store.jobSettingsEdits(),
    }).toEqual({
      stock: [
        { id: 1, length: '2400', quantity: '' },
        { id: 3, length: '1200 mm', quantity: '2' },
      ],
      cutList: [{ id: 2, name: 'leg', length: '720', quantity: '4' }],
      jobSettingsEdits: { kerf: '2.5 mm' },
    });
  });

  it('keeps the last Cutting Plan with the input it was generated from', () => {
    const store = TestBed.inject(CutOptimizerStore);
    const plan = planCuts(legs);

    store.keepCuttingPlan(plan, legs, store.inputSnapshot());

    expect(store.generated()).toMatchObject({ cuttingType: 'linear', plan, input: legs });
  });

  describe('when the Unit System changes', () => {
    function metricStore(): { store: CutOptimizerStore; settings: SettingsStore } {
      const settings = TestBed.inject(SettingsStore);
      settings.setUnitSystem('metric');
      settings.setImperialPrecision(16);
      return { store: TestBed.inject(CutOptimizerStore), settings };
    }

    it('converts the Stock, the Cut List and the job settings changed in a Linear job', () => {
      const { store, settings } = metricStore();
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      store.setCutList([{ id: 2, name: 'leg', length: '600', quantity: '2' }]);
      store.setJobSettingsEdits({ kerf: '3.2' });

      settings.setUnitSystem('imperial');

      expect({
        stock: store.stock(),
        cutList: store.cutList(),
        jobSettingsEdits: store.jobSettingsEdits(),
      }).toEqual({
        // 2440 mm = 96.063" and 600 mm = 23.622", to the nearest 1/16"; 3.2 mm = 0.126", so 1/8".
        stock: [{ id: 1, length: '96 1/16"', quantity: '' }],
        cutList: [{ id: 2, name: 'leg', length: '23 5/8"', quantity: '2' }],
        jobSettingsEdits: { kerf: '1/8"' },
      });
    });

    it('converts the Stock and the Cut List of a Sheet job', () => {
      const { store, settings } = metricStore();
      store.startJob('sheet');
      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '3' }]);
      store.setSheetCutList([
        { id: 2, name: 'side', length: '600', width: 'wide', quantity: '2', followsGrain: true },
      ]);

      settings.setUnitSystem('imperial');

      expect({ sheetStock: store.sheetStock(), sheetCutList: store.sheetCutList() }).toEqual({
        // 1220 mm = 48.031", to the nearest 1/16"; `wide` is not a length, so it stays.
        sheetStock: [{ id: 1, length: '96 1/16"', width: '48 1/16"', quantity: '3' }],
        sheetCutList: [
          {
            id: 2,
            name: 'side',
            length: '23 5/8"',
            width: 'wide',
            quantity: '2',
            followsGrain: true,
          },
        ],
      });
    });

    it('writes the lengths at the Imperial precision and in the language chosen in Settings', () => {
      const { store, settings } = metricStore();
      settings.setImperialPrecision(8);
      settings.setLanguage('es');
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      settings.setUnitSystem('imperial');
      // 2440 mm = 96.063" = 768.5 eighths, so 96 1/8" (it would be 96 1/16" at 1/16").
      expect(store.stock()).toEqual([{ id: 1, length: '96 1/8"', quantity: '' }]);
      store.setCutList([{ id: 2, name: '', length: '23 5/8', quantity: '1' }]);

      settings.setUnitSystem('metric');

      // 23 5/8" = 600.075 mm, with the Spanish decimal comma.
      expect(store.cutList()).toEqual([{ id: 2, name: '', length: '600,1 mm', quantity: '1' }]);
    });

    it('leaves the Job and its Cutting Plan alone when only the precision or the language changes afterwards', () => {
      const { store, settings } = metricStore();
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      settings.setUnitSystem('imperial');
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());

      settings.setImperialPrecision(8);
      settings.setLanguage('es');

      expect({ stock: store.stock(), outOfDate: store.outOfDate() }).toEqual({
        stock: [{ id: 1, length: '96 1/16"', quantity: '' }],
        outOfDate: false,
      });
    });

    it('converts lengths converted before, and those typed since, when it changes back', () => {
      const { store, settings } = metricStore();
      store.setStock([{ id: 1, length: '2440', quantity: '' }]);
      settings.setUnitSystem('imperial');
      expect(store.stock()).toEqual([{ id: 1, length: '96 1/16"', quantity: '' }]);
      store.setCutList([{ id: 2, name: '', length: '24', quantity: '1' }]);

      settings.setUnitSystem('metric');

      expect({ stock: store.stock(), cutList: store.cutList() }).toEqual({
        // 96 1/16" = 2439.9875 mm and 24" = 609.6 mm, to the nearest tenth of a millimetre.
        stock: [{ id: 1, length: '2440 mm', quantity: '' }],
        cutList: [{ id: 2, name: '', length: '609.6 mm', quantity: '1' }],
      });
    });
  });

  describe('out of date', () => {
    function withPlan(): CutOptimizerStore {
      const store = TestBed.inject(CutOptimizerStore);
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());
      return store;
    }

    it('is not out of date with no Cutting Plan', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);

      expect(store.outOfDate()).toBe(false);
    });

    it('is up to date right after a Cutting Plan is kept', () => {
      expect(withPlan().outOfDate()).toBe(false);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'the Stock',
        (store): void => {
          store.setStock([{ id: 1, length: '1200', quantity: '' }]);
        },
      ],
      [
        'the Cut List',
        (store): void => {
          store.setCutList([{ id: 1, name: '', length: '300', quantity: '1' }]);
        },
      ],
      [
        'a job setting',
        (store): void => {
          store.setJobSettingsEdits({ kerf: '4' });
        },
      ],
      [
        'the Strategy',
        (store): void => {
          store.setStrategy('largest-offcut');
        },
      ],
      [
        'a default',
        (): void => {
          TestBed.inject(SettingsStore).setCutOptimizerKerf(2);
        },
      ],
      [
        'the Unit System',
        (): void => {
          TestBed.inject(SettingsStore).setUnitSystem('imperial');
        },
      ],
    ])('is out of date once %s changes', (_, change): void => {
      TestBed.inject(SettingsStore).setUnitSystem('metric');
      const store = withPlan();

      change(store);

      expect(store.outOfDate()).toBe(true);
    });

    it('stays up to date when only the Imperial precision changes, since it only changes how lengths are shown', () => {
      const store = withPlan();

      TestBed.inject(SettingsStore).setImperialPrecision(8);

      expect(store.outOfDate()).toBe(false);
    });

    it('is out of date when the input changed while the plan was built', () => {
      const store = TestBed.inject(CutOptimizerStore);
      const generatedFrom = store.inputSnapshot();
      store.setJobSettingsEdits({ kerf: '4' });

      store.keepCuttingPlan(planCuts(legs), legs, generatedFrom);

      expect(store.outOfDate()).toBe(true);
    });

    it('is not out of date once the Cutting Plan is dropped', () => {
      const store = withPlan();
      store.setStock([{ id: 1, length: '1200', quantity: '' }]);

      store.dropCuttingPlan();

      expect([store.generated(), store.outOfDate()]).toEqual([undefined, false]);
    });
  });

  describe('a Sheet Cutting Plan', () => {
    /** A 720 × 560 mm side from one 2440 × 1220 mm sheet. */
    const side: SheetCutOptimizerInput = {
      stock: [{ lengthMillimetres: 2440, widthMillimetres: 1220 }],
      cutList: [{ lengthMillimetres: 720, widthMillimetres: 560, quantity: 1, followsGrain: true }],
      settings: {
        kerfMillimetres: 3,
        trimMillimetres: 10,
        minimumOffcutLengthMillimetres: 300,
        minimumOffcutWidthMillimetres: 200,
        strategy: 'fewest-stock',
      },
    };

    function withSheetPlan(plan = planSheetCuts(side)): CutOptimizerStore {
      TestBed.inject(SettingsStore).setUnitSystem('metric');
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');
      store.keepSheetCuttingPlan(plan, side, store.inputSnapshot());
      return store;
    }

    it('is kept as a Sheet plan with the input it was generated from', () => {
      const plan = planSheetCuts(side);
      const store = withSheetPlan(plan);

      expect(store.generated()?.cuttingType).toBe('sheet');
      expect(store.generated()?.plan).toBe(plan);
      expect(store.generated()?.input).toBe(side);
      expect(store.outOfDate()).toBe(false);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'the Sheet Stock',
        (store): void => {
          store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '' }]);
        },
      ],
      [
        'the Sheet Cut List',
        (store): void => {
          store.setSheetCutList([
            { id: 1, name: '', length: '720', width: '560', quantity: '1', followsGrain: false },
          ]);
        },
      ],
      [
        'a job setting',
        (store): void => {
          store.setJobSettingsEdits({ minimumOffcutWidth: '250' });
        },
      ],
      [
        'a Sheet default',
        (): void => {
          TestBed.inject(SettingsStore).setSheetCutOptimizerDefault('minimumOffcutWidth', 150);
        },
      ],
    ])('is out of date once %s changes', (_, change): void => {
      const store = withSheetPlan();

      change(store);

      expect(store.outOfDate()).toBe(true);
    });

    it('stays up to date when a Linear default changes, since a Sheet job does not use it', () => {
      const store = withSheetPlan();

      TestBed.inject(SettingsStore).setCutOptimizerKerf(2);

      expect(store.outOfDate()).toBe(false);
    });

    it('is gone once a new job starts', () => {
      const store = withSheetPlan();

      store.startJob('linear');

      expect(store.generated()).toBeUndefined();
    });
  });

  describe('Cutting Type', () => {
    it('starts on Linear when none was chosen before', () => {
      expect(TestBed.inject(CutOptimizerStore).cuttingType()).toBe('linear');
    });

    it('starts on the Cutting Type chosen last, with one empty Sheet Stock entry and Part', () => {
      TestBed.inject(SettingsStore).setCuttingType('sheet');

      const store = TestBed.inject(CutOptimizerStore);

      expect({
        cuttingType: store.cuttingType(),
        sheetStock: store.sheetStock(),
        sheetCutList: store.sheetCutList(),
      }).toEqual({
        cuttingType: 'sheet',
        sheetStock: [{ id: 1, length: '', width: '', quantity: '' }],
        sheetCutList: [
          { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: false },
        ],
      });
    });

    it('keeps the Sheet Stock and Cut List as typed', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '2' }]);
      store.setSheetCutList([
        { id: 1, name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true },
      ]);

      expect([store.sheetStock(), store.sheetCutList()]).toEqual([
        [{ id: 1, length: '2440', width: '1220', quantity: '2' }],
        [{ id: 1, name: 'side', length: '720', width: '560', quantity: '2', followsGrain: true }],
      ]);
    });

    it('starts a new job on the Cutting Type chosen, and remembers it for the next visit', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);
      store.setCutList([{ id: 2, name: 'leg', length: '720', quantity: '2' }]);
      store.setJobSettingsEdits({ kerf: '2' });
      store.setStrategy('largest-offcut');
      store.keepCuttingPlan(planCuts(legs), legs, store.inputSnapshot());

      store.startJob('sheet');

      expect({
        cuttingType: store.cuttingType(),
        stock: store.stock(),
        cutList: store.cutList(),
        jobSettingsEdits: store.jobSettingsEdits(),
        generated: store.generated(),
      }).toEqual({
        cuttingType: 'sheet',
        stock: [{ id: 1, length: '', quantity: '' }],
        cutList: [{ id: 1, name: '', length: '', quantity: '' }],
        jobSettingsEdits: {},
        generated: undefined,
      });
      expect(store.generated()).toBeUndefined();
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('sheet');
    });
  });

  describe('Strategy', () => {
    it('starts on Fewest Stock for both Cutting Types', () => {
      const store = TestBed.inject(CutOptimizerStore);

      expect([store.strategy(), store.sheetStrategy()]).toEqual(['fewest-stock', 'fewest-stock']);
    });

    it('starts on the Strategy last chosen for the Cutting Type', () => {
      TestBed.inject(SettingsStore).setLinearStrategy('largest-offcut');

      expect(TestBed.inject(CutOptimizerStore).strategy()).toBe('largest-offcut');
    });

    it('saves the Strategy chosen, and the next Job on that Cutting Type starts with it', () => {
      const store = TestBed.inject(CutOptimizerStore);

      store.setStrategy('largest-offcut');
      store.startJob('sheet');
      store.startJob('linear');

      expect(store.strategy()).toBe('largest-offcut');
      expect(TestBed.inject(SettingsStore).linearStrategy()).toBe('largest-offcut');
    });

    it('leaves the Sheet default alone when a Linear Strategy is chosen', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStrategy('largest-offcut');

      store.startJob('sheet');

      expect(store.sheetStrategy()).toBe('fewest-stock');
      expect(TestBed.inject(SettingsStore).sheetStrategy()).toBe('fewest-stock');
    });

    it('starts each new Job on the saved default, not on the Strategy of the Job before', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStrategy('largest-offcut');
      // Changed in another tab: only the saved default knows.
      TestBed.inject(SettingsStore).setLinearStrategy('fewest-stock');

      store.startJob('linear');

      expect(store.strategy()).toBe('fewest-stock');
    });
  });

  describe('Cutting Type, going back', () => {
    it('clears the Sheet job too when going back to Linear', () => {
      const store = TestBed.inject(CutOptimizerStore);
      // Typed before the Sheet job started: it must not come back with the new Linear job.
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);
      store.setCutList([{ id: 1, name: 'leg', length: '720', quantity: '2' }]);
      store.startJob('sheet');
      store.setSheetStock([{ id: 1, length: '2440', width: '1220', quantity: '' }]);
      store.setSheetCutList([
        { id: 1, name: '', length: '720', width: '560', quantity: '1', followsGrain: true },
      ]);
      store.setJobSettingsEdits({ minimumOffcutWidth: '100' });

      store.startJob('linear');

      expect({
        cuttingType: store.cuttingType(),
        stock: store.stock(),
        cutList: store.cutList(),
        sheetStock: store.sheetStock(),
        sheetCutList: store.sheetCutList(),
        jobSettingsEdits: store.jobSettingsEdits(),
      }).toEqual({
        cuttingType: 'linear',
        stock: [{ id: 1, length: '', quantity: '' }],
        cutList: [{ id: 1, name: '', length: '', quantity: '' }],
        sheetStock: [{ id: 1, length: '', width: '', quantity: '' }],
        sheetCutList: [
          { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: false },
        ],
        jobSettingsEdits: {},
      });
      expect(TestBed.inject(SettingsStore).cuttingType()).toBe('linear');
    });

    it('does not follow a Cutting Type chosen in another tab, which would drop what is typed', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([{ id: 1, length: '2400', quantity: '' }]);

      TestBed.inject(SettingsStore).setCuttingType('sheet');

      expect(store.cuttingType()).toBe('linear');
      expect(store.stock()).toEqual([{ id: 1, length: '2400', quantity: '' }]);
    });
  });

  describe('has entries', () => {
    it('is false for a new job', () => {
      expect(TestBed.inject(CutOptimizerStore).hasEntries()).toBe(false);
    });

    it('is false while every entry is blank, whatever the job settings', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.setStock([
        { id: 1, length: ' ', quantity: '' },
        { id: 2, length: '', quantity: '' },
      ]);
      store.setJobSettingsEdits({ kerf: '5' });

      expect(store.hasEntries()).toBe(false);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'a Stock entry',
        (store): void => {
          store.setStock([{ id: 1, length: '', quantity: '2' }]);
        },
      ],
      [
        'a Part',
        (store): void => {
          store.setCutList([{ id: 1, name: 'leg', length: '', quantity: '' }]);
        },
      ],
    ])('is true once %s of a Linear job is typed', (_, change) => {
      const store = TestBed.inject(CutOptimizerStore);

      change(store);

      expect(store.hasEntries()).toBe(true);
    });

    it.each<[string, (store: CutOptimizerStore) => void]>([
      [
        'a Stock entry',
        (store): void => {
          store.setSheetStock([{ id: 1, length: '', width: '1220', quantity: '' }]);
        },
      ],
      [
        'a Part',
        (store): void => {
          store.setSheetCutList([
            { id: 1, name: '', length: '', width: '', quantity: '1', followsGrain: false },
          ]);
        },
      ],
    ])('is true once %s of a Sheet job is typed', (_, change) => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      change(store);

      expect(store.hasEntries()).toBe(true);
    });

    it('does not count a blank Sheet Part that only Follows Grain', () => {
      const store = TestBed.inject(CutOptimizerStore);
      store.startJob('sheet');

      store.setSheetCutList([
        { id: 1, name: '', length: '', width: '', quantity: '', followsGrain: true },
      ]);

      expect(store.hasEntries()).toBe(false);
    });
  });

  it('starts a new job again in a fresh app', () => {
    const first = TestBed.inject(CutOptimizerStore);
    first.setStock([{ id: 1, length: '2400', quantity: '' }]);
    first.setCutList([{ id: 1, name: 'leg', length: '720', quantity: '2' }]);
    first.setJobSettingsEdits({ trim: '10 mm' });
    first.keepCuttingPlan(planCuts(legs), legs, first.inputSnapshot());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [translocoTesting()] });

    const store = TestBed.inject(CutOptimizerStore);

    expect({
      stock: store.stock(),
      cutList: store.cutList(),
      jobSettingsEdits: store.jobSettingsEdits(),
      generated: store.generated(),
    }).toEqual({
      stock: [{ id: 1, length: '', quantity: '' }],
      cutList: [{ id: 1, name: '', length: '', quantity: '' }],
      jobSettingsEdits: {},
      generated: undefined,
    });
  });
});
