import { useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from 'react-native';
import { attemptRefresh } from './lib/api';
import {
  clearArborTokens,
  isTokenExpired,
  loadArborAccessToken,
  loadArborRefreshToken,
} from './lib/token';
import { AppShell } from './screens/AppShell';
import { LoginScreen } from './screens/LoginScreen';

type Screen = 'loading' | 'login' | 'app';

export default function App() {
  const [screen, setScreen] = useState<Screen>('loading');

  useEffect(() => {
    async function boot() {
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
        } catch {
          // Refresh failed (expired or rejected) — fall through to login.
        }
      }

      await clearArborTokens();
      setScreen('login');
    }
    boot();
  }, []);

  function handleLoginSuccess() {
    setScreen('app');
  }

  async function handleSignOut() {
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
