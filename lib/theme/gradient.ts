// CSS gradient-angle -> Skia start/end vectors.
//
// CSS `linear-gradient(Ndeg, ...)`: 0deg points to the TOP and angles increase
// clockwise. The gradient line is centered on the box and long enough that the
// first/last stops land on the box corners.

import { vec } from '@shopify/react-native-skia';
import type { SkPoint } from '@shopify/react-native-skia';

export function cssLinearGradient(
  degrees: number,
  width: number,
  height: number,
): { start: SkPoint; end: SkPoint } {
  const rad = (degrees * Math.PI) / 180;

  // CSS direction vector: (sin, -cos) in screen space (y grows downward).
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);

  // Length of the gradient line so the end stops reach the corners.
  const length = Math.abs(width * dx) + Math.abs(height * dy);

  const cx = width / 2;
  const cy = height / 2;
  const hx = (dx * length) / 2;
  const hy = (dy * length) / 2;

  return { start: vec(cx - hx, cy - hy), end: vec(cx + hx, cy + hy) };
}
