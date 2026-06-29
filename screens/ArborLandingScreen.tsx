import {
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ArborClaims } from '../lib/token';

interface Props {
  claims: ArborClaims;
  onSignOut: () => void;
}

export function ArborLandingScreen({ claims, onSignOut }: Props) {
  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      <View style={s.inner}>
        <Text style={s.wordmark}>HePhos</Text>

        <View style={s.badge}>
          <Text style={s.badgeText}>Authenticated via Arbor</Text>
        </View>

        <View style={s.card}>
          <Text style={s.label}>Signed in as</Text>
          <Text style={s.displayName}>{claims.display_name}</Text>
          <Text style={s.sub}>{claims.sub}</Text>
          {claims.party_type ? (
            <Text style={s.partyType}>{claims.party_type}</Text>
          ) : null}
        </View>

        {claims.products.length > 0 && (
          <View style={s.card}>
            <Text style={s.label}>Products</Text>
            <View style={s.pills}>
              {claims.products.map((p) => (
                <View key={p} style={s.pill}>
                  <Text style={s.pillText}>{p}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Pressable style={s.signOutBtn} onPress={onSignOut}>
          <Text style={s.signOutText}>Sign Out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  inner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingBottom: 40,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '700',
    color: '#c9a063',
    letterSpacing: 3,
    marginBottom: 16,
  },
  badge: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1e3a1e',
    backgroundColor: '#0a1f0a',
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 28,
  },
  badgeText: {
    color: '#4caf50',
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '600',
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
  label: {
    fontSize: 10,
    color: '#444',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 8,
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
  partyType: {
    marginTop: 6,
    fontSize: 12,
    color: '#c9a063',
    letterSpacing: 0.5,
    textTransform: 'capitalize',
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    color: '#666',
    fontSize: 12,
    letterSpacing: 0.3,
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
