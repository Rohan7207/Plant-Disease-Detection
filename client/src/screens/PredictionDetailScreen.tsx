import type { ReactNode } from 'react';
import { Image, Text, View } from 'react-native';
import type { Observation } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';

interface PredictionDetailScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  observation: Observation;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
}

export default function PredictionDetailScreen({
  styles,
  t,
  observation,
  renderHeader,
}: PredictionDetailScreenProps) {
  return (
    <>
      {renderHeader(t('observationDetails'), 'DEMO HISTORY')}
      {observation.imageUri ? (
        <Image source={{ uri: observation.imageUri }} style={styles.detailObservationImage} resizeMode="cover" />
      ) : null}
      <View style={styles.detailHero}>
        <Text style={styles.detailHeroEmoji}>{observation.emoji}</Text>
        <Text style={styles.detailHeroName}>{observation.crop}</Text>
        <Text style={styles.detailHeroCaption}>{observation.disease}</Text>
        <View style={styles.demoPill}><Text style={styles.demoPillText}>DEMO RESULT</Text></View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>{t('sampleObservation')}</Text>
        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('date')}</Text>
          <Text style={styles.batchInfoValue}>{observation.date}</Text>
        </View>
        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('confidence')}</Text>
          <Text style={styles.batchInfoValue}>{observation.confidence}% · demo</Text>
        </View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}>
          <Text style={styles.batchInfoLabel}>{t('status')}</Text>
          <Text style={styles.batchInfoValue}>{observation.status}</Text>
        </View>
      </View>
      <View style={styles.simulationNotice}>
        <Text style={styles.simulationNoticeIcon}>ⓘ</Text>
        <Text style={styles.simulationNoticeText}>
          This sample history is stored locally for this account. It is not a real diagnosis.
        </Text>
      </View>
    </>
  );
}
