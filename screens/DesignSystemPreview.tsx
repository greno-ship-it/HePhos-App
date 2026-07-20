// DesignSystemPreview — the mobile mirror of the web's /design-system page.
//
// ALL Skia primitives are re-enabled. Each is imported from its OWN module rather
// than the '../lib/theme/primitives' barrel: the barrel re-exports everything, so
// importing from it would evaluate every Skia module even if only one is rendered.
// Per-module imports keep the blast radius of any future bisect tight.
//
// Every section has its own SectionErrorBoundary. If a primitive throws, that
// section renders "[Name] failed: <message>" with its stack and the siblings keep
// rendering — so one build reports on all five primitives at once instead of
// dying at the first failure.
//
// Reference: D:\GitHub\Beam-and-Stone-OS\frontend\src\app\design-system\page.tsx
// Material source of truth: that repo's src/app/globals.css

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ConcreteCard } from '../lib/theme/primitives/ConcreteCard';
import { ElectricDot } from '../lib/theme/primitives/ElectricDot';
import { EngravedText } from '../lib/theme/primitives/EngravedText';
import { ForgedSurface } from '../lib/theme/primitives/ForgedSurface';
import { GunmetalButton } from '../lib/theme/primitives/GunmetalButton';
import { concrete, electric, fontFamily, gold, gunmetal, marble } from '../lib/theme/tokens';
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
      {/* SMOKE TEST — pure RN, rendered before any Canvas. Confirms the screen
          mounted and the module evaluated, independent of Skia. */}
      <View style={s.smoke}>
        <Text style={s.smokeText}>DESIGN SYSTEM — smoke test OK</Text>
        <Text style={s.smokeSub}>all Skia primitives enabled · reanimated installed</Text>
      </View>

      {/* ForgedSurface top bar. Back is rendered OUTSIDE the boundary and overlaid,
          so a failure in the chrome can never strand the user on this screen. */}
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

        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" style={s.backHit}>
          <Text style={s.back}>‹ Back</Text>
        </Pressable>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.content}>
        {/* ── EngravedText ─────────────────────────────────────────── */}
        <Section title="EngravedText — Cinzel, gold ramp, incised" />
        <SectionErrorBoundary label="EngravedText">
          <View style={s.engraveStack}>
            <EngravedText size={28}>Beam and Stone</EngravedText>
            <EngravedText size={20}>Operations</EngravedText>
            <EngravedText size={14}>Navigation</EngravedText>
            <EngravedText size={11}>System Live</EngravedText>
          </View>
        </SectionErrorBoundary>

        {/* ── ConcreteCard ─────────────────────────────────────────── */}
        <Section title="ConcreteCard — cast concrete, gold rim" />
        <SectionErrorBoundary label="ConcreteCard">
          <ConcreteCard style={s.card}>
            <Text style={s.cardTitle}>Working container</Text>
            <Text style={s.cardBody}>
              Cast concrete surface with aggregate grain, rimmed in gold. Text uses the
              concrete.text token for contrast against the light material.
            </Text>
          </ConcreteCard>
        </SectionErrorBoundary>

        <Section title="ConcreteCard + RimCurrent — charge travels, then rests" />
        <SectionErrorBoundary label="ConcreteCard + RimCurrent">
          <ConcreteCard style={s.card} rimCurrent>
            <Text style={s.cardTitle}>With rim current</Text>
            <Text style={s.cardBody}>
              A faint electric charge laps the rim every {'2.4s'}, then goes quiet for {'3.5s'}.
              Disabled entirely under reduced motion.
            </Text>
          </ConcreteCard>
        </SectionErrorBoundary>

        {/* ── GunmetalButton ───────────────────────────────────────── */}
        <Section title="GunmetalButton — rest / active / disabled" />
        <SectionErrorBoundary label="GunmetalButton">
          <View style={s.buttonRow}>
            <GunmetalButton label="Rest" onPress={() => {}} />
            <GunmetalButton label="Active" active onPress={() => {}} />
            <GunmetalButton label="Disabled" disabled onPress={() => {}} />
          </View>
        </SectionErrorBoundary>

        {/* ── ForgedSurface ────────────────────────────────────────── */}
        <Section title="ForgedSurface — polished black marble chrome" />
        <SectionErrorBoundary label="ForgedSurface (panel)">
          <ForgedSurface style={s.forgedPanel} radius={12}>
            <View style={s.forgedInner}>
              <SectionErrorBoundary label="EngravedText (panel title)">
                <EngravedText size={12}>Forged Panel</EngravedText>
              </SectionErrorBoundary>
              <Text style={s.forgedBody}>
                Six stacked marble layers: base, sheen, gold fleck, three veins.
              </Text>
            </View>
          </ForgedSurface>
        </SectionErrorBoundary>

        {/* ── ElectricDot ──────────────────────────────────────────── */}
        <Section title="ElectricDot — live signal, pulsing" />
        <SectionErrorBoundary label="ElectricDot">
          <View style={s.dotRow}>
            <ElectricDot />
            <Text style={s.dotLabel}>System Live</Text>
          </View>
        </SectionErrorBoundary>

        {/* ── Swatches — pure RN ───────────────────────────────────── */}
        <Section title="Tokens — every live value" />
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
  barInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  back: { color: gold.base, fontSize: 14, fontFamily: fontFamily.body, width: 64 },
  barSpacer: { width: 64 },

  scroll: { flex: 1 },
  content: { padding: 18, paddingBottom: 60 },

  section: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: '#6b6b6b',
    marginTop: 30,
    marginBottom: 12,
  },

  engraveStack: { gap: 2 },

  card: { marginBottom: 4 },
  cardTitle: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 16,
    color: concrete.text,
    marginBottom: 6,
  },
  cardBody: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 19,
    color: concrete.text,
    opacity: 0.75,
  },

  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },

  forgedPanel: { width: '100%' },
  forgedInner: { padding: 18 },
  forgedBody: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    lineHeight: 18,
    color: '#8a8a8a',
    marginTop: 8,
  },

  dotRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dotLabel: { fontFamily: fontFamily.body, fontSize: 13, color: '#9a9a9a' },

  swatchGroup: { marginBottom: 18 },
  swatchGroupLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 12,
    color: gold.base,
    marginBottom: 8,
  },
  swatchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, gap: 12 },
  swatchChip: {
    width: 34,
    height: 22,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  swatchName: { fontFamily: fontFamily.body, fontSize: 13, color: '#c8c8c8', flex: 1 },
  swatchValue: { fontFamily: fontFamily.body, fontSize: 11, color: '#5f5f5f' },

  footer: { height: 40 },
});
