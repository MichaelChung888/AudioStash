import type { CatalogArtist, CatalogTrack, YoutubeVideo } from '@audiostash/contracts';
import { formatDuration } from '@audiostash/core';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import { ActivityIndicator, Animated, FlatList, type StyleProp, StyleSheet, Text, ToastAndroid, View, type ViewStyle } from 'react-native';
import { errorMessage } from '../api/client.ts';
import { useDownloading, useIsDownloading } from '../api/queries.ts';
import { openAddSheet } from '../downloads/add-request.ts';
import { plural } from '../lib/format.ts';
import { type PreviewState, usePreviewState, usePreviewStatus } from '../player/hooks.ts';
import { togglePreview } from '../player/player.ts';
import { Button, Cover, DownloadButton, InLibraryMark, ProgressBar, Touchable } from './components.tsx';
import { Icon } from './Icon.tsx';
import { Marquee } from './marquee.tsx';
import { useAnimatedSwitch } from './motion.ts';
import { GrowingLead, SelectBox, type Selection, SelectionHeader, SelectionToolbar, SelectLead, TickTint, useSelection } from './selection.tsx';
import { colors, fonts, TOUCH, text } from './theme.ts';

// Rows and cards for songs and artists from charts and search, which may not be in the library yet.

function downloadTrack(track: CatalogTrack) {
  openAddSheet({ kind: 'tracks', tracks: [track] });
}

interface TrackRowProps {
  track: CatalogTrack;
  rank?: number;
  showAlbum?: boolean;
  showDuration?: boolean;
  selection?: Selection<CatalogTrack>;
}

// A full-width song row, for the Top 50 chart on Home and song results in Search.
export function TrackRow({ track, rank, showAlbum = false, showDuration = false, selection }: TrackRowProps) {
  const subtitle = showAlbum && track.album ? `${track.artist} · ${track.album}` : track.artist;
  const preview = usePreviewState(track.id);
  const downloading = useDownloading(track.id);
  const selecting = selection?.active ?? false;
  const selectable = selection?.canSelect(track) ?? false;
  const ticked = selecting && selectable && (selection?.isSelected(track) ?? false);
  const progress = useAnimatedSwitch(selecting);
  const lead = selectable ? (
    <SelectBox selected={ticked} />
  ) : downloading ? (
    <ActivityIndicator size="small" color={colors.textFaint} />
  ) : (
    <Icon name="inLibrary" size={24} color={colors.radioIdle} />
  );
  return (
    <PreviewArea track={track} preview={preview} selection={selection} style={styles.row}>
      {selection ? <TickTint ticked={ticked} /> : null}
      {rank !== undefined ? (
        <SelectLead progress={progress} idle={<Text style={styles.rank}>{rank}</Text>} selecting={lead} style={styles.lead} />
      ) : selection ? (
        <GrowingLead selecting={selecting} width={LEAD} gap={GAP}>
          {lead}
        </GrowingLead>
      ) : null}
      <Animated.View style={[styles.rowSong, { opacity: selectable ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) }]}>
        <PreviewCover uri={track.coverUrl} size={48} radius={6} preview={preview} />
        <View style={styles.rowText}>
          <View style={styles.titleLine}>
            <Marquee text={track.title} active={preview !== null} style={text.title} />
            {track.explicit ? <ExplicitMark /> : null}
          </View>
          <Text numberOfLines={1} style={text.secondary}>
            {subtitle}
          </Text>
        </View>
      </Animated.View>
      {showDuration && track.durationSec ? <Text style={text.numeric}>{formatDuration(track.durationSec * 1000)}</Text> : null}
      {/* While selecting, the buttons fade but keep their room, so the titles do not move. The tick of
          a song you have stays faintly, to show which ticked songs a download leaves out. */}
      <Animated.View
        style={{
          pointerEvents: selecting ? 'none' : 'auto',
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, track.inLibrary ? 0.35 : 0] }),
        }}
      >
        {track.inLibrary ? (
          <InLibraryMark />
        ) : downloading ? (
          <DownloadingButton title={track.title} size={TOUCH} />
        ) : (
          <DownloadButton label={`Download ${track.title}`} onPress={() => downloadTrack(track)} />
        )}
      </Animated.View>
    </PreviewArea>
  );
}

// Selecting chart and search songs. Songs that are downloading cannot be picked, and nor can
// songs you have when the server is too old to say which library song they are.
export function useTrackSelection(tracks: readonly CatalogTrack[]): Selection<CatalogTrack> {
  const isDownloading = useIsDownloading();
  return useSelection(tracks, trackKey, (track) => !isDownloading(track.id) && (!track.inLibrary || track.songId !== null));
}

function trackKey(track: CatalogTrack): string {
  return track.id;
}

export function TrackSelectionHeader({ selection }: { selection: Selection<CatalogTrack> }) {
  const durationMs = selection.selected.reduce((sum, track) => sum + (track.durationSec ?? 0) * 1000, 0);
  return <SelectionHeader selection={selection} durationMs={durationMs} />;
}

