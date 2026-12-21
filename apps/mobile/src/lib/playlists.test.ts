import { describe, expect, it } from 'vitest';
import { addedMessage } from './playlists.ts';

describe('addedMessage', () => {
  it('names the playlist when there is one', () => {
    expect(addedMessage(1, [{ name: 'Gym', added: 1 }])).toBe('Added to Gym');
    expect(addedMessage(3, [{ name: 'Gym', added: 2 }])).toBe('Added 2 songs to Gym');
    expect(addedMessage(3, [{ name: 'Gym', added: 0 }])).toBe('Already in Gym');
  });

  it('counts the playlists when there are several', () => {
    const results = [
      { name: 'Gym', added: 2 },
      { name: 'Drive', added: 1 },
    ];
    expect(addedMessage(2, results)).toBe('Added to 2 playlists.');
  });

  it('says how many playlists had the songs already', () => {
    const results = [
      { name: 'Gym', added: 2 },
      { name: 'Drive', added: 0 },
      { name: 'Chill', added: 0 },
    ];
    expect(addedMessage(2, results)).toBe('Added to 1 playlist. 2 already had them.');
    expect(
      addedMessage(
        2,
        results.map((result) => ({ ...result, added: 0 })),
      ),
    ).toBe('Already in all 3 playlists');
  });
});
