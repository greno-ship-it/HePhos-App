// GunmetalButton — "things you touch".
//
// Web original: .bs-gunmetal (globals.css:637-678) + components/ds/GunmetalButton.tsx.
// Three states, exactly as the web docblock describes:
//   rest     -> gunmetal, no glow
//   hover    -> (no hover on touch; folded into the pressed state)
//   selected -> full electric-blue outline glow + brighter text  (data-active="true")
//
// Layer order here matches the CSS faithfully: the top gloss gradient is
// SEMI-TRANSPARENT, so unlike the concrete case it does not occlude the brushed
// texture beneath it. No deviation needed.

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Canvas,
  Group,
  ImageShader,
  LinearGradient,
  Rect,
  RoundedRect,
  rect,
  rrect,
  useImage,
} from '@shopify/react-native-skia';
import { electric, fontFamily, gunmetal, radius as radiusTokens } from '../tokens';
import { cssLinearGradient } from '../gradient';

/** Tile size in dp — matches the 240x120 source (globals.css:625, 644). */
const BRUSH_TILE_W = 240;
const BRUSH_TILE_H = 120;

/** See the equivalent note in ConcreteCard — Skia's soft-light runs hotter than the browser's. */
const BRUSH_OPACITY = 0.6;

export interface GunmetalButtonProps {
  label: string;
  onPress?: () => void;
  /** the web's data-active="true" — full electric outline glow */
  active?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function GunmetalButton({
  label,
  onPress,
  active = false,
  disabled = false,
  style,
}: GunmetalButtonProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const brush = useImage(require('../../../assets/textures/gunmetal-brush.png'));

  const { width: w, height: h } = size;
  const ready = w > 0 && h > 0;
  const r = radiusTokens.button;

  const gradient = ready ? cssLinearGradient(180, w, h) : null;
  const clip = ready ? rrect(rect(0, 0, w, h), r, r) : null;

  const borderColor = active ? electric.glowSolid : gunmetal.edge;

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      style={({ pressed }) => [
        styles.root,
        { borderRadius: r, opacity: disabled ? 0.5 : pressed ? 0.94 : 1 },
        style,
      ]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
    >
      {ready && clip && gradient ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Group clip={clip}>
            {/* 1 — base color (--bs-gun-base) */}
            <Rect x={0} y={0} width={w} height={h} color={gunmetal.base} />

            {/* 2 — brushed texture, soft-light */}
            {brush ? (
              <Group blendMode="softLight" opacity={BRUSH_OPACITY}>
                <Rect x={0} y={0} width={w} height={h}>
                  <ImageShader
                    image={brush}
                    tx="repeat"
                    ty="repeat"
                    fit="fill"
                    rect={rect(0, 0, BRUSH_TILE_W, BRUSH_TILE_H)}
                  />
                </Rect>
              </Group>
            ) : null}

            {/* 3 — top gloss: rgba(255,255,255,.06) -> transparent @22% -> rgba(0,0,0,.35), normal */}
            <Rect x={0} y={0} width={w} height={h}>
              <LinearGradient
                start={gradient.start}
                end={gradient.end}
                colors={[gunmetal.glossTop, gunmetal.glossMid, gunmetal.glossBot]}
                positions={[0, 0.22, 1]}
              />
            </Rect>
          </Group>

          {/* 4 — 1px border (--bs-gun-edge), or the electric outline when active */}
          <RoundedRect
            x={0.5}
            y={0.5}
            width={w - 1}
            height={h - 1}
            r={r}
            style="stroke"
            strokeWidth={1}
            color={borderColor}
          />
        </Canvas>
      ) : null}

      <View style={styles.labelWrap}>
        <Text
          style={[styles.label, active && styles.labelActive]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    // Sizes to content by default. Callers that want it to fill (a full-width CTA)
    // override with alignSelf: 'stretch'; callers inside a centred row override with
    // alignSelf: 'center' — without that this wins over the parent's alignItems and
    // the button pins to the top of the row.
    alignSelf: 'flex-start',
    // Centres the label when an explicit height is set (e.g. the 60pt punch CTA).
    // Without these the label sits hard against the top padding and reads high.
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  labelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    // text-sm font-medium tracking-wide
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
    letterSpacing: 0.5,
    color: gunmetal.text,
  },
  labelActive: {
    color: '#ffffff',
  },
});
