
import { Pressable, Text, View } from 'react-native';
import type { Batch, Observation, Plant } from '../../types/demo';
import type { AppStyles } from '../../theme/appStyles';

interface RecentActivityProps {
  plants: Plant[];
  batches: Batch[];
  observations: Observation[];
  styles: AppStyles;
  t: (key: string) => string;
  onOpenPlant: (plant: Plant) => void;
  onOpenBatch: (batch: Batch) => void;
  onOpenObservation: (observation: Observation) => void;
}

type Activity =
  | { type: 'plant'; date: number; item: Plant }
  | { type: 'batch'; date: number; item: Batch }
  | { type: 'prediction'; date: number; item: Observation };

export default function RecentActivity({
  plants,
  batches,
  observations,
  styles,
  t,
  onOpenPlant,
  onOpenBatch,
  onOpenObservation,
}: RecentActivityProps) {
  const activities: Activity[] = [
    ...plants.filter(p => p.createdAt).map(item => ({
      type: 'plant' as const,
      date: new Date(item.createdAt!).getTime(),
      item,
    })),
    ...batches.filter(b => b.createdAt).map(item => ({
      type: 'batch' as const,
      date: new Date(item.createdAt!).getTime(),
      item,
    })),
    ...observations.filter(o => o.createdAt).map(item => ({
      type: 'prediction' as const,
      date: new Date(item.createdAt!).getTime(),
      item,
    })),
  ]
    .filter(activity => Number.isFinite(activity.date))
    .sort((a, b) => b.date - a.date)
    .slice(0, 5);

  if (activities.length === 0) {
    return (
      <View style={styles.surfaceCard}>
        <Text style={styles.detailText}>{t('noRecentActivity')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.surfaceCard}>
      {activities.map(activity => {
        const isPlant = activity.type === 'plant';
        const isBatch = activity.type === 'batch';

        const title = isPlant
          ? activity.item.name
          : isBatch
            ? activity.item.name
            : activity.item.crop;

        const subtitle = isPlant
          ? `${t('plantAdded')} · ${activity.item.cropType}`
          : isBatch
            ? `${t('batchCreated')} · ${activity.item.crop}`
            : activity.item.disease;

        const icon = isPlant ? '🌱' : isBatch ? '🌾' :
          activity.item.isHealthy ? '✅' : '🔍';

        const date = new Date(activity.date).toLocaleDateString();

        return (
          <Pressable
            key={`${activity.type}-${activity.item.id}`}
            accessibilityRole="button"
            style={styles.batchInfoRow}
            onPress={() => {
              if (isPlant) onOpenPlant(activity.item);
              else if (isBatch) onOpenBatch(activity.item);
              else onOpenObservation(activity.item);
            }}
          >
            <Text style={{ fontSize: 22 }}>{icon}</Text>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.plantName}>{title}</Text>
              <Text style={styles.mutedText}>{subtitle}</Text>
              <Text style={styles.timeText}>{date}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
