// ForgedSurface — polished black marble, the structural dark chrome.
//
// Web original: .forged (globals.css:204-254). Six stacked backgrounds, listed
// topmost-first in CSS; drawn here bottom-up in the reverse order:
//   6. linear-gradient(170deg, --marble-hi 0%, --marble-mid 55%, --marble-dark 100%)
//   5. radial ellipse 75% 35% at 25%  0%  -> --marble-sheen
//   4. radial ellipse 30% 15% at 70% 40%  -> --marble-gold
//   3. linear-gradient(155deg, ...) -> --marble-vein-3   (tertiary micro-vein)
//   2. linear-gradient(128deg, ...) -> --marble-vein-2   (secondary, branching)
//   1. linear-gradient(112deg, ...) -> --marble-vein-1   (primary vein)
// border-color: var(--gold-rim)
//
// All vein layers are transparent-dominated with 1-3% stops, so unlike concrete
// there is no occlusion problem — the stack composites as written.
//
// Skia's RadialGradient is circular; the CSS ellipses are reproduced by scaling
// the shader about its own centre.
//
// ⚠ LAYOUT: children render inside a bare, auto-height View. A `flex: 1` child
// nested in here therefore resolves against an auto-height parent and COLLAPSES TO
// ZERO — the background still paints full size, so the failure looks like content
// that silently vanished rather than a layout error. For a full-height container
// (a side panel, a sheet), use ForgedSurface as a BACKGROUND LAYER instead:
//
//   <View style={{flex: 1}}>
//     <ForgedSurface style={StyleSheet.absoluteFill} />
//     <View style={{flex: 1}}>…content…</View>
//   </View>
//
// Wrapping auto-height content (a top bar, a dropdown) is fine as-is.

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Canvas,
  Group,
  LinearGradient,
  RadialGradient,
  Rect,
  RoundedRect,
  rect,
  rrect,
  vec,
} from '@shopify/react-native-skia';
import { gold, marble } from '../tokens';
import { cssLinearGradient } from '../gradient';

const CLEAR_VEIN_1 = 'rgba(220,220,228,0)';
const CLEAR_VEIN_2 = 'rgba(200,200,215,0)';
const CLEAR_VEIN_3 = 'rgba(180,180,200,0)';
const CLEAR_SHEEN = 'rgba(255,255,255,0)';
const CLEAR_GOLD = 'rgba(201,160,99,0)';

export interface ForgedSurfaceProps {
  children?: React.ReactNode;
  radius?: number;
  /** draw the 1px --gold-rim border (globals.css:253) */
  bordered?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ForgedSurface({
  children,
  radius = 0,
  bordered = true,
  style,
}: ForgedSurfaceProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width: w, height: h } = size;
  const ready = w > 0 && h > 0;

  const base = ready ? cssLinearGradient(170, w, h) : null;
  const v1 = ready ? cssLinearGradient(112, w, h) : null;
  const v2 = ready ? cssLinearGradient(128, w, h) : null;
  const v3 = ready ? cssLinearGradient(155, w, h) : null;
  const clip = ready ? rrect(rect(0, 0, w, h), radius, radius) : null;

  return (
    <View
      style={[{ borderRadius: radius, overflow: 'hidden' }, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
    >
      {ready && clip && base && v1 && v2 && v3 ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Group clip={clip}>
            {/* 6 — black marble base */}
            <Rect x={0} y={0} width={w} height={h}>
              <LinearGradient
                start={base.start}
                end={base.end}
                colors={[marble.hi, marble.mid, marble.dark]}
                positions={[0, 0.55, 1]}
              />
            </Rect>

            {/* 5 — polished stone sheen: ellipse 75% 35% at 25% 0% */}
            <Rect x={0} y={0} width={w} height={h}>
              <RadialGradient
                c={vec(0.25 * w, 0)}
                r={0.75 * w}
                colors={[marble.sheen, CLEAR_SHEEN]}
                origin={vec(0.25 * w, 0)}
                transform={[{ scaleY: (0.35 * h) / (0.75 * w) }]}
              />
            </Rect>

            {/* 4 — gold mineral fleck: ellipse 30% 15% at 70% 40% */}
            <Rect x={0} y={0} width={w} height={h}>
              <RadialGradient
                c={vec(0.7 * w, 0.4 * h)}
                r={0.3 * w}
                colors={[marble.goldFleck, CLEAR_GOLD]}
                origin={vec(0.7 * w, 0.4 * h)}
                transform={[{ scaleY: (0.15 * h) / (0.3 * w) }]}
              />
            </Rect>

            {/* 3 — tertiary micro-vein, 155deg */}
            <Rect x={0} y={0} width={w} height={h}>
              <LinearGradient
                start={v3.start}
                end={v3.end}
                colors={[CLEAR_VEIN_3, CLEAR_VEIN_3, marble.vein3, CLEAR_VEIN_3, CLEAR_VEIN_3]}
                positions={[0, 0.55, 0.56, 0.58, 1]}
              />
            </Rect>

            {/* 2 — secondary vein, 128deg, branching */}
            <Rect x={0} y={0} width={w} height={h}>
              <LinearGradient
                start={v2.start}
                end={v2.end}
                colors={[
                  CLEAR_VEIN_2,
                  CLEAR_VEIN_2,
                  marble.vein2,
                  'rgba(200,200,215,0.015)',
                  CLEAR_VEIN_2,
                  CLEAR_VEIN_2,
                  'rgba(200,200,215,0.018)',
                  'rgba(200,200,215,0.010)',
                  CLEAR_VEIN_2,
                  CLEAR_VEIN_2,
                ]}
                positions={[0, 0.4, 0.41, 0.42, 0.43, 0.64, 0.65, 0.66, 0.67, 1]}
              />
            </Rect>

            {/* 1 — primary vein, 112deg */}
            <Rect x={0} y={0} width={w} height={h}>
              <LinearGradient
                start={v1.start}
                end={v1.end}
                colors={[
                  CLEAR_VEIN_1,
                  CLEAR_VEIN_1,
                  marble.vein1,
                  'rgba(220,220,228,0.025)',
                  CLEAR_VEIN_1,
                  CLEAR_VEIN_1,
                ]}
                positions={[0, 0.2, 0.21, 0.225, 0.24, 1]}
              />
            </Rect>
          </Group>

          {bordered ? (
            <RoundedRect
              x={0.5}
              y={0.5}
              width={w - 1}
              height={h - 1}
              r={radius}
              style="stroke"
              strokeWidth={1}
              color={gold.forgedRim}
            />
          ) : null}
        </Canvas>
      ) : null}

      <View>{children}</View>
    </View>
  );
}
