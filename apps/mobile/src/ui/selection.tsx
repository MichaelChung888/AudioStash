import { useIsFocused } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  type StyleProp,
  StyleSheet,
  Text,
  ToastAndroid,
  Vibration,
  View,
  type ViewStyle,
} from 'react-native';
import { formatCompactDuration } from '../lib/format.ts';
import { pickSelected, toggled } from '../lib/selection.ts';
import { IconButton, Touchable } from './components.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { colors, fonts, text } from './theme.ts';

// Multi-select on song lists. A long-press ticks a song and starts it. Tapping rows ticks
// and unticks them. The ✕, the back gesture or unticking the last song ends it.

const NONE: ReadonlySet<string> = new Set();
const VIBRATE_MS = 20;
// Room under a list for the floating toolbar, so the last song can scroll above it.
export const TOOLBAR_SPACE = 84;

// How many screens are selecting. The mini player hides meanwhile, so the toolbar has the bottom to itself.
let selecting = 0;
const listeners = new Set<() => void>();

function changeSelecting(by: 1 | -1): void {
  selecting += by;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAnySelecting(): boolean {
  return useSyncExternalStore(subscribe, () => selecting > 0);
}

const enders = new Set<() => void>();

// Called by a sheet opened from the toolbar once its action is done.
export function endSelection(): void {
  for (const end of enders) end();
}

export interface Selection<T> {
  active: boolean;
  // In list order.
  selected: T[];
  allSelected: boolean;
  canSelect: (item: T) => boolean;
  isSelected: (item: T) => boolean;
  toggle: (item: T) => void;
  // For a long-press: starts selecting, or ticks one more song.
  start: (item: T) => void;
  toggleAll: () => void;
  clear: () => void;
  // Opens a sheet over the screen. The ticks stay meanwhile, so closing the sheet without finishing keeps them.
  openSheet: (open: () => void) => void;
}

export function useSelection<T>(items: readonly T[], keyOf: (item: T) => string, canSelect: (item: T) => boolean = always): Selection<T> {
  const [ids, setIds] = useState(NONE);
  const focused = useIsFocused();
  const sheetOpen = useRef(false);
  const selected = pickSelected(items, ids, keyOf, canSelect);
  const selectable = items.filter(canSelect);
  const active = selected.length > 0;
  const allSelected = active && selected.length === selectable.length;

  useEffect(() => {
    const end = () => setIds(NONE);
    enders.add(end);
    return () => {
      enders.delete(end);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    changeSelecting(1);
    return () => changeSelecting(-1);
  }, [active]);

  // Leaving the screen, such as for another tab, ends it. Opening a sheet from the toolbar does not.
  useEffect(() => {
    if (focused) sheetOpen.current = false;
    else if (!sheetOpen.current) setIds(NONE);
  }, [focused]);

  // Only while on top, so back still closes a sheet first.
  useEffect(() => {
    if (!active || !focused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setIds(NONE);
      return true;
    });
    return () => subscription.remove();
  }, [active, focused]);

  function toggle(item: T) {
    setIds((current) => toggled(current, keyOf(item)));
  }

  return {
    active,
    selected,
    allSelected,
    canSelect,
    isSelected: (item) => ids.has(keyOf(item)),
    toggle,
    start: (item) => {
      if (active) return toggle(item);
      Vibration.vibrate(VIBRATE_MS);
      setIds(new Set([keyOf(item)]));
    },
    toggleAll: () => setIds(allSelected ? NONE : new Set(selectable.map(keyOf))),
    clear: () => setIds(NONE),
    openSheet: (open) => {
      sheetOpen.current = true;
      open();
    },
  };
}

function always(): boolean {
  return true;
}

// How long the header, toolbar and rows take to change over.
const CHANGE_MS = 200;

// Phones set to remove animations change over at once.
let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
  reduceMotion = enabled;
});
AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
  reduceMotion = enabled;
});

