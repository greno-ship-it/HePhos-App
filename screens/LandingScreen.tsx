import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AuthError, authedFetch } from '../lib/api';

interface MeResponse {
  person_ref: string | null;
  display_name: string;
  sub: string;
  roles: Array<{ role: string; property_id: string; property_label: string }>;
  surfaces: string[];
}

const SURFACE_LABEL: Record<string, string> = {
  digital_home: 'Digital Home',
  pro:          'Pro',
  civic:        'Civic',
};

type ScreenState = 'loading' | 'resolved' | 'error';

interface Props {
  onSignOut: () => void;
}

export function LandingScreen({ onSignOut }: Props) {
  const [state, setState] = useState<ScreenState>('loading');
  const [identity, setIdentity] = useState<MeResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    authedFetch('/me')
      .then(async (r) => {
        if (!r.ok) {
          setErrorMsg(`/me returned ${r.status}`);
          setState('error');
          return;
        }
        setIdentity(await r.json() as MeResponse);
        setState('resolved');
      })
      .catch((e: unknown) => {
        if (e instanceof AuthError) {
          onSignOut(); // 401 — token gone, back to login
        } else {
          setErrorMsg(e instanceof Error ? e.message : 'Network error');
          setState('error');
        }
      });
  }, []);

  if (state === 'loading') {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <Text style={styles.wordmark}>HePhos</Text>
        <ActivityIndicator color="#c9a063" style={styles.spinner} />
        <Text style={styles.loadingLabel}>Resolving identity…</Text>
      </View>
    );
  }

  if (state === 'error') {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <Text style={styles.wordmark}>HePhos</Text>
        <View style={[styles.card, styles.errorCard]}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
        <Pressable style={styles.signOutBtn} onPress={onSignOut}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>
      </View>
    );
  }

  const id = identity!;
  const isEmpty = !id.person_ref || id.surfaces.length === 0;

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      <Text style={styles.wordmark}>HePhos</Text>
      <Text style={styles.phase}>Identity Resolved</Text>

      {/* Who */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Who</Text>
        <Text style={styles.displayName}>{id.display_name}</Text>
        <Text style={styles.sub}>{id.sub}</Text>
      </View>

      {isEmpty ? (
        <View style={[styles.card, styles.dimCard]}>
          <Text style={styles.emptyText}>No surfaces resolved yet.</Text>
          <Text style={styles.emptyHint}>
            This account has no property roles mapped in the system.
          </Text>
        </View>
      ) : (
        <>
          {/* Roles */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Roles</Text>
            {id.roles.map((r, i) => (
              <View key={i} style={styles.roleRow}>
                <Text style={styles.roleLabel}>{r.role}</Text>
                <Text style={styles.roleProperty}>{r.property_label}</Text>
              </View>
            ))}
          </View>

          {/* Surfaces */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Surfaces</Text>
            <View style={styles.badgeRow}>
              {id.surfaces.map((s) => (
                <View key={s} style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {SURFACE_LABEL[s] ?? s}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </>
      )}

      <Pressable style={styles.signOutBtn} onPress={onSignOut}>
        <Text style={styles.signOutText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  scroll: {
    flexGrow: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    paddingBottom: 48,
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
    marginBottom: 32,
  },
  spinner: {
    marginTop: 20,
  },
  loadingLabel: {
    marginTop: 12,
    color: '#444',
    fontSize: 13,
    letterSpacing: 0.5,
  },
  card: {
    width: '100%',
    backgroundColor: '#111',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderRadius: 14,
    padding: 18,
    marginBottom: 12,
  },
  dimCard: {
    borderColor: '#1a1a1a',
    backgroundColor: '#0d0d0d',
  },
  errorCard: {
    borderColor: '#3d1a1a',
    backgroundColor: '#1a0909',
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 10,
    color: '#444',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  displayName: {
    fontSize: 22,
    fontWeight: '600',
    color: '#e8e8e8',
    marginBottom: 3,
  },
  sub: {
    fontSize: 12,
    color: '#555',
    letterSpacing: 0.3,
  },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 6,
    gap: 8,
  },
  roleLabel: {
    fontSize: 13,
    color: '#c9a063',
    fontWeight: '600',
    textTransform: 'capitalize',
    minWidth: 90,
  },
  roleProperty: {
    fontSize: 13,
    color: '#777',
    flexShrink: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  badge: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#c9a063',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  badgeText: {
    color: '#c9a063',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  emptyText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  emptyHint: {
    fontSize: 11,
    color: '#3a3a3a',
    lineHeight: 16,
  },
  errorText: {
    color: '#d9534f',
    fontSize: 13,
  },
  signOutBtn: {
    marginTop: 20,
    paddingVertical: 11,
    paddingHorizontal: 30,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  signOutText: {
    color: '#555',
    fontSize: 13,
    letterSpacing: 0.5,
  },
});
