import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { Observation } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';
import { palette } from '../theme/tokens';
import EmptyState from '../components/common/EmptyState';

interface HistoryScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  search: string;
  setSearch: (value: string) => void;
  filter: 'All' | Observation['status'];
  setFilter: (value: 'All' | Observation['status']) => void;
  visibleObservations: Observation[];
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  renderObservation: (item: Observation, index: number) => ReactNode;
}

export default function HistoryScreen({
  styles,
  t,
  search,
  setSearch,
  filter,
  setFilter,
  visibleObservations,
  renderHeader,
  renderObservation,
}: HistoryScreenProps) {
  return (
    <>
      {renderHeader(t('historyTitle'), 'YOUR CHECK-INS')}
      <Text style={styles.welcomeNote}>A helpful little timeline of observations.</Text>
      <View style={styles.historyBanner}>
        <Text style={styles.historyBannerIcon}>📒</Text>
        <View>
          <Text style={styles.historyBannerTitle}>Every check-in counts</Text>
          <Text style={styles.historyBannerText}>New demo scans appear here instantly.</Text>
        </View>
      </View>
      <TextInput
        accessibilityLabel={t('searchHistory')}
        style={styles.searchInput}
        value={search}
        onChangeText={setSearch}
        placeholder={t('searchHistory')}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['All', 'Needs attention', 'Looking healthy'] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === value }}
            style={[styles.filterChip, filter === value && styles.filterChipActive]}
            onPress={() => setFilter(value)}
          >
            <Text style={[styles.filterChipText, filter === value && styles.filterChipTextActive]}>
              {value === 'All' ? t('allCategories') : value === 'Needs attention' ? t('attention') : t('healthy')}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.timelineHeading}>RECENT</Text>
      <View style={styles.surfaceCard}>
        {visibleObservations.map(renderObservation)}
      </View>
      {visibleObservations.length === 0 ? <EmptyState message={t('emptyHistory')} /> : null}
      <Text style={styles.historyFootnote}>
        Your demo history is saved locally on this device and is visible only to this account.
      </Text>
    </>
  );
}
