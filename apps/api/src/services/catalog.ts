import {
  type AppleChartSong,
  type AppleChartsClient,
  appleArtwork,
  type DeezerArtist,
  type DeezerClient,
  type DeezerTrack,
  deezerImage,
  type YoutubeClient,
} from '@audiostash/catalog';
import type { ArtistResponse, CatalogArtist, CatalogTrack, ForYouResponse, Genre, YoutubeVideo } from '@audiostash/contracts';
import { normalizeForMatch, parseIsoDuration, pickBestMatch, stripFeaturing, youtubeVideoUrl } from '@audiostash/core';
import type { Database } from '@audiostash/db';
import * as songsDb from '../db/songs.ts';
import { mapWithConcurrency } from '../lib/concurrency.ts';
import { AppError, NotFoundError, UnavailableError } from '../lib/errors.ts';
import { TtlCache } from '../lib/ttl-cache.ts';

interface Deps {
  db: Database;
  deezer: DeezerClient;
  apple: AppleChartsClient;
  youtube: YoutubeClient | null;
}

type UnownedTrack = Omit<CatalogTrack, 'inLibrary' | 'songId'>;
type UnownedArtistPage = Omit<ArtistResponse, 'topTracks'> & { topTracks: UnownedTrack[] };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Deezer allows 50 requests per 5 seconds. Five at a time stays well inside that.
const DEEZER_CONCURRENCY = 5;
// The artist page shows the first 10 and expands to the rest, like the home charts.
const ARTIST_TOP_TRACKS = 50;

