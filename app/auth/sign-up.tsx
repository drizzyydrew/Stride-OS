import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useState } from 'react';

import { SocialAuthButtons } from '../../src/components/auth/SocialAuthButtons';
import { authInputProps } from '../../src/lib/authInput';
import { finishCredentialAutofill } from '../../src/lib/credentialAutofill';
import { useAuthStore } from '../../src/store/authStore';
import { colors }  from '../../src/theme/colors';
import { spacing } from '../../src/theme/spacing';
import { FontSize, FontWeight, Radius } from '../../src/theme/tokens';
import { LEGAL_URLS } from '../../src/utils/legal';

export default function SignUpScreen() {
  const signUp          = useAuthStore(s => s.signUp);

  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [error,    setError]    = useState<string | null>(null);
  const [success,  setSuccess]  = useState(false);
  const [loading,  setLoading]  = useState(false);

  async function handleSignUp() {
    if (!email.trim() || !password.trim()) return;
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    const err = await signUp(email.trim(), password);
    if (err) {
      setError(err);
    } else {
      await finishCredentialAutofill();
      setPassword('');
      if (!useAuthStore.getState().session) setSuccess(true);
    }
    setLoading(false);
  }

  if (success) {
    return (
      <View style={s.root}>
        <View style={s.successBox}>
          <Text style={s.successIcon}>✉️</Text>
          <Text style={s.successTitle}>Check your email</Text>
          <Text style={s.successDesc}>
            If confirmation is required, check the inbox and spam folder for {email}. Use the confirmation link before signing in. Email delivery may be delayed.
          </Text>
          <Pressable style={s.btn} onPress={() => router.replace({ pathname: '/auth/sign-in', params: { form: '1' } })}>
            <Text style={s.btnTxt}>Go to Sign In</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={s.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.brand}>
          <Image source={require('../../assets/images/icon.png')} style={s.logo} resizeMode="contain" accessibilityLabel="StrideOS logo" />
          <Text style={s.appName}>StrideOS</Text>
          <Text style={s.tagline}>Your performance operating system</Text>
        </View>

        <View style={s.card}>
          <Text style={s.heading}>Create account</Text>

          {error ? <Text style={s.error}>{error}</Text> : null}

          <View style={s.field}>
            <Text style={s.label}>EMAIL</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.textSubtle}
              keyboardType="email-address"
              {...authInputProps('new-username', Platform.OS)}
            />
          </View>

          <View style={s.field}>
            <Text style={s.label}>PASSWORD</Text>
            <TextInput
              style={s.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Min. 6 characters"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry
              {...authInputProps('new-password', Platform.OS)}
            />
          </View>

          <Pressable
            style={[s.btn, (loading || !email || !password) && s.btnDisabled]}
            onPress={handleSignUp}
            disabled={loading || !email.trim() || !password.trim()}
          >
            {loading
              ? <ActivityIndicator color={colors.text} />
              : <Text style={s.btnTxt}>Create Account</Text>
            }
          </Pressable>

          <SocialAuthButtons mode="sign-up" onError={setError} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>
            {(['privacy', 'terms'] as const).map(key => <Pressable key={key} accessibilityRole="link"
              style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => { void Linking.openURL(LEGAL_URLS[key]).catch(() => setError('This link could not be opened. Please try again.')); }}>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>{key === 'privacy' ? 'Privacy policy' : 'Terms of use'}</Text>
            </Pressable>)}
          </View>
        </View>

        <Pressable style={s.toggle} onPress={() => router.replace({ pathname: '/auth/sign-in', params: { form: '1' } })}>
          <Text style={s.toggleTxt}>
            Already have an account? <Text style={s.toggleLink}>Sign in</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: colors.bg,
  },
  scroll: {
    flexGrow:       1,
    justifyContent: 'center',
    padding:        spacing.xl,
    gap:            spacing.xl,
  },
  brand: {
    alignItems: 'center',
    gap:        spacing.xs,
  },
  logo: {
    width: 64,
    height: 64,
  },
  appName: {
    color:         colors.text,
    fontSize:      28,
    fontWeight:    FontWeight.black,
    letterSpacing: 1,
  },
  tagline: {
    color:    colors.textMuted,
    fontSize: FontSize.sm,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius:    16,
    borderWidth:     1,
    borderColor:     colors.border,
    padding:         spacing.xl,
    gap:             spacing.lg,
  },
  heading: {
    color:      colors.text,
    fontSize:   FontSize.xl,
    fontWeight: FontWeight.bold,
  },
  error: {
    color:           colors.critical,
    fontSize:        FontSize.sm,
    backgroundColor: colors.critical + '18',
    borderRadius:    Radius.sm,
    padding:         spacing.sm,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    color:         colors.textMuted,
    fontSize:      10,
    fontWeight:    FontWeight.black,
    letterSpacing: 0.6,
  },
  input: {
    backgroundColor: colors.bg,
    borderRadius:    Radius.sm,
    borderWidth:     1,
    borderColor:     colors.border,
    color:           colors.text,
    fontSize:        FontSize.base,
    padding:         spacing.md,
  },
  btn: {
    backgroundColor: colors.primary,
    borderRadius:    Radius.sm,
    paddingVertical: spacing.md,
    alignItems:      'center',
    marginTop:       spacing.sm,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  btnTxt: {
    color:      colors.text,
    fontSize:   FontSize.base,
    fontWeight: FontWeight.bold,
  },
  toggle: {
    alignItems: 'center',
  },
  toggleTxt: {
    color:    colors.textMuted,
    fontSize: FontSize.sm,
  },
  toggleLink: {
    color:      colors.primary,
    fontWeight: FontWeight.bold,
  },
  successBox: {
    flex:           1,
    justifyContent: 'center',
    alignItems:     'center',
    padding:        spacing.xl,
    gap:            spacing.lg,
  },
  successIcon:  { fontSize: 48 },
  successTitle: { color: colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.bold, textAlign: 'center' },
  successDesc:  { color: colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', lineHeight: 22 },
});
