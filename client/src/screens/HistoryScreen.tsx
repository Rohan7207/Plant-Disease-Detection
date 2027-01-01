import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { Observation } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';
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
  loading: boolean;
  error: string;
  total: number;
  hasNext: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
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
  loading,
  error,
  total,
  hasNext,
  onLoadMore,
  onRetry,
  renderHeader,
  renderObservation,
}: HistoryScreenProps) {
  return (
    <>
      {renderHeader(t('historyTitle'), t('recentPredictions').toLocaleUpperCase())}
      <Text style={styles.welcomeNote}>{t('historySubtitle')}</Text>
      <View style={styles.historyBanner}>
        <Text style={styles.historyBannerIcon}>📒</Text>
        <View>
          <Text style={styles.historyBannerTitle}>{t('historyTitle')}</Text>
          <Text style={styles.historyBannerText}>{total} {t('predictionRecords')}</Text>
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
      <Text style={styles.timelineHeading}>{t('recentPredictions').toLocaleUpperCase()}</Text>
      {error ? <View><Text accessibilityRole="alert" style={styles.persistenceWarning}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry}><Text style={styles.secondaryButtonLabel}>{t('retry')}</Text></Pressable></View> : null}
      {loading && visibleObservations.length === 0 ? <ActivityIndicator accessibilityLabel={t('loading')} color="#1D503D" /> : null}
      <View style={styles.surfaceCard}>
        {visibleObservations.map(renderObservation)}
      </View>
      {visibleObservations.length === 0 && !loading ? <EmptyState message={t('noPredictions')} /> : null}
      {hasNext ? <Pressable accessibilityRole="button" disabled={loading} style={styles.secondaryButton} onPress={onLoadMore}><Text style={styles.secondaryButtonLabel}>{loading ? t('loading') : t('loadMore')}</Text></Pressable> : null}
      <Text style={styles.historyFootnote}>
        {t('historyPrivacy')}
      </Text>
    </>
  );
}
