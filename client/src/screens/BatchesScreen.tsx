import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Batch } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';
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
      {renderHeader(t('allBatches'), 'GROWING SEASON')}
      <Text style={styles.welcomeNote}>A simple overview of what’s growing and where.</Text>
      <View style={styles.batchSeasonCard}>
        <Text style={styles.batchSeasonIcon}>🌤️</Text>
        <View style={styles.batchSeasonCopy}>
          <Text style={styles.batchSeasonTitle}>A season of good growth</Text>
          <Text style={styles.batchSeasonText}>{batches.length} sample batches · local demo data</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={onAddBatch}>
        <Text style={styles.primaryButtonText}>＋  {t('addBatch')}</Text>
      </Pressable>
      {batches.map(renderBatchCard)}
      {batches.length === 0 ? (
        <EmptyState message="No crop batches yet. Add a batch to get started." />
      ) : null}
      <View style={styles.noteCard}>
        <Text style={styles.noteCardTitle}>Keep an eye on the details</Text>
        <Text style={styles.detailText}>Tap a batch for its crop, area, planting date and current stage.</Text>
      </View>
    </>
  );
}
