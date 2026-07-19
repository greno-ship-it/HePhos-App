// Mirrors the web's `@media (prefers-reduced-motion: reduce)` block
// (globals.css:977-983), which disables .bs-rim-arc, .bs-pulse and the
// section/content entrance animations.
//
// Every motion primitive in lib/theme/primitives MUST consult this hook and
// render a static frame when it returns true.

import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduced(enabled);
      })
      .catch(() => {
        // Query unsupported — default to full motion.
      });

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduced(enabled);
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
