import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { saveDisplayName } from '@/lib/profileName';

export default function Index() {
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace('/today');
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) router.replace('/today');
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  async function signIn() {
    if (!email.trim() || !password) {
      setNotice('Enter your email and password.');
      return;
    }

    setLoading(true);
    setNotice('');

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (error) setNotice(error.message);
  }

  async function signUp() {
    if (!email.trim() || password.length < 6) {
      setNotice('Enter an email and a password of at least 6 characters.');
      return;
    }
    if (!firstName.trim()) {
      setNotice('Add a first name. Other people see this, not your email.');
      return;
    }

    setLoading(true);
    setNotice('');

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: firstName.trim() } },
    });

    if (error) {
      setLoading(false);
      setNotice(error.message);
      return;
    }
    if (data.session) {
      try { await saveDisplayName(firstName); } catch { /* metadata already has the name */ }
    }
    setLoading(false);
    if (!data.session) {
      setNotice('Check your email to confirm your address, then come back and sign in.');
    }
  }

  async function forgotPassword() {
    if (!email.trim()) {
      setNotice('Enter your email, then tap Forgot password.');
      return;
    }
    setLoading(true);
    setNotice('');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: 'goaldin://today',
    });
    setLoading(false);
    setNotice(error ? error.message : 'If an account exists for that email, a reset link is on its way.');
  }

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator color="#F0D06A" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Text style={s.brand}>GOAL'D IN</Text>

      <Text style={s.hero}>
        What would make{'\n'}today a win?
      </Text>

      <Text style={s.copy}>
        Your goals, actions and wins stay synced to your account.
      </Text>

      <TextInput
        value={firstName}
        onChangeText={setFirstName}
        placeholder="First name (for a new account)"
        placeholderTextColor="#666"
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={40}
        accessibilityLabel="First name"
        style={s.input}
      />

      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        placeholderTextColor="#666"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Email"
        style={s.input}
      />

      <View style={s.passwordBox}>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          placeholderTextColor="#666"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          style={s.passwordInput}
        />

        <Pressable
          onPress={() => setShowPassword(!showPassword)}
          style={s.eyeButton}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
        >
          <Ionicons
            name={showPassword ? 'eye-off-outline' : 'eye-outline'}
            size={24}
            color="#F0D06A"
          />
        </Pressable>
      </View>

      {!!notice && <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>}

      <Pressable style={s.forgot} onPress={() => void forgotPassword()} accessibilityRole="button">
        <Text style={s.forgotText}>Forgot password?</Text>
      </Pressable>

      <Pressable testID="sign-in" style={s.button} onPress={signIn} accessibilityRole="button">
        <Text style={s.buttonText}>SIGN IN →</Text>
      </Pressable>

      <Pressable testID="create-account" style={s.secondary} onPress={signUp} accessibilityRole="button">
        <Text style={s.secondaryText}>CREATE ACCOUNT</Text>
      </Pressable>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#0B0B0D',
  },

  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    paddingBottom: 48,
  },

  notice: {
    color: '#F1C7B4',
    fontSize: 15,
    lineHeight: 21,
    marginBottom: 12,
  },

  forgot: {
    alignSelf: 'flex-start',
    marginBottom: 14,
    marginTop: -6,
  },

  forgotText: {
    color: '#F0D06A',
    fontWeight: '700',
    fontSize: 14,
  },

  center: {
    flex: 1,
    backgroundColor: '#0B0B0D',
    alignItems: 'center',
    justifyContent: 'center',
  },

  brand: {
    color: '#F0D06A',
    letterSpacing: 3,
    fontWeight: '900',
    fontSize: 15,
  },

  hero: {
    color: '#E5E5E5',
    fontWeight: '600',
    fontSize: 42,
    lineHeight: 44,
    marginTop: 14,
  },

  copy: {
    color: '#A9A9A9',
    fontSize: 16,
    lineHeight: 23,
    marginVertical: 24,
  },

  input: {
    backgroundColor: '#121214',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    color: '#E5E5E5',
    padding: 16,
    borderRadius: 14,
    fontSize: 16,
    marginBottom: 10,
  },

  passwordBox: {
    backgroundColor: '#121214',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    marginBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },

  passwordInput: {
    flex: 1,
    color: '#E5E5E5',
    padding: 16,
    fontSize: 16,
  },

  eyeButton: {
    paddingHorizontal: 18,
    paddingVertical: 16,
  },

  eye: {
    color: '#F0D06A',
    fontSize: 24,
    fontWeight: '700',
  },

  button: {
    backgroundColor: '#F0D06A',
    padding: 17,
    borderRadius: 14,
    alignItems: 'center',
    shadowColor: '#D6AA3F',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },

  buttonText: {
    color: '#090909',
    fontWeight: '900',
    fontSize: 16,
  },

  secondary: {
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginTop: 10,
  },

  secondaryText: {
    color: '#E5E5E5',
    fontWeight: '900',
  },
});