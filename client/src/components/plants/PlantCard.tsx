import { Pressable, Text, View } from 'react-native';
import type { Plant } from '../../types/demo';
import type { AppStyles } from '../../navigation/AppNavigator';

interface PlantCardProps {
  plant: Plant;
  compact?: boolean;
  styles: AppStyles;
  t: (key: string) => string;
  onPress: (plant: Plant) => void;
}

export default function PlantCard({ plant, compact = false, styles, t, onPress }: PlantCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${plant.name}, ${plant.status}`}
      style={[styles.plantCard, compact && styles.plantCardCompact]}
      onPress={() => onPress(plant)}
    >
      <View style={[styles.plantArt, { backgroundColor: plant.color }, compact && styles.plantArtCompact]}>
        <Text style={styles.plantEmoji}>{plant.emoji}</Text>
        <View style={styles.artDot} />
      </View>
      <View style={styles.plantCardCopy}>
        <Text style={styles.plantName} numberOfLines={1}>{plant.name}</Text>
        <Text style={styles.mutedText} numberOfLines={1}>{plant.cropType} · {plant.location}</Text>
        <Text style={styles.timeText}>{t('planted')}: {plant.planted}</Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, plant.status === 'Needs attention' && styles.statusDotWarning]} />
          <Text style={[styles.statusText, plant.status === 'Needs attention' && styles.statusTextWarning]} numberOfLines={1}>
            {plant.status} · DEMO
          </Text>
        </View>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}
