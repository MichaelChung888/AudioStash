import { plural } from './format.ts';

export interface AddedTo {
  name: string;
  // How many of the songs were new to this playlist.
  added: number;
}

// The message after adding songs to one or more playlists.
export function addedMessage(songCount: number, results: readonly AddedTo[]): string {
  const only = results.length === 1 ? results[0] : undefined;
  if (only) {
    if (only.added === 0) return `Already in ${only.name}`;
    if (songCount === 1) return `Added to ${only.name}`;
    return `Added ${plural(only.added, 'song')} to ${only.name}`;
  }
  const changed = results.filter((result) => result.added > 0).length;
  if (changed === 0) return `Already in all ${results.length} playlists`;
  const unchanged = results.length - changed;
  if (unchanged === 0) return `Added to ${plural(changed, 'playlist')}.`;
  return `Added to ${plural(changed, 'playlist')}. ${unchanged} already had them.`;
}