// Songs you don't have go to the download sheet, which can also save them to a playlist.
// Songs you have can go straight into a playlist. Both buttons are always there, so the
// toolbar keeps its shape as songs are ticked; one with nothing to act on is dimmed.
export function TrackSelectionToolbar({ selection }: { selection: Selection<CatalogTrack> }) {
  const { selected } = selection;
  const toDownload = selected.filter((track) => !track.inLibrary);
  const songIds = selected.flatMap((track) => (track.songId ? [track.songId] : []));
  return (
    <SelectionToolbar
      visible={selection.active}
      main={{
        label: toDownload.length > 0 ? `Download ${plural(toDownload.length, 'song')}` : 'Download',
        icon: 'download',
        onPress: () => selection.openSheet(() => openAddSheet({ kind: 'tracks', tracks: toDownload })),
        unavailable: toDownload.length > 0 ? undefined : 'You have all of these already',
      }}
      extras={[
        {
          label: songIds.length > 0 ? `Add ${plural(songIds.length, 'song')} you have to a playlist` : 'Add to playlist',
          icon: 'plusCircle',
          badge: songIds.length,
          onPress: () => selection.openSheet(() => router.push(`/choose-playlist?songIds=${songIds.join(',')}`)),
          unavailable: songIds.length > 0 ? undefined : 'Only songs you have can go in a playlist. Download them first.',
        },
      ]}
    />
  );
}

export function TrackCard({ track }: { track: CatalogTrack }) {
  const preview = usePreviewState(track.id);
  const downloading = useDownloading(track.id);
  return (
    <PreviewArea track={track} preview={preview} style={styles.card}>
      <View>
        <PreviewCover uri={track.coverUrl} size={136} radius={8} preview={preview} />
        <View style={styles.cardAction}>
          {track.inLibrary ? (
            <View accessible accessibilityLabel="In your library" style={styles.cardButton}>
              <Icon name="inLibrary" size={34} color={colors.accent} />
            </View>
          ) : downloading ? (
            <DownloadingButton title={track.title} size={34} style={styles.cardDownloading} />
          ) : (
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={`Download ${track.title}`}
              onPress={() => downloadTrack(track)}
              hitSlop={6}
              round={34}
              style={[styles.cardButton, styles.cardDownload]}
            >
              <Icon name="download" size={18} color={colors.onAccent} strokeWidth={2.4} />
            </Touchable>
          )}
        </View>
      </View>
      <Marquee text={track.title} active={preview !== null} style={styles.cardTitle} />
      <Text numberOfLines={1} style={text.small}>
        {track.artist}
      </Text>
    </PreviewArea>
  );
}

// A round photo with the artist's name, for shelves. Opens the artist's page.
export function ArtistCard({ artist }: { artist: CatalogArtist }) {
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={artist.name}
      onPress={() => router.push(`/catalog/artist/${artist.deezerId}`)}
      dimOnPress
      style={styles.artistCard}
    >
      <Cover uri={artist.pictureUrl} size={104} radius={52} />
      <Text numberOfLines={1} style={styles.artistName}>
        {artist.name}
      </Text>
    </Touchable>
  );
}

// A row of cards that scrolls sideways.
export function Shelf<T>({ items, keyOf, render }: { items: readonly T[]; keyOf: (item: T) => string; render: (item: T) => ReactElement }) {
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={keyOf}
      renderItem={({ item }) => render(item)}
      showsHorizontalScrollIndicator={false}
      // A shelf in search results takes a tap while the keyboard is open, as the rows do.
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.shelf}
    />
  );
}

// Opens the download sheet for the songs in the list that are not in the library yet.
export function DownloadAllButton({ tracks }: { tracks: readonly CatalogTrack[] }) {
  const missing = tracks.filter((track) => !track.inLibrary);
  return (
    <Button
      label="Download all"
      icon="download"
      variant="outline"
      disabled={missing.length === 0}
      onPress={() => openAddSheet({ kind: 'tracks', tracks: missing })}
    />
  );
}

interface PreviewAreaProps {
  track: CatalogTrack;
  preview: PreviewState;
  selection?: Selection<CatalogTrack>;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

// Tapping a song plays its 30-second preview, and a long-press starts selecting. While
// selecting, a tap ticks it. The download button inside handles its own taps.
function PreviewArea({ track, preview, selection, style, children }: PreviewAreaProps) {
  const { previewDeezerId } = track;
  const selectable = selection?.canSelect(track) ?? false;

  if (selection?.active) {
    const ticked = selectable && selection.isSelected(track);
    const toggle = selectable ? () => selection.toggle(track) : undefined;
    return (
      // A long-press must stay set here. The long-press that starts selecting ends on this same
      // Pressable, and Pressable runs onPress on release when onLongPress is missing, which unticks the song.
      <Touchable
        role="checkbox"
        accessibilityState={{ checked: ticked, disabled: !selectable }}
        accessibilityLabel={track.title}
        onPress={toggle}
        onLongPress={toggle}
        style={style}
      >
        {children}
      </Touchable>
    );
  }

  const onLongPress = selection && selectable ? () => selection.start(track) : undefined;
  if (previewDeezerId === null && !onLongPress) return <View style={style}>{children}</View>;
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={previewDeezerId === null ? track.title : preview ? `Stop the preview of ${track.title}` : `Play a preview of ${track.title}`}
      onPress={
        previewDeezerId === null
          ? undefined
          : () => togglePreview(track.id, previewDeezerId).catch((error: unknown) => ToastAndroid.show(errorMessage(error), ToastAndroid.SHORT))
      }
      onLongPress={onLongPress}
      style={style}
    >
      {children}
    </Touchable>
  );
}

