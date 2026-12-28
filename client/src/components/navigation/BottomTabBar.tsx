import { Pressable, StyleSheet, Text, View } from 'react-native';
import { palette } from '../../theme/tokens';
import type { Screen, Tab } from '../../types/demo';

const tabItems: { id: Tab; icon: string; key: string }[] = [
  { id: 'home', icon: '⌂', key: 'home' },
  { id: 'plants', icon: '♧', key: 'plants' },
  { id: 'scanner', icon: '⌕', key: 'scan' },
  { id: 'history', icon: '◷', key: 'history' },
  { id: 'profile', icon: '●', key: 'profile' },
];

interface BottomTabBarProps {
  activeTab: Tab;
  t: (key: string) => string;
  onNavigate: (screen: Screen) => void;
}

export default function BottomTabBar({ activeTab, t, onNavigate }: BottomTabBarProps) {
  return (
    <View style={styles.bottomBar}>
      {tabItems.map((item) => {
        const isActive = activeTab === item.id;
        const isScanner = item.id === 'scanner';
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(item.key)}
            accessibilityState={{ selected: isActive }}
            key={item.id}
            style={styles.tabButton}
            onPress={() => onNavigate(item.id)}
          >
            <View style={[
              styles.tabIconWrap,
              isActive && !isScanner && styles.tabIconWrapActive,
              isScanner && styles.scanTabIcon,
              isActive && isScanner && styles.scanTabIconActive,
            ]}>
              <Text style={[
                styles.tabIconText,
                isActive && !isScanner && styles.tabIconTextActive,
                isScanner && styles.scanTabIconText,
              ]}>
                {item.icon}
              </Text>
            </View>
            <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{t(item.key)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bottomBar: {
    minHeight: 65,
    backgroundColor: palette.white,
    borderTopWidth: 1,
    borderTopColor: '#E9EEE9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    paddingTop: 5,
    paddingBottom: 3,
  },
  tabButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  tabIconWrap: { width: 35, height: 29, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tabIconWrapActive: { backgroundColor: '#EDF4E9' },
  tabIconText: { color: '#829087', fontSize: 21, lineHeight: 24, fontWeight: '600' },
  tabIconTextActive: { color: palette.green },
  scanTabIcon: { width: 43, height: 38, borderRadius: 14, backgroundColor: palette.deepGreen },
  scanTabIconActive: { backgroundColor: '#286247' },
  scanTabIconText: { color: palette.white, fontSize: 23, lineHeight: 26 },
  tabLabel: { color: '#89958D', fontSize: 8, fontWeight: '600', marginTop: 1 },
  tabLabelActive: { color: palette.green, fontWeight: '800' },
});
