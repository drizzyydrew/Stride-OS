import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { TrailAuthCover } from '../../src/components/auth/TrailAuthCover';
import { SocialAuthButtons } from '../../src/components/auth/SocialAuthButtons';
import { authInputProps, resetEmailFromParam } from '../../src/lib/authInput';
import { signInErrorMessage } from '../../src/lib/signInError';
import { finishCredentialAutofill } from '../../src/lib/credentialAutofill';
import { useAuthStore } from '../../src/store/authStore';
import { colors }  from '../../src/theme/colors';
import { spacing } from '../../src/theme/spacing';
import { FontSize, FontWeight, Radius } from '../../src/theme/tokens';

export default function SignInScreen() {
  const signIn          = useAuthStore(s => s.signIn);
  const resendConfirmation = useAuthStore(s => s.resendConfirmation);
  const localAccessReason = useAuthStore(s => s.localAccessReason);

  const params = useLocalSearchParams<{ form?: string }>();
  const [showForm, setShowForm] = useState(false);
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [error,    setError]    = useState<string | null>(null);
  const [notice,   setNotice]   = useState<string | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [resending, setResending] = useState(false);

  const canResendConfirmation = Boolean(
    email.trim() && error && /confirm|verified|verification|not valid/i.test(error),
  );

  async function handleSignIn() {
    if (!email.trim() || !password.trim()) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    const err = await signIn(email.trim(), password);
    const current = useAuthStore.getState();
    if (!err && current.canAccessLocalData && current.session?.user.id
      && current.session.user.email?.trim().toLowerCase() === email.trim().toLowerCase()) {
      await finishCredentialAutofill();
      setPassword('');
    }
    setLoading(false);
    if (err) setError(err);
  }

  async function handleResendConfirmation() {
    if (!email.trim() || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    const err = await resendConfirmation(email.trim());
    setResending(false);
    if (err) {
      setError(err);
    } else {
      setNotice('Confirmation email sent. Open the link on this iPhone, then come back to sign in.');
    }
  }

  if (!showForm && params.form !== '1') {
    return <TrailAuthCover signIn={() => setShowForm(true)} signUp={() => router.push('/auth/sign-up')} />;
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
          <Text style={s.heading}>Sign in</Text>

          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          {notice ? <Text style={s.notice}>{notice}</Text> : null}
          {!error && localAccessReason ? <Text style={s.notice}>{localAccessReason}</Text> : null}

          <View style={s.field}>
            <Text style={s.label}>EMAIL</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.textSubtle}
              keyboardType="email-address"
              {...authInputProps('username', Platform.OS)}
            />
          </View>

          <View style={s.field}>
            <Text style={s.label}>PASSWORD</Text>
            <TextInput
              style={s.input}
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry
              {...authInputProps('current-password', Platform.OS)}
            />
          </View>

          <Pressable
            style={[s.btn, (loading || !email || !password) && s.btnDisabled]}
            onPress={handleSignIn}
            disabled={loading || !email.trim() || !password.trim()}
          >
            {loading
              ? <ActivityIndicator color={colors.text} />
              : <Text style={s.btnTxt}>Sign In</Text>
            }
          </Pressable>

          <Pressable onPress={() => router.push({ pathname: '/auth/forgot-password', params: { email: resetEmailFromParam(email) } } as never)} style={s.forgotWrap}>
            <Text style={s.forgotTxt}>Forgot password?</Text>
          </Pressable>

          {canResendConfirmation ? (
            <Pressable
              style={[s.resendBtn, resending && s.btnDisabled]}
              onPress={handleResendConfirmation}
              disabled={resending}
            >
              {resending
                ? <ActivityIndicator color={colors.primary} />
                : <Text style={s.resendTxt}>Resend confirmation email</Text>
              }
            </Pressable>
          ) : null}

          <SocialAuthButtons mode="sign-in" onError={message => setError(signInErrorMessage(message))} />
        </View>

        <Pressable style={s.toggle} onPress={() => router.replace('/auth/sign-up' as never)}>
          <Text style={s.toggleTxt}>
            Don't have an account? <Text style={s.toggleLink}>Sign up</Text>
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
    flexGrow:        1,
    justifyContent:  'center',
    padding:         spacing.xl,
    gap:             spacing.xl,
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
  notice: {
    color:           colors.positive,
    fontSize:        FontSize.sm,
    backgroundColor: colors.positive + '18',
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
  forgotWrap: {
    alignItems: 'center',
    marginTop:  spacing.xs,
  },
  forgotTxt: {
    color:    colors.primary,
    fontSize: FontSize.sm,
  },
  resendBtn: {
    borderWidth:     1,
    borderColor:     colors.primary,
    borderRadius:    Radius.sm,
    paddingVertical: spacing.sm,
    alignItems:      'center',
  },
  resendTxt: {
    color:      colors.primary,
    fontSize:   FontSize.sm,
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
});
