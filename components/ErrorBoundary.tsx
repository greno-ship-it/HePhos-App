// ErrorBoundary — makes a thrown render error READABLE ON DEVICE.
//
// Why this exists: React.lazy + <Suspense> catches a PENDING chunk, never a
// REJECTED one, and it does not catch throws from the loaded children either.
// Without a boundary, any throw inside a lazy screen unmounts the entire tree —
// which presents as a silent crash with nothing to read, especially in a release
// (preview) build where there is no redbox.
//
// This never swallows: it always renders the message and the component stack.
//
// Two shapes:
//   <ErrorBoundary onBack={...}>        full-screen report with a Back button
//   <SectionErrorBoundary label="X">    inline placeholder; siblings keep rendering

import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

interface Props {
  children: ReactNode;
  /** full-screen variant: shows a Back button wired to this */
  onBack?: () => void;
  /** inline variant: labels the failing section and keeps siblings alive */
  label?: string;
  /**
   * Graceful-degradation variant: render this instead of an error report.
   *
   * Used for app CHROME — the top bar and nav are built from Skia, and a Skia
   * failure must not brick a field app whose punch clock people depend on. With a
   * fallback the chrome silently degrades to plain RN and the app stays usable.
   * The error is still console.error'd, never swallowed silently.
   *
   * Do NOT use this for the design-system preview — there we want the error VISIBLE.
   */
  fallback?: ReactNode;
}

interface State {
  error: Error | null;
  componentStack: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ componentStack: info.componentStack ?? null });
    // Also emit to the JS console so `expo start --dev-client` / device logs capture it.
    console.error(
      `[ErrorBoundary] ${this.props.label ?? 'screen'} threw:`,
      error?.message,
      error?.stack,
      info.componentStack,
    );
  }

  private reset = () => {
    this.setState({ error: null, componentStack: null });
  };

  render() {
    const { error, componentStack } = this.state;
    const { children, onBack, label, fallback } = this.props;

    if (!error) return <>{children}</>;

    // Chrome degradation — render the plain-RN substitute, keep the app usable.
    if (fallback !== undefined) return <>{fallback}</>;

    const message = error.message || String(error);

    // ── Inline variant — one failed section, siblings unaffected ──────────────
    if (label) {
      return (
        <View style={s.inline}>
          <Text style={s.inlineTitle} selectable>
            [{label}] failed
          </Text>
          <Text style={s.inlineMsg} selectable>
            {message}
          </Text>
          {error.stack ? (
            <Text style={s.inlineStack} selectable numberOfLines={6}>
              {error.stack}
            </Text>
          ) : null}
        </View>
      );
    }

    // ── Full-screen variant — the whole screen failed ─────────────────────────
    return (
      <View style={s.root}>
        <View style={s.header}>
          {onBack ? (
            <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button">
              <Text style={s.back}>‹ Back</Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Text style={s.headerTitle}>Screen error</Text>
          <Pressable onPress={this.reset} hitSlop={12} accessibilityRole="button">
            <Text style={s.retry}>Retry</Text>
          </Pressable>
        </View>

        <ScrollView style={s.scroll} contentContainerStyle={s.content}>
          <Text style={s.sectionLabel}>Message</Text>
          <Text style={s.mono} selectable>
            {message}
          </Text>

          {error.stack ? (
            <>
              <Text style={s.sectionLabel}>Stack</Text>
              <Text style={s.mono} selectable>
                {error.stack}
              </Text>
            </>
          ) : null}

          {componentStack ? (
            <>
              <Text style={s.sectionLabel}>Component stack</Text>
              <Text style={s.mono} selectable>
                {componentStack}
              </Text>
            </>
          ) : null}
        </ScrollView>
      </View>
    );
  }
}

export function SectionErrorBoundary({ label, children }: { label: string; children: ReactNode }) {
  return <ErrorBoundary label={label}>{children}</ErrorBoundary>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#2a1414',
  },
  headerTitle: { color: '#e05555', fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
  back: { color: '#c9a063', fontSize: 14, width: 60 },
  retry: { color: '#c9a063', fontSize: 14, width: 60, textAlign: 'right' },

  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },

  sectionLabel: {
    color: '#6b6b6b',
    fontSize: 10,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 6,
  },
  mono: {
    color: '#d8d8d8',
    fontFamily: MONO,
    fontSize: 11,
    lineHeight: 16,
  },

  inline: {
    borderWidth: 1,
    borderColor: '#5c1d1d',
    backgroundColor: '#1a0b0b',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  inlineTitle: { color: '#e05555', fontSize: 12, fontWeight: '700', marginBottom: 4 },
  inlineMsg: { color: '#e8b0b0', fontFamily: MONO, fontSize: 11, lineHeight: 16 },
  inlineStack: { color: '#8a6a6a', fontFamily: MONO, fontSize: 9, lineHeight: 13, marginTop: 6 },
});
