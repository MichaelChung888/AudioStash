import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

// How long a change of state takes to animate, such as starting to select or opening search.
export const CHANGE_MS = 200;

// For animations started outside a component. Phones set to remove animations change over at once.
let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
  reduceMotion = enabled;
});
AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
  reduceMotion = enabled;
});

export function motionMs(ms: number): number {
  return reduceMotion ? 0 : ms;
}

// Follows Android's "Remove animations" setting. Looping animations stand still while it is on.
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => subscription.remove();
  }, []);
  return reduce;
}

// Goes from 0 to 1 as `on` becomes true, and back. Only opacity and transforms can use the
// native driver, which runs without waiting on JavaScript. Anything else, such as a width or
// height, needs native set to false.
export function useAnimatedSwitch(on: boolean, native = true): Animated.Value {
  const progress = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: on ? 1 : 0,
      duration: motionMs(CHANGE_MS),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: native,
    }).start();
  }, [on, native, progress]);
  return progress;
}