// Charts, search and recommendations from free public APIs. Responses are cached
// in memory, because the upstream data changes slowly and the APIs are rate limited.
// Whether a track is already in the library is worked out per request, after the cache.
export function createCatalogService({ db, deezer, apple, youtube }: Deps) {
  const caches = {
    genres: new TtlCache<Genre[]>({ ttlMs: 24 * HOUR }),
    charts: new TtlCache<UnownedTrack[]>({ ttlMs: 30 * MINUTE }),
    trending: new TtlCache<UnownedTrack[]>({ ttlMs: HOUR }),
    search: new TtlCache<UnownedTrack[]>({ ttlMs: 10 * MINUTE }),
    forYou: new TtlCache<{ title: string; reason: string; tracks: UnownedTrack[] }[]>({ ttlMs: HOUR }),
    artists: new TtlCache<CatalogArtist[]>({ ttlMs: HOUR }),
    artist: new TtlCache<UnownedArtistPage | null>({ ttlMs: HOUR }),
    youtube: new TtlCache<YoutubeVideo[]>({ ttlMs: HOUR }),
    preview: new TtlCache<string | null>({ ttlMs: 12 * MINUTE }),
  };
  const nonEmpty = (list: readonly unknown[]) => list.length > 0;

  // Finds the library song each track matches, if any. The phone needs its id to add it to a playlist.
  async function markOwned(tracks: readonly UnownedTrack[]): Promise<CatalogTrack[]> {
    // An ISRC names one recording, so a track that has one matches exactly.
    const isrcs = tracks.flatMap((track) => (track.hint.isrc ? [track.hint.isrc] : []));
    const songIdByIsrc = new Map<string, string>();
    for (const song of await songsDb.findByIsrcs(db, isrcs)) {
      if (song.isrc) songIdByIsrc.set(song.isrc, song.id);
    }

    // Chart results carry no ISRC, so tracks are also matched on title and artist. A library
    // song can be found under its album artist as well as its own artist.
    const titles = [...new Set(tracks.map((track) => track.title.toLowerCase()))];
    const songIdByTitleAndArtist = new Map<string, string>();
    for (const song of await songsDb.findByLowerTitles(db, titles)) {
      songIdByTitleAndArtist.set(libraryKey(song.title, song.artist), song.id);
      if (song.albumArtist) songIdByTitleAndArtist.set(libraryKey(song.title, song.albumArtist), song.id);
    }

    return tracks.map((track) => {
      const byIsrc = track.hint.isrc ? songIdByIsrc.get(track.hint.isrc) : undefined;
      const songId = byIsrc ?? songIdByTitleAndArtist.get(libraryKey(track.title, track.artist)) ?? null;
      return { ...track, inLibrary: songId !== null, songId };
    });
  }

  return {
    genres: () => upstream(() => caches.genres.get('all', async () => (await deezer.genres()).map(({ id, name }) => ({ id, name })), nonEmpty)),

    async charts(genreId: number, limit: number): Promise<CatalogTrack[]> {
      const tracks = await upstream(() => caches.charts.get(`${genreId}:${limit}`, async () => (await deezer.chart(genreId, limit)).map(fromDeezer), nonEmpty));
      return markOwned(tracks);
    },

    // Apple's most-played chart, matched to Deezer for previews, covers and ISRCs.
    async trending(country: string, limit: number): Promise<CatalogTrack[]> {
      const tracks = await upstream(() =>
        caches.trending.get(
          `${country}:${limit}`,
          async () => {
            const songs = await apple.mostPlayedSongs(country, limit);
            return mapWithConcurrency(songs, DEEZER_CONCURRENCY, async (song) => (await matchOnDeezer(deezer, song)) ?? fromApple(song));
          },
          nonEmpty,
        ),
      );
      return markOwned(tracks);
    },

    async search(query: string, limit: number): Promise<CatalogTrack[]> {
      const tracks = await upstream(() =>
        caches.search.get(`${query.toLowerCase()}:${limit}`, async () => (await deezer.searchTracks(query, limit)).map(fromDeezer)),
      );
      return markOwned(tracks);
    },

    topArtists: (limit: number): Promise<CatalogArtist[]> =>
      upstream(() => caches.artists.get(`top:${limit}`, async () => (await deezer.chartArtists(0, limit)).map(fromDeezerArtist), nonEmpty)),

    searchArtists: (query: string, limit: number): Promise<CatalogArtist[]> =>
      upstream(() =>
        caches.artists.get(`search:${query.toLowerCase()}:${limit}`, async () => (await deezer.searchArtists(query, limit)).map(fromDeezerArtist)),
      ),

    async artist(deezerId: number): Promise<ArtistResponse> {
      const page = await upstream(() =>
        caches.artist.get(
          String(deezerId),
          async () => {
            const artist = await deezer.artist(deezerId);
            if (!artist) return null;
            const [topTracks, related] = await Promise.all([deezer.artistTopTracks(deezerId, ARTIST_TOP_TRACKS), deezer.relatedArtists(deezerId, 12)]);
            return {
              artist: { ...fromDeezerArtist(artist), fans: artist.nb_fan ?? null },
              topTracks: topTracks.map(fromDeezer),
              related: related.map(fromDeezerArtist),
            };
          },
          (found) => found !== null,
        ),
      );
      if (!page) throw new NotFoundError('This artist is not on Deezer');
      return { ...page, topTracks: await markOwned(page.topTracks) };
    },

    // "Because you like X": top tracks of artists related to the library's most played artists.
    async forYou(): Promise<ForYouResponse> {
      const top = await songsDb.topArtists(db, 3);
      if (top.length === 0) return { sections: [] };

      const sections = await upstream(() =>
        caches.forYou.get(top.map((a) => a.artist.toLowerCase()).join('|'), async () => {
          const built = await mapWithConcurrency(top, 1, async ({ artist }) => {
            const found = await deezer.searchArtist(artist);
            if (!found) return null;
            const related = await deezer.relatedArtists(found.id, 8);
            const tracks = (await mapWithConcurrency(related, DEEZER_CONCURRENCY, (r) => deezer.artistTopTracks(r.id, 2))).flat();
            return { title: `Because you like ${artist}`, reason: `Popular songs from artists similar to ${artist}`, tracks: tracks.map(fromDeezer) };
          });
          return built.filter((section) => section !== null);
        }),
      );

      const marked = await Promise.all(
        sections.map(async (section) => ({ ...section, tracks: (await markOwned(section.tracks)).filter((t) => !t.inLibrary) })),
      );
      return { sections: marked.filter((section) => section.tracks.length > 0) };
    },

    // A fresh link to a track's 30-second preview. Links in the cached lists may have expired.
    async preview(deezerId: number): Promise<string> {
      const url = await upstream(() =>
        caches.preview.get(
          String(deezerId),
          async () => (await deezer.track(deezerId))?.preview || null,
          (found) => found !== null,
        ),
      );
      if (!url) throw new NotFoundError('This song has no preview');
      return url;
    },

    async youtube(query: string, limit: number): Promise<YoutubeVideo[]> {
      if (!youtube) throw new UnavailableError('YouTube search is not set up on the server (YOUTUBE_API_KEY)');
      return upstream(() =>
        caches.youtube.get(`${query.toLowerCase()}:${limit}`, async () =>
          (await youtube.searchVideos(query, limit)).map((video) => ({
            videoId: video.videoId,
            url: youtubeVideoUrl(video.videoId),
            title: video.title,
            channel: video.channel,
            durationSec: video.duration ? parseIsoDuration(video.duration) : null,
            thumbnailUrl: video.thumbnailUrl,
          })),
        ),
      );
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;

// Third-party failures become 503s with a readable message instead of 500s.
async function upstream<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new UnavailableError('The music catalog is not reachable right now. Try again later.');
  }
}

function libraryKey(title: string, artist: string): string {
  return `${normalizeForMatch(title)}|${normalizeForMatch(stripFeaturing(artist))}`;
}

function fromDeezer(track: DeezerTrack): UnownedTrack {
  const durationSec = track.duration > 0 ? track.duration : null;
  const coverUrl = track.album.cover_xl ?? null;
  return {
    id: `deezer:${track.id}`,
    title: track.title,
    artist: track.artist.name,
    album: track.album.title,
    durationSec,
    coverUrl,
    previewDeezerId: track.preview ? track.id : null,
    explicit: track.explicit_lyrics ?? false,
    hint: {
      title: track.title,
      artist: track.artist.name,
      album: track.album.title,
      durationSec: durationSec ?? undefined,
      isrc: track.isrc,
      deezerId: track.id,
      coverUrl: coverUrl ?? undefined,
    },
  };
}

function fromDeezerArtist(artist: DeezerArtist): CatalogArtist {
  return { deezerId: artist.id, name: artist.name, pictureUrl: deezerImage(artist.picture_xl) };
}

function fromApple(song: AppleChartSong): UnownedTrack {
  const coverUrl = appleArtwork(song.artworkUrl100);
  return {
    id: `apple:${song.id}`,
    title: song.name,
    artist: song.artistName,
    album: null,
    durationSec: null,
    coverUrl,
    previewDeezerId: null,
    explicit: false,
    hint: { title: song.name, artist: song.artistName, coverUrl: coverUrl ?? undefined },
  };
}

async function matchOnDeezer(deezer: DeezerClient, song: AppleChartSong): Promise<UnownedTrack | null> {
  try {
    const results = await deezer.searchTracks(`${song.artistName} ${song.name}`, 5);
    const best = pickBestMatch(
      { title: song.name, artist: song.artistName },
      results.map((t) => ({ id: String(t.id), title: t.title, channel: t.artist.name, durationSec: t.duration })),
    );
    const match = best && results.find((t) => String(t.id) === best.id);
    return match ? fromDeezer(match) : null;
  } catch {
    return null;
  }
}
