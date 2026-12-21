import type { Playlist, PlaylistEntry } from '@audiostash/contracts';
import { positionBetween } from '@audiostash/core';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, FlatList, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import { usePlaylist, useSongs } from '../../api/queries.ts';
import type { LibrarySong } from '../../db/library.ts';
import { deletePlaylist, deleteSongs, moveEntry, removeEntries, renamePlaylist } from '../../db/mutations.ts';
import { formatDate, plural } from '../../lib/format.ts';
import { type SongSort, searchRows, sortRows } from '../../lib/song-order.ts';
import { usePlaybackStatus, usePlayer } from '../../player/hooks.ts';
import { type PlaySource, playSongs, setShuffle, togglePlay } from '../../player/player.ts';
import { Button, IconButton, Message, Screen, Touchable } from '../../ui/components.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { ExpandingSearch, type SortOption, SortRow, SortSheet } from '../../ui/list-tools.tsx';
import { MenuButton } from '../../ui/menu.tsx';
import { MiniPlayer } from '../../ui/mini-player.tsx';
import { useAnimatedSwitch } from '../../ui/motion.ts';
import { NamePrompt } from '../../ui/name-prompt.tsx';
import { PlaylistSummary } from '../../ui/playlist-summary.tsx';
import { DimWhileSelecting, SelectionHeader, SelectionToolbar, TOOLBAR_SPACE, useSelection } from '../../ui/selection.tsx';
import { SongRow } from '../../ui/song-row.tsx';
import { colors, fonts, TOUCH } from '../../ui/theme.ts';

interface Row {
  song: LibrarySong;
  entry: PlaylistEntry | null;
}

const ALL_SONGS = 'all';

const SORTS_BY_SONG: SortOption<SongSort>[] = [
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
  { value: 'plays', label: 'Most played' },
  { value: 'played', label: 'Recently played' },
];
const PLAYLIST_SORTS: SortOption<SongSort>[] = [{ value: 'order', label: 'Playlist order' }, { value: 'added', label: 'Recently added' }, ...SORTS_BY_SONG];
const ALL_SONGS_SORTS: SortOption<SongSort>[] = [{ value: 'order', label: 'Recently added' }, ...SORTS_BY_SONG];

function rowKey(row: Row): string {
  return row.entry?.id ?? row.song.id;
}

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id === ALL_SONGS ? <AllSongs /> : <SavedPlaylist id={id} />;
}

function AllSongs() {
  const songs = useSongs();
  const rows = (songs.data ?? []).map((song) => ({ song, entry: null }));
  return <SongList source={{ id: ALL_SONGS, name: 'All songs' }} playlist={null} rows={rows} loading={songs.isPending} />;
}

function SavedPlaylist({ id }: { id: string }) {
  const query = usePlaylist(id);
  if (query.isPending) return <Screen>{null}</Screen>;
  const playlist = query.data?.playlist;
  if (!playlist)
    return (
      <Screen>
        <TopBar />
        <Message title="This playlist was deleted" action={<Button label="Go back" variant="quiet" onPress={() => router.back()} />} />
      </Screen>
    );
  const rows = (query.data?.items ?? []).map(({ song, entry }) => ({ song, entry }));
  return <SongList source={{ id, name: playlist.name }} playlist={playlist} rows={rows} loading={false} />;
}

interface SongListProps {
  source: PlaySource;
  playlist: Playlist | null;
  rows: Row[];
  loading: boolean;
}

