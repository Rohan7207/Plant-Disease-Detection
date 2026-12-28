import { Pressable, Text, View } from 'react-native';
import type { Batch } from '../../types/demo';
import type { AppStyles } from '../../navigation/AppNavigator';

interface BatchCardProps {
  batch: Batch;
  styles: AppStyles;
  onPress: (batch: Batch) => void;
}

export default function BatchCard({ batch, styles, onPress }: BatchCardProps) {
  return (
    <Pressable accessibilityRole="button" style={styles.batchCard} onPress={() => onPress(batch)}>
      <View style={[styles.batchArt, { backgroundColor: batch.color }]}>
        <Text style={styles.batchEmoji}>{batch.emoji}</Text>
      </View>
      <View style={styles.batchCopy}>
        <Text style={styles.plantName}>{batch.name}</Text>
        <Text style={styles.mutedText}>{batch.crop} · {batch.plantCount} plants</Text>
        <Text style={styles.timeText}>{batch.planted} · {batch.location}</Text>
        <Text style={styles.batchStage}>DEMO · {batch.stage} · {batch.area}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}
