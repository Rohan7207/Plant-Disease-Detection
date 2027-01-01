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
      {renderHeader(t('plantDetails'), t('yourGarden').toLocaleUpperCase())}
      <View style={[styles.detailHero, { backgroundColor: plant.color }]}>
        <Text style={styles.detailHeroEmoji}>{plant.emoji}</Text>
        <Text style={styles.detailHeroName}>{plant.name}</Text>
        <Text style={styles.detailHeroCaption}>{plant.cropType}{plant.variety ? ` · ${plant.variety}` : ''}</Text>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>{t('plantDetails')}</Text>
        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('location')}</Text>
          <Text style={styles.batchInfoValue}>{plant.location}</Text>
        </View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}>
          <Text style={styles.batchInfoLabel}>{t('planted')}</Text>
          <Text style={styles.batchInfoValue}>{plant.planted}</Text>
        </View>
      </View>
      {plant.notes ? <View style={styles.detailCard}><Text style={styles.detailTitle}>{t('notes')}</Text><Text style={styles.detailText}>{plant.notes}</Text></View> : null}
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