function SongList({ source, playlist, rows, loading }: SongListProps) {
  const player = usePlayer();
  const [reordering, setReordering] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const [sort, setSort] = useState<SongSort>('order');
  const [choosingSort, setChoosingSort] = useState(false);

  const [query, setQuery] = useState<string | null>(null);
  const searching = query !== null && query.trim() !== '';

  // What the list shows, and what plays from it.
  const shown = searchRows(sortRows(rows, sort), query ?? '');
  const songs = shown.map((row) => row.song);
  const isSource = player.source?.id === source.id;
  const selection = useSelection(shown, rowKey);
  const anySaved = rows.some((row) => row.song.fileUri !== null);
  const list = useRef<FlatList<Row>>(null);
  const [summaryHeight, setSummaryHeight] = useState(0);

  // Searching is about finding a song, so the summary slides up out of the way.
  const searchProgress = useAnimatedSwitch(query !== null, false);

  // Once the summary has scrolled away, the top bar shows the name and a play button.
  const [scrolledPast, setScrolledPast] = useState(false);
  const showTitle = scrolledPast && query === null && !reordering;
  const titleProgress = useAnimatedSwitch(showTitle);
  const scrollOffset = useRef(0);

  // Back closes the search field before it leaves the screen.
  useEffect(() => {
    if (query === null) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSearch();
      return true;
    });
    return () => subscription.remove();
  });

  // Matches start at the top of the list, wherever it was scrolled to.
  useEffect(() => {
    if (searching) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [searching]);

  function play(start: number) {
    playSongs(songs, start, source);
  }

  function playOrPause() {
    if (isSource && player.current) {
      togglePlay();
      return;
    }
    play(0);
    router.push('/now-playing');
  }

  // When the summary is off screen, it goes at once and the list scrolls by its height, so the songs
  // stay still and only the field moves.
  function openSearch() {
    const offset = scrollOffset.current;
    if (summaryHeight > 0 && offset >= summaryHeight) {
      searchProgress.setValue(1);
      list.current?.scrollToOffset({ offset: offset - summaryHeight, animated: false });
    } else {
      list.current?.scrollToOffset({ offset: 0, animated: true });
    }
    setQuery('');
  }

  // Closing goes back to the top of the playlist, and the summary slides back in above the songs.
  function closeSearch() {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setQuery(null);
  }

  function openOrPlay(index: number) {
    if (player.current?.id === shown[index]?.song.id) router.push('/now-playing');
    else play(index);
  }

  // Starts on a random song from this list that is saved on the phone.
  // Opens the song on the now-playing screen.
  function shuffle() {
    const saved = songs.filter((song) => song.fileUri !== null);
    const start = saved[Math.floor(Math.random() * saved.length)];
    if (!start) return;
    setShuffle(true);
    play(songs.indexOf(start));
    router.push('/now-playing');
  }

  function confirmDelete() {
    if (!playlist) return;
    Alert.alert(`Delete ${playlist.name}?`, 'The songs stay in your library.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void deletePlaylist(playlist.id);
          router.back();
        },
      },
    ]);
  }

  function move(index: number, by: -1 | 1) {
    const entry = rows[index]?.entry;
    const target = index + by;
    if (!entry || target < 0 || target >= rows.length) return;
    const [before, after] = by === -1 ? [rows[target - 1], rows[target]] : [rows[target], rows[target + 1]];
    void moveEntry(entry.id, positionBetween(before?.entry?.position ?? null, after?.entry?.position ?? null));
  }

  const picked = selection.selected.map((row) => row.song);

  function playPicked() {
    if (!picked.some((song) => song.fileUri !== null)) {
      ToastAndroid.show('None of these songs are on this phone yet', ToastAndroid.SHORT);
      return;
    }
    playSongs(picked, 0, source);
    selection.clear();
  }

  function removePicked() {
    if (!playlist) return;
    const entryIds = selection.selected.flatMap((row) => (row.entry ? [row.entry.id] : []));
    void removeEntries(entryIds).then(() => ToastAndroid.show(`Removed ${plural(entryIds.length, 'song')} from ${playlist.name}`, ToastAndroid.SHORT));
    selection.clear();
  }

  function confirmDeletePicked() {
    const ids = picked.map((song) => song.id);
    const what = plural(ids.length, 'song');
    Alert.alert(`Delete ${what}?`, `${ids.length === 1 ? 'It is' : 'They are'} removed from your library, every playlist and this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void deleteSongs(ids).then(() => ToastAndroid.show(`Deleted ${what}`, ToastAndroid.SHORT));
          selection.clear();
        },
      },
    ]);
  }

  function startReordering() {
    setSort('order');
    setQuery(null);
    setReordering(true);
  }

  const menu = playlist
    ? [
        { label: 'Rename', icon: 'edit' as const, onPress: () => setRenaming(true) },
        { label: 'Reorder songs', icon: 'reorder' as const, onPress: startReordering },
        { label: 'Delete playlist', icon: 'trash' as const, onPress: confirmDelete, danger: true, dividerBefore: true },
      ]
    : null;

  return (
    <Screen bottom>
      <View>
        <View style={styles.topBar}>
          <IconButton icon="back" label={query !== null ? 'Close search' : 'Back'} onPress={() => (query !== null ? closeSearch() : router.back())} />
          {reordering ? (
            <Touchable accessibilityRole="button" onPress={() => setReordering(false)} hitSlop={10} style={styles.done}>
              <Text style={styles.doneText}>Done</Text>
            </Touchable>
          ) : (
            <>
              <View style={styles.barMiddle}>
                {rows.length > 0 ? (
                  <ExpandingSearch value={query} onChangeText={setQuery} onOpen={openSearch} onClose={closeSearch} placeholder={`Search ${source.name}`} />
                ) : null}
                <Animated.View
                  importantForAccessibility={showTitle ? 'auto' : 'no-hide-descendants'}
                  style={[styles.barTitle, { opacity: titleProgress, pointerEvents: showTitle ? 'box-none' : 'none' }]}
                >
                  <Text numberOfLines={1} style={styles.barTitleText}>
                    {source.name}
                  </Text>
                  <Touchable
                    accessibilityRole="button"
                    accessibilityLabel={isSource && player.current ? 'Pause or play' : 'Play'}
                    onPress={playOrPause}
                    disabled={!anySaved}
                    round={SMALL_PLAY}
                    style={styles.smallPlay}
                  >
                    <PlayGlyph playing={isSource && player.current !== null} size={18} />
                  </Touchable>
                </Animated.View>
              </View>
              {playlist ? <IconButton icon="plus" label="Add songs" onPress={() => router.push(`/add-songs?playlistId=${playlist.id}`)} /> : null}
              {playlist && menu ? (
                <MenuButton
                  label="Playlist options"
                  icon="moreHorizontal"
                  color={colors.text}
                  note={`Created ${formatDate(playlist.createdAt)}\nChanged ${formatDate(playlist.updatedAt)}`}
                  items={menu}
                />
              ) : null}
            </>
          )}
        </View>
        <SelectionHeader selection={selection} durationMs={picked.reduce((sum, song) => sum + song.durationMs, 0)} />
      </View>
      <View style={styles.body}>
        <FlatList
          ref={list}
          data={shown}
          onScroll={(event) => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
            setScrolledPast(summaryHeight > 0 && scrollOffset.current > summaryHeight - 24);
          }}
          scrollEventThrottle={16}
          keyExtractor={rowKey}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.list, selection.active ? { paddingBottom: TOOLBAR_SPACE } : null]}
          ListHeaderComponent={
            <>
              <Animated.View
                importantForAccessibility={query === null ? 'auto' : 'no-hide-descendants'}
                style={[
                  styles.collapsing,
                  { pointerEvents: query === null ? 'auto' : 'none' },
                  summaryHeight > 0
                    ? {
                        height: searchProgress.interpolate({ inputRange: [0, 1], outputRange: [summaryHeight, 0] }),
                        opacity: searchProgress.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }),
                      }
                    : null,
                ]}
              >
                <Animated.View
                  onLayout={(event) => setSummaryHeight(event.nativeEvent.layout.height)}
                  style={[
                    summaryHeight > 0 ? styles.measured : null,
                    { transform: [{ translateY: searchProgress.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) }] },
                  ]}
                >
                  <DimWhileSelecting selecting={selection.active}>
                    <PlaylistSummary
                      source={source}
                      playlist={playlist}
                      songs={rows.map((row) => row.song)}
                      playing={isSource && player.current !== null}
                      onPlay={playOrPause}
                      onShuffle={shuffle}
                    />
                  </DimWhileSelecting>
                </Animated.View>
              </Animated.View>
              {reordering || rows.length === 0 ? null : (
                <DimWhileSelecting selecting={selection.active}>
                  <SortRow
                    label={(playlist ? PLAYLIST_SORTS : ALL_SONGS_SORTS).find((option) => option.value === sort)?.label ?? ''}
                    sorted={sort !== 'order'}
                    detail={searching ? `${shown.length} of ${plural(rows.length, 'song')}` : query !== null ? plural(rows.length, 'song') : undefined}
                    onPress={() => setChoosingSort(true)}
                  />
                </DimWhileSelecting>
              )}
            </>
          }
          ListEmptyComponent={
            loading ? undefined : searching ? (
              <Message title="No songs match" detail="Search looks at titles, artists and albums." />
            ) : (
              <Message title="No songs yet" detail={playlist ? 'Tap + to add songs from your library.' : 'Download songs from Home or Search.'} />
            )
          }
          renderItem={({ item, index }) => (
            <SongRow
              song={item.song}
              entry={item.entry}
              number={index + 1}
              current={player.current?.id === item.song.id}
              playlist={playlist}
              reordering={reordering}
              selecting={selection.active}
              ticked={selection.active && selection.isSelected(item)}
              highlight={searching ? (query ?? '') : ''}
              isFirst={index === 0}
              isLast={index === shown.length - 1}
              onPress={() => (selection.active ? selection.toggle(item) : openOrPlay(index))}
              onLongPress={reordering ? undefined : () => selection.start(item)}
              onMove={(by) => move(index, by)}
            />
          )}
        />
        <SelectionToolbar
          visible={selection.active}
          main={{
            label: `Add ${picked.length} to playlist`,
            icon: 'plusCircle',
            onPress: () => selection.openSheet(() => router.push(`/choose-playlist?songIds=${picked.map((song) => song.id).join(',')}`)),
          }}
          extras={[
            { label: 'Play these songs', icon: 'play', onPress: playPicked },
            ...(playlist ? [{ label: 'Remove from this playlist', icon: 'close' as const, onPress: removePicked }] : []),
            { label: 'Delete from library', icon: 'trash', onPress: confirmDeletePicked, danger: true },
          ]}
        />
      </View>
      <MiniPlayer />
      <SortSheet
        visible={choosingSort}
        options={playlist ? PLAYLIST_SORTS : ALL_SONGS_SORTS}
        value={sort}
        onChange={setSort}
        onClose={() => setChoosingSort(false)}
      />
      {playlist ? (
        <NamePrompt
          visible={renaming}
          title="Rename playlist"
          action="Rename"
          initial={playlist.name}
          onSubmit={(name) => void renamePlaylist(playlist.id, name)}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </Screen>
  );
}

function TopBar({ children }: { children?: ReactNode }) {
  return (
    <View style={styles.topBar}>
      <IconButton icon="back" label="Back" onPress={() => router.back()} />
      {children}
    </View>
  );
}

// Only mounted for the playlist that is playing, so other playlists do not follow the clock.
function PlayGlyph({ playing, size }: { playing: boolean; size: number }) {
  return playing ? <LivePlayGlyph size={size} /> : <Icon name="play" size={size} color={colors.onAccent} />;
}

function LivePlayGlyph({ size }: { size: number }) {
  const status = usePlaybackStatus();
  return <Icon name={status.playing ? 'pause' : 'play'} size={size} color={colors.onAccent} />;
}

const SMALL_PLAY = 36;

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 52, paddingHorizontal: 8 },
  done: { paddingHorizontal: 12 },
  barMiddle: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  // Leaves room on the right for the search icon.
  barTitle: { position: 'absolute', left: 4, right: TOUCH + 4, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  barTitleText: { flex: 1, fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  smallPlay: {
    width: SMALL_PLAY,
    height: SMALL_PLAY,
    borderRadius: SMALL_PLAY / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  collapsing: { overflow: 'hidden' },
  measured: { position: 'absolute', top: 0, left: 0, right: 0 },
  doneText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.accent },
  body: { flex: 1 },
  list: { paddingBottom: 32 },
});
