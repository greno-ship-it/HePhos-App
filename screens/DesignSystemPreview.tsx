// DesignSystemPreview — the mobile mirror of the web's /design-system page.
//
// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  BISECT BUILD — ALL SKIA REMOVED                                         ║
// ║                                                                          ║
// ║  The Design System crash is Hermes heap corruption surfacing in          ║
// ║  String.prototype.split() with no Skia frame in the stack. split() is    ║
// ║  the victim, not the cause: it allocates, touches a damaged heap, and    ║
// ║  dies. Skia is the only new native module in this binary.                ║
// ║                                                                          ║
// ║  Every Skia primitive is commented out below (NOT deleted) so it can be  ║
// ║  re-added one at a time. What remains is pure React Native.              ║
// ║                                                                          ║
// ║    Renders fine  -> Skia is the trigger; bisect which primitive.         ║
// ║    Still crashes -> NOT Skia; corruption is elsewhere.                   ║
// ║                                                                          ║
// ║  TO RESTORE: uncomment the import block and each SKIA-DISABLED section.  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
//
// Reference: D:\GitHub\Beam-and-Stone-OS\frontend\src\app\design-system\page.tsx
// Material source of truth: that repo's src/app/globals.css

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
// BISECT STEP 1 — ElectricDot ONLY.
//
// Imported from its own module, NOT from '../lib/theme/primitives'. That barrel
// re-exports every primitive, so importing from it would evaluate ALL the Skia
// modules at once and destroy the isolation.
import { ElectricDot } from '../lib/theme/primitives/ElectricDot';

// SKIA-DISABLED — remaining primitives (import each from its own module as re-enabled):
// import { ConcreteCard } from '../lib/theme/primitives/ConcreteCard';
// import { EngravedText } from '../lib/theme/primitives/EngravedText';
// import { ForgedSurface } from '../lib/theme/primitives/ForgedSurface';
// import { GunmetalButton } from '../lib/theme/primitives/GunmetalButton';
// Custom font families are also dropped from this screen's styles, so the bisect
// isolates Skia without expo-font as a second variable. Restore alongside the
// primitives if needed.
import { concrete, electric, gold, gunmetal, marble } from '../lib/theme/tokens';
import { SectionErrorBoundary } from '../components/ErrorBoundary';

interface Swatch {
  label: string;
  value: string;
}

const SWATCHES: { group: string; items: Swatch[] }[] = [
  {
    group: 'Gold',
    items: [
      { label: 'base', value: gold.base },
      { label: 'bright', value: gold.bright },
      { label: 'catch', value: gold.catch },
      { label: 'deep', value: gold.deep },
      { label: 'rimMid', value: gold.rimMid },
      { label: 'innerTop', value: gold.innerTop },
      { label: 'innerBot', value: gold.innerBot },
      { label: 'forgedRim', value: gold.forgedRim },
    ],
  },
  {
    group: 'Electric — live signal only',
    items: [
      { label: 'core', value: electric.core },
      { label: 'glowSolid', value: electric.glowSolid },
    ],
  },
  {
    group: 'Concrete',
    items: [
      { label: 'base', value: concrete.base },
      { label: 'gradTop', value: concrete.gradTop },
      { label: 'gradBot', value: concrete.gradBot },
      { label: 'text', value: concrete.text },
    ],
  },
  {
    group: 'Gunmetal',
    items: [
      { label: 'base', value: gunmetal.base },
      { label: 'edge', value: gunmetal.edge },
      { label: 'text', value: gunmetal.text },
    ],
  },
  {
    group: 'Marble',
    items: [
      { label: 'dark', value: marble.dark },
      { label: 'mid', value: marble.mid },
      { label: 'hi', value: marble.hi },
      { label: 'vein1', value: marble.vein1 },
      { label: 'vein2', value: marble.vein2 },
      { label: 'vein3', value: marble.vein3 },
      { label: 'sheen', value: marble.sheen },
      { label: 'goldFleck', value: marble.goldFleck },
    ],
  },
];

interface Props {
  onBack: () => void;
}

