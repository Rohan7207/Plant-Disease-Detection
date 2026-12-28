import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { Observation } from '../../types/demo';

interface RecentPredictionsProps {
  observations: Observation[];
  renderObservation: (observation: Observation, index: number) => ReactNode;
}

export default function RecentPredictions({ observations, renderObservation }: RecentPredictionsProps) {
  return (
    <View>
      {observations.slice(0, 2).map(renderObservation)}
    </View>
  );
}
