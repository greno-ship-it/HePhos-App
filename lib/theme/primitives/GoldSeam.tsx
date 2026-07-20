// GoldSeam — the 1px gold divider.
//
// Web original: .gold-seam (globals.css:504-508) filled with --gradient-gold-line
//   linear-gradient(90deg, transparent, #c9a063 20%, #e8c87a 50%, #c9a063 80%, transparent)
//
// Used wherever marble meets glass or void — under nav headers, above footers.

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { Canvas, LinearGradient, Rect, vec } from '@shopify/react-native-skia';

const CLEAR = 'rgba(201,160,99,0)';
const SEAM_COLORS = [CLEAR, '#c9a063', '#e8c87a', '#c9a063', CLEAR];
const SEAM_POSITIONS = [0, 0.2, 0.5, 0.8, 1];

export interface GoldSeamProps {
  /** 0..1 — the web uses .5-.6 opacity on most seams */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

export function GoldSeam({ opacity = 0.55, style }: GoldSeamProps) {
  const [width, setWidth] = useState(0);

  return (
    <View
      style={[{ height: 1, width: '100%', opacity }, style]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w !== width) setWidth(w);
      }}
    >
      {width > 0 ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Rect x={0} y={0} width={width} height={1}>
            <LinearGradient
              start={vec(0, 0)}
              end={vec(width, 0)}
              colors={SEAM_COLORS}
              positions={SEAM_POSITIONS}
            />
          </Rect>
        </Canvas>
      ) : null}
    </View>
  );
}
