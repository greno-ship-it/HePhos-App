import { StyleSheet, Text, View } from 'react-native';

export function MetisScreen() {
  return (
    <View style={styles.root}>
      <Text style={styles.name}>Metis</Text>
      <Text style={styles.tag}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: 24,
    fontWeight: '600',
    color: '#c9a063',
    letterSpacing: 1,
    marginBottom: 8,
  },
  tag: {
    fontSize: 11,
    color: '#444',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});
