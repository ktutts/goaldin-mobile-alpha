import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { saveDisplayName } from '@/lib/profileName';

type Props = { visible: boolean; onSaved: (name: string) => void };

/** Asked once when a signed-in person has no real display name. */
export default function DisplayNamePrompt({ visible, onSaved }: Props) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function save() {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const saved = await saveDisplayName(name);
      onSaved(saved);
    } catch (error: any) {
      setNotice(error?.message || 'Could not save your name. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => {}}>
      <View style={s.backdrop}>
        <View style={s.card}>
          <Text style={s.kicker}>YOUR NAME</Text>
          <Text style={s.title}>What should people call you?</Text>
          <Text style={s.body}>This is the name others see in your Circle, requests, and updates. Your email stays private.</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="First name"
            placeholderTextColor="#777"
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={40}
            accessibilityLabel="First name"
            testID="display-name-input"
            style={s.input}
          />
          {!!notice && <Text style={s.notice}>{notice}</Text>}
          <Pressable accessibilityRole="button" testID="save-display-name" onPress={() => void save()} disabled={busy} style={s.button}>
            {busy ? <ActivityIndicator color="#111" /> : <Text style={s.buttonText}>SAVE MY NAME</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000CC', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#12110E', borderRadius: 18, borderWidth: 1, borderColor: '#6C562D', padding: 20 },
  kicker: { color: '#E8B93A', fontWeight: '900', letterSpacing: 1.4, fontSize: 12 },
  title: { color: '#F4F1E8', fontSize: 24, fontWeight: '800', marginTop: 8 },
  body: { color: '#C8C2B6', fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 14 },
  input: { color: '#F4F1E8', borderWidth: 1, borderColor: '#6C562D', borderRadius: 12, padding: 14, fontSize: 16 },
  notice: { color: '#F1B8A9', marginTop: 10, lineHeight: 20 },
  button: { backgroundColor: '#E8B93A', borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 16 },
  buttonText: { color: '#111', fontWeight: '900' },
});
