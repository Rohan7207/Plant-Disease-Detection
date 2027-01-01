import { Image, Pressable, Text, View } from 'react-native';
import type { Observation } from '../../types/demo';
import type { AppStyles } from '../../theme/appStyles';

interface ObservationRowProps {
  observation: Observation;
  index: number;
  styles: AppStyles;
  t: (key: string) => string;
  onPress: (observation: Observation) => void;
}

export default function ObservationRow({ observation, index, styles, t, onPress }: ObservationRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${observation.crop}, ${observation.disease}, ${observation.confidence.toFixed(1)}%`}
      style={styles.observationRow}
      onPress={() => onPress(observation)}
    >
      {observation.imageUri ? (
        <Image source={{ uri: observation.imageUri }} style={styles.observationThumbnail} resizeMode="cover" />
      ) : (
        <View style={[styles.observationArt, index % 2 === 0 ? styles.observationArtWarm : styles.observationArtGreen]}>
          <Text style={styles.observationEmoji}>{observation.emoji}</Text>
        </View>
      )}
      <View style={styles.observationCopy}>
        <View style={styles.observationTitleRow}>
          <Text style={styles.plantName}>{observation.crop}</Text>
          <View style={[styles.miniStatusDot, observation.status === 'Needs attention' && styles.statusDotWarning]} />
        </View>
        <Text style={styles.mutedText} numberOfLines={1}>{observation.disease}</Text>
        <Text style={styles.timeText}>{observation.time} · {observation.confidence.toFixed(1)}% {t('confidence')}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}
