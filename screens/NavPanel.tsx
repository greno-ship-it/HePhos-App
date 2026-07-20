// NavPanel — the left slide-out, mirroring the web's LeftNavPanel.
//
// Web original: Beam-and-Stone-OS/frontend/src/components/layout/LeftNavPanel.tsx
//   .forged black-marble panel, gold right border, EngravedText header over a
//   gold seam, nav rows with a gold dot for live / "soon" for not-yet, an electric
//   active-state bar, and a footer status panel with a pulsing electric dot.
//
// Two differences from the web, both deliberate:
//
//  1. SURFACES come first. On mobile the real navigation is the surface switcher
//     (Digital Home / Pro / Civic / Metis) — those are the destinations that exist.
//     The web's twelve PRO sections are listed below them for structural parity,
//     marked "soon" because none has a mobile destination yet. Showing them as
//     tappable would be a lie.
//
//  2. No icon set. lucide-react is web-only and adding an icon dependency for this
//     slice isn't worth it; rows use the gold dot / "soon" marker alone.
//
// Replaces the bottom-sheet modal AppShell used to open — identity, surface switch
// and sign-out all live here now.

import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ElectricDot } from '../lib/theme/primitives/ElectricDot';
import { EngravedText } from '../lib/theme/primitives/EngravedText';
import { ForgedSurface } from '../lib/theme/primitives/ForgedSurface';
import { GoldSeam } from '../lib/theme/primitives/GoldSeam';
import { GunmetalButton } from '../lib/theme/primitives/GunmetalButton';
import { electric, fontFamily, gold, motion } from '../lib/theme/tokens';
import { useReducedMotion } from '../lib/theme/useReducedMotion';
import { SectionErrorBoundary } from '../components/ErrorBoundary';
import { DEPARTMENTS, HOME_DEPARTMENT } from '../lib/departments';

const PANEL_WIDTH = Math.min(Dimensions.get('window').width * 0.84, 340);

const SURFACE_LABEL: Record<string, string> = {
  digital_home: 'Digital Home',
  pro: 'Pro',
  civic: 'Civic',
  metis: 'Metis',
};

interface Props {
  visible: boolean;
  onClose: () => void;
  surfaces: string[];
  currentSurface: string;
  onSwitchSurface: (surface: string) => void;
  /** active PRO department id; HOME_DEPARTMENT.id means the PRO home bands */
  activeDepartment: string;
  onSelectDepartment: (id: string) => void;
  displayName: string;
  partyId: string;
  onSignOut: () => void;
}

