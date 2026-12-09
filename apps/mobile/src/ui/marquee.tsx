import { useIsFocused } from 'expo-router';
import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, StyleSheet, Text, type TextStyle, View } from 'react-native';
import { colors } from './theme.ts';

// Slow enough to read while it moves.
const SPEED = 30;
const PAUSE_MS = 1500;
const GAP = 48;
const FADE = 16;
const FADE_MS = 300;

interface MarqueeProps {
  text: string;
  active: boolean;
  style?: StyleProp<TextStyle>;
  // What the text sits on, as #RRGGBB. The edges fade into it.
  background?: string;
}

// One line of text. While active, text too long to fit slides slowly to the left and comes
// round again, as in Spotify and Apple Music. Otherwise it is cut short with "…". Only the
// playing or previewing row is active, so at most one or two of these move at once.
export const Marquee = memo(function Marquee({ text, active, style, background = colors.background }: MarqueeProps) {
  const reduceMotion = useReduceMotion(active);
  const focused = useIsFocused();
  const [boxWidth, setBoxWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;
  const leftFade = useRef(new Animated.Value(0)).current;
  const sliding = active && focused && !reduceMotion && boxWidth > 0 && textWidth > boxWidth;

  useEffect(() => {
    if (!sliding) return;
    const distance = textWidth + GAP;
    const slideMs = (distance / SPEED) * 1000;
    // Each pass ends with the copy exactly where the text started, so the jump back is invisible.
    // The left edge fades only while the text moves. Otherwise it would hide the first letters.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(PAUSE_MS),
        Animated.parallel([
          Animated.timing(offset, { toValue: -distance, duration: slideMs, easing: Easing.linear, useNativeDriver: true }),
          Animated.sequence([
            Animated.timing(leftFade, { toValue: 1, duration: FADE_MS, useNativeDriver: true }),
            Animated.delay(Math.max(0, slideMs - 2 * FADE_MS)),
            Animated.timing(leftFade, { toValue: 0, duration: FADE_MS, useNativeDriver: true }),
          ]),
        ]),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      offset.setValue(0);
      leftFade.setValue(0);
    };
  }, [sliding, textWidth, offset, leftFade]);

  if (!active || reduceMotion) {
    return (
      <Text numberOfLines={1} style={[style, styles.shrink]}>
        {text}
      </Text>
    );
  }
  return (
    <View style={styles.box} onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}>
      {/* Sizes the box like the cut-short text would be, so nothing around it moves. */}
      <Text numberOfLines={1} style={[style, styles.hidden]}>
        {text}
      </Text>
      <Animated.View importantForAccessibility="no-hide-descendants" style={[styles.strip, { transform: [{ translateX: offset }] }]}>
        <Text style={style} onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)}>
          {text}
        </Text>
        {sliding ? <Text style={[style, { marginLeft: GAP }]}>{text}</Text> : null}
      </Animated.View>
      {sliding ? (
        <>
          <Animated.View
            style={[styles.fade, styles.left, { opacity: leftFade, backgroundImage: `linear-gradient(to right, ${background}, ${background}00)` }]}
          />
          <View style={[styles.fade, styles.right, { backgroundImage: `linear-gradient(to left, ${background}, ${background}00)` }]} />
        </>
      ) : null}
    </View>
  );
});

// Asked only once a row becomes active, rather than by every row in a list.
function useReduceMotion(active: boolean): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    if (!active) return;
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, [active]);
  return reduceMotion;
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  box: { flexShrink: 1, overflow: 'hidden' },
  hidden: { opacity: 0 },
  // Wide enough that the text inside is never wrapped or cut.
  strip: { position: 'absolute', top: 0, left: 0, width: 10_000, flexDirection: 'row' },
  fade: { position: 'absolute', top: 0, bottom: 0, width: FADE },
  left: { left: 0 },
  right: { right: 0 },
});
