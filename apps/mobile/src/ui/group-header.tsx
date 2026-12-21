import { Animated, StyleSheet, Text, View } from 'react-native';
import { Cover, Touchable } from './components.tsx';
import { Icon } from './Icon.tsx';
import { MenuButton, type MenuItem } from './menu.tsx';
import { SelectBox, TickTint } from './selection.tsx';
import { colors, fonts, text } from './theme.ts';

interface GroupHeaderProps {
  title: string;
  // Under the title, such as "3 songs · 11 mins".
  detail: string;
  cover: { uri: string | null; color: string | null };
  // Artists get a round picture, albums a square cover.
  round: boolean;
  folded: boolean;
  // How far the group is open, from 0 to 1. The arrow turns with it.
  unfold: Animated.Value;
  selecting: boolean;
  // Every song of the group is ticked.
  ticked: boolean;
  // Folds the group, or while selecting, ticks all of its songs.
  onPress: () => void;
  // The arrow always folds the group, even while selecting.
  onFold: () => void;
  // Starts selecting, with all of the group's songs ticked.
  onLongPress: () => void;
  menu: MenuItem[];
}

// The header above an artist's or an album's songs in a grouped list.
export function GroupHeader({ title, detail, cover, round, folded, unfold, selecting, ticked, onPress, onFold, onLongPress, menu }: GroupHeaderProps) {
  // The whole row is the button, so it lights up edge to edge. The arrow and the end take their own taps.
  return (
    <Touchable
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: ticked } : { expanded: !folded }}
      accessibilityLabel={selecting ? `All songs by ${title}` : title}
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.header}
    >
      <TickTint ticked={ticked} />
      <Touchable accessibilityRole="button" accessibilityLabel={folded ? `Open ${title}` : `Fold ${title}`} onPress={onFold} round={ARROW} style={styles.arrow}>
        <Animated.View style={{ transform: [{ rotate: unfold.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }}>
          <Icon name="forward" size={18} color={colors.textMuted} />
        </Animated.View>
      </Touchable>
      <View style={styles.main}>
        <Cover uri={cover.uri} color={cover.color} size={PICTURE} radius={round ? PICTURE / 2 : 8} />
        <View style={styles.text}>
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
          <Text numberOfLines={1} style={styles.detail}>
            {detail}
          </Text>
        </View>
      </View>
      {/* Takes the menu's place while selecting, as on song rows. */}
      <View style={styles.end}>{selecting ? <SelectBox selected={ticked} /> : <MenuButton label={`More for ${title}`} items={menu} />}</View>
    </Touchable>
  );
}

const ARROW = 36;
const ARROW_LEFT = 6;
const PICTURE = 48;

// Where an open group's guide line runs down the left of its songs: under the middle of the arrow.
export const GUIDE_LEFT = ARROW_LEFT + ARROW / 2 - 1;

const styles = StyleSheet.create({
  // Opaque, because it sticks to the top while the songs scroll under it.
  header: { flexDirection: 'row', alignItems: 'center', height: 64, paddingLeft: ARROW_LEFT, paddingRight: 8, backgroundColor: colors.background },
  arrow: { width: ARROW, height: ARROW, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 6 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  detail: { ...text.small, color: colors.textFaint },
  end: { width: 44, alignItems: 'center' },
});
