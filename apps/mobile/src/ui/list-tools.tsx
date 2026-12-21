import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, type StyleProp, StyleSheet, Text, TextInput, type TextStyle, View } from 'react-native';
import { matchParts } from '../lib/song-order.ts';
import { Sheet, Touchable } from './components.tsx';
import { Icon } from './Icon.tsx';
import { CHANGE_MS, motionMs, useAnimatedSwitch } from './motion.ts';
import { colors, fonts, TOUCH, text } from './theme.ts';

// Search and sort for a list of songs.

export interface SortOption<T extends string> {
  value: T;
  label: string;
}

interface ExpandingSearchProps {
  // Null while the field is closed.
  value: string | null;
  onChangeText: (value: string) => void;
  onOpen: () => void;
  onClose: () => void;
  placeholder: string;
}

// A search icon that grows into a field across the space to its left. Put it in a row
// where it can take that space.
export function ExpandingSearch({ value, onChangeText, onOpen, onClose, placeholder }: ExpandingSearchProps) {
  const open = value !== null;
  const [room, setRoom] = useState(TOUCH);
  // A width cannot animate on the native driver.
  const progress = useAnimatedSwitch(open, false);
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: [TOUCH, Math.max(TOUCH, room)] });
  const backgroundColor = progress.interpolate({ inputRange: [0, 1], outputRange: [CLEAR_SURFACE, colors.surface] });
  // The text comes in once the field is wide enough to hold it.
  const textOpacity = progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] });

  return (
    <View style={styles.room} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      <Animated.View style={[styles.search, { width, backgroundColor }]}>
        <Touchable accessibilityRole="button" accessibilityLabel="Search these songs" disabled={open} onPress={onOpen} round={TOUCH} style={styles.searchIcon}>
          <Icon name="search" size={open ? 18 : 22} color={open ? colors.textFaint : colors.text} />
        </Touchable>
        {open ? (
          <Animated.View style={[styles.searchText, { opacity: textOpacity }]}>
            <TextInput
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              cursorColor={colors.accent}
              autoFocus
              returnKeyType="search"
              style={styles.searchInput}
            />
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={value ? 'Clear search' : 'Close search'}
              onPress={() => (value ? onChangeText('') : onClose())}
              hitSlop={6}
              round={CLOSE_SIZE}
              style={styles.searchClose}
            >
              <Icon name="close" size={16} color={colors.textMuted} />
            </Touchable>
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

interface SortRowProps {
  label: string;
  // True while the songs are not in their usual order. The row is lit, so a sorted list is never a surprise.
  sorted: boolean;
  // Shown on the right, such as how many songs match a search.
  detail?: string;
  onPress: () => void;
}

// Sits above a list of songs and says what order it is in. Tapping it opens the sort sheet.
export function SortRow({ label, sorted, detail, onPress }: SortRowProps) {
  const color = sorted ? colors.accent : colors.textSecondary;
  return (
    <View style={styles.sortRow}>
      <Touchable accessibilityRole="button" accessibilityLabel={`Sort, now ${label}`} onPress={onPress} hitSlop={10} dimOnPress style={styles.sortButton}>
        <Icon name="sort" size={16} color={color} />
        <Text style={[styles.sortLabel, { color }]}>{label}</Text>
        <Icon name="down" size={14} color={color} />
      </Touchable>
      {detail ? <Text style={text.secondary}>{detail}</Text> : null}
    </View>
  );
}

// One line of text with the parts that match a search query highlighted.
export function Highlighted({ value, query, style }: { value: string; query: string; style: StyleProp<TextStyle> }) {
  // Each match is keyed by where it starts in the text, which is unique.
  let start = 0;
  const parts = matchParts(value, query).map((part) => {
    const key = start;
    start += part.text.length;
    return part.match ? (
      <Text key={key} style={styles.match}>
        {part.text}
      </Text>
    ) : (
      part.text
    );
  });
  return (
    <Text numberOfLines={1} style={style}>
      {parts}
    </Text>
  );
}

interface SortSheetProps<T extends string, G extends string> {
  visible: boolean;
  options: readonly SortOption<T>[];
  value: T;
  onChange: (value: T) => void;
  // A row of choices above the orders, such as grouping songs by artist. Picking one keeps the sheet open.
  group?: { options: readonly SortOption<G>[]; value: G; onChange: (value: G) => void };
  onClose: () => void;
}

export function SortSheet<T extends string, G extends string>({ visible, options, value, onChange, group, onClose }: SortSheetProps<T, G>) {
  // Stays on screen until it has slid away.
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  // Starts once the sheet is on screen, so the open animation has something to move.
  useEffect(() => {
    if (!mounted) return;
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: motionMs(visible ? OPEN_MS : CHANGE_MS),
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, mounted, progress]);

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Sheet onClose={onClose} progress={progress}>
        {group ? (
          <>
            <Text accessibilityRole="header" style={styles.heading}>
              Group
            </Text>
            <View accessibilityRole="radiogroup" style={styles.segments}>
              {group.options.map((option) => {
                const checked = option.value === group.value;
                return (
                  <Touchable
                    key={option.value}
                    role="radio"
                    accessibilityState={{ checked }}
                    onPress={() => group.onChange(option.value)}
                    style={[styles.segment, checked ? styles.segmentOn : null]}
                  >
                    <Text style={[styles.segmentText, checked ? { color: colors.accent } : null]}>{option.label}</Text>
                  </Touchable>
                );
              })}
            </View>
          </>
        ) : null}
        <Text accessibilityRole="header" style={group ? styles.heading : styles.title}>
          {group ? 'Sort' : 'Sort by'}
        </Text>
        <View accessibilityRole="radiogroup">
          {options.map((option) => {
            const checked = option.value === value;
            return (
              <Touchable
                key={option.value}
                role="radio"
                accessibilityState={{ checked }}
                onPress={() => {
                  onChange(option.value);
                  onClose();
                }}
                style={styles.option}
              >
                <Text style={[text.title, styles.optionText, checked ? { color: colors.accent } : null]}>{option.label}</Text>
                {checked ? <Icon name="check" size={20} color={colors.accent} /> : null}
              </Touchable>
            );
          })}
        </View>
      </Sheet>
    </Modal>
  );
}

// A sheet takes a little longer to come in than to go.
const OPEN_MS = 260;
// The surface colour with no opacity, so the field fades in from the icon without a grey flash.
const CLEAR_SURFACE = 'rgba(21, 23, 26, 0)';
// Slimmer than a touch target, which the icon still is across.
const FIELD_HEIGHT = 40;
// The clear button, a circle that fits inside the field.
const CLOSE_SIZE = 32;
// The accent at low opacity, behind the letters that match a search.
const MATCH_TINT = 'rgba(245, 184, 61, 0.3)';

const styles = StyleSheet.create({
  // Lets touches through to whatever sits beside the icon, such as the top bar's title.
  room: { flex: 1, alignItems: 'flex-end', pointerEvents: 'box-none' },
  search: { flexDirection: 'row', alignItems: 'center', height: FIELD_HEIGHT, borderRadius: FIELD_HEIGHT / 2, overflow: 'hidden' },
  searchIcon: { width: TOUCH, height: FIELD_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  searchText: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, minWidth: 0, height: FIELD_HEIGHT, padding: 0, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  searchClose: { width: CLOSE_SIZE, height: CLOSE_SIZE, marginRight: 4, alignItems: 'center', justifyContent: 'center' },
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 40, paddingHorizontal: 20 },
  sortButton: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sortLabel: { fontFamily: fonts.semibold, fontSize: 13 },
  match: { color: colors.text, backgroundColor: MATCH_TINT },
  title: { fontFamily: fonts.headingSemibold, fontSize: 18, color: colors.text },
  heading: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.4, color: colors.textFaint },
  segments: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, backgroundColor: colors.background },
  segment: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  segmentOn: { backgroundColor: colors.accentTint },
  segmentText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary },
  // Reaches the sheet's edges, so it lights up edge to edge when pressed.
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, marginHorizontal: -20, paddingHorizontal: 20 },
  optionText: { flex: 1 },
});
