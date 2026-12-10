import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { defineStore, createPinia, setActivePinia } from 'pinia';

describe('Pinia Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('should add an item to the store', () => {
    const store = defineStore('test-add', {
      state: () => ({ items: [] as string[] }),
      actions: {
        add(item: string) {
          this.items.push(item);
        },
        update(index: number, item: string) {
          this.items.splice(index, 1, item);
        },
        remove(index: number) {
          this.items.splice(index, 1);
        },
        get(index: number) {
          return this.items[index];
        },
      },
    })();
    store.add('item1');
    store.add('item2');
    store.add('item3');

    expect(store.items).toEqual(['item1', 'item2', 'item3']);
  });

  it('should update an item in the store', () => {
    const store = defineStore('test-update', {
      state: () => ({ items: [] as string[] }),
      actions: {
        add(item: string) {
          this.items.push(item);
        },
        update(index: number, item: string) {
          this.items.splice(index, 1, item);
        },
        get(index: number) {
          return this.items[index];
        },
      },
    })();
    store.add('item1');
    store.add('item2');
    store.update(0, 'newItem1');

    expect(store.items).toEqual(['newItem1', 'item2']);
  });

  it('should remove an item from the store', () => {
    const store = defineStore('test-remove', {
      state: () => ({ items: [] as string[] }),
      actions: {
        add(item: string) {
          this.items.push(item);
        },
        remove(index: number) {
          this.items.splice(index, 1);
        },
      },
    })();
    store.add('item1');
    store.add('item2');
    store.remove(0);

    expect(store.items).toEqual(['item2']);
  });

  it('should get an item from the store', () => {
    const store = defineStore('test-get', {
      state: () => ({ items: [] as string[] }),
      actions: {
        add(item: string) {
          this.items.push(item);
        },
        get(index: number) {
          return this.items[index];
        },
      },
    })();
    store.add('item1');
    store.add('item2');

    const item = store.get(0);

    expect(item).toEqual('item1');
  });
});
