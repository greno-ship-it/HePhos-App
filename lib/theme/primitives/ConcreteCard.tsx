// ConcreteCard — the working container.
//
// Web original: .bs-concrete (globals.css:681-704) + .bs-goldrim (:707-714),
// composed by components/ds/ConcreteCard.tsx as
//   "bs-content-enter bs-concrete bs-goldrim relative overflow-hidden p-5 rounded-2xl"
//
// ── A DELIBERATE DEVIATION FROM THE CSS, READ THIS ───────────────────────────
// The web layer order is (topmost first):
//     radial highlight   soft-light
//     linear gradient    normal        <- OPAQUE #f2ede2 -> #d6d0c2
//     aggregate texture  overlay
//   + background-color   #e9e4d8
// In CSS the first-listed background layer paints ON TOP. Because the linear
// gradient is fully opaque and blends `normal`, it completely occludes the
// aggregate texture beneath it — so on the web the concrete grain currently
// renders NOT AT ALL, despite the ::after comment saying the material must
// "read as material, not flat digital white".
//
// Reproducing that exactly would make the baked PNG textures pointless. So here
// the grain is drawn ABOVE the gradient, which is what the CSS evidently
// intends. Set GRAIN_ABOVE_GRADIENT = false for byte-faithful (flat) parity
// with the web as it currently renders.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Canvas,
  Group,
  ImageShader,
  LinearGradient,
  RadialGradient,
  Rect,
  RoundedRect,
  Shadow,
  rect,
  rrect,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import { concrete, gold, radius as radiusTokens, spacing } from '../tokens';
import { cssLinearGradient } from '../gradient';
import { RimCurrent } from './RimCurrent';

const GRAIN_ABOVE_GRADIENT = true;

/** Tile size in dp — matches the 160x160 source (globals.css:626, 689). */
const GRAIN_TILE = 160;

/**
 * Opacity of the grain layer. The CSS blends at full strength via
 * `background-blend-mode: overlay`; Skia's overlay against a light base is
 * stronger than the browser's, so this is the one tuning knob Geoffrey should
 * expect to adjust against the web side by side.
 */
const GRAIN_OPACITY = 0.5;

export interface ConcreteCardProps {
  children?: React.ReactNode;
  /** overlay the periodic gold-rim electric current */
  rimCurrent?: boolean;
  radius?: number;
  padding?: number;
  style?: StyleProp<ViewStyle>;
}

export function ConcreteCard({
  children,
  rimCurrent = false,
  radius = radiusTokens.card,
  padding = spacing.cardPadding,
  style,
}: ConcreteCardProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const grain = useImage(require('../../../assets/textures/concrete-grain.png'));

  const { width: w, height: h } = size;
  const ready = w > 0 && h > 0;

  const gradient = ready ? cssLinearGradient(180, w, h) : null;
  const clip = ready ? rrect(rect(0, 0, w, h), radius, radius) : null;

  return (
    <View
      style={[{ padding, borderRadius: radius }, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
    >
      {ready && clip && gradient ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Group clip={clip}>
            {/* 1 — base color (--bs-concrete-base) */}
            <Rect x={0} y={0} width={w} height={h} color={concrete.base} />

            {/* 2 — linear-gradient(180deg, #f2ede2 -> #d6d0c2), normal */}
            <Rect x={0} y={0} width={w} height={h}>
              <LinearGradient
                start={gradient.start}
                end={gradient.end}
                colors={[concrete.gradTop, concrete.gradBot]}
              />
            </Rect>

            {/* 3 — aggregate grain, overlay (see deviation note above) */}
            {GRAIN_ABOVE_GRADIENT && grain ? (
              <Group blendMode="overlay" opacity={GRAIN_OPACITY}>
                <Rect x={0} y={0} width={w} height={h}>
                  <ImageShader
                    image={grain}
                    tx="repeat"
                    ty="repeat"
                    fit="fill"
                    rect={rect(0, 0, GRAIN_TILE, GRAIN_TILE)}
                  />
                </Rect>
              </Group>
            ) : null}

            {/* 4 — radial-gradient(120% 90% at 22% -10%, rgba(255,255,255,.55), transparent 55%), soft-light */}
            <Group blendMode="softLight">
              <Rect x={0} y={0} width={w} height={h}>
                <RadialGradient
                  c={vec(0.22 * w, -0.1 * h)}
                  r={Math.max(w, h) * 0.66}
                  colors={[concrete.highlight, 'rgba(255,255,255,0)']}
                  positions={[0, 0.55]}
                />
              </Rect>
            </Group>

            {/* 5 — ::after: two radials, multiply @ 0.5 (globals.css:692-704) */}
            <Group blendMode="multiply" opacity={0.5}>
              <Rect x={0} y={0} width={w} height={h}>
                <RadialGradient
                  c={vec(0.8 * w, 1.1 * h)}
                  r={Math.max(w, h) * 0.55}
                  colors={[concrete.afterWarm, 'rgba(120,110,90,0)']}
                  positions={[0, 0.6]}
                />
              </Rect>
              <Rect x={0} y={0} width={w} height={h}>
                <RadialGradient
                  c={vec(0.1 * w, 0.2 * h)}
                  r={Math.max(w, h) * 0.4}
                  colors={[concrete.afterCool, 'rgba(255,255,255,0)']}
                  positions={[0, 0.6]}
                />
              </Rect>
            </Group>

            {/* .bs-goldrim inset hairlines: `inset 0 1px 0` top, `inset 0 -1px 0` bottom.
                Skia has no inset box-shadow; each is a 1px stroke clipped to its half. */}
            <Group clip={rect(0, 0, w, h / 2)}>
              <RoundedRect
                x={1}
                y={1}
                width={w - 2}
                height={h - 2}
                r={Math.max(radius - 1, 0)}
                style="stroke"
                strokeWidth={1}
                color={gold.innerTop}
              />
            </Group>
            <Group clip={rect(0, h / 2, w, h / 2)}>
              <RoundedRect
                x={1}
                y={1}
                width={w - 2}
                height={h - 2}
                r={Math.max(radius - 1, 0)}
                style="stroke"
                strokeWidth={1}
                color={gold.innerBot}
              />
            </Group>

            {rimCurrent ? <RimCurrent width={w} height={h} radius={radius} /> : null}
          </Group>

          {/* .bs-goldrim border + outer ring + --shadow-gold glow.
              Drawn outside the clip so the drop shadow is not cut off. */}
          <RoundedRect
            x={0.5}
            y={0.5}
            width={w - 1}
            height={h - 1}
            r={radius}
            style="stroke"
            strokeWidth={1}
            color={gold.rimMid}
          >
            <Shadow dx={0} dy={8} blur={16} color={gold.shadowGlow} />
          </RoundedRect>
        </Canvas>
      ) : null}

      <View>{children}</View>
    </View>
  );
}
