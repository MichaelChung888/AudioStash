import type { CatalogTrack, Genre } from '@audiostash/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { memo, type ReactNode, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../../api/client.ts';
import { keys, useCharts, useForYou, useGenres, useStatus, useTopArtists, useTrending } from '../../api/queries.ts';
import { config } from '../../config.ts';
import { ArtistCard, Shelf, TrackCard, TrackRow, TrackSelectionHeader, TrackSelectionToolbar, useTrackSelection } from '../../ui/catalog.tsx';
import { Button, Chip, Screen, SectionTitle, StatusDot, Touchable } from '../../ui/components.tsx';
import { Icon, Logo } from '../../ui/Icon.tsx';
import { ArtistCardPlaceholder, Pulse, Repeat, ShelfPlaceholder, TrackCardPlaceholder, TrackRowPlaceholder } from '../../ui/placeholders.tsx';
import { type Selection, TOOLBAR_SPACE } from '../../ui/selection.tsx';
import { colors, fonts, text } from '../../ui/theme.ts';

const ALL_GENRES: Genre = { id: 0, name: 'All' };
const CHART_PREVIEW = 10;

export default function HomeScreen() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [genre, setGenre] = useState<Genre>(ALL_GENRES);
  const [showAll, setShowAll] = useState(false);
  const charts = useCharts(genre.id);
  const tracks = charts.data ?? [];
  const shown = showAll ? tracks : tracks.slice(0, CHART_PREVIEW);
  const selection = useTrackSelection(shown);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([client.refetchQueries({ queryKey: keys.catalog, type: 'active' }), client.refetchQueries({ queryKey: keys.status })]);
    setRefreshing(false);
  }

  return (
    <Screen>
      <View>
        <HomeHeader />
        <TrackSelectionHeader selection={selection} />
      </View>
      <View style={styles.body}>
        <ScrollView
          contentContainerStyle={[styles.content, selection.active ? { paddingBottom: TOOLBAR_SPACE } : null]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.raised}
            />
          }
        >
          <Charts
            genre={genre}
            onGenre={(picked) => {
              setGenre(picked);
              setShowAll(false);
            }}
            showAll={showAll}
            onShowAll={setShowAll}
            charts={charts}
            shown={shown}
            selection={selection}
          />
          <Shelves />
        </ScrollView>
        <TrackSelectionToolbar selection={selection} />
      </View>
    </Screen>
  );
}

function HomeHeader() {
  const status = useStatus();
  const online = status.data?.worker.online ?? false;
  return (
    <View style={styles.header}>
      <View style={styles.brand}>
        <Logo size={28} />
        <Text style={styles.brandName}>AudioStash</Text>
      </View>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={online ? 'Your PC is online. Open downloads' : 'Your PC is offline. Open downloads'}
        onPress={() => router.navigate('/downloads')}
        style={styles.pill}
      >
        <StatusDot online={online} />
        <Text style={styles.pillText}>{status.data ? (online ? 'PC online' : 'PC offline') : 'Checking PC'}</Text>
      </Touchable>
      <Touchable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} hitSlop={6} round={32} style={styles.avatar}>
        <Icon name="user" size={18} color={colors.textSecondary} />
      </Touchable>
    </View>
  );
}

interface ChartsProps {
  genre: Genre;
  onGenre: (genre: Genre) => void;
  showAll: boolean;
  onShowAll: (showAll: boolean) => void;
  charts: ReturnType<typeof useCharts>;
  shown: CatalogTrack[];
  selection: Selection<CatalogTrack>;
}

