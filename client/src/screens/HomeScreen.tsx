import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import AppButton from '../components/common/AppButton';
import EmptyState from '../components/common/EmptyState';
import RecentPredictions from '../components/dashboard/RecentPredictions';
import SummaryCard from '../components/dashboard/SummaryCard';
import type { ApiDashboard } from '../api/resources';
import type { DashboardPeriod } from '../hooks/useAnalyticsDashboard';
import type { CropCatalogStatus } from '../hooks/useCropCatalog';
import type { CropCatalogItem, Observation, Plant, Screen, Batch } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';
import RecentActivity from '../components/dashboard/RecentActivity';

interface HomeScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  userName: string;
  plants: Plant[];
  observations: Observation[];
  dashboard: ApiDashboard | null;
  dashboardLoading: boolean;
  dashboardError: string;
  dashboardPeriod: DashboardPeriod;
  setDashboardPeriod: (period: DashboardPeriod) => void;
  onRetryDashboard: () => void;
  cropCatalog: CropCatalogItem[];
  cropCatalogStatus: CropCatalogStatus;
  cropCatalogError: string;
  onRetryCropCatalog: () => void;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  renderSectionHeading: (title: string, action?: string, onAction?: () => void) => ReactNode;
  renderObservation: (item: Observation, index: number) => ReactNode;
  onNavigate: (screen: Screen) => void;
  onOpenPlant: (plant: Plant) => void;
  batches: Batch[];
  onOpenBatch: (batch: Batch) => void;
  onOpenObservation: (observation: Observation) => void;
}