// Goes from 0 to 1 as selecting starts, and back as it ends. Only opacity and transforms can
// use the native driver, which runs without waiting on JavaScript. Anything else, such as a
// width, needs native set to false.
export function useSelectingProgress(selecting: boolean, native = true): Animated.Value {
  const progress = useRef(new Animated.Value(selecting ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: selecting ? 1 : 0,
      duration: reduceMotion ? 0 : CHANGE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: native,
    }).start();
  }, [selecting, native, progress]);
  return progress;
}

// The value from the last render where live was true. Lets the header and toolbar keep
// their words while they fade out, instead of showing "0 selected".
function useHeld<T>(value: T, live: boolean): T {
  const held = useRef(value);
  if (live) held.current = value;
  return held.current;
}

const fadeIn = (progress: Animated.Value) => ({ opacity: progress });
const fadeOut = (progress: Animated.Value) => ({ opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) });

// Fades in over the screen's header while selecting. Place it last inside a view that holds
// only the header, so it covers the header exactly and nothing below it moves.
export function SelectionHeader<T>({ selection, durationMs }: { selection: Selection<T>; durationMs: number }) {
  const { active } = selection;
  const progress = useSelectingProgress(active);
  const shown = useHeld({ count: selection.selected.length, durationMs, allSelected: selection.allSelected }, active);
  return (
    <Animated.View
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.header,
        { pointerEvents: active ? 'auto' : 'none' },
        fadeIn(progress),
        { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] },
      ]}
    >
      <IconButton icon="close" label="End selection" onPress={selection.clear} />
      <View style={styles.count}>
        <Text accessibilityLiveRegion="polite" style={styles.countText}>
          {shown.count} selected
        </Text>
        {shown.durationMs > 0 ? <Text style={text.small}>{formatCompactDuration(shown.durationMs)}</Text> : null}
      </View>
      <Touchable accessibilityRole="button" onPress={selection.toggleAll} hitSlop={8}>
        <Text style={styles.all}>{shown.allSelected ? 'Select none' : 'Select all'}</Text>
      </Touchable>
    </Animated.View>
  );
}

export interface ToolbarAction {
  label: string;
  icon: IconName;
  onPress: () => void;
  danger?: boolean;
  // A count drawn on an icon button, such as how many songs it would act on.
  badge?: number;
  // Why it cannot be used right now. The button stays where it is, dimmed, and a tap says why.
  unavailable?: string;
}

// Floats over the bottom of the list, which fades out under it. The main action has words;
// the others are icons, and a long-press on one says what it does, as Android's own toolbars do.
// The buttons stay put while songs are ticked: one that does not apply is dimmed, not removed.
// Place it last inside a view that fills the space below the header.
export function SelectionToolbar({ visible, main, extras = [] }: { visible: boolean; main: ToolbarAction; extras?: readonly ToolbarAction[] }) {
  const progress = useSelectingProgress(visible);
  const shown = useHeld({ main, extras }, visible);
  return (
    <Animated.View
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.toolbarArea,
        { pointerEvents: visible ? 'box-none' : 'none' },
        fadeIn(progress),
        { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [TOOLBAR_SPACE / 2, 0] }) }] },
      ]}
    >
      <View style={styles.toolbar}>
        <Touchable
          accessibilityRole="button"
          accessibilityState={{ disabled: shown.main.unavailable !== undefined }}
          onPress={() => press(shown.main)}
          hitSlop={SLOP}
          style={[styles.main, shown.main.unavailable ? styles.unavailable : null]}
        >
          <Icon name={shown.main.icon} size={18} color={colors.onAccent} strokeWidth={2.2} />
          <Text style={styles.mainText}>{shown.main.label}</Text>
        </Touchable>
        {shown.extras.map((action) => (
          <Touchable
            key={action.icon}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityState={{ disabled: action.unavailable !== undefined }}
            onPress={() => press(action)}
            onLongPress={() => ToastAndroid.show(action.label, ToastAndroid.SHORT)}
            hitSlop={SLOP}
            round={BUTTON}
            style={[styles.extra, action.unavailable ? styles.unavailable : null]}
          >
            <Icon name={action.icon} size={20} color={action.danger ? colors.danger : colors.textSecondary} />
            {action.badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{action.badge}</Text>
              </View>
            ) : null}
          </Touchable>
        ))}
      </View>
    </Animated.View>
  );
}

