// What a playlist screen's list draws when its songs are grouped. Kept free of React Native so it can be unit tested.
import { formatCompactDuration, plural } from './format.ts';
import type { RowGroup, SongGroup, SortableRow } from './song-order.ts';

// Where a song sits in its open group: not in one, partway down, or at the bottom.
export type GroupPlace = 'none' | 'inside' | 'last';

// A group's header, or a song with its place in the play order.
export type ListItem<T> =
  | { kind: 'group'; group: RowGroup<T> }
  | { kind: 'song'; row: T; index: number; groupKey: string | null; number: number; place: GroupPlace };

// Songs are numbered through the list, or within their group. An album's songs show their track numbers.
// A folded group adds only its header, but its songs still count towards the play order.
export function listItems<T extends SortableRow>(
  shown: readonly T[],
  groups: RowGroup<T>[] | null,
  by: SongGroup,
  isOpen: (key: string) => boolean,
): ListItem<T>[] {
  if (!groups) return shown.map((row, index) => ({ kind: 'song', row, index, groupKey: null, number: index + 1, place: 'none' }));
  const items: ListItem<T>[] = [];
  let index = 0;
  for (const group of groups) {
    items.push({ kind: 'group', group });
    if (isOpen(group.key)) {
      group.rows.forEach((row, place) => {
        const number = by === 'album' ? (row.song.trackNumber ?? place + 1) : place + 1;
        items.push({ kind: 'song', row, index: index + place, groupKey: group.key, number, place: place === group.rows.length - 1 ? 'last' : 'inside' });
      });
    }
    index += group.rows.length;
  }
  return items;
}

// Under a group's title: "Sia · 2 songs" for an album, or "3 songs · 11 mins" for an artist.
export function groupDetail(group: RowGroup<{ song: { durationMs: number } }>): string {
  const count = plural(group.rows.length, 'song');
  if (group.detail) return `${group.detail} · ${count}`;
  return `${count} · ${formatCompactDuration(group.rows.reduce((sum, row) => sum + row.song.durationMs, 0))}`;
}
