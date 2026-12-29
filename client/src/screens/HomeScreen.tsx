import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import AppButton from '../components/common/AppButton';
import EmptyState from '../components/common/EmptyState';
import RecentPredictions from '../components/dashboard/RecentPredictions';
import SummaryCard from '../components/dashboard/SummaryCard';
import type { CropCatalogStatus } from '../hooks/useCropCatalog';
import type { CropCatalogItem, Observation, Plant, Screen } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';

interface HomeScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  userName: string;
  plants: Plant[];
  observations: Observation[];
  cropCatalog: CropCatalogItem[];
  cropCatalogStatus: CropCatalogStatus;
  cropCatalogError: string;
  onRetryCropCatalog: () => void;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  renderSectionHeading: (title: string, action?: string, onAction?: () => void) => ReactNode;
  renderObservation: (item: Observation, index: number) => ReactNode;
  onNavigate: (screen: Screen) => void;
  onOpenPlant: (plant: Plant) => void;
}

export default function HomeScreen({
  styles,
  t,
  userName,
  plants,
  observations,
  cropCatalog,
  cropCatalogStatus,
  cropCatalogError,
  onRetryCropCatalog,
  renderHeader,
  renderSectionHeading,
  renderObservation,
  onNavigate,
  onOpenPlant,
}: HomeScreenProps) {
  return (
    <>
      {renderHeader(`${t('welcomePrefix')}, ${userName}`, '🌿  PLANT DISEASE DETECTION · DEMO')}
      <Text style={styles.welcomeNote}>{t('welcomeSub')}</Text>
      <View style={styles.heroCard}>
        <View style={styles.heroTextBlock}>
          <Text style={styles.heroKicker}>A HEALTHIER GARDEN STARTS HERE</Text>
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
            <Text style={styles.gardenCaption}>DEMO INFORMATION · Sample garden overview</Text>
          </View>
          <View style={styles.gardenIcon}><Text style={styles.gardenIconText}>🌱</Text></View>
        </View>
        <View style={styles.statsRow}>
          <SummaryCard value={plants.length} label={t('myPlants')} />
          <View style={styles.statDivider} />
          <SummaryCard value={observations.length} label={t('demoScans')} />
          <View style={styles.statDivider} />
          <SummaryCard
            value={plants.filter((plant) => plant.status === 'Looking healthy' || plant.status === 'Growing well').length}
            label={t('healthyPlants')}
          />
          <View style={styles.statDivider} />
          <SummaryCard value={observations.length} label={t('observations')} />
        </View>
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
              <Text style={styles.cropSample}>{cropCatalogStatus === 'live' ? 'LIVE' : 'SAMPLE'}</Text>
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
          <Text style={styles.mutedText}>Keep every growing season in view</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
    </>
  );
}