function press(action: ToolbarAction) {
  if (action.unavailable) ToastAndroid.show(action.unavailable, ToastAndroid.SHORT);
  else action.onPress();
}

// Where a row's number goes while selecting: the number fades out as the tick box fades in.
export function SelectLead({
  progress,
  idle,
  selecting,
  style,
}: {
  progress: Animated.Value;
  idle: ReactNode;
  selecting: ReactNode;
  style: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style}>
      <Animated.View style={[styles.leadLayer, fadeOut(progress)]}>{idle}</Animated.View>
      <Animated.View
        style={[styles.leadLayer, fadeIn(progress), { transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}
      >
        {selecting}
      </Animated.View>
    </View>
  );
}

// For rows with no number: the tick box's column opens as selecting starts, and pushes the
// row along. Width cannot use the native driver. The negative margin cancels the row's gap
// while the column is closed.
export function GrowingLead({ selecting, width, gap, children }: { selecting: boolean; width: number; gap: number; children: ReactNode }) {
  const progress = useSelectingProgress(selecting, false);
  return (
    <Animated.View
      style={[
        styles.growingLead,
        fadeIn(progress),
        {
          width: progress.interpolate({ inputRange: [0, 1], outputRange: [0, width] }),
          marginRight: progress.interpolate({ inputRange: [0, 1], outputRange: [-gap, 0] }),
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Parts of a screen that cannot be used while selecting, such as a search field, dim and stop taking taps.
export function DimWhileSelecting({ selecting, style, children }: { selecting: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const progress = useSelectingProgress(selecting);
  return (
    <Animated.View
      importantForAccessibility={selecting ? 'no-hide-descendants' : 'auto'}
      style={[style, { pointerEvents: selecting ? 'none' : 'auto', opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) }]}
    >
      {children}
    </Animated.View>
  );
}

// The ticked rows' background. A view of its own, so it can fade on the native driver.
export function TickTint({ ticked }: { ticked: boolean }) {
  const progress = useSelectingProgress(ticked);
  return <Animated.View style={[styles.tint, fadeIn(progress)]} />;
}

// The tick box. It grows into place as it is ticked.
export function SelectBox({ selected }: { selected: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  const wasSelected = useRef(selected);
  useEffect(() => {
    if (selected && !wasSelected.current && !reduceMotion) {
      scale.setValue(0.85);
      Animated.timing(scale, { toValue: 1, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
    wasSelected.current = selected;
  }, [selected, scale]);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      {selected ? <Icon name="inLibrary" size={24} color={colors.accent} /> : <View style={styles.box} />}
    </Animated.View>
  );
}

// The buttons look smaller than the 48 dp Android asks for a tap target, and the slop makes up
// the rest. The slop must fit inside the toolbar's padding: Android ignores touches outside a parent.
const BUTTON = 42;
const SLOP = 3;

const styles = StyleSheet.create({
  header: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 8,
    paddingRight: 20,
    backgroundColor: colors.raised,
  },
  count: { flex: 1, minWidth: 0 },
  countText: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
  all: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accent },
  toolbarArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundImage: `linear-gradient(to bottom, ${colors.background}00, ${colors.background}F0 60%)`,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 4,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.divider,
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.8)',
  },
  main: { flexDirection: 'row', alignItems: 'center', gap: 8, height: BUTTON, paddingHorizontal: 18, borderRadius: BUTTON / 2, backgroundColor: colors.accent },
  mainText: { fontFamily: fonts.bold, fontSize: 14, color: colors.onAccent },
  extra: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
  unavailable: { opacity: 0.35 },
  badge: {
    position: 'absolute',
    top: 1,
    right: 1,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.onAccent },
  leadLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  growingLead: { alignItems: 'center', overflow: 'hidden' },
  tint: { ...StyleSheet.absoluteFill, backgroundColor: colors.accentTint },
  box: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.radioIdle },
});
