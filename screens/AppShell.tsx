import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AuthError, authedFetch } from '../lib/api';
import { clearLastSurface, getLastSurface, setLastSurface } from '../lib/prefs';
import { registerForPush } from '../lib/pushRegister';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { EngravedText } from '../lib/theme/primitives/EngravedText';
import { ForgedSurface } from '../lib/theme/primitives/ForgedSurface';
import { GoldSeam } from '../lib/theme/primitives/GoldSeam';
import { GunmetalButton } from '../lib/theme/primitives/GunmetalButton';
import { electric, fontFamily, gold } from '../lib/theme/tokens';
import { HOME_DEPARTMENT, departmentLabel } from '../lib/departments';
import { DepartmentScreen } from './DepartmentScreen';
import { HomeScreen } from './HomeScreen';
import { NavPanel } from './NavPanel';
import { CivicScreen } from './surfaces/CivicScreen';
import { DigitalHomeScreen } from './surfaces/DigitalHomeScreen';
import { MetisScreen } from './surfaces/MetisScreen';

interface WhoamiResponse {
  auth_source: string;
  party_id: string;
  display_name: string;
  surfaces: string[];
  // remaining fields (hephos_client, hephos_role, hephos_employee, products) unused by shell
}

const SURFACE_LABEL: Record<string, string> = {
  digital_home: 'Digital Home',
  pro:          'Pro',
  civic:        'Civic',
  metis:        'Metis',
};

function SurfaceContent({ surface, department }: { surface: string; department: string }) {
  switch (surface) {
    case 'digital_home': return <DigitalHomeScreen />;
    case 'pro':
      // Departments only exist on the PRO surface. Home = the punch/assignments/feed bands.
      return department === HOME_DEPARTMENT.id
        ? <HomeScreen />
        : <DepartmentScreen departmentId={department} label={departmentLabel(department)} />;
    case 'civic':        return <CivicScreen />;
    case 'metis':        return <MetisScreen />;
    default:
      return (
        <View style={unknownSty.root}>
          <Text style={unknownSty.name}>{surface}</Text>
          <Text style={unknownSty.tag}>Unknown surface</Text>
        </View>
      );
  }
}

const unknownSty = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, color: '#666', marginBottom: 6 },
  tag:  { fontSize: 11, color: '#333', letterSpacing: 1, textTransform: 'uppercase' },
});

type ShellState = 'loading' | 'resolved' | 'error';

interface Props {
  onSignOut: () => void;
}