export function NavPanel({
  visible,
  onClose,
  surfaces,
  currentSurface,
  onSwitchSurface,
  activeDepartment,
  onSelectDepartment,
  displayName,
  partyId,
  onSignOut,
}: Props) {
  const reduced = useReducedMotion();
  const slide = useRef(new Animated.Value(0)).current;

  // Keep the Modal mounted through the CLOSE animation.
  //
  // Bug this fixes: the Modal was driven straight off `visible`, so on close it
  // unmounted instantly and cut the outgoing animation dead — leaving `slide`
  // stranded near 1. The next open then animated from ~1 to 1, i.e. no travel, so
  // the panel appeared already in place. First open looked right; every one after
  // was "too fast". Now the panel stays mounted until the close finishes, and each
  // open explicitly resets to 0 first so it always travels the full width.
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      slide.setValue(0);
      if (reduced) {
        slide.setValue(1);
        return;
      }
    } else if (reduced) {
      slide.setValue(0);
      setMounted(false);
      return;
    }

    Animated.timing(slide, {
      toValue: visible ? 1 : 0,
      // Was --bs-dur-slide (420ms) with --bs-ease-slide. Two problems, and the web
      // already documents the second one (globals.css:612-615): --bs-ease-slide
      // "front-loads ~94% of motion into the first ~220ms", so the panel arrived
      // almost instantly no matter what duration was set. Switching to the longer
      // --bs-section-slide-dur (900ms) AND --bs-section-slide-ease, the easeOutCubic
      // the web added precisely so the duration governs perceived speed.
      duration: motion.sectionSlideDurationMs,
      easing: Easing.bezier(0.33, 1, 0.68, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      // Only unmount once the outgoing animation actually completed.
      if (finished && !visible) setMounted(false);
    });
  }, [visible, reduced, slide]);

  const translateX = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [-PANEL_WIDTH, 0],
  });
  const overlayOpacity = slide.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  const isMulti = surfaces.length > 1;

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose}>
      <View style={s.root}>
        <Animated.View style={[s.overlay, { opacity: overlayOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View style={[s.panelWrap, { transform: [{ translateX }] }]}>
          {/* ForgedSurface is a BACKGROUND LAYER here, not a wrapper.
              Its children render inside a bare auto-height View, so a flex:1 child
              nested in it collapses to zero height — which silently emptied this
              whole panel while the marble still painted and slid correctly.
              Absolutely filling it and laying content out as a sibling decouples
              the two entirely. */}
          <SectionErrorBoundary label="NavPanel chrome">
            <ForgedSurface style={StyleSheet.absoluteFill} bordered={false} radius={0} />
          </SectionErrorBoundary>

          <View style={s.panelInner}>
                {/* Header */}
                <View style={s.header}>
                  <EngravedText size={11}>Navigation</EngravedText>
                  <GoldSeam opacity={0.6} style={s.headerSeam} />
                </View>

                <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
                  {/* Identity */}
                  <Text style={s.groupLabel}>Signed in</Text>
                  <Text style={s.identityName}>{displayName}</Text>
                  <Text style={s.identitySub}>{partyId}</Text>

                  {/* Surfaces — the destinations that actually exist */}
                  {isMulti ? (
                    <>
                      <Text style={s.groupLabel}>Surfaces</Text>
                      {surfaces.map((surf) => {
                        const active = surf === currentSurface;
                        return (
                          <Pressable
                            key={surf}
                            onPress={() => onSwitchSurface(surf)}
                            style={s.row}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                          >
                            {/* electric active-state bar, mirroring the web */}
                            <View style={[s.activeBar, active && s.activeBarOn]} />
                            <Text style={[s.rowLabel, active && s.rowLabelActive]}>
                              {SURFACE_LABEL[surf] ?? surf}
                            </Text>
                            {active ? <View style={s.goldDot} /> : null}
                          </Pressable>
                        );
                      })}
                    </>
                  ) : null}

                  {/* Departments — the desktop nav's main sections. This build is
                      fully access-granted, so every department is listed and
                      reachable; per-user visibility arrives from the desktop admin
                      page and should filter lib/departments, not this render. */}
                  <Text style={s.groupLabel}>Departments</Text>
                  {[HOME_DEPARTMENT, ...DEPARTMENTS].map((dept) => {
                    const active = dept.id === activeDepartment;
                    return (
                      <Pressable
                        key={dept.id}
                        onPress={() => onSelectDepartment(dept.id)}
                        style={s.row}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <View style={[s.activeBar, active && s.activeBarOn]} />
                        <Text style={[s.rowLabel, active && s.rowLabelActive]}>
                          {dept.label}
                        </Text>
                        {active ? <View style={s.goldDot} /> : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Footer — live status, mirroring the web's glass panel */}
                <View style={s.footer}>
                  <GoldSeam opacity={0.5} style={s.footerSeam} />
                  <View style={s.statusPanel}>
                    <View style={s.statusRow}>
                      <ElectricDot />
                      <Text style={s.statusText}>System Live</Text>
                    </View>
                    <Text style={s.statusSub}>Beam &amp; Stone · Pro Platform</Text>
                  </View>

                  <GunmetalButton label="Sign Out" onPress={onSignOut} style={s.signOut} />
                </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.72)' },

  // The gold right edge lives on the wrapper now that ForgedSurface is a background
  // layer rather than the container.
  panelWrap: {
    width: PANEL_WIDTH,
    height: '100%',
    borderRightWidth: 1,
    borderRightColor: 'rgba(201,160,99,0.4)',
    overflow: 'hidden',
  },
  panelInner: { flex: 1, paddingTop: 56 },

  header: { paddingHorizontal: 16, paddingBottom: 12 },
  headerSeam: { marginTop: 6 },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 12, paddingBottom: 20 },

  groupLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 9,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: 'rgba(201,160,99,0.75)',
    marginTop: 22,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  identityName: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 16,
    color: '#e8ecf2',
    paddingHorizontal: 4,
  },
  identitySub: {
    fontFamily: fontFamily.body,
    fontSize: 11,
    color: '#5f5f5f',
    paddingHorizontal: 4,
    marginTop: 2,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: 6,
  },
  // Electric active-state indicator bar (web: 2px, electric glow)
  activeBar: {
    width: 2,
    height: 20,
    borderRadius: 1,
    marginRight: 10,
    backgroundColor: 'transparent',
  },
  activeBarOn: {
    backgroundColor: electric.glowSolid,
    shadowColor: electric.core,
    shadowOpacity: 0.8,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  rowLabel: {
    flex: 1,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 11,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: 'rgba(232,236,242,0.82)',
  },
  rowLabelActive: { color: gold.bright },
  rowLabelMuted: { color: 'rgba(232,236,242,0.45)' },
  goldDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: gold.base },
  soon: {
    fontFamily: fontFamily.body,
    fontSize: 8,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: 'rgba(201,160,99,0.4)',
  },

  footer: { paddingHorizontal: 12, paddingBottom: 28, paddingTop: 6 },
  footerSeam: { marginBottom: 12 },
  statusPanel: {
    borderWidth: 1,
    borderColor: 'rgba(201,160,99,0.28)',
    backgroundColor: 'rgba(0,0,6,0.5)',
    borderRadius: 10,
    padding: 12,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  statusText: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: 'rgba(232,236,242,0.9)',
  },
  statusSub: { fontFamily: fontFamily.body, fontSize: 10, color: '#5f5f5f', marginTop: 4 },

  signOut: { marginTop: 14, alignSelf: 'stretch' },
});