function Charts({ genre, onGenre, showAll, onShowAll, charts, shown, selection }: ChartsProps) {
  const genres = useGenres();
  const genreList = genres.data ? (genres.data.some((g) => g.id === 0) ? genres.data : [ALL_GENRES, ...genres.data]) : [ALL_GENRES];
  const tracks = charts.data ?? [];

  return (
    <View>
      <FlatList
        horizontal
        data={genreList}
        keyExtractor={(g) => String(g.id)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        renderItem={({ item }) => <Chip label={item.name} selected={item.id === genre.id} onPress={() => onGenre(item)} />}
      />
      <SectionTitle title={`Top 50 · ${genre.id === 0 ? 'All genres' : genre.name}`}>
        {tracks.length > CHART_PREVIEW ? (
          <Touchable accessibilityRole="button" onPress={() => onShowAll(!showAll)} hitSlop={8} dimOnPress>
            <Text style={styles.seeAll}>{showAll ? 'Show less' : 'See all'}</Text>
          </Touchable>
        ) : null}
      </SectionTitle>
      <Loadable
        query={charts}
        empty="No chart for this genre right now."
        placeholder={
          <Repeat times={CHART_PREVIEW}>
            <TrackRowPlaceholder ranked />
          </Repeat>
        }
      >
        {shown.map((track, i) => (
          <TrackRow key={track.id} track={track} rank={i + 1} selection={selection} />
        ))}
      </Loadable>
    </View>
  );
}

// Memoised because every tick while selecting re-renders the screen, and the shelves do not change with it.
const Shelves = memo(function Shelves() {
  return (
    <>
      <Trending />
      <PopularArtists />
      <ForYou />
    </>
  );
});

function Trending() {
  const trending = useTrending();
  return (
    <View style={styles.section}>
      <SectionTitle title={trendingTitle(config.chartCountry)} />
      <Loadable query={trending} empty="Nothing trending right now." placeholder={<ShelfPlaceholder card={<TrackCardPlaceholder />} />}>
        <TrackShelf tracks={trending.data ?? []} />
      </Loadable>
    </View>
  );
}

function PopularArtists() {
  const artists = useTopArtists();
  return (
    <View style={styles.section}>
      <SectionTitle title="Popular artists" />
      <Loadable query={artists} empty="No artists to show right now." placeholder={<ShelfPlaceholder card={<ArtistCardPlaceholder />} />}>
        <Shelf items={artists.data ?? []} keyOf={(artist) => String(artist.deezerId)} render={(artist) => <ArtistCard artist={artist} />} />
      </Loadable>
    </View>
  );
}

function ForYou() {
  const forYou = useForYou();
  // Built from the library, so it is empty until there are a few songs to go on.
  if (!forYou.data?.length) return null;
  return forYou.data.map((section) => (
    <View key={section.title} style={styles.section}>
      <SectionTitle title={section.title} reason={section.reason} />
      <TrackShelf tracks={section.tracks} />
    </View>
  ));
}

function TrackShelf({ tracks }: { tracks: CatalogTrack[] }) {
  return <Shelf items={tracks} keyOf={(track) => track.id} render={(track) => <TrackCard track={track} />} />;
}

interface LoadableProps {
  query: { isPending: boolean; isError: boolean; error: unknown; data?: readonly unknown[]; refetch: () => unknown };
  empty: string;
  placeholder: ReactNode;
  children: ReactNode;
}

function Loadable({ query, empty, placeholder, children }: LoadableProps) {
  if (query.isPending) return <Pulse>{placeholder}</Pulse>;
  if (query.isError)
    return (
      <View style={styles.problem}>
        <Text style={text.secondary}>{errorMessage(query.error)}</Text>
        <Button label="Try again" variant="outline" onPress={() => void query.refetch()} />
      </View>
    );
  if (!query.data?.length) return <Text style={[text.secondary, styles.problem]}>{empty}</Text>;
  return children;
}

function trendingTitle(country: string): string {
  const names: Record<string, string> = { gb: 'the UK', us: 'the US' };
  if (names[country]) return `Trending in ${names[country]}`;
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(country.toUpperCase());
    return name ? `Trending in ${name}` : 'Trending';
  } catch {
    return 'Trending';
  }
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 56, paddingHorizontal: 20 },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandName: { fontFamily: fonts.heading, fontSize: 22, letterSpacing: -0.44, color: colors.text },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.surface },
  pillText: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  body: { flex: 1 },
  content: { paddingBottom: 24 },
  chips: { gap: 8, paddingTop: 8, paddingHorizontal: 20 },
  section: { marginTop: 28 },
  seeAll: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textMuted },
  problem: { alignItems: 'flex-start', gap: 12, paddingHorizontal: 20, paddingVertical: 12 },
});
