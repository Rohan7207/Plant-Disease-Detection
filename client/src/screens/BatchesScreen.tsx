import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Batch } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';
import EmptyState from '../components/common/EmptyState';

interface BatchesScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  batches: Batch[];
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  renderBatchCard: (batch: Batch) => ReactNode;
  onAddBatch: () => void;
}

export default function BatchesScreen({
  styles,
  t,
  batches,
  renderHeader,
  renderBatchCard,
  onAddBatch,
}: BatchesScreenProps) {
  return (
    <>
      {renderHeader(t('allBatches'), t('growingSeason').toLocaleUpperCase())}
      <Text style={styles.welcomeNote}>{t('batchListSubtitle')}</Text>
      <View style={styles.batchSeasonCard}>
        <Text style={styles.batchSeasonIcon}>🌤️</Text>
        <View style={styles.batchSeasonCopy}>
          <Text style={styles.batchSeasonTitle}>{t('growingSeason')}</Text>
          <Text style={styles.batchSeasonText}>{batches.length} {t('batchRecords')}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={onAddBatch}>
        <Text style={styles.primaryButtonText}>＋  {t('addBatch')}</Text>
      </Pressable>
      {batches.map(renderBatchCard)}
      {batches.length === 0 ? (
        <EmptyState message={t('emptyBatches')} />
      ) : null}
      <View style={styles.noteCard}>
        <Text style={styles.noteCardTitle}>{t('batchInfoTitle')}</Text>
        <Text style={styles.detailText}>{t('batchInfoSubtitle')}</Text>
      </View>
    </>
  );
}
