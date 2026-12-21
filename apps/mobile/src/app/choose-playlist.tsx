import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, ToastAndroid, View } from 'react-native';
import { usePlaylists } from '../api/queries.ts';
import { addSongsToPlaylists, createPlaylist } from '../db/mutations.ts';
import { plural } from '../lib/format.ts';
import { addedMessage } from '../lib/playlists.ts';
import { toggled } from '../lib/selection.ts';
import { Button, CoverGrid, Sheet, Touchable } from '../ui/components.tsx';
import { Icon } from '../ui/Icon.tsx';
import { endSelection, SelectBox } from '../ui/selection.tsx';
import { colors, fonts, text } from '../ui/theme.ts';

const NONE: ReadonlySet<string> = new Set();

// Adds library songs to one or more playlists. songIds is a comma-separated list.
export default function ChoosePlaylistSheet() {
  const { songIds = '' } = useLocalSearchParams<{ songIds: string }>();
  const ids = songIds.split(',').filter(Boolean);
  const playlists = usePlaylists();
  const [selected, setSelected] = useState(NONE);
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const [typingName, setTypingName] = useState(false);
  const [busy, setBusy] = useState(false);

  const all = playlists.data ?? [];
  // New playlists made in this sheet go first. The rest are sorted by name, then by creation date.
  const created = all.filter(({ playlist }) => createdIds.includes(playlist.id));
  const others = all.filter(({ playlist }) => !createdIds.includes(playlist.id));
  const rows = [...created, ...others];
  const selectedRows = rows.filter(({ playlist }) => selected.has(playlist.id));

  async function addNewPlaylist(name: string) {
    setTypingName(false);
    try {
      const id = await createPlaylist(name);
      setCreatedIds((current) => [...current, id]);
      setSelected((current) => new Set(current).add(id));
    } catch (error) {
      console.error('Creating a playlist failed:', error);
      ToastAndroid.show('Could not create the playlist. Try again.', ToastAndroid.SHORT);
    }
  }

  async function addToSelected() {
    setBusy(true);
    try {
      const results = await addSongsToPlaylists(
        selectedRows.map(({ playlist }) => playlist),
        ids,
      );
      ToastAndroid.show(addedMessage(ids.length, results), ToastAndroid.SHORT);
      endSelection();
      router.back();
    } catch (error) {
      console.error('Adding songs to playlists failed:', error);
      ToastAndroid.show('Could not add the songs. Try again.', ToastAndroid.SHORT);
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={() => router.back()}>
      <Text accessibilityRole="header" style={styles.title}>
        {ids.length === 1 ? 'Add to playlists' : `Add ${ids.length} songs to playlists`}
      </Text>

      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {typingName ? (
          <NameRow onDone={(name) => void addNewPlaylist(name)} onCancel={() => setTypingName(false)} />
        ) : (
          <Touchable accessibilityRole="button" onPress={() => setTypingName(true)} style={styles.row}>
            <View style={styles.newTile}>
              <Icon name="plus" size={22} color={colors.accent} />
            </View>
            <Text style={[text.title, styles.rowText]}>New playlist</Text>
          </Touchable>
        )}
        {rows.map(({ playlist, songCount, tiles }) => (
          <Touchable
            key={playlist.id}
            role="checkbox"
            accessibilityState={{ checked: selected.has(playlist.id) }}
            onPress={() => setSelected((current) => toggled(current, playlist.id))}
            style={styles.row}
          >
            <CoverGrid tiles={tiles} size={44} radius={6} />
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={text.title}>
                {playlist.name}
              </Text>
              <Text style={text.secondary}>{plural(songCount, 'song')}</Text>
            </View>
            <SelectBox selected={selected.has(playlist.id)} />
          </Touchable>
        ))}
      </ScrollView>

      <Button
        label={selectedRows.length === 0 ? 'Pick playlists' : `Add to ${plural(selectedRows.length, 'playlist')}`}
        onPress={() => void addToSelected()}
        disabled={selectedRows.length === 0}
        busy={busy}
      />
    </Sheet>
  );
}

// The "New playlist" row turns into this in place: the name is typed where the row's title was,
// and the round button sits where the select boxes are. Leaving it empty puts the row back.
function NameRow({ onDone, onCancel }: { onDone: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState('');
  const trimmed = value.trim();

  function submit() {
    if (trimmed) onDone(trimmed);
    else onCancel();
  }

  return (
    <View style={styles.row}>
      <View style={styles.newTile}>
        <Icon name="plus" size={22} color={colors.accent} />
      </View>
      <TextInput
        value={value}
        onChangeText={setValue}
        placeholder="Name the playlist"
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        autoFocus
        maxLength={200}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={submit}
        onBlur={() => {
          if (!trimmed) onCancel();
        }}
        style={styles.nameInput}
      />
      <Touchable accessibilityRole="button" accessibilityLabel="Add this playlist" disabled={!trimmed} onPress={submit} round={CONFIRM} style={styles.confirm}>
        <Icon name="check" size={18} color={colors.onAccent} strokeWidth={2.6} />
      </Touchable>
    </View>
  );
}

const CONFIRM = 32;

const styles = StyleSheet.create({
  title: { fontFamily: fonts.headingSemibold, fontSize: 18, color: colors.text },
  list: { maxHeight: 420, marginHorizontal: -20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, paddingLeft: 20, paddingRight: 24 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  newTile: { width: 44, height: 44, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  nameInput: {
    ...text.title,
    flex: 1,
    minWidth: 0,
    height: 40,
    padding: 0,
    borderBottomWidth: 2,
    borderBottomColor: colors.accent,
  },
  confirm: {
    width: CONFIRM,
    height: CONFIRM,
    marginHorizontal: -4,
    borderRadius: CONFIRM / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
});
