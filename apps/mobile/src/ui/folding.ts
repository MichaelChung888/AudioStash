import { useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { motionMs } from './motion.ts';

const NO_KEYS: ReadonlySet<string> = new Set();
// Stands in for every group while all are open, so their rows show at full height.
const FULLY_OPEN = new Animated.Value(1);
const FOLD_MS = 240;

// Which groups of a list are open, such as an artist's songs. Groups start folded. While `openAll`
// is true, such as while searching, every group shows open and cannot be folded.
export function useFolding(openAll: boolean) {
  const [opened, setOpened] = useState(NO_KEYS);
  // How far each group is open, from 0 to 1. Its rows grow and shrink with it.
  const unfolds = useRef(new Map<string, Animated.Value>()).current;

  function unfoldOf(key: string): Animated.Value {
    if (openAll) return FULLY_OPEN;
    let unfold = unfolds.get(key);
    if (!unfold) {
      unfold = new Animated.Value(0);
      unfolds.set(key, unfold);
    }
    return unfold;
  }

  // Opening adds the group's rows to the list, then grows them. Folding shrinks them, then takes them out.
  function toggle(key: string) {
    if (openAll) return;
    const unfold = unfoldOf(key);
    const opening = !opened.has(key);
    if (opening) setOpened((current) => new Set(current).add(key));
    Animated.timing(unfold, { toValue: opening ? 1 : 0, duration: motionMs(FOLD_MS), easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(
      ({ finished }) => {
        // Not finished when the group is opened again partway through folding.
        if (finished && !opening) setOpened((current) => new Set([...current].filter((each) => each !== key)));
      },
    );
  }

  function foldAll() {
    setOpened(NO_KEYS);
    unfolds.clear();
  }

  return { isOpen: (key: string) => openAll || opened.has(key), unfoldOf, toggle, foldAll };
}
