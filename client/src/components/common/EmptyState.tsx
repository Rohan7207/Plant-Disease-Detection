import { StyleSheet, Text, View } from 'react-native';
import { palette, radii, spacing } from '../../theme/tokens';

export default function EmptyState({ message }: { message: string }) {
  return (
    <View style={styles.container}>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: radii.card,
    borderWidth: 1,
    marginVertical: spacing.md,
    padding: spacing.lg,
  },
  message: {
    color: palette.muted,
    fontSize: 12,
    textAlign: 'center',
  },
});
