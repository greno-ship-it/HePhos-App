// RimCurrent — the traveling gold-rim charge.
//
// Web original (.bs-rim-arc, globals.css:717-737): a conic-gradient rotated via
// the registered --bs-rim-angle custom property, masked to the border with
// mask-composite:exclude, driven by motion/react over --bs-rim-dur with a
// --bs-rim-gap quiet interval between laps.
//
// Skia reproduction: a SweepGradient (Skia's conic) painted as the STROKE of a
// rounded rect — stroking is the mask. The sweep is rotated by animating the
// shader transform. Reduced motion renders nothing, matching globals.css:978
// (`.bs-rim-arc { opacity: 0 }`).
//
// This is a Skia NODE component: it must be rendered inside a <Canvas>.

import { useEffect, useState } from 'react';
import { RoundedRect, SweepGradient, vec } from '@shopify/react-native-skia';
import { motion } from '../tokens';
import { useReducedMotion } from '../useReducedMotion';

// Conic stops from globals.css:720-728, normalized to 0..1 of the full turn.
// A fully-transparent BLUE (not `transparent`, which is transparent black) so
// interpolation never darkens the leading edge.
const CLEAR = 'rgba(90,180,255,0)';
const SWEEP_COLORS = [CLEAR, CLEAR, CLEAR, 'rgba(90,180,255,0.95)', 'rgba(30,144,255,0.35)', CLEAR];
const SWEEP_POSITIONS = [0, 300 / 360, 312 / 360, 340 / 360, 352 / 360, 1];

interface SweepState {
  angle: number;
  active: boolean;
}

/**
 * Drives one lap per rimTravelMs, then rests for rimGapMs.
 * Note: this re-renders the host Canvas per frame while a lap is in flight.
 * Acceptable for the preview and for a handful of cards; if a list ever renders
 * many rimmed cards at once, move this onto a Reanimated shared value instead.
 */
function useSweep(enabled: boolean): SweepState {
  const [state, setState] = useState<SweepState>({ angle: 0, active: false });

  useEffect(() => {
    if (!enabled) {
      setState({ angle: 0, active: false });
      return;
    }

    let raf = 0;
    let origin = 0;
    const cycle = motion.rimTravelMs + motion.rimGapMs;

    const tick = (t: number) => {
      if (origin === 0) origin = t;
      const elapsed = (t - origin) % cycle;

      if (elapsed < motion.rimTravelMs) {
        setState({ angle: (elapsed / motion.rimTravelMs) * 360, active: true });
      } else {
        setState((prev) => (prev.active ? { angle: 0, active: false } : prev));
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);

  return state;
}

export interface RimCurrentProps {
  width: number;
  height: number;
  radius: number;
  /** stroke width of the traveling arc */
  strokeWidth?: number;
}

export function RimCurrent({ width, height, radius, strokeWidth = 1.5 }: RimCurrentProps) {
  const reduced = useReducedMotion();
  const { angle, active } = useSweep(!reduced);

  // Reduced motion -> render nothing (web sets opacity:0 on .bs-rim-arc).
  if (reduced || !active || width <= 0 || height <= 0) return null;

  const cx = width / 2;
  const cy = height / 2;

  return (
    <RoundedRect
      x={strokeWidth / 2}
      y={strokeWidth / 2}
      width={width - strokeWidth}
      height={height - strokeWidth}
      r={radius}
      style="stroke"
      strokeWidth={strokeWidth}
    >
      <SweepGradient
        c={vec(cx, cy)}
        colors={SWEEP_COLORS}
        positions={SWEEP_POSITIONS}
        origin={vec(cx, cy)}
        transform={[{ rotate: (angle * Math.PI) / 180 }]}
      />
    </RoundedRect>
  );
}
