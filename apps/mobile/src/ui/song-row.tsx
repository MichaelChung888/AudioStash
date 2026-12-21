import type { Playlist, PlaylistEntry } from '@audiostash/contracts';
import { formatDuration } from '@audiostash/core';
import { router } from 'expo-router';
import { Alert, Animated, PixelRatio, StyleSheet, Text, View } from 'react-native';
import type { LibrarySong } from '../db/library.ts';
import { deleteSongs, removeEntries } from '../db/mutations.ts';
import type { GroupPlace } from '../lib/song-list.ts';
import { Cover, IconButton, Touchable } from './components.tsx';
import { GUIDE_LEFT } from './group-header.tsx';
import { Highlighted } from './list-tools.tsx';
import { Marquee } from './marquee.tsx';
import { MenuButton } from './menu.tsx';
import { useAnimatedSwitch } from './motion.ts';
import { PlayingBars } from './playing-bars.tsx';
import { SelectBox, SelectLead, TickTint } from './selection.tsx';
import { colors, text } from './theme.ts';

interface SongRowProps {
  song: LibrarySong;
  // Null in All songs.
  entry: PlaylistEntry | null;
  number: number;
  place: GroupPlace;
  // How far the song's group is open. Null when the list is not grouped.
  unfold: Animated.Value | null;
  cover: 'large' | 'small' | 'none';
  current: boolean;
  playlist: Playlist | null;
  reordering: boolean;
  selecting: boolean;
  ticked: boolean;
  // The search query, to highlight where it matches. Empty when not searching.
  highlight: string;
  isFirst: boolean;
  isLast: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onMove: (by: -1 | 1) => void;
}

// A song in a playlist or in All songs.
export function SongRow({
  song,
  entry,
  number,
  place,
  unfold,
  cover,
  current,
  playlist,
  reordering,
  selecting,
  ticked,
  highlight,
  isFirst,
  isLast,
  onPress,
  onLongPress,
  onMove,
}: SongRowProps) {
  const saved = song.fileUri !== null;
  const progress = useAnimatedSwitch(selecting);

  function confirmDeleteSong() {
    Alert.alert(`Delete ${song.title}?`, 'It is removed from your library, every playlist and this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteSongs([song.id]) },
    ]);
  }

  const items = [
    { label: 'Add to a playlist', icon: 'plusCircle' as const, onPress: () => router.push(`/choose-playlist?songIds=${song.id}`) },
    ...(playlist && entry ? [{ label: 'Remove from this playlist', icon: 'close' as const, onPress: () => void removeEntries([entry.id]) }] : []),
    { label: 'Delete from library', icon: 'trash' as const, onPress: confirmDeleteSong, danger: true, dividerBefore: true },
  ];

  // In a group, the row grows from nothing as the group opens, and its content fades in.
  return (
    <Animated.View
      style={
        unfold
          ? {
              overflow: 'hidden',
              height: unfold.interpolate({ inputRange: [0, 1], outputRange: [0, ROW_IN_GROUP] }),
              opacity: unfold.interpolate({ inputRange: [0.4, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
            }
          : null
      }
    >
      {/* The whole row is the button, so it lights up edge to edge. The buttons at its end take their own taps. */}
      <Touchable
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: ticked } : undefined}
        accessibilityLabel={
          selecting
            ? `${song.title} by ${song.artist}`
            : saved
              ? `Play ${song.title} by ${song.artist}`
              : `${song.title} by ${song.artist}, not on this phone yet`
        }
        onPress={reordering || (!saved && !selecting) ? undefined : onPress}
        onLongPress={onLongPress}
        style={styles.row}
      >
        <TickTint ticked={ticked} />
        {place === 'none' ? null : <View style={[styles.guide, place === 'last' ? styles.guideEnd : null]} />}
        <View style={[styles.rowMain, place === 'none' ? null : styles.rowInGroup, !saved && !selecting ? styles.unsaved : null]}>
          <SelectLead
            progress={progress}
            idle={current ? <PlayingBars /> : <Text style={text.numeric}>{number}</Text>}
            selecting={<SelectBox selected={ticked} />}
            style={styles.number}
          />
          {cover === 'none' ? null : (
            <Cover uri={song.coverUri} color={song.coverColor} size={cover === 'small' ? 32 : 40} radius={cover === 'small' ? 4 : 5} />
          )}
          <View style={styles.rowText}>
            {highlight ? (
              <Highlighted value={song.title} query={highlight} style={[text.title, current ? { color: colors.accent } : null]} />
            ) : (
              <Marquee text={song.title} active={current} style={[text.title, current ? { color: colors.accent } : null]} />
            )}
            <Highlighted value={saved ? song.artist : `${song.artist} · Not on this phone yet`} query={highlight} style={text.secondary} />
          </View>
          {reordering ? null : <Text style={text.numeric}>{formatDuration(song.durationMs)}</Text>}
        </View>
        {reordering ? (
          <>
            <IconButton icon="up" label={`Move ${song.title} up`} disabled={isFirst} onPress={() => onMove(-1)} color={colors.textSecondary} />
            <IconButton icon="down" label={`Move ${song.title} down`} disabled={isLast} onPress={() => onMove(1)} color={colors.textSecondary} />
          </>
        ) : (
          // Fades but keeps its room while selecting, so the row does not shift.
          <Animated.View style={{ pointerEvents: selecting ? 'none' : 'auto', opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
            <MenuButton label={`More for ${song.title}`} items={items} />
          </Animated.View>
        )}
      </Touchable>
    </Animated.View>
  );
}

// Rounded to whole pixels. Otherwise rows can end on half a pixel, which leaves a thin gap between ticked rows.
const ROW_IN_GROUP = PixelRatio.roundToNearestPixel(52);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, paddingLeft: 20, paddingRight: 4 },
  // Indented past the guide line, and a little shorter than loose songs.
  rowInGroup: { height: ROW_IN_GROUP, paddingLeft: 44 },
  // A line down the left of an open group's songs, from its header's arrow. It stops short under the last song.
  guide: { position: 'absolute', left: GUIDE_LEFT, top: 0, bottom: 0, width: 2, borderRadius: 1, backgroundColor: colors.border },
  guideEnd: { bottom: 10 },
  unsaved: { opacity: 0.4 },
  number: { width: 24, height: 24 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
});
