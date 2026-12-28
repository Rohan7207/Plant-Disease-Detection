import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Plant, Screen } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';

interface PlantDetailScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  plant: Plant;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  onNavigate: (screen: Screen) => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function PlantDetailScreen({
  styles,
  t,
  plant,
  renderHeader,
  onNavigate,
  onEdit,
  onDelete,
}: PlantDetailScreenProps) {
  return (
    <>
      {renderHeader(t('plantDetails'), 'YOUR GARDEN')}
      <View style={[styles.detailHero, { backgroundColor: plant.color }]}>
        <Text style={styles.detailHeroEmoji}>{plant.emoji}</Text>
        <Text style={styles.detailHeroName}>{plant.name}</Text>
        <Text style={styles.detailHeroCaption}>{plant.cropType} · {plant.variety}</Text>
        <View style={styles.detailStatusPill}>
          <View style={[styles.statusDot, plant.status === 'Needs attention' && styles.statusDotWarning]} />
          <Text style={styles.detailStatusText}>{plant.status}</Text>
        </View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Plant overview · demo</Text>
        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('location')}</Text>
          <Text style={styles.batchInfoValue}>{plant.location}</Text>
        </View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}>
          <Text style={styles.batchInfoLabel}>{t('planted')}</Text>
          <Text style={styles.batchInfoValue}>{plant.planted}</Text>
        </View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Care rhythm</Text>
        <View style={styles.careRow}>
          <Text style={styles.careIcon}>💧</Text>
          <View>
            <Text style={styles.careTitle}>{t('watering')}</Text>
            <Text style={styles.detailText}>{plant.water}</Text>
          </View>
        </View>
        <View style={styles.careRow}>
          <Text style={styles.careIcon}>☀️</Text>
          <View>
            <Text style={styles.careTitle}>{t('light')}</Text>
            <Text style={styles.detailText}>Bright, indirect sunlight</Text>
          </View>
        </View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>A small reminder</Text>
        <Text style={styles.detailText}>
          Check the underside of leaves when you water. A quick look can help you notice changes early.
        </Text>
      </View>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={onEdit}>
        <Text style={styles.secondaryButtonLabel}>{t('editPlant')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => onNavigate('scanner')}>
        <Text style={styles.secondaryButtonText}>⌕</Text>
        <Text style={styles.secondaryButtonLabel}>{t('checkLeaf')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.destructiveButton} onPress={onDelete}>
        <Text style={styles.destructiveButtonText}>{t('removePlant')}</Text>
      </Pressable>
    </>
  );
}
