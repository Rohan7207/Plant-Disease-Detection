import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Batch } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';

interface BatchDetailScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  batch: Batch;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  onEdit: () => void;
  onDelete: () => void;
}

export default function BatchDetailScreen({
  styles,
  t,
  batch,
  renderHeader,
  onEdit,
  onDelete,
}: BatchDetailScreenProps) {
  return (
    <>
      {renderHeader(t('batchDetails'), 'CROP BATCH')}
      <View style={[styles.detailHero, { backgroundColor: batch.color }]}>
        <Text style={styles.detailHeroEmoji}>{batch.emoji}</Text>
        <Text style={styles.detailHeroName}>{batch.name}</Text>
        <Text style={styles.detailHeroCaption}>{batch.crop} · {batch.plantCount} plants</Text>
        <View style={styles.batchDetailStage}>
          <Text style={styles.batchDetailStageText}>{batch.stage}</Text>
        </View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Batch overview</Text>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('crop')}</Text><Text style={styles.batchInfoValue}>{batch.crop}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('plantCount')}</Text><Text style={styles.batchInfoValue}>{batch.plantCount}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('location')}</Text><Text style={styles.batchInfoValue}>{batch.location}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('growingArea')}</Text><Text style={styles.batchInfoValue}>{batch.area}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('planted')}</Text><Text style={styles.batchInfoValue}>{batch.planted}</Text></View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}><Text style={styles.batchInfoLabel}>Current stage</Text><Text style={styles.batchInfoValue}>{batch.stage}</Text></View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Field note</Text>
        <Text style={styles.detailText}>
          Sample batch details are stored locally for this demo. No farm records are uploaded.
        </Text>
      </View>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={onEdit}>
        <Text style={styles.secondaryButtonLabel}>{t('editBatch')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.destructiveButton} onPress={onDelete}>
        <Text style={styles.destructiveButtonText}>{t('deleteBatch')}</Text>
      </Pressable>
    </>
  );
}
