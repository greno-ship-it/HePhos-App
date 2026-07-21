import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
// Side-effect import: registers the background-location TaskManager task at app load, so it
// exists when the OS relaunches the JS to deliver a fix (even after the app was killed).
import './lib/backgroundLocation';
import { attemptRefresh } from './lib/api';
import { onAuthFailure } from './lib/authEvents';
import * as captureController from './lib/captureController';
import { startConnectivityDrain, stopConnectivityDrain } from './lib/connectivity';
import { resetAndDrainObservations } from './lib/locationTracking';
import { refreshPolicy } from './lib/policy';
import { resetAndDrainPunches } from './lib/punchDrain';
import { migrateSecureStoreAccessibility } from './lib/secureStoreMigration';
import { fontMap } from './lib/theme/fonts';
import {
  clearArborTokens,
  isTokenExpired,
  loadArborAccessToken,
  loadArborRefreshToken,
  TokenUnavailableError,
} from './lib/token';
import { AppShell } from './screens/AppShell';
import { LoginScreen } from './screens/LoginScreen';

type Screen = 'loading' | 'login' | 'app';

export default function App() {
  const [screen, setScreen] = useState<Screen>('loading');

  // Cinzel / Cormorant Garamond / Inter — the material language's type.
  //
  // Render is deliberately NOT gated on these. Fonts are cosmetic; the punch clock,
  // incident reporting and capture are load-bearing, and must never sit behind a
  // non-critical dependency. RN re-renders when useFonts resolves, so custom faces
  // swap in on their own; until then the system face shows. A font failure degrades
  // typography and nothing else.
  const [fontsLoaded, fontError] = useFonts(fontMap);

  // Surface a font failure once so a missing typeface is diagnosable instead of
  // silently looking "wrong" on device.
  useEffect(() => {
    if (fontError) {
      console.warn(
        '[fonts] material typefaces failed to load — falling back to system faces. ' +
          'Typography is degraded; punch/capture are unaffected.',
        fontError,
      );
    }
  }, [fontError]);

  useEffect(() => {
    async function boot() {
      try {
        const access = await loadArborAccessToken();

        if (access && !isTokenExpired(access)) {
          setScreen('app');
          return;
        }

        // Access token absent or expired — try silent refresh if we have a refresh token.
        const refresh = await loadArborRefreshToken();
        if (refresh) {
          try {
            await attemptRefresh();
            setScreen('app');
            return;
          } catch (e) {
            // ★ A locked keychain is NOT a rejected session — rethrow so the outer handler
            // routes to login WITHOUT destroying tokens. Only genuine refresh failures
            // (expired / revoked) fall through to the clear below.
            if (e instanceof TokenUnavailableError) throw e;
          }
        }

        await clearArborTokens();
        setScreen('login');
      } catch (e) {
        if (e instanceof TokenUnavailableError) {
          // ★ Could not read the token store at all (device locked at launch). We must NOT
          // clear tokens on an inconclusive read — that would sign out a valid session. Show
          // login; the stored tokens survive, and the migration + drain still run on
          // foreground so any queued observations are not lost.
          console.warn('[boot] token store unavailable — preserving tokens', e);
          setScreen('login');
          return;
        }
        await clearArborTokens();
        setScreen('login');
      }
    }
    boot();
  }, []);

  // Any screen hitting an unrecoverable auth failure (revoked session / 401 that can't
  // refresh) routes cleanly back to login instead of spinning or erroring. The api layer
  // has already cleared tokens by the time this fires.
  useEffect(() => {
    return onAuthFailure(() => {
      // Capture must not outlive a session — a revoked/expired auth stops capture HARD.
      void captureController.setClockState(false, 'auth_failure');
      clearArborTokens().catch(() => {});
      setScreen('login');
    });
  }, []);

  // ★ Keychain accessibility migration (PRESENCE-FIX-001). MUST run foregrounded/unlocked —
  // every step needs keychain WRITE access. iOS fixes accessibility at write time, so without
  // this an already-installed app keeps its old WHEN_UNLOCKED items and the whole fix is inert.
  // Idempotent and crash-safe per key; deferred keys simply retry on the next foreground.
  useEffect(() => {
    if (screen !== 'app') return;
    void migrateSecureStoreAccessibility().then((r) => {
      if (r.migrated.length || r.recovered.length || r.deferred.length) {
        console.log('[secureStoreMigration]', JSON.stringify(r));
      }
    });
  }, [screen]);

  // ★ Drain-on-reconnect (PRESENCE-FIX-001). The queue previously drained ONLY as a side
  // effect of a new capture, so a backlog could never flush on its own. Subscribed for the
  // whole authenticated lifetime of the app.
  useEffect(() => {
    if (screen !== 'app') return;
    startConnectivityDrain();
    return () => stopConnectivityDrain();
  }, [screen]);

  // Warm the tracking-policy cache when authenticated + refresh on each foreground.
  // Best-effort: refreshPolicy() is fail-safe (falls back to the conservative default),
  // so a failed fetch never blocks the app and never escalates capture capability.
  useEffect(() => {
    if (screen !== 'app') return;
    void refreshPolicy();
    // Foreground is also the moment the keychain is definitely readable again, so flush any
    // backlog that failed while locked/offline. Punches first — pay/consent record.
    void resetAndDrainPunches();
    void resetAndDrainObservations();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void refreshPolicy();
        // Re-arm capture if we should be tracking but the OS dropped the task while backgrounded.
        void captureController.ensureArmed();
        // ★ Belt-and-suspenders drain: foreground is a reliable "we are online and unlocked"
        // signal even if the NetInfo edge was missed while suspended.
        void resetAndDrainPunches();
        void resetAndDrainObservations();
      }
    });
    return () => sub.remove();
  }, [screen]);

  function handleLoginSuccess() {
    setScreen('app');
  }

  async function handleSignOut() {
    // Capture must not outlive a session — stop it HARD before dropping tokens.
    void captureController.setClockState(false, 'signout');
    await clearArborTokens();
    setScreen('login');
  }

  if (screen === 'loading') {
    return (
      <View style={styles.loading}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <Text style={styles.wordmark}>HePhos</Text>
        <ActivityIndicator color="#c9a063" style={styles.spinner} />
      </View>
    );
  }

  if (screen === 'login') {
    return <LoginScreen onSuccess={handleLoginSuccess} />;
  }

  return <AppShell onSignOut={handleSignOut} />;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '700',
    color: '#c9a063',
    letterSpacing: 3,
  },
  spinner: {
    marginTop: 24,
  },
});
