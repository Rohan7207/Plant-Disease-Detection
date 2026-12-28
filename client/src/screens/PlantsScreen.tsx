import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { Batch, Plant, PlantCategory } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';
import { palette } from '../theme/tokens';
import EmptyState from '../components/common/EmptyState';

interface PlantsScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  plants: Plant[];
  batches: Batch[];
  visiblePlants: Plant[];
  search: string;
  setSearch: (value: string) => void;
  category: PlantCategory | 'All';
  setCategory: (value: PlantCategory | 'All') => void;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  renderPlantCard: (plant: Plant, compact?: boolean) => ReactNode;
  renderBatchCard: (batch: Batch) => ReactNode;
  renderSectionHeading: (title: string, action?: string, onAction?: () => void) => ReactNode;
  onAddPlant: () => void;
  onShowBatches: () => void;
}

export default function PlantsScreen({
  styles,
  t,
  plants,
  batches,
  visiblePlants,
  search,
  setSearch,
  category,
  setCategory,
  renderHeader,
  renderPlantCard,
  renderBatchCard,
  renderSectionHeading,
  onAddPlant,
  onShowBatches,
}: PlantsScreenProps) {
  return (
    <>
      {renderHeader(t('allPlants'), 'A LITTLE GREEN, EVERYWHERE')}
      <Text style={styles.welcomeNote}>Your plants, their care notes and all the small wins.</Text>
      <View style={styles.listSummary}>
        <View style={styles.listSummaryIcon}><Text style={styles.gardenIconText}>🌱</Text></View>
        <View>
          <Text style={styles.listSummaryTitle}>{plants.length} plants in your demo garden</Text>
          <Text style={styles.mutedText}>Locally stored sample collection</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={onAddPlant}>
        <Text style={styles.primaryButtonText}>＋  {t('addPlant')}</Text>
      </Pressable>
      <TextInput
        accessibilityLabel={t('searchPlants')}
        style={styles.searchInput}
        value={search}
        onChangeText={setSearch}
        placeholder={t('searchPlants')}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['All', 'Vegetable', 'Herb', 'Fruit', 'Houseplant'] as const).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: category === item }}
            style={[styles.filterChip, category === item && styles.filterChipActive]}
            onPress={() => setCategory(item)}
          >
            <Text style={[styles.filterChipText, category === item && styles.filterChipTextActive]}>
              {item === 'All' ? t('allCategories') : t(item.toLowerCase())}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.plantList}>
        {visiblePlants.map((plant) => renderPlantCard(plant, true))}
        {visiblePlants.length === 0 ? <EmptyState message={t('emptyPlants')} /> : null}
      </View>
      {renderSectionHeading(t('batches'), t('seeAll'), onShowBatches)}
      {batches.slice(0, 2).map(renderBatchCard)}
    </>
  );
}
