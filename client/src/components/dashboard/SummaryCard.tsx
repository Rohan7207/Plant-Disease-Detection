import { StyleSheet, Text, View } from 'react-native';
import { palette } from '../../theme/tokens';

interface SummaryCardProps {
  value: number;
  label: string;
}

export default function SummaryCard({ value, label }: SummaryCardProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center' },
  value: { color: palette.green, fontSize: 20, fontWeight: '800' },
  label: { color: palette.muted, fontSize: 8, marginTop: 3, textAlign: 'center' },
});
