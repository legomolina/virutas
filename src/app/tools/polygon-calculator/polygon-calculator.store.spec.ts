import { TestBed } from '@angular/core/testing';
import { PolygonCalculatorStore } from './polygon-calculator.store';

function snapshot(store: PolygonCalculatorStore): string[] {
  return [store.arcAngle(), store.segments(), store.givenLength(), store.length(), store.width()];
}

describe('PolygonCalculatorStore', () => {
  it('opens on a closed figure of 6 Segments, the Outer Length given and the lengths empty', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    expect(snapshot(store)).toEqual(['360', '6', 'outer', '', '']);
  });

  it('keeps what was typed and the length chosen', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    store.setArcAngle('180');
    store.setSegments('4');
    store.setGivenLength('inner');
    store.setLength('242.26 mm');
    store.setWidth('50 mm');

    expect(snapshot(store)).toEqual(['180', '4', 'inner', '242.26 mm', '50 mm']);
  });

  it('opens on the Flat Assembly and keeps the one chosen', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    expect(store.assembly()).toBe('flat');

    store.setAssembly('upright');

    expect(store.assembly()).toBe('upright');
  });

  it('opens on the starting figure again in a fresh app', () => {
    TestBed.inject(PolygonCalculatorStore).setSegments('12');
    TestBed.resetTestingModule();

    expect(TestBed.inject(PolygonCalculatorStore).segments()).toBe('6');
  });
});
