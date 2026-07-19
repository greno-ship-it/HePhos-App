// ElectricDot — the live-signal indicator.
//
// Web original: .electric-dot (globals.css:525-532)
//   8x8, background --electric-glow-solid, box-shadow 0 0 10px var(--electric), 0 0 2px #fff
//   animation: pulse-electric 1.6s ease-in-out infinite
// @keyframes pulse-electric (globals.css:571-574)
//   0%,100% { opacity: 1;    transform: scale(1);    }
//   50%     { opacity: 0.55; transform: scale(0.85); }
//
// Reduced motion holds the dot at full presence (globals.css:979 disables
// .bs-pulse's animation, which leaves the resting frame).
//
// The pulse runs on RN's Animated with the native driver — opacity and scale are
// both native-drivable, so no per-frame JS and no Skia re-render. Skia draws only
// the static dot + glow.

import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { Canvas, Circle, Shadow } from '@shopify/react-native-skia';
import { electric, motion } from '../tokens';
import { useReducedMotion } from '../useReducedMotion';

const DOT_RADIUS = 4; // 8x8
const GLOW_PAD = 10; // room for the 10px glow
const BOX = (DOT_RADIUS + GLOW_PAD) * 2;

export interface ElectricDotProps {
  style?: StyleProp<ViewStyle>;
}

export function ElectricDot({ style }: ElectricDotProps) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced) {
      t.setValue(0);
      return;
    }

    const half = motion.pulseDurationMs / 2;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, {
          toValue: 1,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(t, {
          toValue: 0,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, t]);

  const opacity = reduced ? 1 : t.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] });
  const scale = reduced ? 1 : t.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] });

  return (
    <Animated.View
      style={[{ width: BOX, height: BOX, opacity, transform: [{ scale }] }, style]}
      pointerEvents="none"
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Circle cx={BOX / 2} cy={BOX / 2} r={DOT_RADIUS} color={electric.glowSolid}>
          {/* box-shadow 0 0 10px var(--electric) — CSS blur 10px ~= Skia sigma 5 */}
          <Shadow dx={0} dy={0} blur={5} color={electric.core} />
          {/* box-shadow 0 0 2px #fff */}
          <Shadow dx={0} dy={0} blur={1} color="#ffffff" />
        </Circle>
      </Canvas>
    </Animated.View>
  );
}
