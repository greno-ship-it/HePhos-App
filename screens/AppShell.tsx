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
import { HomeScreen } from './HomeScreen';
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

function SurfaceContent({ surface }: { surface: string }) {
  switch (surface) {
    case 'digital_home': return <DigitalHomeScreen />;
    case 'pro':          return <HomeScreen />;   // P1.1: PRO home (was ProScreen)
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
  const [menuOpen, setMenuOpen]         = useState(false);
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
    setMenuOpen(false);
    await setLastSurface(surface);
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
        <ActivityIndicator color="#c9a063" style={{ marginTop: 20 }} />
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

  // ── Active surface (single or multi) ─────────────────────────────────────
  const isMulti     = id.surfaces.length > 1;
  const currentLabel = SURFACE_LABEL[currentSurface] ?? currentSurface;
  // Single-surface users have no surface switcher — label the menu with their name so the
  // account sheet (which holds Sign Out) is discoverable instead of a cryptic ≡.
  const firstName   = (id.display_name || 'Account').trim().split(/\s+/)[0];

  return (
    <SafeAreaView style={s.shell}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      {/* Persistent header */}
      <View style={s.header}>
        <Text style={s.headerWordmark}>HePhos</Text>
        <Pressable
          style={s.menuBtn}
          onPress={() => setMenuOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Account menu and sign out"
        >
          <Text style={s.menuBtnText}>
            {isMulti ? `${currentLabel} ▾` : `${firstName} ▾`}
          </Text>
        </Pressable>
      </View>

      {/* Surface content — full remaining height */}
      <View style={s.surfaceArea}>
        <SurfaceContent surface={currentSurface} />
      </View>

      {/* Identity / switcher modal */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        {/* Outer Pressable = dark overlay; tap dismisses */}
        <Pressable style={s.overlay} onPress={() => setMenuOpen(false)}>
          {/* Inner Pressable = sheet; onPress no-op stops overlay from firing */}
          <Pressable style={s.sheet} onPress={() => {}}>

            {/* Who am I */}
            <View style={s.sheetIdentity}>
              <Text style={s.sheetDisplayName}>{id.display_name}</Text>
              <Text style={s.sheetSub}>{id.party_id}</Text>
            </View>

            {/* Surface switcher — multi-surface only */}
            {isMulti && (
              <View style={s.sheetSection}>
                <Text style={s.sheetSectionLabel}>Switch Surface</Text>
                {id.surfaces.map((surf) => (
                  <Pressable
                    key={surf}
                    style={s.surfaceItem}
                    onPress={() => handleSwitch(surf)}
                  >
                    <Text
                      style={[
                        s.surfaceItemText,
                        surf === currentSurface && s.surfaceItemActive,
                      ]}
                    >
                      {SURFACE_LABEL[surf] ?? surf}
                    </Text>
                    {surf === currentSurface && (
                      <Text style={s.checkmark}>✓</Text>
                    )}
                  </Pressable>
                ))}
              </View>
            )}

            {/* Sign out */}
            <Pressable style={s.sheetSignOut} onPress={handleSignOut}>
              <Text style={s.sheetSignOutText}>Sign Out</Text>
            </Pressable>

          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  // Centered states
  centered: {
    flex: 1, backgroundColor: '#0a0a0a',
    alignItems: 'center', justifyContent: 'center', padding: 28,
  },
  wordmark: { fontSize: 30, fontWeight: '700', color: '#c9a063', letterSpacing: 3, marginBottom: 6 },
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
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#1a1a1a',
    backgroundColor: '#0a0a0a',
  },
  headerWordmark: { fontSize: 15, fontWeight: '700', color: '#c9a063', letterSpacing: 2 },
  menuBtn: {
    paddingVertical: 6, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, borderColor: '#2a2a2a',
  },
  menuBtnText: { color: '#999', fontSize: 12, letterSpacing: 0.3 },
  surfaceArea: { flex: 1 },

  // Modal
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#111',
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#222',
    padding: 24, paddingBottom: 40,
  },
  sheetIdentity: {
    marginBottom: 22, paddingBottom: 18,
    borderBottomWidth: 1, borderBottomColor: '#1e1e1e',
  },
  sheetDisplayName: { fontSize: 18, fontWeight: '600', color: '#e8e8e8', marginBottom: 3 },
  sheetSub: { fontSize: 12, color: '#555' },
  sheetSection: { marginBottom: 16 },
  sheetSectionLabel: {
    fontSize: 10, color: '#444', letterSpacing: 1.5,
    textTransform: 'uppercase', marginBottom: 10,
  },
  surfaceItem: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 13, paddingHorizontal: 2,
    borderBottomWidth: 1, borderBottomColor: '#181818',
  },
  surfaceItemText: { fontSize: 15, color: '#777' },
  surfaceItemActive: { color: '#c9a063', fontWeight: '600' },
  checkmark: { color: '#c9a063', fontSize: 14 },
  sheetSignOut: {
    marginTop: 10, paddingVertical: 14, alignItems: 'center',
    borderRadius: 10, borderWidth: 1, borderColor: '#3d1a1a', backgroundColor: '#160b0b',
  },
  sheetSignOutText: { color: '#e0803a', fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
});