// The song's cover. While its preview loads it shows a spinner, then a pause icon and how far the preview has played.
function PreviewCover({ uri, size, radius, preview }: { uri: string | null; size: number; radius: number; preview: PreviewState }) {
  return (
    <View>
      <Cover uri={uri} size={size} radius={radius} />
      {preview ? (
        <View style={[styles.previewing, { borderRadius: radius }]}>
          {preview === 'loading' ? (
            <ActivityIndicator color={colors.text} size={size > 64 ? 'large' : 'small'} />
          ) : (
            <>
              <Icon name="pause" size={Math.round(size * 0.4)} color={colors.text} />
              <PreviewProgress inset={Math.round(size * 0.12)} />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

function PreviewProgress({ inset }: { inset: number }) {
  const { currentTime, duration } = usePreviewStatus();
  return (
    <View style={[styles.previewProgress, { left: inset, right: inset, bottom: inset }]}>
      <ProgressBar value={duration > 0 ? currentTime / duration : 0} track="rgba(255, 255, 255, 0.3)" height={3} />
    </View>
  );
}

function DownloadingButton({ title, size, style }: { title: string; size: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={`Downloading ${title}. Open downloads`}
      onPress={() => router.navigate('/downloads')}
      hitSlop={6}
      round={size}
      style={[styles.downloading, { width: size, height: size }, style]}
    >
      <ActivityIndicator size="small" color={colors.accent} />
    </Touchable>
  );
}

// A YouTube result in Search: thumbnail, title, channel and a download button. Videos have no preview.
export function VideoRow({ video }: { video: YoutubeVideo }) {
  return (
    <View style={styles.videoRow}>
      <View>
        {video.thumbnailUrl ? (
          <Image source={{ uri: video.thumbnailUrl }} style={styles.thumbnail} contentFit="cover" recyclingKey={video.thumbnailUrl} />
        ) : (
          <View style={styles.thumbnail} />
        )}
        {video.durationSec ? (
          <View style={styles.durationBadge}>
            <Text style={styles.durationText}>{formatDuration(video.durationSec * 1000)}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.rowText}>
        <Text numberOfLines={2} style={styles.videoTitle}>
          {video.title}
        </Text>
        <Text numberOfLines={1} style={text.small}>
          {video.channel}
        </Text>
      </View>
      <DownloadButton label={`Download ${video.title}`} onPress={() => openAddSheet({ kind: 'video', video })} />
    </View>
  );
}

function ExplicitMark() {
  return (
    <View accessible accessibilityLabel="Explicit" style={styles.explicit}>
      <Text style={styles.explicitText}>E</Text>
    </View>
  );
}

const LEAD = 24;
const GAP = 12;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP, height: 60, paddingLeft: 20, paddingRight: 8 },
  rank: { width: 24, textAlign: 'center', fontFamily: fonts.headingSemibold, fontSize: 16, color: colors.textFaint },
  lead: { width: LEAD, height: LEAD },
  rowSong: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  explicit: { width: 16, height: 16, borderRadius: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.border },
  explicitText: { fontFamily: fonts.bold, fontSize: 10, color: colors.textSecondary },
  card: { width: 136, gap: 4 },
  artistCard: { width: 104, alignItems: 'center', gap: 8 },
  artistName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text, textAlign: 'center' },
  shelf: { gap: 12, paddingHorizontal: 20 },
  previewing: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  previewProgress: { position: 'absolute' },
  cardAction: { position: 'absolute', right: 6, bottom: 6 },
  cardButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  cardDownload: { backgroundColor: colors.accent },
  cardDownloading: { borderRadius: 17, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  downloading: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  cardTitle: { marginTop: 6, fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  videoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 72, paddingLeft: 20, paddingRight: 8 },
  thumbnail: { width: 96, height: 54, borderRadius: 6, backgroundColor: colors.raised },
  durationBadge: { position: 'absolute', right: 4, bottom: 4, paddingHorizontal: 4, borderRadius: 3, backgroundColor: 'rgba(0, 0, 0, 0.8)' },
  durationText: { fontFamily: fonts.semibold, fontSize: 10, color: colors.text },
  videoTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.text },
});
