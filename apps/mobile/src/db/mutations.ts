import type { Mutation, MutationType } from '@audiostash/contracts';
import { positionsAfter } from '@audiostash/core';
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { AddedTo } from '../lib/playlists.ts';
import { requestSync } from '../sync/engine.ts';
import { notifyLibraryChanged, writeTransaction } from './database.ts';
import * as rows from './rows.ts';

// Every edit changes the local tables and adds a row to the outbox in one transaction. 
// Then it refreshes the screens and starts a sync, which sends the outbox; see sync/engine.ts.

type PayloadOf<T extends MutationType> = Extract<Mutation, { type: T }>['payload'];

async function addToOutbox<T extends MutationType>(tx: SQLiteDatabase, type: T, payload: PayloadOf<T>): Promise<void> {
  const mutation = { id: randomUUID(), type, payload, createdAt: new Date().toISOString() };
  await tx.runAsync('INSERT INTO outbox (mutation) VALUES (?)', JSON.stringify(mutation));
}

export async function createPlaylist(name: string): Promise<string> {
  const playlistId = randomUUID();
  const now = new Date().toISOString();
  await writeTransaction(async (tx) => {
    await rows.upsertPlaylist(tx, { id: playlistId, name, description: null, sourceUrl: null, createdAt: now, updatedAt: now });
    await addToOutbox(tx, 'playlist.create', { playlistId, name });
  });
  notifyLibraryChanged();
  void requestSync();
  return playlistId;
}

export async function renamePlaylist(playlistId: string, name: string): Promise<void> {
  await writeTransaction(async (tx) => {
    const playlist = await rows.readPlaylist(tx, playlistId);
    if (playlist) await rows.upsertPlaylist(tx, { ...playlist, name, updatedAt: new Date().toISOString() });
    await addToOutbox(tx, 'playlist.update', { playlistId, name });
  });
  notifyLibraryChanged();
  void requestSync();
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  await writeTransaction(async (tx) => {
    await rows.deletePlaylist(tx, playlistId);
    await addToOutbox(tx, 'playlist.delete', { playlistId });
  });
  notifyLibraryChanged();
  void requestSync();
}

export async function addSongsToPlaylists(playlists: readonly { id: string; name: string }[], songIds: readonly string[]): Promise<AddedTo[]> {
  const results: AddedTo[] = [];
  await writeTransaction(async (tx) => {
    for (const playlist of playlists) {
      const playlistId = playlist.id;
      const entries = await newEntries(tx, playlistId, songIds);
      const addedAt = new Date().toISOString();
      for (const entry of entries) {
        await rows.upsertEntry(tx, { id: entry.entryId, playlistId, songId: entry.songId, position: entry.position, addedAt });
      }
      if (entries.length > 0) await addToOutbox(tx, 'playlist.addSongs', { playlistId, entries });
      results.push({ name: playlist.name, added: entries.length });
    }
  });
  notifyLibraryChanged();
  void requestSync();
  return results;
}

async function newEntries(tx: SQLiteDatabase, playlistId: string, songIds: readonly string[]) {
  const existing = await tx.getAllAsync<{ song_id: string }>('SELECT song_id FROM entries WHERE playlist_id = ?', playlistId);
  const present = new Set(existing.map((row) => row.song_id));
  const toAdd = [...new Set(songIds)].filter((id) => !present.has(id));
  if (toAdd.length === 0) return [];

  const last = await tx.getFirstAsync<{ position: string }>('SELECT position FROM entries WHERE playlist_id = ? ORDER BY position DESC LIMIT 1', playlistId);
  const positions = positionsAfter(last?.position ?? null, toAdd.length);
  return toAdd.map((songId, i) => ({ entryId: randomUUID(), songId, position: positions[i] as string }));
}

// `position` comes from positionBetween() on the entries either side of the new place.
export async function moveEntry(entryId: string, position: string): Promise<void> {
  await writeTransaction(async (tx) => {
    await rows.moveEntry(tx, entryId, position);
    await addToOutbox(tx, 'playlist.moveEntry', { entryId, position });
  });
  notifyLibraryChanged();
  void requestSync();
}

export async function removeEntries(entryIds: readonly string[]): Promise<void> {
  await writeTransaction(async (tx) => {
    for (const entryId of entryIds) {
      await rows.deleteEntry(tx, entryId);
      await addToOutbox(tx, 'playlist.removeEntry', { entryId });
    }
  });
  notifyLibraryChanged();
  void requestSync();
}

export async function deleteSongs(songIds: readonly string[]): Promise<void> {
  await writeTransaction(async (tx) => {
    for (const songId of songIds) {
      await rows.deleteSong(tx, songId);
      await addToOutbox(tx, 'song.delete', { songId });
    }
  });
  notifyLibraryChanged();
  void requestSync();
}

export async function recordPlay(songId: string): Promise<void> {
  const playedAt = new Date().toISOString();
  await writeTransaction(async (tx) => {
    const song = await rows.readSong(tx, songId);
    if (song) await rows.upsertSong(tx, { ...song, playCount: song.playCount + 1, lastPlayedAt: playedAt });
    await addToOutbox(tx, 'song.played', { songId, playedAt });
  });
  notifyLibraryChanged();
  void requestSync();
}
