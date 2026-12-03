// Wall-clock budget for planCuts. It lives outside `*.calc.spec.ts` on purpose:
// Stryker instruments the code it mutates and runs those specs several times
// slower, so a timing check there fails at random (#124). Here it runs through
// `ng test` against the uninstrumented code.
import { planCuts } from './cut-optimizer.calc';
import { planSheetCuts } from './sheet-cutting.calc';

describe('planCuts performance', () => {
  it.each(['fewest-stock', 'largest-offcut'] as const)(
    'plans about 100 Parts with the %s Strategy well under a second',
    (strategy) => {
      const cutList = Array.from({ length: 20 }, (_, index) => ({
        lengthMillimetres: 150 + index * 47,
        quantity: 5,
      }));

      const started = performance.now();
      const result = planCuts({
        settings: {
          kerfMillimetres: 3,
          trimMillimetres: 0,
          minimumOffcutLengthMillimetres: 300,
          strategy,
        },
        stock: [
          { lengthMillimetres: 2400 },
          { lengthMillimetres: 3000 },
          { lengthMillimetres: 1200, quantity: 4 },
        ],
        cutList,
      });
      const elapsed = performance.now() - started;

      expect(result.unplacedParts).toEqual([]);
      expect(elapsed).toBeLessThan(500);
    },
  );
});

describe('planSheetCuts performance', () => {
  it.each(['fewest-stock', 'largest-offcut', 'simplest-cutting'] as const)(
    'plans about 100 Parts with the %s Strategy well under a second',
    (strategy) => {
      const cutList = Array.from({ length: 20 }, (_, index) => ({
        lengthMillimetres: 200 + index * 53,
        widthMillimetres: 120 + ((index * 37) % 400),
        quantity: 5,
        followsGrain: index % 3 === 0,
      }));

      const started = performance.now();
      const result = planSheetCuts({
        settings: {
          kerfMillimetres: 3,
          trimMillimetres: 10,
          minimumOffcutLengthMillimetres: 300,
          minimumOffcutWidthMillimetres: 100,
          strategy,
        },
        stock: [
          { lengthMillimetres: 2440, widthMillimetres: 1220 },
          { lengthMillimetres: 2800, widthMillimetres: 2070 },
          { lengthMillimetres: 1200, widthMillimetres: 600, quantity: 3 },
        ],
        cutList,
      });
      const elapsed = performance.now() - started;

      expect(result.unplacedParts).toEqual([]);
      expect(elapsed).toBeLessThan(500);
    },
  );
});
