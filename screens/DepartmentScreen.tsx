// DepartmentScreen — placeholder body for a PRO department.
//
// The slide-out now navigates for real, so each department needs a destination.
// Until a department is built this renders an honest "not built yet" state rather
// than an empty screen or a dead nav row — the same doctrine PunchCard uses for
// its offline state: say what's true instead of implying something works.
//
// Replace per department as each one is implemented.

import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ConcreteCard } from '../lib/theme/primitives/ConcreteCard';
import { EngravedText } from '../lib/theme/primitives/EngravedText';
import { SectionErrorBoundary } from '../components/ErrorBoundary';
import { concrete, fontFamily } from '../lib/theme/tokens';

interface Props {
  departmentId: string;
  label: string;
}

export function DepartmentScreen({ departmentId, label }: Props) {
  return (
    <ScrollView style={s.root} contentContainerStyle={s.content}>
      <View style={s.titleRow}>
        <SectionErrorBoundary label="Department title">
          <EngravedText size={22}>{label}</EngravedText>
        </SectionErrorBoundary>
      </View>

      <ConcreteCard>
        <Text style={s.title}>Not built yet</Text>
        <Text style={s.body}>
          {label} is on the desktop platform and hasn’t been brought over to mobile.
          The tab is here so navigation is real while each department is built.
        </Text>
        <Text style={s.meta}>department · {departmentId}</Text>
      </ConcreteCard>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  content: { padding: 18, paddingBottom: 60 },
  titleRow: { marginBottom: 14 },
  title: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 16,
    color: concrete.text,
    marginBottom: 6,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 19,
    color: concrete.text,
    opacity: 0.75,
  },
  meta: {
    fontFamily: fontFamily.body,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: concrete.text,
    opacity: 0.4,
    marginTop: 12,
  },
});
