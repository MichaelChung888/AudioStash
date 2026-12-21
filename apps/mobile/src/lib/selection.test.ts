import { describe, expect, it } from 'vitest';
import { pickSelected, toggled, toggledGroup } from './selection.ts';

interface Item {
  id: string;
  locked?: boolean;
}

const items: Item[] = [{ id: 'a' }, { id: 'b', locked: true }, { id: 'c' }, { id: 'd' }];
const keyOf = (item: Item) => item.id;
const canSelect = (item: Item) => !item.locked;

describe('pickSelected', () => {
  it('keeps list order, not the order the ticks were made', () => {
    expect(pickSelected(items, new Set(['d', 'a']), keyOf, canSelect).map(keyOf)).toEqual(['a', 'd']);
  });

  it('drops ticks on items that left the list or can no longer be ticked', () => {
    expect(pickSelected(items, new Set(['b', 'c', 'gone']), keyOf, canSelect).map(keyOf)).toEqual(['c']);
  });
});

describe('toggled', () => {
  it('adds an id that is missing and removes one that is there', () => {
    const once = toggled(new Set(['a']), 'b');
    expect([...once]).toEqual(['a', 'b']);
    expect([...toggled(once, 'a')]).toEqual(['b']);
  });

  it('leaves the set it was given alone', () => {
    const ids = new Set(['a']);
    toggled(ids, 'a');
    expect([...ids]).toEqual(['a']);
  });
});

describe('toggledGroup', () => {
  it('ticks the rest of a group that is partly ticked', () => {
    expect([...toggledGroup(new Set(['a', 'x']), ['a', 'b'])].sort()).toEqual(['a', 'b', 'x']);
  });

  it('unticks a group that is all ticked, and leaves other ticks', () => {
    expect([...toggledGroup(new Set(['a', 'b', 'x']), ['a', 'b'])]).toEqual(['x']);
  });
});
