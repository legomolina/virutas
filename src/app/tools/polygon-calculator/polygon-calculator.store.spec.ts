import { TestBed } from '@angular/core/testing';
import { PolygonCalculatorStore } from './polygon-calculator.store';

function snapshot(store: PolygonCalculatorStore): string[] {
  return [
    store.finishedShape(),
    store.arcAngle(),
    store.segments(),
    store.givenLength(),
    store.length(),
    store.width(),
    store.outerDiameter(),
    store.innerDiameter(),
  ];
}

describe('PolygonCalculatorStore', () => {
  it('opens on a closed Polygon of 6 Segments, the Outer Length given and the lengths empty', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    expect(snapshot(store)).toEqual(['polygon', '360', '6', 'outer', '', '', '', '']);
  });

  it('keeps what was typed and the length chosen', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    store.setArcAngle('180');
    store.setSegments('4');
    store.setGivenLength('inner');
    store.setLength('242.26 mm');
    store.setWidth('50 mm');

    expect(snapshot(store)).toEqual(['polygon', '180', '4', 'inner', '242.26 mm', '50 mm', '', '']);
  });

  it('keeps the Finished Shape and the diameters typed for a Circle', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    store.setFinishedShape('circle');
    store.setOuterDiameter('300 mm');
    store.setInnerDiameter('200 mm');

    expect(snapshot(store)).toEqual(['circle', '360', '6', 'outer', '', '', '300 mm', '200 mm']);
  });

  it('opens on the Flat Assembly and keeps the one chosen', () => {
    const store = TestBed.inject(PolygonCalculatorStore);

    expect(store.assembly()).toBe('flat');

    store.setAssembly('upright');

    expect(store.assembly()).toBe('upright');
  });

  it('opens on the starting figure again in a fresh app', () => {
    const store = TestBed.inject(PolygonCalculatorStore);
    store.setSegments('12');
    store.setFinishedShape('circle');
    TestBed.resetTestingModule();

    const fresh = TestBed.inject(PolygonCalculatorStore);
    expect([fresh.segments(), fresh.finishedShape()]).toEqual(['6', 'polygon']);
  });
});
