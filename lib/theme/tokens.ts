// HePhos mobile design tokens.
//
// Ported VERBATIM from the web app's design language:
//   D:\GitHub\Beam-and-Stone-OS\frontend\src\app\globals.css
// Line references below point into that file so values stay traceable.
//
// Only LIVE tokens are ported. Deliberately EXCLUDED (defined on web but never
// consumed by any rule — verified by usage sweep):
//   --bs-gun-mid / --bs-gun-hi          (only .bs-gunmetal base/edge/text are used)
//   --gold-rim-catch-hi / -catch-lo / --gold-rim-shadow
//   --electric-dim / --electric-mid / --electric-glow
//   --wood-* / .btn-wood / .wood-surface (superseded by gunmetal, platform-wide)
//   --marble-img / --logo-img            (binary texture/watermark assets)

// ── Gold ──────────────────────────────────────────────────────────────────────
// globals.css:14-15, 35-41, 353, 362 (--shadow-gold)
export const gold = {
  base: '#c9a063',
  bright: '#ddb675',
  catch: '#fff1c8',
  deep: '#8a6a36',

  // .bs-goldrim — globals.css:707-714
  rimMid: 'rgba(201,160,99,0.52)', // --gold-rim-mid  (the 1px border)
  rimOuter: 'rgba(201,160,99,0.16)', // 0 0 0 1px ring
  innerTop: 'rgba(255,235,160,0.32)', // --gold-inner-top  (inset 0 1px 0)
  innerBot: 'rgba(0,0,0,0.58)', // --gold-inner-bot  (inset 0 -1px 0)

  // --shadow-gold: 0 0 0 1px rgb(201 160 99 / .5), 0 8px 32px -8px rgb(201 160 99 / .25)
  shadowRing: 'rgba(201,160,99,0.5)',
  shadowGlow: 'rgba(201,160,99,0.25)',

  // --gold-rim — .forged border-color (globals.css:35, applied at :253)
  forgedRim: 'rgba(201,160,99,0.38)',
} as const;

// ── Electric ──────────────────────────────────────────────────────────────────
// LIVE SIGNAL ONLY. globals.css:26 and :520 — "NOT for decorative use".
// Use for active/selected states and lit elements. Never as an accent color.
export const electric = {
  core: '#1e90ff', // --electric
  glowSolid: '#5ab4ff', // --electric-glow-solid (globals.css:354)
  // --shadow-electric (globals.css:363)
  shadowOuter: 'rgba(30,144,255,0.55)',
  shadowInner: 'rgba(90,180,255,0.9)',
} as const;

// ── Concrete — working containers ─────────────────────────────────────────────
// globals.css:600-603, 681-704
export const concrete = {
  base: '#e9e4d8', // --bs-concrete-base
  gradTop: '#f2ede2', // --bs-concrete-hi
  gradBot: '#d6d0c2', // --bs-concrete-lo
  text: '#14110b', // --bs-concrete-text
  // .bs-concrete::after — two radials, multiply @ 0.5
  afterWarm: 'rgba(120,110,90,0.10)',
  afterCool: 'rgba(255,255,255,0.20)',
  // top-left highlight radial, soft-light
  highlight: 'rgba(255,255,255,0.55)',
} as const;

// ── Gunmetal — "things you touch" ─────────────────────────────────────────────
// globals.css:593-597, 637-678. mid/hi intentionally omitted (dead).
export const gunmetal = {
  base: '#0b0c0e', // --bs-gun-base
  edge: '#2a2e35', // --bs-gun-edge
  text: '#e8ecf2', // --bs-gun-text
  // top gradient: rgba(255,255,255,0.06) -> transparent @22% -> rgba(0,0,0,0.35)
  glossTop: 'rgba(255,255,255,0.06)',
  glossMid: 'rgba(255,255,255,0)',
  glossBot: 'rgba(0,0,0,0.35)',
} as const;

// ── Marble — .forged dark chrome ──────────────────────────────────────────────
// globals.css:44-51, consumed by .forged at :204-254.
// NOTE: there are EIGHT live --marble-* tokens (the build brief said seven);
// all eight below are referenced by .forged.
export const marble = {
  dark: '#080809',
  mid: '#0e0e13',
  hi: '#131318',
  vein1: 'rgba(220,220,228,0.045)',
  vein2: 'rgba(200,200,215,0.028)',
  vein3: 'rgba(180,180,200,0.020)',
  sheen: 'rgba(255,255,255,0.07)',
  goldFleck: 'rgba(201,160,99,0.018)',
} as const;

// ── Motion ────────────────────────────────────────────────────────────────────
// globals.css:606-617, 943-975. Durations in ms; distances in px.
export const motion = {
  slideDurationMs: 420, // --bs-dur-slide
  sectionSlideDurationMs: 900, // --bs-section-slide-dur
  sectionSlideDistancePx: 48, // --bs-section-slide-dist
  contentRisePx: 10, // --bs-content-rise
  rimTravelMs: 2400, // --bs-rim-dur  (one lap)
  rimGapMs: 3500, // --bs-rim-gap   (quiet between laps)
  pulseDurationMs: 1600, // @keyframes pulse-electric
} as const;

// ── Radii / spacing ───────────────────────────────────────────────────────────
// ConcreteCard is rounded-2xl + p-5 on web (Tailwind: 16px radius, 20px padding).
export const radius = {
  card: 16, // rounded-2xl
  button: 8, // rounded-lg
} as const;

export const spacing = {
  cardPadding: 20, // p-5
} as const;

// ── Typography ────────────────────────────────────────────────────────────────
// globals.css:348-350. Cinzel is the engrave/display face; Cormorant the
// secondary display; Inter the body face.
export const fontFamily = {
  engrave: 'Cinzel_700Bold',
  engraveRegular: 'Cinzel_400Regular',
  display: 'CormorantGaramond_600SemiBold',
  displayRegular: 'CormorantGaramond_400Regular',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

// .bs-engrave-gold / .engraved letter-spacing: 0.14em, uppercase.
export const engraveTracking = 0.14;

export const tokens = {
  gold,
  electric,
  concrete,
  gunmetal,
  marble,
  motion,
  radius,
  spacing,
  fontFamily,
} as const;