export default function HomeScreen({
  styles,
  t,
  userName,
  plants,
  observations,
  dashboard,
  dashboardLoading,
  dashboardError,
  dashboardPeriod,
  setDashboardPeriod,
  onRetryDashboard,
  cropCatalog,
  cropCatalogStatus,
  cropCatalogError,
  onRetryCropCatalog,
  renderHeader,
  renderSectionHeading,
  renderObservation,
  onNavigate,
  onOpenPlant,
  batches,
  onOpenBatch,
  onOpenObservation,
}: HomeScreenProps) {
  return (
    <>
      {renderHeader(`${t('welcomePrefix')}, ${userName}`, `🌿  ${t('appEyebrow')}`)}
      <Text style={styles.welcomeNote}>{t('welcomeSub')}</Text>
      <View style={styles.heroCard}>
        <View style={styles.heroTextBlock}>
          <Text style={styles.heroKicker}>{t('heroKicker').toLocaleUpperCase()}</Text>
          <Text style={styles.heroTitle}>{t('heroTitle')}</Text>
          <Text style={styles.heroSubtitle}>{t('heroSubtitle')}</Text>
          <AppButton accessibilityRole="button" style={styles.heroButton} onPress={() => onNavigate('scanner')}>
            <Text style={styles.heroButtonText}>{t('scanLeaf')}</Text>
            <Text style={styles.heroButtonArrow}>→</Text>
          </AppButton>
        </View>
        <View style={styles.heroIllustration}>
          <View style={styles.heroSun} />
          <Text style={styles.heroPlantEmoji}>🪴</Text>
          <Text style={styles.heroLeafOne}>🌿</Text>
          <Text style={styles.heroLeafTwo}>🍃</Text>
        </View>
        <View style={styles.heroOrb} />
      </View>

      <View style={styles.gardenCard}>
        <View style={styles.gardenHeader}>
          <View>
            <Text style={styles.gardenTitle}>{t('garden')}</Text>
            <Text style={styles.gardenCaption}>{t('liveAccountData')}</Text>
          </View>
          <View style={styles.gardenIcon}><Text style={styles.gardenIconText}>🌱</Text></View>
        </View>
        <View style={styles.statsRow}>
          <SummaryCard value={dashboard?.summary.active_plants ?? plants.length} label={t('myPlants')} />
          <View style={styles.statDivider} />
          <SummaryCard value={dashboard?.summary.total_scans ?? 0} label={t('totalPredictions')} />
          <View style={styles.statDivider} />
          <SummaryCard value={dashboard?.summary.active_batches ?? 0} label={t('batches')} />
          <View style={styles.statDivider} />
          <SummaryCard value={dashboard?.summary.healthy_scans ?? 0} label={t('healthyPredictions')} />
        </View>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('dashboardPeriod'))}
        <View style={styles.filterRow}>
          {(['7d', '30d', 'all'] as const).map((period) => <Pressable key={period} accessibilityRole="button" accessibilityState={{ selected: dashboardPeriod === period }} style={[styles.filterChip, dashboardPeriod === period && styles.filterChipActive]} onPress={() => setDashboardPeriod(period)}><Text style={[styles.filterChipText, dashboardPeriod === period && styles.filterChipTextActive]}>{t(period === '7d' ? 'last7Days' : period === '30d' ? 'last30Days' : 'allTime')}</Text></Pressable>)}
        </View>
        {dashboardError ? <Pressable accessibilityRole="button" onPress={onRetryDashboard}><Text accessibilityRole="alert" style={styles.persistenceWarning}>{dashboardError} · {t('retry')}</Text></Pressable> : null}
        {dashboardLoading ? <Text style={styles.mutedText}>{t('loadingDashboard')}</Text> : null}
        {dashboard ? <View style={styles.detailCard}>
          <Text style={styles.detailTitle}>{t('scanTrends')}</Text>
          {dashboard.scan_trends.slice(-7).map((point) => <View key={point.date} style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{point.date}</Text><Text style={styles.batchInfoValue}>{point.total_scans}</Text></View>)}
          {dashboard.scan_trends.length === 0 ? <Text style={styles.detailText}>{t('noPredictions')}</Text> : null}
          <Text style={styles.detailTitle}>{t('healthDistribution')}</Text>
          <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('healthyPredictions')}</Text><Text style={styles.batchInfoValue}>{dashboard.health_distribution.healthy}</Text></View>
          <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('diseasedPredictions')}</Text><Text style={styles.batchInfoValue}>{dashboard.health_distribution.diseased}</Text></View>
          <Text style={styles.detailTitle}>{t('cropDistribution')}</Text>
          {dashboard.crop_statistics.slice(0, 5).map((crop) => <View key={crop.crop_code} style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{crop.crop_name}</Text><Text style={styles.batchInfoValue}>{crop.total_scans}</Text></View>)}
          {dashboard.crop_statistics.length === 0 ? <Text style={styles.detailText}>{t('noPredictions')}</Text> : null}
          <Text style={styles.detailTitle}>{t('diseaseDistribution')}</Text>
          {dashboard.disease_statistics.slice(0, 5).map((disease) => <View key={`${disease.crop_name}-${disease.disease_code}`} style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{disease.disease_name}</Text><Text style={styles.batchInfoValue}>{disease.total_scans}</Text></View>)}
          {dashboard.disease_statistics.length === 0 ? <Text style={styles.detailText}>{t('noPredictions')}</Text> : null}
        </View> : null}
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('quickActions'))}
        <View style={styles.quickActions}>
          {[
            { label: t('scanLeaf'), icon: '⌕', screen: 'scanner' as Screen },
            { label: t('myPlants'), icon: '♧', screen: 'plants' as Screen },
            { label: t('batches'), icon: '🌾', screen: 'batches' as Screen },
            { label: t('historyTitle'), icon: '◷', screen: 'history' as Screen },
          ].map((action) => (
            <Pressable
              key={action.screen}
              accessibilityRole="button"
              style={styles.quickAction}
              onPress={() => onNavigate(action.screen)}
            >
              <Text style={styles.quickActionIcon}>{action.icon}</Text>
              <Text style={styles.quickActionLabel}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('myPlants'), t('seeAll'), () => onNavigate('plants'))}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>
          {plants.slice(0, 3).map((plant) => (
            <Pressable
              key={plant.id}
              accessibilityRole="button"
              style={styles.homePlantCard}
              onPress={() => onOpenPlant(plant)}
            >
              <View style={[styles.homePlantArt, { backgroundColor: plant.color }]}>
                <Text style={styles.homePlantEmoji}>{plant.emoji}</Text>
                <View style={styles.artDot} />
              </View>
              <Text style={styles.homePlantName} numberOfLines={1}>{plant.name}</Text>
              <Text style={styles.mutedText} numberOfLines={1}>{plant.cropType} · {plant.planted}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('recent'), t('seeAll'), () => onNavigate('history'))}
        <View style={styles.surfaceCard}>
          <RecentPredictions observations={observations} renderObservation={renderObservation} />
        </View>
      </View>

      <View style={styles.sectionSpace}>
  {renderSectionHeading(t('recentActivity'))}
  <RecentActivity
    plants={plants}
    batches={batches}
    observations={observations}
    styles={styles}
    t={t}
    onOpenPlant={onOpenPlant}
    onOpenBatch={onOpenBatch}
    onOpenObservation={onOpenObservation}
  />
</View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('exploreCrops'))}
        <Text style={styles.catalogDisclaimer}>
          {t(cropCatalogStatus === 'live'
            ? 'liveCatalog'
            : cropCatalogStatus === 'loading'
              ? 'loadingCatalog'
              : cropCatalogStatus === 'error'
                ? 'catalogUnavailable'
                : 'sampleCatalog')}
        </Text>
        {cropCatalogStatus === 'loading' ? (
          <ActivityIndicator accessibilityLabel={t('loadingCatalog')} color="#1D503D" />
        ) : null}
        {cropCatalogError ? (
          <>
            <Text accessibilityRole="alert" style={styles.persistenceWarning}>{cropCatalogError}</Text>
            <Pressable accessibilityRole="button" onPress={onRetryCropCatalog}>
              <Text style={[styles.catalogDisclaimer, { color: '#1D503D', fontWeight: '700' }]}>
                {t('retry')}
              </Text>
            </Pressable>
          </>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>
          {cropCatalog.map((crop) => (
            <View key={crop.id} style={styles.cropCard}>
              <View style={[styles.cropArt, { backgroundColor: crop.color }]}>
                <Text style={styles.cropEmoji}>{crop.emoji}</Text>
              </View>
              <Text style={styles.cropName}>{crop.name}</Text>
              <Text style={styles.cropSample}>{t('live')}</Text>
            </View>
          ))}
        </ScrollView>
        {cropCatalogStatus === 'live' && cropCatalog.length === 0 ? (
          <EmptyState message={t('emptyCatalog')} />
        ) : null}
      </View>

      

      <Pressable style={styles.batchShortcut} onPress={() => onNavigate('batches')} accessibilityRole="button">
        <View style={styles.batchShortcutIcon}><Text style={styles.gardenIconText}>🌾</Text></View>
        <View style={styles.batchShortcutCopy}>
          <Text style={styles.plantName}>{t('batches')}</Text>
          <Text style={styles.mutedText}>{t('keepGrowingSeasons')}</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
    </>
  );
}
