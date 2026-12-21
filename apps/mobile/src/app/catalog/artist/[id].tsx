import type { ArtistResponse, CatalogTrack } from '@audiostash/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useArtist } from '../../../api/queries.ts';
import { formatCount } from '../../../lib/format.ts';
import { ArtistCard, DownloadAllButton, Shelf, TrackRow, TrackSelectionHeader, TrackSelectionToolbar, useTrackSelection } from '../../../ui/catalog.tsx';
import { CatalogPage } from '../../../ui/catalog-page.tsx';
import { Cover, SectionTitle, Touchable } from '../../../ui/components.tsx';
import { Repeat, TrackRowPlaceholder } from '../../../ui/placeholders.tsx';
import { DimWhileSelecting, type Selection, TOOLBAR_SPACE } from '../../../ui/selection.tsx';
import { colors, fonts, text } from '../../../ui/theme.ts';

const PICTURE = 168;
// Popular songs shown before See all, as in the home charts.
const PREVIEW = 10;

export default function ArtistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const artist = useArtist(Number(id));
  const [showAll, setShowAll] = useState(false);
  const topTracks = artist.data?.topTracks ?? [];
  const shown = showAll ? topTracks : topTracks.slice(0, PREVIEW);
  const selection = useTrackSelection(shown);
  return (
    <CatalogPage
      query={artist}
      placeholder={<ArtistPlaceholder />}
      headerOverlay={<TrackSelectionHeader selection={selection} />}
      overlay={<TrackSelectionToolbar selection={selection} />}
    >
      {(page) => <ArtistPage page={page} shown={shown} showAll={showAll} onShowAll={setShowAll} selection={selection} />}
    </CatalogPage>
  );
}

interface ArtistPageProps {
  page: ArtistResponse;
  shown: CatalogTrack[];
  showAll: boolean;
  onShowAll: (showAll: boolean) => void;
  selection: Selection<CatalogTrack>;
}

function ArtistPage({ page, shown, showAll, onShowAll, selection }: ArtistPageProps) {
  const { artist, topTracks, related } = page;
  return (
    <ScrollView contentContainerStyle={[styles.content, selection.active ? { paddingBottom: TOOLBAR_SPACE } : null]}>
      <View style={styles.identity}>
        <Cover uri={artist.pictureUrl} size={PICTURE} radius={PICTURE / 2} />
        <Text accessibilityRole="header" style={[text.screenTitle, styles.name]}>
          {artist.name}
        </Text>
        {artist.fans ? <Text style={text.secondary}>{formatCount(artist.fans)} fans</Text> : null}
      </View>

      {topTracks.length > 0 ? (
        <>
          <SectionTitle title="Popular">
            <View style={styles.titleActions}>
              {topTracks.length > PREVIEW ? (
                <Touchable accessibilityRole="button" onPress={() => onShowAll(!showAll)} hitSlop={8} dimOnPress>
                  <Text style={styles.seeAll}>{showAll ? 'Show less' : 'See all'}</Text>
                </Touchable>
              ) : null}
              {/* Downloads the songs on screen, so See all decides between the first 10 and all of them. */}
              <DimWhileSelecting selecting={selection.active}>
                <DownloadAllButton tracks={shown} />
              </DimWhileSelecting>
            </View>
          </SectionTitle>
          {shown.map((track, i) => (
            <TrackRow key={track.id} track={track} rank={i + 1} showAlbum selection={selection} />
          ))}
        </>
      ) : null}

      {related.length > 0 ? (
        <View style={styles.section}>
          <SectionTitle title="Similar artists" />
          <Shelf items={related} keyOf={(similar) => String(similar.deezerId)} render={(similar) => <ArtistCard artist={similar} />} />
        </View>
      ) : null}
    </ScrollView>
  );
}

function ArtistPlaceholder() {
  return (
    <>
      <View style={styles.identity}>
        <View style={styles.picturePlaceholder} />
      </View>
      <Repeat times={6}>
        <TrackRowPlaceholder ranked />
      </Repeat>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 32 },
  identity: { alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingBottom: 8 },
  picturePlaceholder: { width: PICTURE, height: PICTURE, borderRadius: PICTURE / 2, backgroundColor: colors.raised },
  name: { marginTop: 10, textAlign: 'center' },
  section: { marginTop: 16 },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  seeAll: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textMuted },
});