export function AppShell({ onSignOut }: Props) {
  const [shellState, setShellState]     = useState<ShellState>('loading');
  const [identity, setIdentity]         = useState<WhoamiResponse | null>(null);
  const [currentSurface, setCurrent]    = useState('');
  const [navOpen, setNavOpen]           = useState(false);
  const [surfaceMenuOpen, setSurfaceMenuOpen] = useState(false);
  const [department, setDepartment]     = useState(HOME_DEPARTMENT.id);
  const [errorMsg, setErrorMsg]         = useState('');

  useEffect(() => {
    async function init() {
      try {
        const r = await authedFetch('/whoami');
        if (!r.ok) {
          setErrorMsg(`/whoami returned ${r.status}`);
          setShellState('error');
          return;
        }
        const data = (await r.json()) as WhoamiResponse;
        setIdentity(data);

        // P1.5: best-effort push registration once authenticated (non-blocking; a
        // no-employee identity or Expo Go simply yields registered:false).
        registerForPush().catch(() => {});

        if (data.surfaces.length > 0) {
          const last = await getLastSurface();
          const initial =
            last && data.surfaces.includes(last) ? last
            : data.surfaces.includes('digital_home')  ? 'digital_home'
            : data.surfaces[0];
          setCurrent(initial);
        }
        setShellState('resolved');
      } catch (e) {
        if (e instanceof AuthError) {
          onSignOut(); // token rejected — back to login
        } else {
          setErrorMsg(e instanceof Error ? e.message : 'Network error');
          setShellState('error');
        }
      }
    }
    init();
  }, []);

  async function handleSwitch(surface: string) {
    setCurrent(surface);
    setNavOpen(false);
    setSurfaceMenuOpen(false);
    // Departments are PRO-only; leaving PRO resets to Home so returning doesn't
    // drop you into a department that isn't part of the surface you came back to.
    setDepartment(HOME_DEPARTMENT.id);
    await setLastSurface(surface);
  }

  function handleSelectDepartment(id: string) {
    setDepartment(id);
    setNavOpen(false);
  }

  async function handleSignOut() {
    await clearLastSurface();
    onSignOut();
  }

  // ── Loading ──────────────────────────────────────────────────────────────
  if (shellState === 'loading') {
    return (
      <View style={s.centered}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <Text style={s.wordmark}>HePhos</Text>
        <ActivityIndicator color={gold.base} style={{ marginTop: 20 }} />
        <Text style={s.loadingLabel}>Resolving identity…</Text>
      </View>
    );
  }

  // ── Error ────────────────────────────────────────────────────────────────
  if (shellState === 'error') {
    return (
      <View style={s.centered}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <Text style={s.wordmark}>HePhos</Text>
        <View style={s.errorCard}>
          <Text style={s.errorText}>{errorMsg}</Text>
        </View>
        <Pressable style={s.signOutBtn} onPress={handleSignOut}>
          <Text style={s.signOutText}>Sign Out</Text>
        </Pressable>
      </View>
    );
  }

  const id = identity!;

  // ── Zero surfaces ────────────────────────────────────────────────────────
  if (id.surfaces.length === 0) {
    return (
      <View style={s.centered}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <Text style={s.wordmark}>HePhos</Text>
        <View style={s.identityCard}>
          <Text style={s.displayName}>{id.display_name}</Text>
          <Text style={s.sub}>{id.party_id}</Text>
        </View>
        <View style={s.emptyCard}>
          <Text style={s.emptyText}>No surfaces resolved yet.</Text>
          <Text style={s.emptyHint}>
            This account has no property roles mapped in the system.
          </Text>
        </View>
        <Pressable style={s.signOutBtn} onPress={handleSignOut}>
          <Text style={s.signOutText}>Sign Out</Text>
        </Pressable>
      </View>
    );
  }

  // ── Active surface ───────────────────────────────────────────────────────
  const currentLabel = SURFACE_LABEL[currentSurface] ?? currentSurface;

  // The bar's contents, shared by the Skia chrome and its plain-RN fallback.
  //
  // The wordmark is absolutely centred rather than laid out between the burger and
  // the surface control — those two have different widths, so a flex row would push
  // it off-centre. pointerEvents none so it never eats taps meant for the controls.
  const barContents = (
    <View style={s.headerInner}>
      <View style={s.wordmarkLayer} pointerEvents="none">
        <ErrorBoundary fallback={<Text style={s.wordmarkFallback}>HEPHOS</Text>}>
          <EngravedText size={26}>HePhos</EngravedText>
        </ErrorBoundary>
      </View>

      <Pressable
        style={s.menuBtn}
        onPress={() => setNavOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Open navigation"
      >
        <View style={s.burgerLine} />
        <View style={s.burgerLine} />
        <View style={s.burgerLine} />
      </Pressable>

      <View style={s.headerSpacer} />

      {/* Surface control — the active surface IS the control, per the web's pattern
          of labelling the switcher with the current surface.
          Always rendered, even for a single-surface account: previously this fell
          back to dead text, which looked identical to the pre-slice bar. */}
      <GunmetalButton
        label={`${currentLabel} ▾`}
        active={surfaceMenuOpen}
        onPress={() => setSurfaceMenuOpen(true)}
        style={s.surfaceBtn}
      />
    </View>
  );

  // Compact surface dropdown, anchored under the control.
  const surfaceMenu = (
    <Modal
      visible={surfaceMenuOpen}
      transparent
      animationType="fade"
      onRequestClose={() => setSurfaceMenuOpen(false)}
    >
      <Pressable style={s.menuOverlay} onPress={() => setSurfaceMenuOpen(false)}>
        <Pressable style={s.menuAnchor} onPress={() => {}}>
          <ErrorBoundary fallback={<View style={s.menuFallback} />}>
            <ForgedSurface style={s.menuPanel} radius={12}>
              <View style={s.menuInner}>
                <Text style={s.menuLabel}>
                  {id.surfaces.length > 1 ? 'Switch surface' : 'Surface'}
                </Text>
                <GoldSeam opacity={0.5} style={s.menuSeam} />
                {id.surfaces.map((surf) => {
                  const active = surf === currentSurface;
                  return (
                    <Pressable
                      key={surf}
                      onPress={() => handleSwitch(surf)}
                      style={s.menuRow}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={[s.menuBar, active && s.menuBarOn]} />
                      <Text style={[s.menuRowText, active && s.menuRowTextActive]}>
                        {SURFACE_LABEL[surf] ?? surf}
                      </Text>
                      {active ? <View style={s.menuDot} /> : null}
                    </Pressable>
                  );
                })}
                {id.surfaces.length === 1 ? (
                  <Text style={s.menuOnlyNote}>
                    This is the only surface mapped to your account.
                  </Text>
                ) : null}
              </View>
            </ForgedSurface>
          </ErrorBoundary>
        </Pressable>
      </Pressable>
    </Modal>
  );

  return (
    <SafeAreaView style={s.shell}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      {/* Chrome. Skia is now on the boot path because the shell itself uses it, so
          the bar degrades to a plain marble-coloured header if Skia ever fails —
          a broken bar must never stand between a crew member and the punch clock. */}
      <ErrorBoundary fallback={<View style={s.headerFallback}>{barContents}</View>}>
        <ForgedSurface style={s.header} radius={0}>
          {barContents}
        </ForgedSurface>
      </ErrorBoundary>

      {/* Surface content — full remaining height */}
      <View style={s.surfaceArea}>
        <SurfaceContent surface={currentSurface} department={department} />
      </View>

      {surfaceMenu}

      <NavPanel
        visible={navOpen}
        onClose={() => setNavOpen(false)}
        surfaces={id.surfaces}
        currentSurface={currentSurface}
        onSwitchSurface={handleSwitch}
        activeDepartment={department}
        onSelectDepartment={handleSelectDepartment}
        displayName={id.display_name}
        partyId={id.party_id}
        onSignOut={handleSignOut}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  // Centered states
  centered: {
    flex: 1, backgroundColor: '#0a0a0a',
    alignItems: 'center', justifyContent: 'center', padding: 28,
  },
  wordmark: { fontSize: 30, fontWeight: '700', color: gold.base, letterSpacing: 3, marginBottom: 6 },
  loadingLabel: { marginTop: 12, color: '#444', fontSize: 13, letterSpacing: 0.5 },
  errorCard: {
    width: '100%', backgroundColor: '#1a0909',
    borderWidth: 1, borderColor: '#3d1a1a', borderRadius: 12,
    padding: 14, marginBottom: 24,
  },
  errorText: { color: '#d9534f', fontSize: 13 },
  identityCard: {
    width: '100%', backgroundColor: '#111',
    borderWidth: 1, borderColor: '#1e1e1e', borderRadius: 14,
    padding: 18, alignItems: 'center', marginBottom: 12,
  },
  displayName: { fontSize: 20, fontWeight: '600', color: '#e8e8e8', marginBottom: 3 },
  sub: { fontSize: 12, color: '#555' },
  emptyCard: {
    width: '100%', backgroundColor: '#0d0d0d',
    borderWidth: 1, borderColor: '#1a1a1a', borderRadius: 14,
    padding: 18, marginBottom: 24,
  },
  emptyText: { fontSize: 14, color: '#666', marginBottom: 4 },
  emptyHint: { fontSize: 11, color: '#3a3a3a', lineHeight: 16 },
  signOutBtn: {
    paddingVertical: 11, paddingHorizontal: 30,
    borderRadius: 10, borderWidth: 1, borderColor: '#2a2a2a',
  },
  signOutText: { color: '#555', fontSize: 13, letterSpacing: 0.5 },

  // Active shell
  shell: { flex: 1, backgroundColor: '#0a0a0a' },

  header: { width: '100%' },
  // Plain-RN degradation: marble-mid flat + gold seam colour on the underside.
  headerFallback: {
    width: '100%',
    backgroundColor: '#0e0e13',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(201,160,99,0.38)',
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    // Trimmed from 12: EngravedText reserves 14px of glow padding top and bottom,
    // so the 26px wordmark already carries its own vertical space. Without this the
    // bar grew by ~18px when the wordmark doubled.
    paddingVertical: 4,
    minHeight: 62,
  },
  // Absolutely centred so unequal control widths can't push it off-centre.
  wordmarkLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmarkFallback: {
    fontFamily: fontFamily.engrave,
    fontSize: 26,
    letterSpacing: 3,
    color: gold.base,
  },

  menuBtn: { width: 44, paddingVertical: 10, gap: 4 },
  burgerLine: {
    width: 18,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(201,160,99,0.85)',
  },

  headerSpacer: { flex: 1 },

  // alignSelf 'center' is required: GunmetalButton defaults to 'flex-start', which
  // overrides the header row's alignItems and pins the control to the top of the bar.
  surfaceBtn: { paddingHorizontal: 12, paddingVertical: 7, alignSelf: 'center' },
  surfaceTag: { alignItems: 'flex-end' },
  surfaceTagText: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: 'rgba(232,236,242,0.6)',
  },

  // Surface dropdown
  menuOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  menuAnchor: { position: 'absolute', top: 96, right: 12, width: 210 },
  menuPanel: { width: '100%' },
  menuFallback: {
    width: '100%',
    minHeight: 120,
    backgroundColor: '#0e0e13',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,160,99,0.38)',
  },
  menuInner: { padding: 12 },
  menuLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 9,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: 'rgba(201,160,99,0.75)',
    paddingHorizontal: 4,
  },
  menuSeam: { marginTop: 8, marginBottom: 4 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 4,
  },
  menuBar: {
    width: 2,
    height: 16,
    borderRadius: 1,
    marginRight: 10,
    backgroundColor: 'transparent',
  },
  menuBarOn: { backgroundColor: electric.glowSolid },
  menuRowText: {
    flex: 1,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 12,
    letterSpacing: 0.8,
    color: 'rgba(232,236,242,0.82)',
  },
  menuRowTextActive: { color: gold.bright },
  menuDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: gold.base },
  menuOnlyNote: {
    fontFamily: fontFamily.body,
    fontSize: 10,
    lineHeight: 14,
    color: '#5f5f5f',
    paddingHorizontal: 4,
    paddingTop: 4,
  },

  surfaceArea: { flex: 1 },
});
