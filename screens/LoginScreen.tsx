import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { API_BASE_URL } from '../config/api';
import { saveArborTokens } from '../lib/token';

interface Props {
  onSuccess: () => void;
}

export function LoginScreen({ onSuccess }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const passwordRef = useRef<TextInput>(null);

  const canSubmit = username.trim().length > 0 && password.length > 0 && !loading;

  async function submit() {
    if (!canSubmit) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/arbor/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // login_identifier sent exactly as typed — Arbor is case-sensitive, no transform.
        body: JSON.stringify({ login_identifier: username, password }),
      });
      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok) {
        setError(typeof body.detail === 'string' ? body.detail : 'Login failed');
        return;
      }
      await saveArborTokens(body.access_token as string, body.refresh_token as string);
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
      <View style={styles.inner}>
        <Text style={styles.wordmark}>HePhos</Text>
        <Text style={styles.subtitle}>Sign in to continue</Text>

        <View style={styles.form}>
          <Text style={styles.label}>Username</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            placeholder="e.g. GReno"
            placeholderTextColor="#2e2e2e"
          />

          <Text style={[styles.label, styles.labelSpaced]}>Password</Text>
          <TextInput
            ref={passwordRef}
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            returnKeyType="done"
            onSubmitEditing={submit}
          />

          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.button, !canSubmit && styles.buttonDisabled]}
            onPress={submit}
            disabled={!canSubmit}
          >
            {loading
              ? <ActivityIndicator size="small" color="#0a0a0a" />
              : <Text style={styles.buttonText}>Sign In</Text>}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  inner: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '700',
    color: '#c9a063',
    letterSpacing: 3,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: '#444',
    letterSpacing: 0.5,
    marginBottom: 40,
  },
  form: {
    width: '100%',
  },
  label: {
    fontSize: 11,
    color: '#555',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 7,
  },
  labelSpaced: {
    marginTop: 18,
  },
  input: {
    backgroundColor: '#111',
    borderWidth: 1,
    borderColor: '#222',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: '#e8e8e8',
    fontSize: 15,
  },
  errorCard: {
    marginTop: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#3d1a1a',
    backgroundColor: '#1a0909',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    color: '#d9534f',
    fontSize: 13,
  },
  button: {
    marginTop: 26,
    backgroundColor: '#c9a063',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.35,
  },
  buttonText: {
    color: '#0a0a0a',
    fontWeight: '700',
    fontSize: 15,
    letterSpacing: 0.5,
  },
});
