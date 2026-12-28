import { Pressable, StyleSheet, Text, View } from 'react-native';
import { palette } from '../../theme/tokens';

interface SectionHeadingProps {
  title: string;
  action?: string;
  onAction?: () => void;
}

export default function SectionHeading({ title, action, onAction }: SectionHeadingProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={styles.action}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: palette.text, fontSize: 16, fontWeight: '800' },
  action: { color: palette.green, fontSize: 11, fontWeight: '800' },
});
