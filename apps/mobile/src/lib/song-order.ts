// Sorting and searching the songs on a playlist screen. Kept free of React Native so they can be unit tested.

export const SONG_SORTS = ['order', 'added', 'title', 'artist', 'album', 'plays', 'played'] as const;
export type SongSort = (typeof SONG_SORTS)[number];

export type SongGroup = 'none' | 'artist' | 'album';

interface SortableSong {
  title: string;
  artist: string;
  album: string | null;
  albumArtist: string | null;
  discNumber: number | null;
  trackNumber: number | null;
  playCount: number;
  lastPlayedAt: string | null;
  createdAt: string;
}

export interface SortableRow {
  song: SortableSong;
  // Null in All songs, which is not a playlist.
  entry: { addedAt: string } | null;
}

// Rows come in playlist order, or newest first in All songs, so "order" leaves them as they are.
export function sortRows<T extends SortableRow>(rows: readonly T[], sort: SongSort): T[] {
  if (sort === 'order') return [...rows];
  return [...rows].sort(COMPARE[sort]);
}

export interface RowGroup<T> {
  key: string;
  title: string;
  // The album's artist, for album groups.
  detail: string | null;
  rows: T[];
}

// Splits rows into one group per artist or album. Each group keeps its rows in the order given,
// so the sort applies inside it. Groups are in name order, and songs with no album come last.
export function groupRows<T extends SortableRow>(rows: readonly T[], by: Exclude<SongGroup, 'none'>): RowGroup<T>[] {
  const groups = new Map<string, RowGroup<T>>();
  for (const row of rows) {
    const { song } = row;
    const artist = song.albumArtist ?? song.artist;
    const key = by === 'artist' ? song.artist : `${song.album ?? ''}\n${song.album ? artist : ''}`;
    let group = groups.get(key);
    if (!group) {
      group =
        by === 'artist'
          ? { key, title: song.artist, detail: null, rows: [] }
          : { key, title: song.album ?? 'No album', detail: song.album ? artist : null, rows: [] };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  return [...groups.values()].sort((a, b) => {
    if (by === 'album') {
      const noAlbum = Number(a.detail === null) - Number(b.detail === null);
      if (noAlbum !== 0) return noAlbum;
    }
    return words(a.title, b.title) || words(a.detail ?? '', b.detail ?? '');
  });
}

// Keeps rows whose title, artist or album contains every word of the query, ignoring case and accents.
export function searchRows<T extends SortableRow>(rows: readonly T[], query: string): T[] {
  const words = simplify(query).split(' ').filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter(({ song }) => {
    const haystack = simplify([song.title, song.artist, song.album ?? '', song.albumArtist ?? ''].join(' '));
    return words.every((word) => haystack.includes(word));
  });
}

function simplify(text: string): string {
  return fold(text).replace(/\s+/g, ' ').trim();
}

// Lower case with accents removed, so "Adéla" matches "adela".
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export interface TextPart {
  text: string;
  match: boolean;
}

// Splits text into the parts that match a word of the query and the parts that do not,
// matching the way searchRows does. For highlighting the matches on screen.
export function matchParts(text: string, query: string): TextPart[] {
  const words = simplify(query).split(' ').filter(Boolean);
  const chars = Array.from(text);
  // Folding can change a character's length, so each folded letter remembers which character it came from.
  let folded = '';
  const owner: number[] = [];
  chars.forEach((char, index) => {
    const letters = fold(char);
    folded += letters;
    for (let i = 0; i < letters.length; i++) owner.push(index);
  });

  const matched = chars.map(() => false);
  for (const word of words) {
    for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + 1)) {
      for (let i = at; i < at + word.length; i++) matched[owner[i] as number] = true;
    }
  }

  const parts: TextPart[] = [];
  chars.forEach((char, index) => {
    const match = matched[index] as boolean;
    const last = parts.at(-1);
    if (last && last.match === match) last.text += char;
    else parts.push({ text: char, match });
  });
  return parts;
}

type Compare = (a: SortableRow, b: SortableRow) => number;

const byTitle: Compare = (a, b) => words(a.song.title, b.song.title);
// Songs of one album stay in track order.
const byTrack: Compare = (a, b) =>
  (a.song.discNumber ?? 0) - (b.song.discNumber ?? 0) || (a.song.trackNumber ?? 0) - (b.song.trackNumber ?? 0) || byTitle(a, b);
// Songs with no album go last.
const byAlbum: Compare = (a, b) => missingLast(a.song.album, b.song.album) || words(a.song.album ?? '', b.song.album ?? '');

const COMPARE: Record<Exclude<SongSort, 'order'>, Compare> = {
  added: (a, b) => addedAt(b).localeCompare(addedAt(a)),
  title: byTitle,
  // An artist's songs are grouped by album, so the list reads like their discography.
  artist: (a, b) => words(a.song.artist, b.song.artist) || byAlbum(a, b) || byTrack(a, b),
  album: (a, b) => byAlbum(a, b) || byTrack(a, b),
  plays: (a, b) => b.song.playCount - a.song.playCount || byTitle(a, b),
  // Songs never played go last.
  played: (a, b) => missingLast(a.song.lastPlayedAt, b.song.lastPlayedAt) || (b.song.lastPlayedAt ?? '').localeCompare(a.song.lastPlayedAt ?? ''),
};

function addedAt(row: SortableRow): string {
  return row.entry?.addedAt ?? row.song.createdAt;
}

// Ignores case and accents, and puts "Track 2" before "Track 10".
function words(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
}

function missingLast(a: string | null, b: string | null): number {
  return Number(a === null) - Number(b === null);
}
