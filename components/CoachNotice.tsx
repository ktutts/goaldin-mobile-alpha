import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = { title: string; body: string; onDismiss?: () => void };

/** A Coach message that stays readable. Not a system error alert. */
export default function CoachNotice({ title, body, onDismiss }: Props) {
  return (
    <View accessibilityRole="summary" style={s.card}>
      <Text style={s.title}>{title}</Text>
      <Text style={s.body}>{body}</Text>
      {onDismiss ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss Coach message" onPress={onDismiss} style={s.dismiss}>
          <Text style={s.dismissText}>OK</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: '#E8B93A',
    backgroundColor: '#1C1810',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  title: { color: '#E8B93A', fontWeight: '900', fontSize: 15, letterSpacing: 0.3 },
  body: { color: '#F4F1E8', fontSize: 16, lineHeight: 23, marginTop: 8 },
  dismiss: { alignSelf: 'flex-start', marginTop: 12, paddingVertical: 6 },
  dismissText: { color: '#E8B93A', fontWeight: '800' },
});
