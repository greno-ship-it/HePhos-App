// EngravedText — incised metallic gold lettering.
//
// Web original: .bs-engrave-gold (globals.css:740-753) via components/ds/EngravedText.tsx.
//   font-family: Cinzel; letter-spacing: 0.14em; text-transform: uppercase;
//   background: linear-gradient(180deg, #fff1c8 0%, #e8c87a 30%, #c9a063 55%, #8a6a36 100%);
//   -webkit-background-clip: text;  color: transparent;
//   filter: drop-shadow(0 1px 0 rgba(0,0,0,.85))
//           drop-shadow(0 -1px 0 rgba(255,235,190,.35))
//           drop-shadow(0 0 10px rgba(201,160,99,.22));
//
// NOTE the gradient is the four-stop ramp above (verbatim from CSS), not the
// three-stop base/bright/catch ramp — those are the swatch tokens, not the fill.
//
// Skia has no letter-spacing, so glyphs are placed individually to reproduce the
// 0.14em tracking, which is load-bearing for engraved caps.

import { Text as RNText, StyleSheet, View } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { Canvas, Group, LinearGradient, Shadow, Text, useFont, vec } from '@shopify/react-native-skia';
import { engraveTracking, fontFamily, gold } from '../tokens';
import { skiaFontSource } from '../fonts';

const FILL_COLORS = ['#fff1c8', '#e8c87a', '#c9a063', '#8a6a36'];
const FILL_POSITIONS = [0, 0.3, 0.55, 1];

/** Padding around the text box so the 10px glow shadow is not clipped. */
const GLOW_PAD = 14;

export interface EngravedTextProps {
  children: string;
  size?: number;
  style?: StyleProp<TextStyle>;
}

export function EngravedText({ children, size = 18, style }: EngravedTextProps) {
  const font = useFont(skiaFontSource.cinzelBold, size);
  const label = children.toUpperCase();

  // Font still loading — fall back to flat gold so layout never jumps to empty.
  if (!font) {
    return (
      <RNText
        style={[
          styles.fallback,
          { fontSize: size, letterSpacing: size * engraveTracking },
          style,
        ]}
      >
        {label}
      </RNText>
    );
  }

  const trackingPx = size * engraveTracking;
  const chars = [...label];

  // ADVANCE widths, not glyph bounds.
  //
  // measureText() returns the tight ink bounds of the glyph, which is ZERO for a
  // space and slightly narrow for everything else — words ran together. getGlyphWidths()
  // returns the true horizontal advance per glyph, which is what pen positioning needs.
  //
  // Guarded by a length check: getGlyphIDs collapses surrogate pairs, so if the glyph
  // count ever disagrees with the code-point count we fall back to per-char measurement
  // rather than mis-indexing.
  const glyphIds = font.getGlyphIDs(label);
  const glyphWidths = font.getGlyphWidths(glyphIds);
  const advancesUsable = glyphWidths.length === chars.length;

  const positions: number[] = [];
  let cursor = 0;
  for (let i = 0; i < chars.length; i++) {
    positions.push(cursor);
    const advance = advancesUsable ? glyphWidths[i] : font.measureText(chars[i]).width;
    cursor += advance + trackingPx;
  }
  const textWidth = Math.max(cursor - trackingPx, 0);

  const boxHeight = size * 1.4;
  const baseline = size;
  const canvasWidth = textWidth + GLOW_PAD * 2;
  const canvasHeight = boxHeight + GLOW_PAD * 2;

  const gradTop = GLOW_PAD + baseline - size;
  const gradBottom = GLOW_PAD + baseline;

  return (
    <View style={{ width: canvasWidth, height: canvasHeight }}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group>
          {chars.map((char, i) => (
            <Text
              key={`${char}-${i}`}
              x={GLOW_PAD + positions[i]}
              y={GLOW_PAD + baseline}
              text={char}
              font={font}
            >
              <LinearGradient
                start={vec(0, gradTop)}
                end={vec(0, gradBottom)}
                colors={FILL_COLORS}
                positions={FILL_POSITIONS}
              />
              {/* drop-shadow(0 1px 0 rgba(0,0,0,.85)) — dark rim below the strokes */}
              <Shadow dx={0} dy={1} blur={0} color="rgba(0,0,0,0.85)" />
              {/* drop-shadow(0 -1px 0 rgba(255,235,190,.35)) — warm light above */}
              <Shadow dx={0} dy={-1} blur={0} color="rgba(255,235,190,0.35)" />
              {/* drop-shadow(0 0 10px rgba(201,160,99,.22)) — CSS blur 10px ~= Skia sigma 5 */}
              <Shadow dx={0} dy={0} blur={5} color="rgba(201,160,99,0.22)" />
            </Text>
          ))}
        </Group>
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    fontFamily: fontFamily.engrave,
    color: gold.base,
  },
});
