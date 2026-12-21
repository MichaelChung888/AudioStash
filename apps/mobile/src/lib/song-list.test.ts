import { describe, expect, it } from 'vitest';
import { groupDetail, type ListItem, listItems } from './song-list.ts';
import type { RowGroup, SortableRow } from './song-order.ts';

function row(title: string, trackNumber: number | null = null): SortableRow {
  return {
    song: {
      title,
      artist: 'Artist',
      album: null,
      albumArtist: null,
      discNumber: null,
      trackNumber,
      playCount: 0,
      lastPlayedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    entry: null,
  };
}

function group(key: string, rows: SortableRow[]): RowGroup<SortableRow> {
  return { key, title: key, detail: null, rows };
}

// Each item as a short line, such as "group A" or "3 Song (index 4, last)".
function describeItems(items: ListItem<SortableRow>[]): string[] {
  return items.map((item) =>
    item.kind === 'group' ? `group ${item.group.key}` : `${item.number} ${item.row.song.title} (index ${item.index}, ${item.place})`,
  );
}

describe('listItems', () => {
  it('numbers songs through the list when not grouped', () => {
    const rows = [row('a'), row('b')];
    expect(describeItems(listItems(rows, null, 'none', () => true))).toEqual(['1 a (index 0, none)', '2 b (index 1, none)']);
  });

  it('shows only the headers of folded groups, but counts their songs in the play order', () => {
    const groups = [group('A', [row('a1'), row('a2')]), group('B', [row('b1'), row('b2')])];
    const items = listItems(
      groups.flatMap((each) => each.rows),
      groups,
      'artist',
      (key) => key === 'B',
    );
    expect(describeItems(items)).toEqual(['group A', 'group B', '1 b1 (index 2, inside)', '2 b2 (index 3, last)']);
  });

  it("shows an album's track numbers, and the place in the group where one is missing", () => {
    const groups = [group('Album', [row('first', 3), row('second')])];
    const items = listItems(groups[0]?.rows ?? [], groups, 'album', () => true);
    expect(describeItems(items)).toEqual(['group Album', '3 first (index 0, inside)', '2 second (index 1, last)']);
  });
});

describe('groupDetail', () => {
  const song = (minutes: number) => ({ song: { durationMs: minutes * 60_000 } });

  it("gives an album's artist and its song count", () => {
    expect(groupDetail({ key: 'k', title: 'Album', detail: 'Sia', rows: [song(3), song(4)] })).toBe('Sia · 2 songs');
  });

  it("gives an artist's song count and total length", () => {
    expect(groupDetail({ key: 'k', title: 'Sia', detail: null, rows: [song(3), song(8)] })).toBe('2 songs · 11 mins');
  });
});
