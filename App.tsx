import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';

import { API_BASE_URL } from './config/api';

type ConnectState = 'connecting' | 'success' | 'error';

export default function App() {
  const [state, setState]     = useState<ConnectState>('connecting');
  const [response, setResponse] = useState('');

  useEffect(() => {
    fetch(`${API_BASE_URL}/health`)
      .then(async (r) => {
        const json = await r.json();
        setResponse(JSON.stringify(json, null, 2));
        setState('success');
      })
      .catch((err: unknown) => {
        setResponse(err instanceof Error ? err.message : String(err));
        setState('error');
      });
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      <Text style={styles.wordmark}>HePhos</Text>
      <Text style={styles.phase}>F0 — Platform Connectivity</Text>

      {state === 'connecting' && (
        <View style={styles.card}>
          <ActivityIndicator size="large" color="#c9a063" />
          <Text style={styles.connectingLabel}>Connecting&hellip;</Text>
        </View>
      )}

      {state === 'success' && (
        <View style={[styles.card, styles.successCard]}>
          <Text style={styles.successLabel}>Backend reachable</Text>
          <ScrollView style={styles.scroll}>
            <Text style={styles.mono}>{response}</Text>
          </ScrollView>
          <Text style={styles.url}>{API_BASE_URL}/health</Text>
        </View>
      )}

      {state === 'error' && (
        <View style={[styles.card, styles.errorCard]}>
          <Text style={styles.errorLabel}>Connection failed</Text>
          <Text style={styles.mono}>{response}</Text>
          <Text style={styles.url}>{API_BASE_URL}/health</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '700',
    color: '#c9a063',
    letterSpacing: 3,
    marginBottom: 4,
  },
  phase: {
    fontSize: 10,
    color: '#444',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 44,
  },
  card: {
    width: '100%',
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    backgroundColor: '#111',
  },
  successCard: {
    borderColor: '#1e3d1a',
    backgroundColor: '#0b1a09',
  },
  errorCard: {
    borderColor: '#3d1a1a',
    backgroundColor: '#1a0909',
  },
  connectingLabel: {
    marginTop: 14,
    color: '#555',
    fontSize: 14,
  },
  successLabel: {
    color: '#5cb85c',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 14,
  },
  errorLabel: {
    color: '#d9534f',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 10,
  },
  scroll: {
    maxHeight: 180,
    width: '100%',
  },
  mono: {
    color: '#bbb',
    fontSize: 12,
    fontFamily: 'monospace' as const,
    width: '100%',
  },
  url: {
    marginTop: 14,
    color: '#333',
    fontSize: 9,
    fontFamily: 'monospace' as const,
    letterSpacing: 0.5,
  },
});
