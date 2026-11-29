import { isSignal, isWritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { NewToast } from './toast-store';
import { ToastStore } from './toast-store';

const SAVED: NewToast = { title: { key: 'settings.reset.heading' }, variant: 'success' };

const NOT_FOUND: NewToast = {
  title: { key: 'notFound.title' },
  description: { key: 'notFound.explanation' },
  variant: 'error',
};

function titles(store: ToastStore): string[] {
  return store.toasts().map((toast) => toast.title.key);
}

describe('ToastStore', () => {
  let store: ToastStore;

  beforeEach(() => {
    store = TestBed.inject(ToastStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('starts with no toasts', () => {
    expect(store.toasts()).toEqual([]);
  });

  it('exposes its toasts read-only', () => {
    expect(isSignal(store.toasts)).toBe(true);
    expect(isWritableSignal(store.toasts)).toBe(false);
  });

  it('shows a toast with what it was given and the id it returns', () => {
    const id = store.show(NOT_FOUND);

    expect(store.toasts()).toEqual([{ ...NOT_FOUND, id }]);
  });

  it('stacks toasts oldest to newest, each with its own id', () => {
    const first = store.show(SAVED);
    const second = store.show(NOT_FOUND);

    expect(titles(store)).toEqual(['settings.reset.heading', 'notFound.title']);
    expect(store.toasts().map((toast) => toast.id)).toEqual([first, second]);
    expect(first).not.toBe(second);
  });

  it('closes only the toast it is told to dismiss', () => {
    const first = store.show(SAVED);
    store.show(NOT_FOUND);

    store.dismiss(first);

    expect(titles(store)).toEqual(['notFound.title']);
  });

  it('ignores dismissing a toast that is not open', () => {
    const id = store.show(SAVED);
    store.dismiss(id);

    store.dismiss(id);

    expect(store.toasts()).toEqual([]);
  });

  it('replaces the open toast with the same key in place, keeping its id, instead of stacking another', () => {
    store.show(SAVED);
    const replaced = store.show({ ...NOT_FOUND, key: 'shared' });
    store.show({ title: { key: 'shell.privacy' } });

    const replacement = store.show({ title: { key: 'notFound.home' }, key: 'shared' });

    expect(store.toasts()[1]).toEqual({
      title: { key: 'notFound.home' },
      key: 'shared',
      id: replaced,
    });
    expect(replacement).toBe(replaced);
    expect(titles(store)).toEqual(['settings.reset.heading', 'notFound.home', 'shell.privacy']);
  });

  it('gives the next new toast an id of its own after a replacement', () => {
    const first = store.show({ ...SAVED, key: 'shared' });
    store.show({ ...NOT_FOUND, key: 'shared' });

    const next = store.show(SAVED);

    expect(next).not.toBe(first);
    store.dismiss(first);
    expect(titles(store)).toEqual(['settings.reset.heading']);
  });

  it('stacks toasts with different keys', () => {
    store.show({ ...SAVED, key: 'saved' });
    store.show({ ...NOT_FOUND, key: 'not-found' });

    expect(titles(store)).toEqual(['settings.reset.heading', 'notFound.title']);
  });

  it('stacks toasts without a key, even with the same text', () => {
    store.show(SAVED);
    store.show(SAVED);

    expect(titles(store)).toEqual(['settings.reset.heading', 'settings.reset.heading']);
  });

  it('runs the chosen action, then closes its toast', () => {
    const order: string[] = [];
    const cancel = { label: { key: 'confirm.cancel' }, run: vi.fn() };
    const reset = {
      label: { key: 'settings.reset.button' },
      run: vi.fn(() => {
        order.push(`ran with ${String(store.toasts().length)} open`);
      }),
    };
    const id = store.show({ ...SAVED, actions: [cancel, reset] });

    store.choose({ id, action: reset });
    order.push(`then ${String(store.toasts().length)} open`);

    expect(reset.run).toHaveBeenCalledTimes(1);
    expect(cancel.run).not.toHaveBeenCalled();
    expect(order).toEqual(['ran with 1 open', 'then 0 open']);
  });

  it('closes the toast of an action that has nothing to run', () => {
    const home = { label: { key: 'notFound.home' }, href: '/' };
    const id = store.show({ ...SAVED, actions: [home] });

    store.choose({ id, action: home });

    expect(store.toasts()).toEqual([]);
  });

  it('runs nothing for an action of a toast that is no longer open', () => {
    const cancel = { label: { key: 'confirm.cancel' }, run: vi.fn() };
    const id = store.show({ ...SAVED, actions: [cancel] });
    store.dismiss(id);

    store.choose({ id, action: cancel });

    expect(cancel.run).not.toHaveBeenCalled();
  });

  it("runs nothing for an action that is not the toast's own", () => {
    const own = { label: { key: 'confirm.cancel' }, run: vi.fn() };
    const other = { label: { key: 'confirm.cancel' }, run: vi.fn() };
    const id = store.show({ ...SAVED, actions: [own] });

    store.choose({ id, action: other });

    expect(own.run).not.toHaveBeenCalled();
    expect(other.run).not.toHaveBeenCalled();
  });
});
