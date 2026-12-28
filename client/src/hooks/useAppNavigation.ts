import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { initialBatches, initialObservations, initialPlants } from '../data/demoData';
import type {
  Batch,
  Observation,
  Plant,
  Screen,
  Tab,
} from '../types/demo';

interface UseAppNavigationOptions {
  authenticated: boolean;
  authScreen: 'welcome' | 'login' | 'signup';
  formOpen: boolean;
  closeForm: () => void;
  onAuthScreenChange: (screen: 'welcome' | 'login' | 'signup') => void;
  onAuthErrorClear: () => void;
}

export function useAppNavigation({
  authenticated,
  authScreen,
  formOpen,
  closeForm,
  onAuthScreenChange,
  onAuthErrorClear,
}: UseAppNavigationOptions) {
  const [screen, setScreen] = useState<Screen>('home');
  const [selectedPlant, setSelectedPlant] = useState<Plant>(initialPlants[0]);
  const [selectedBatch, setSelectedBatch] = useState<Batch>(initialBatches[0]);
  const [selectedObservation, setSelectedObservation] = useState<Observation>(initialObservations[0]);

  const activeTab: Tab = screen === 'result'
    ? 'scanner'
    : screen === 'batches' || screen === 'batch-detail' || screen === 'plant-detail'
      ? 'plants'
      : screen === 'observation-detail'
        ? 'history'
        : screen;

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!authenticated) {
        if (authScreen !== 'welcome') {
          onAuthScreenChange('welcome');
          onAuthErrorClear();
          return true;
        }
        return false;
      }

      if (formOpen) {
        closeForm();
        return true;
      }

      if (screen === 'plant-detail') {
        setScreen('plants');
        return true;
      }
      if (screen === 'batches') {
        setScreen('plants');
        return true;
      }
      if (screen === 'batch-detail') {
        setScreen('batches');
        return true;
      }
      if (screen === 'observation-detail') {
        setScreen('history');
        return true;
      }
      if (screen === 'result') {
        setScreen('scanner');
        return true;
      }
      if (screen !== 'home') {
        setScreen('home');
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [
    authScreen,
    authenticated,
    closeForm,
    formOpen,
    onAuthErrorClear,
    onAuthScreenChange,
    screen,
  ]);

  const openPlant = useCallback((plant: Plant) => {
    setSelectedPlant(plant);
    setScreen('plant-detail');
  }, []);

  const openBatch = useCallback((batch: Batch) => {
    setSelectedBatch(batch);
    setScreen('batch-detail');
  }, []);

  const openObservation = useCallback((observation: Observation) => {
    setSelectedObservation(observation);
    setScreen('observation-detail');
  }, []);

  const resetSelections = useCallback((plants: Plant[], batches: Batch[], observations: Observation[]) => {
    setSelectedPlant(plants[0] ?? initialPlants[0]);
    setSelectedBatch(batches[0] ?? initialBatches[0]);
    setSelectedObservation(observations[0] ?? initialObservations[0]);
  }, []);

  const backScreen: Screen | null = screen === 'plant-detail'
    ? 'plants'
    : screen === 'batches'
      ? 'plants'
      : screen === 'batch-detail'
        ? 'batches'
        : screen === 'observation-detail'
          ? 'history'
          : screen === 'result'
            ? 'scanner'
            : screen === 'profile' || screen === 'home' || screen === 'plants'
              || screen === 'scanner' || screen === 'history'
              ? null
              : 'home';

  return {
    screen,
    setScreen,
    activeTab,
    selectedPlant,
    setSelectedPlant,
    selectedBatch,
    setSelectedBatch,
    selectedObservation,
    openPlant,
    openBatch,
    openObservation,
    resetSelections,
    backScreen,
  };
}
