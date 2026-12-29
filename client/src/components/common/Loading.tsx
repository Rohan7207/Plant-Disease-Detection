import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { palette } from '../../theme/tokens';

interface LoadingProps {
  title: string;
  description: string;
}

export default function Loading({ title, description }: LoadingProps) {
  return (
    <View style={styles.container}>
      <View style={styles.illustration}>
        <Text style={styles.emoji}>🌿</Text>
        <View style={styles.sparkle}><Text style={styles.sparkleText}>✦</Text></View>
      </View>
      <ActivityIndicator size="small" color={palette.green} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 480,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 34,
  },
  illustration: {
    width: 118,
    height: 118,
    borderRadius: 38,
    backgroundColor: '#E7F0E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 21,
    position: 'relative',
  },
  emoji: { fontSize: 56 },
  sparkle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFF4D9',
    position: 'absolute',
    top: 5,
    right: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sparkleText: { color: '#AF7D36', fontSize: 17 },
  title: {
    color: palette.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 15,
  },
  description: {
    color: palette.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 7,
  },
});
