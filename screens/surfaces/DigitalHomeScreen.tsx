import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AuthError, authedFetch } from '../../lib/api';

const DRAWER_WIDTH = 260;

type Page = 'dashboard' | 'property_record';
type LoadState = 'loading' | 'ready' | 'error';

interface PropertyRecord {
  id: string;
  address_1: string;
  address_2: string | null;
  city: string;
  state: string;
  postal_code: string;
  property_type: string;
  year_built: number | null;
  square_footage: number | null;
  parcel_number: string | null;
  status: string;
  structure_type: string | null;
  occupancy_type: string | null;
  [key: string]: unknown;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function PropertyIdentityStrip({ property }: { property: PropertyRecord }) {
  return (
    <View style={s.identityStrip}>
      <View style={s.thumbPlaceholder} />
      <View style={s.identityAddress}>
        <Text style={s.addressLine1}>{property.address_1}</Text>
        <Text style={s.addressLine2}>
          {property.city}, {property.state} {property.postal_code}
        </Text>
      </View>
    </View>
  );
}

function StubSection({ title, emptyText }: { title: string; emptyText: string }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      <Text style={s.emptyState}>{emptyText}</Text>
    </View>
  );
}

function QuickActionsSection() {
  const actions = ['Request work', 'Message', 'Request record correction'] as const;
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>Quick Actions</Text>
      <View style={s.actionsRow}>
        {actions.map((label) => (
          <Pressable key={label} style={s.actionBtn} onPress={() => {}}>
            <Text style={s.actionBtnText}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function DashboardPage({ property }: { property: PropertyRecord }) {
  return (
    <>
      <PropertyIdentityStrip property={property} />
      <StubSection
        title="Needs Attention"
        emptyText="Nothing needs your attention right now."
      />
      <StubSection
        title="Recent Activity"
        emptyText="No recent activity yet."
      />
      <QuickActionsSection />
    </>
  );
}

function RecordRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.recordRow}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

function PropertyRecordPage({ property }: { property: PropertyRecord }) {
  const always: Array<[string, unknown]> = [
    ['Address', [property.address_1, property.address_2].filter(Boolean).join(', ')],
    ['City', property.city],
    ['State', property.state],
    ['Postal Code', property.postal_code],
    ['Property Type', property.property_type],
    ['Year Built', property.year_built],
    ['Square Footage', property.square_footage != null ? `${property.square_footage} sq ft` : null],
    ['Parcel Number', property.parcel_number],
    ['Status', property.status],
  ];

  // Only show optional fields if the value is non-null / non-empty.
  // Cast the literal to the tuple type first — Array.filter widens tuples to unknown[].
  const optional: Array<[string, unknown]> = ([
    ['Structure Type', property.structure_type],
    ['Occupancy Type', property.occupancy_type],
    ['Stories', property['stories']],
    ['Bedrooms', property['bedrooms']],
    ['Bathrooms', property['bathrooms']],
    ['Construction Type', property['construction_type']],
    ['Foundation Type', property['foundation_type']],
    ['Exterior Material', property['exterior_material']],
    ['Roof Type', property['roof_type']],
    ['Lot Size', property['lot_size_sqft'] != null ? `${property['lot_size_sqft']} sq ft` : null],
    ['Jurisdiction', property['jurisdiction']],
  ] as Array<[string, unknown]>).filter(([, v]) => v != null && v !== '');

  return (
    <>
      <View style={s.recordHeader}>
        <Text style={s.recordTitle}>Property Record</Text>
        <Text style={s.recordSubtitle}>
          Authoritative data maintained by jurisdiction. Read-only.
        </Text>
      </View>

      {always.map(([label, value]) => (
        <RecordRow
          key={label as string}
          label={label as string}
          value={value != null && value !== '' ? String(value) : 'Not recorded'}
        />
      ))}

      {optional.map(([label, value]) => (
        <RecordRow key={label as string} label={label as string} value={String(value)} />
      ))}

      <View style={s.correctionCard}>
        <Text style={s.correctionTitle}>See an error?</Text>
        <Text style={s.correctionBody}>
          Property record data is authoritative and jurisdiction-maintained.
          Owners cannot edit it directly — corrections are reviewed by the
          local jurisdiction before taking effect.
        </Text>
        <Pressable style={s.correctionBtn} onPress={() => {}}>
          <Text style={s.correctionBtnText}>Request a Correction</Text>
        </Pressable>
        <Text style={s.correctionNote}>
          This will be routed to your local jurisdiction for review. (Coming soon.)
        </Text>
      </View>
    </>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

// F3b drop-in rewrite. File and export name are fixed — interior only changes.
export function DigitalHomeScreen() {
  const [page, setPage]           = useState<Page>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen]   = useState(false);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [property, setProperty]   = useState<PropertyRecord | null>(null);
  const [errorMsg, setErrorMsg]   = useState('');

  const drawerAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;

  useEffect(() => {
    async function load() {
      try {
        // Step 1: /me → find homeowner (or investor) property_id
        const meRes = await authedFetch('/me');
        if (!meRes.ok) {
          setErrorMsg(`Unable to resolve identity (${meRes.status})`);
          setLoadState('error');
          return;
        }
        const me = await meRes.json();
        const roles = me.roles as Array<{ role: string; property_id: string }> | undefined;
        const homeRole =
          roles?.find((r) => r.role === 'homeowner') ??
          roles?.find((r) => r.role === 'investor');
        if (!homeRole) {
          setErrorMsg('No homeowner role found for this account.');
          setLoadState('error');
          return;
        }

        // Step 2: fetch the property record
        const propRes = await authedFetch(`/properties/${homeRole.property_id}`);
        if (!propRes.ok) {
          setErrorMsg(`Property not found (${propRes.status})`);
          setLoadState('error');
          return;
        }
        const propJson = await propRes.json();
        setProperty(propJson.data);
        setLoadState('ready');
      } catch (e) {
        if (e instanceof AuthError) {
          setErrorMsg('Session expired. Use the menu (top-right) to sign out and back in.');
        } else {
          setErrorMsg(e instanceof Error ? e.message : 'Network error');
        }
        setLoadState('error');
      }
    }
    load();
  }, []);

  function openDrawer() {
    setDrawerOpen(true);
    Animated.timing(drawerAnim, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }

  function closeDrawer() {
    Animated.timing(drawerAnim, {
      toValue: -DRAWER_WIDTH,
      duration: 180,
      useNativeDriver: true,
    }).start(() => setDrawerOpen(false));
  }

  function navigate(p: Page) {
    setPage(p);
    closeDrawer();
  }

  // ── Loading / error states ────────────────────────────────────────────────

  if (loadState === 'loading') {
    return (
      <View style={s.center}>
        <Text style={s.dimText}>Loading property…</Text>
      </View>
    );
  }

  if (loadState === 'error') {
    return (
      <View style={s.center}>
        <Text style={s.errorText}>{errorMsg}</Text>
      </View>
    );
  }

  const prop = property!;

  // ── Active view ───────────────────────────────────────────────────────────

  return (
    <View style={s.root}>

      {/* Sub-header: hamburger | title | bell */}
      <View style={s.subHeader}>
        <Pressable style={s.iconBtn} onPress={openDrawer}>
          <Text style={s.iconBtnText}>☰</Text>
        </Pressable>
        <Text style={s.subHeaderTitle}>Digital Home</Text>
        <Pressable style={s.iconBtn} onPress={() => setBellOpen(true)}>
          <Text style={s.iconBtnText}>🔔</Text>
        </Pressable>
      </View>

      {/* Page content */}
      <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
        {page === 'dashboard'
          ? <DashboardPage property={prop} />
          : <PropertyRecordPage property={prop} />
        }
      </ScrollView>

      {/* Slide-out drawer — rendered above content when open */}
      {drawerOpen && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {/* Dim backdrop — tap to close */}
          <Pressable
            style={[StyleSheet.absoluteFill, s.drawerBackdrop]}
            onPress={closeDrawer}
          />
          {/* Drawer panel — no-op inner Pressable stops backdrop firing */}
          <Animated.View
            style={[s.drawerPanel, { transform: [{ translateX: drawerAnim }] }]}
          >
            <Pressable style={{ flex: 1 }} onPress={() => {}}>
              <Text style={s.drawerSectionLabel}>Navigation</Text>
              <Pressable style={s.drawerItem} onPress={() => navigate('dashboard')}>
                <Text style={[s.drawerItemText, page === 'dashboard' && s.drawerItemActive]}>
                  Home
                </Text>
              </Pressable>
              <Pressable style={s.drawerItem} onPress={() => navigate('property_record')}>
                <Text style={[s.drawerItemText, page === 'property_record' && s.drawerItemActive]}>
                  Property Record
                </Text>
              </Pressable>
            </Pressable>
          </Animated.View>
        </View>
      )}

      {/* Notifications sheet */}
      <Modal
        visible={bellOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBellOpen(false)}
      >
        <Pressable style={s.modalOverlay} onPress={() => setBellOpen(false)}>
          <Pressable style={s.notifSheet} onPress={() => {}}>
            <Text style={s.notifTitle}>Notifications</Text>
            <Text style={s.notifEmpty}>No notifications.</Text>
          </Pressable>
        </Pressable>
      </Modal>

    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dimText: { color: '#888', fontSize: 14 },
  errorText: { color: '#c0392b', fontSize: 14, textAlign: 'center' },

  // Sub-header
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    backgroundColor: '#fff',
  },
  subHeaderTitle: { fontSize: 16, fontWeight: '600', color: '#222' },
  iconBtn: { padding: 6 },
  iconBtnText: { fontSize: 20 },

  // Scroll
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 40 },

  // Property identity strip
  identityStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e8e8e8',
    backgroundColor: '#fafafa',
  },
  thumbPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: '#e0e0e0',
    marginRight: 14,
  },
  identityAddress: { flex: 1 },
  addressLine1: { fontSize: 16, fontWeight: '600', color: '#222', marginBottom: 3 },
  addressLine2: { fontSize: 13, color: '#666' },

  // Stub sections
  section: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#999',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  emptyState: { fontSize: 14, color: '#bbb', fontStyle: 'italic' },

  // Quick actions
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  actionBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#f5f5f5',
  },
  actionBtnText: { fontSize: 13, color: '#666' },

  // Property record
  recordHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    backgroundColor: '#fafafa',
  },
  recordTitle: { fontSize: 18, fontWeight: '700', color: '#222', marginBottom: 4 },
  recordSubtitle: { fontSize: 12, color: '#999' },
  recordRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
  },
  rowLabel: { fontSize: 13, color: '#999', flex: 1, marginRight: 8 },
  rowValue: { fontSize: 13, color: '#222', fontWeight: '500', flex: 2, textAlign: 'right' },

  // Correction card
  correctionCard: {
    margin: 16,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    backgroundColor: '#fafafa',
  },
  correctionTitle: { fontSize: 14, fontWeight: '700', color: '#555', marginBottom: 6 },
  correctionBody: { fontSize: 13, color: '#777', lineHeight: 20, marginBottom: 12 },
  correctionBtn: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#bbb',
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  correctionBtnText: { fontSize: 13, color: '#555' },
  correctionNote: { fontSize: 11, color: '#bbb', fontStyle: 'italic' },

  // Drawer
  drawerBackdrop: { backgroundColor: 'rgba(0,0,0,0.35)' },
  drawerPanel: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    backgroundColor: '#fff',
    borderRightWidth: 1,
    borderRightColor: '#e0e0e0',
    paddingTop: 20,
  },
  drawerSectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#bbb',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    marginBottom: 4,
  },
  drawerItem: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  drawerItemText: { fontSize: 15, color: '#666' },
  drawerItemActive: { color: '#111', fontWeight: '600' },

  // Notifications modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  notifSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#e0e0e0',
    padding: 24,
    paddingBottom: 40,
  },
  notifTitle: { fontSize: 16, fontWeight: '700', color: '#222', marginBottom: 12 },
  notifEmpty: { fontSize: 14, color: '#bbb', fontStyle: 'italic' },
});
