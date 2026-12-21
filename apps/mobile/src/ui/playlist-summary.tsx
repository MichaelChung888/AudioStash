import type { Playlist } from '@audiostash/contracts';
import { StyleSheet, Text, View } from 'react-native';
import type { LibrarySong } from '../db/library.ts';
import { sourceName } from '../downloads/describe.ts';
import { formatBytes, formatCompactDuration } from '../lib/format.ts';
import { usePlaybackStatus } from '../player/hooks.ts';
import type { PlaySource } from '../player/player.ts';
import { Button, CoverGrid, type CoverTile } from './components.tsx';
import { Icon } from './Icon.tsx';
import { colors, fonts, text } from './theme.ts';

interface PlaylistSummaryProps {
  source: PlaySource;
  // Null for All songs.
  playlist: Playlist | null;
  songs: LibrarySong[];
  playing: boolean;
  onPlay: () => void;
  onShuffle: () => void;
}

// The top of a playlist's screen: its cover and name, its totals, and Play and Shuffle.
export function PlaylistSummary({ source, playlist, songs, playing, onPlay, onShuffle }: PlaylistSummaryProps) {
  const tiles: CoverTile[] = songs.slice(0, 4).map((song) => ({ uri: song.coverUri, color: song.coverColor }));
  const durationMs = songs.reduce((sum, song) => sum + song.durationMs, 0);
  const sizeOnPhone = songs.reduce((sum, song) => sum + (song.fileUri ? song.audio.sizeBytes : 0), 0);
  const origin = !playlist
    ? 'Your library'
    : playlist.sourceUrl
      ? `Imported from ${sourceName({ sourceKind: 'url', sourceUrl: playlist.sourceUrl })}`
      : 'Made by you';
  const anySaved = songs.some((song) => song.fileUri !== null);

  return (
    <View style={styles.summary}>
      <View style={styles.identity}>
        {playlist ? (
          <CoverGrid tiles={tiles} size={120} radius={10} />
        ) : (
          <View style={styles.allCover}>
            <Icon name="music" size={48} color={colors.onAccent} />
          </View>
        )}
        <View style={styles.identityText}>
          <Text style={styles.kind}>Playlist</Text>
          <Text accessibilityRole="header" numberOfLines={3} style={styles.name}>
            {source.name}
          </Text>
          <Text style={text.secondary}>{origin}</Text>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat value={String(songs.length)} label={songs.length === 1 ? 'song' : 'songs'} />
        <Stat value={formatCompactDuration(durationMs)} label="long" />
        <Stat value={formatBytes(sizeOnPhone)} label="on this phone" />
      </View>

      <View style={styles.actions}>
        {playing ? (
          <LivePlayButton onPress={onPlay} disabled={!anySaved} />
        ) : (
          <Button label="Play" icon="play" onPress={onPlay} disabled={!anySaved} style={styles.action} />
        )}
        <Button label="Shuffle" icon="shuffle" variant="quiet" onPress={onShuffle} disabled={!anySaved} style={styles.action} />
      </View>
    </View>
  );
}

// Only mounted for the playlist that is playing, so other playlists do not follow the clock.
function LivePlayButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  const status = usePlaybackStatus();
  return (
    <Button label={status.playing ? 'Pause' : 'Play'} icon={status.playing ? 'pause' : 'play'} onPress={onPress} disabled={disabled} style={styles.action} />
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text numberOfLines={1} style={styles.statValue}>
        {value}
      </Text>
      <Text style={text.small}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 16, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 12 },
  identity: { flexDirection: 'row', alignItems: 'flex-end', gap: 16 },
  identityText: { flex: 1, minWidth: 0, gap: 2 },
  allCover: { width: 120, height: 120, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  kind: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textFaint },
  name: { fontFamily: fonts.heading, fontSize: 26, letterSpacing: -0.52, color: colors.text },
  stats: { flexDirection: 'row', gap: 8 },
  // Each tile starts at the width of its text and shares out the space left.
  // Otherwise equal tiles cut off a long length such as "1 hr 52 mins".
  stat: { flexGrow: 1, gap: 2, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surface },
  statValue: { fontFamily: fonts.headingSemibold, fontSize: 18, color: colors.text },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1, height: 48, borderRadius: 24 },
});
