// Font sources for the HePhos material language.
//
// The @expo-google-fonts/* packages export module refs (typed `number`), which
// are valid both for expo-font's useFonts() and for Skia's useFont().
//
//   Cinzel              — engraved chrome type (.bs-engrave-gold / .engraved)
//   Cormorant Garamond  — secondary display (--font-display)
//   Inter               — body (--font-sans)

import { Cinzel_400Regular, Cinzel_700Bold } from '@expo-google-fonts/cinzel';
import {
  CormorantGaramond_400Regular,
  CormorantGaramond_600SemiBold,
} from '@expo-google-fonts/cormorant-garamond';
import {
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';

/** Map passed to expo-font's useFonts() at app root. Keys are the RN fontFamily names. */
export const fontMap = {
  Cinzel_400Regular,
  Cinzel_700Bold,
  CormorantGaramond_400Regular,
  CormorantGaramond_600SemiBold,
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
};

/** Raw source for Skia's useFont() — Skia loads its own typeface, separate from expo-font. */
export const skiaFontSource = {
  cinzelBold: Cinzel_700Bold,
  cinzelRegular: Cinzel_400Regular,
};
