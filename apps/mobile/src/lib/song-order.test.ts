import { describe, expect, it } from 'vitest';
import { groupRows, matchParts, type SortableRow, searchRows, sortRows } from './song-order.ts';

function row(title: string, more: Partial<SortableRow['song']> = {}, addedAt?: string): SortableRow {
  return {
    song: {
      title,
      artist: 'Artist',
      album: null,
      albumArtist: null,
      discNumber: null,
      trackNumber: null,
      playCount: 0,
      lastPlayedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      ...more,
    },
    entry: addedAt ? { addedAt } : null,
  };
}

const titles = (rows: SortableRow[]) => rows.map((r) => r.song.title);

describe('sortRows', () => {
  it('keeps the playlist order', () => {
    const rows = [row('b'), row('a')];
    expect(titles(sortRows(rows, 'order'))).toEqual(['b', 'a']);
  });

  it('sorts titles ignoring case and with numbers in order', () => {
    expect(titles(sortRows([row('track 10'), row('Track 2'), row('apple')], 'title'))).toEqual(['apple', 'Track 2', 'track 10']);
  });

  it("groups an artist's songs by album, in track order", () => {
    const rows = [
      row('Z', { artist: 'Beta', album: 'One', trackNumber: 1 }),
      row('Second', { artist: 'Alpha', album: 'Record', trackNumber: 2 }),
      row('First', { artist: 'Alpha', album: 'Record', trackNumber: 1 }),
      row('Single', { artist: 'alpha', album: null }),
    ];
    expect(titles(sortRows(rows, 'artist'))).toEqual(['First', 'Second', 'Single', 'Z']);
  });

  it('puts the newest addition to the playlist first', () => {
    const rows = [row('old', {}, '2026-01-01T00:00:00Z'), row('new', {}, '2026-03-01T00:00:00Z')];
    expect(titles(sortRows(rows, 'added'))).toEqual(['new', 'old']);
  });

  it('puts songs never played last', () => {
    const rows = [row('never'), row('earlier', { lastPlayedAt: '2026-01-01T00:00:00Z' }), row('latest', { lastPlayedAt: '2026-02-01T00:00:00Z' })];
    expect(titles(sortRows(rows, 'played'))).toEqual(['latest', 'earlier', 'never']);
  });
});

describe('searchRows', () => {
  const rows = [row('Houdini', { artist: 'Dua Lipa', album: 'Radical Optimism' }), row('Café del Mar', { artist: 'Energy 52' })];

  it('matches every word across title, artist and album', () => {
    expect(titles(searchRows(rows, 'dua radical'))).toEqual(['Houdini']);
    expect(titles(searchRows(rows, 'dua energy'))).toEqual([]);
  });

  it('ignores case and accents', () => {
    expect(titles(searchRows(rows, 'CAFE'))).toEqual(['Café del Mar']);
  });

  it('keeps everything for an empty query', () => {
    expect(searchRows(rows, '  ')).toHaveLength(2);
  });
});

describe('matchParts', () => {
  it('marks every place a word of the query appears', () => {
    expect(matchParts('Taylor Swift', 'tay sw')).toEqual([
      { text: 'Tay', match: true },
      { text: 'lor ', match: false },
      { text: 'Sw', match: true },
      { text: 'ift', match: false },
    ]);
  });

  it('ignores case and accents, and keeps the original letters', () => {
    expect(matchParts('ADÉLA', 'dela')).toEqual([
      { text: 'A', match: false },
      { text: 'DÉLA', match: true },
    ]);
  });

  it('returns the whole text unmarked for an empty query', () => {
    expect(matchParts('Boston', '  ')).toEqual([{ text: 'Boston', match: false }]);
  });

  it('marks overlapping and repeated matches', () => {
    expect(matchParts('aaa', 'aa')).toEqual([{ text: 'aaa', match: true }]);
  });
});

describe('groupRows', () => {
  it('groups by artist in name order and keeps the order inside each group', () => {
    const rows = [row('b1', { artist: 'Beta' }), row('a1', { artist: 'alpha' }), row('b2', { artist: 'Beta' })];
    const groups = groupRows(rows, 'artist');
    expect(groups.map((group) => group.title)).toEqual(['alpha', 'Beta']);
    expect(titles(groups[1]?.rows ?? [])).toEqual(['b1', 'b2']);
  });

  it('keeps albums of the same name by different artists apart, and puts songs with no album last', () => {
    const rows = [row('loose', { album: null }), row('x', { album: 'Greatest Hits', artist: 'Zed' }), row('y', { album: 'Greatest Hits', artist: 'Amy' })];
    const groups = groupRows(rows, 'album');
    expect(groups.map((group) => [group.title, group.detail])).toEqual([
      ['Greatest Hits', 'Amy'],
      ['Greatest Hits', 'Zed'],
      ['No album', null],
    ]);
  });

  it('uses the album artist, so a featured artist does not split an album', () => {
    const rows = [row('one', { album: 'Duets', artist: 'Amy', albumArtist: 'Amy' }), row('two', { album: 'Duets', artist: 'Amy & Bo', albumArtist: 'Amy' })];
    expect(groupRows(rows, 'album').map((group) => group.rows.length)).toEqual([2]);
  });
});
