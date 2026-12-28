import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { palette, radii, spacing } from '../../theme/tokens';

interface AppHeaderProps {
  title: string;
  eyebrow?: string;
  backLabel?: string;
  profileLabel: string;
  userInitial: string;
  onBack?: () => void;
  onProfile: () => void;
  notificationTitle: string;
  notificationMessage: string;
}

export default function AppHeader({
  title,
  eyebrow,
  backLabel,
  profileLabel,
  userInitial,
  onBack,
  onProfile,
  notificationTitle,
  notificationMessage,
}: AppHeaderProps) {
  return (
    <View style={styles.pageHeader}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel ?? 'Back'}
          style={styles.backButton}
          onPress={onBack}
        >
          <Text style={styles.backText}>‹</Text>
        </Pressable>
      ) : null}
      <View style={styles.copy}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Demo notifications"
          style={styles.notificationButton}
          onPress={() => Alert.alert(notificationTitle, notificationMessage)}
        >
          <Text style={styles.notificationIcon}>🔔</Text>
          <View style={styles.notificationDot} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={profileLabel}
          style={styles.avatar}
          onPress={onProfile}
        >
          <Text style={styles.avatarText}>{userInitial}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  backText: { color: palette.green, fontSize: 24, lineHeight: 27 },
  copy: { flex: 1, paddingRight: spacing.md },
  eyebrow: {
    color: '#829087',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 5,
  },
  title: { color: palette.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  notificationButton: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationIcon: { color: palette.green, fontSize: 20 },
  notificationDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: '#D27A55',
    borderWidth: 1,
    borderColor: palette.white,
    position: 'absolute',
    top: 8,
    right: 8,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E6EFE2',
    borderWidth: 2,
    borderColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: palette.green, fontSize: 15, fontWeight: '800' },
});