export function DesignSystemPreview({ onBack }: Props) {
  return (
    <View style={s.root}>
      {/* SMOKE TEST — pure RN, rendered first. If this appears, the screen mounted
          and the module evaluated. */}
      <View style={s.smoke}>
        <Text style={s.smokeText}>DESIGN SYSTEM — smoke test OK</Text>
        <Text style={s.smokeSub}>BISECT BUILD · all Skia disabled · pure RN only</Text>
      </View>

      {/* Plain-RN top bar. The ForgedSurface (Skia) bar it replaces is disabled below.
          Back stays outside any boundary so nothing can strand the user here. */}
      <View style={s.barWrap}>
        <View style={s.plainBar}>
          <View style={s.barInner}>
            <View style={s.barSpacer} />
            <Text style={s.plainBarTitle}>DESIGN SYSTEM</Text>
            <View style={s.barSpacer} />
          </View>
        </View>

        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" style={s.backHit}>
          <Text style={s.back}>‹ Back</Text>
        </Pressable>
      </View>

      {/* SKIA-DISABLED — original ForgedSurface bar:
      <View style={s.barWrap}>
        <SectionErrorBoundary label="ForgedSurface (top bar)">
          <ForgedSurface style={s.bar} radius={0}>
            <View style={s.barInner}>
              <View style={s.barSpacer} />
              <SectionErrorBoundary label="EngravedText (bar title)">
                <EngravedText size={13}>Design System</EngravedText>
              </SectionErrorBoundary>
              <View style={s.barSpacer} />
            </View>
          </ForgedSurface>
        </SectionErrorBoundary>
        <Pressable onPress={onBack} hitSlop={12} style={s.backHit}>
          <Text style={s.back}>‹ Back</Text>
        </Pressable>
      </View>
      */}

      <ScrollView style={s.scroll} contentContainerStyle={s.content}>
        <View style={s.notice}>
          <Text style={s.noticeText}>
            All Skia primitives are disabled in this build. Only the token swatches below
            are rendered, in plain React Native. If this screen is stable, Skia is the
            trigger for the crash.
          </Text>
        </View>

        {/* SKIA-DISABLED — EngravedText:
        <Section title="EngravedText — Cinzel, gold ramp, incised" />
        <SectionErrorBoundary label="EngravedText">
          <View style={s.engraveStack}>
            <EngravedText size={28}>Beam and Stone</EngravedText>
            <EngravedText size={20}>Operations</EngravedText>
            <EngravedText size={14}>Navigation</EngravedText>
            <EngravedText size={11}>System Live</EngravedText>
          </View>
        </SectionErrorBoundary>
        */}

        {/* SKIA-DISABLED — ConcreteCard:
        <Section title="ConcreteCard — cast concrete, gold rim" />
        <SectionErrorBoundary label="ConcreteCard">
          <ConcreteCard style={s.card}>
            <Text style={s.cardTitle}>Working container</Text>
            <Text style={s.cardBody}>Cast concrete surface with aggregate grain.</Text>
          </ConcreteCard>
        </SectionErrorBoundary>
        */}

        {/* SKIA-DISABLED — ConcreteCard + RimCurrent:
        <Section title="ConcreteCard + RimCurrent — charge travels, then rests" />
        <SectionErrorBoundary label="ConcreteCard + RimCurrent">
          <ConcreteCard style={s.card} rimCurrent>
            <Text style={s.cardTitle}>With rim current</Text>
            <Text style={s.cardBody}>A faint electric charge laps the rim periodically.</Text>
          </ConcreteCard>
        </SectionErrorBoundary>
        */}

        {/* SKIA-DISABLED — GunmetalButton:
        <Section title="GunmetalButton — rest / active / disabled" />
        <SectionErrorBoundary label="GunmetalButton">
          <View style={s.buttonRow}>
            <GunmetalButton label="Rest" onPress={() => {}} />
            <GunmetalButton label="Active" active onPress={() => {}} />
            <GunmetalButton label="Disabled" disabled onPress={() => {}} />
          </View>
        </SectionErrorBoundary>
        */}

        {/* SKIA-DISABLED — ForgedSurface panel:
        <Section title="ForgedSurface — polished black marble chrome" />
        <SectionErrorBoundary label="ForgedSurface (panel)">
          <ForgedSurface style={s.forgedPanel} radius={12}>
            <View style={s.forgedInner}>
              <SectionErrorBoundary label="EngravedText (panel title)">
                <EngravedText size={12}>Forged Panel</EngravedText>
              </SectionErrorBoundary>
              <Text style={s.forgedBody}>Six stacked marble layers.</Text>
            </View>
          </ForgedSurface>
        </SectionErrorBoundary>
        */}

        {/* ── BISECT STEP 1: ElectricDot — RE-ENABLED ──────────────── */}
        <Section title="ElectricDot — live signal, pulsing (BISECT STEP 1)" />
        <SectionErrorBoundary label="ElectricDot">
          <View style={s.dotRow}>
            <ElectricDot />
            <Text style={s.dotLabel}>System Live</Text>
          </View>
        </SectionErrorBoundary>

        {/* ── Swatches — pure RN, no Skia ──────────────────────────── */}
        <Section title="Tokens — every live value (plain RN)" />
        <SectionErrorBoundary label="Swatches">
          <View>
            {SWATCHES.map((group) => (
              <View key={group.group} style={s.swatchGroup}>
                <Text style={s.swatchGroupLabel}>{group.group}</Text>
                {group.items.map((item) => (
                  <View key={`${group.group}-${item.label}`} style={s.swatchRow}>
                    <View style={[s.swatchChip, { backgroundColor: item.value }]} />
                    <Text style={s.swatchName}>{item.label}</Text>
                    <Text style={s.swatchValue}>{item.value}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </SectionErrorBoundary>

        <View style={s.footer} />
      </ScrollView>
    </View>
  );
}

function Section({ title }: { title: string }) {
  return <Text style={s.section}>{title}</Text>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },

  smoke: {
    backgroundColor: '#0d1a0d',
    borderBottomWidth: 1,
    borderBottomColor: '#1e3a1e',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  smokeText: { color: '#6ee7b7', fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  smokeSub: { color: '#3f6b52', fontSize: 10, marginTop: 2 },

  barWrap: { position: 'relative', width: '100%' },
  backHit: { position: 'absolute', left: 16, top: 0, bottom: 0, justifyContent: 'center' },
  bar: { width: '100%' },
  plainBar: {
    width: '100%',
    backgroundColor: '#0e0e13',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(201,160,99,0.38)',
  },
  plainBarTitle: { color: gold.base, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  barInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  back: { color: gold.base, fontSize: 14, width: 64 },
  barSpacer: { width: 64 },

  scroll: { flex: 1 },
  content: { padding: 18, paddingBottom: 60 },

  notice: {
    borderWidth: 1,
    borderColor: '#3a3410',
    backgroundColor: '#161206',
    borderRadius: 10,
    padding: 12,
  },
  noticeText: { color: '#d6a94e', fontSize: 12, lineHeight: 17 },

  section: {
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: '#6b6b6b',
    marginTop: 30,
    marginBottom: 12,
  },

  engraveStack: { gap: 2 },

  card: { marginBottom: 4 },
  cardTitle: { fontSize: 16, color: concrete.text, marginBottom: 6 },
  cardBody: { fontSize: 13, lineHeight: 19, color: concrete.text, opacity: 0.75 },

  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },

  forgedPanel: { width: '100%' },
  forgedInner: { padding: 18 },
  forgedBody: { fontSize: 12, lineHeight: 18, color: '#8a8a8a', marginTop: 8 },

  dotRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dotLabel: { fontSize: 13, color: '#9a9a9a' },

  swatchGroup: { marginBottom: 18 },
  swatchGroupLabel: { fontSize: 12, color: gold.base, marginBottom: 8 },
  swatchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, gap: 12 },
  swatchChip: {
    width: 34,
    height: 22,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  swatchName: { fontSize: 13, color: '#c8c8c8', flex: 1 },
  swatchValue: { fontSize: 11, color: '#5f5f5f' },

  footer: { height: 40 },
});
