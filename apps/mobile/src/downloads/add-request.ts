import type { CatalogTrack, YoutubeVideo } from '@audiostash/contracts';
import type { ParsedSourceUrl } from '@audiostash/core';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { router } from 'expo-router';

// What the download sheet was opened for.
export type AddRequest =
  | { kind: 'tracks'; tracks: CatalogTrack[] }
  | { kind: 'video'; video: YoutubeVideo }
  | { kind: 'link'; link: ParsedSourceUrl }
  | { kind: 'files'; files: DocumentPickerAsset[] };

// Passed to the add sheet in memory (this variable), because it is too large for route params.
let pending: AddRequest | null = null;

export function openAddSheet(request: AddRequest): void {
  pending = request;
  router.push('/add');
}

export function getAddRequest(): AddRequest | null {
  return pending;
}
