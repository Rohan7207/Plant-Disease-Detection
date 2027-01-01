import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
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
  const [selectedPlant, setSelectedPlant] = useState<Plant | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<Batch | null>(null);
  const [selectedObservation, setSelectedObservation] = useState<Observation | null>(null);
  const [plantDetailParent, setPlantDetailParent] = useState<Screen>('plants');
  const [batchListParent, setBatchListParent] = useState<Screen>('plants');
  const [batchDetailParent, setBatchDetailParent] = useState<Screen>('batches');
  const [observationDetailParent, setObservationDetailParent] = useState<Screen>('history');

  const setAppScreen = useCallback((nextScreen: Screen) => {
    if (nextScreen === 'batches' && screen !== 'batches' && screen !== 'batch-detail') {
      setBatchListParent(screen);
    }
    setScreen(nextScreen);
  }, [screen]);

  const activeTab: Tab = screen === 'result'
    ? 'scanner'
    : screen === 'plant-detail'
      ? plantDetailParent === 'home' ? 'home' : 'plants'
      : screen === 'batches'
        ? batchListParent === 'home' ? 'home' : 'plants'
        : screen === 'batch-detail'
          ? batchDetailParent === 'home' ? 'home' : 'plants'
          : screen === 'observation-detail'
            ? observationDetailParent === 'home' ? 'home' : 'history'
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
        setScreen(plantDetailParent);
        return true;
      }
      if (screen === 'batches') {
        setScreen(batchListParent);
        return true;
      }
      if (screen === 'batch-detail') {
        setScreen(batchDetailParent);
        return true;
      }
      if (screen === 'observation-detail') {
        setScreen(observationDetailParent);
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
    batchDetailParent,
    batchListParent,
    onAuthErrorClear,
    onAuthScreenChange,
    observationDetailParent,
    plantDetailParent,
    screen,
  ]);

  const openPlant = useCallback((plant: Plant) => {
    setSelectedPlant(plant);
    setPlantDetailParent(screen);
    setScreen('plant-detail');
  }, [screen]);

  const openBatch = useCallback((batch: Batch) => {
    setSelectedBatch(batch);
    setBatchDetailParent(screen);
    setScreen('batch-detail');
  }, [screen]);

  const openObservation = useCallback((observation: Observation) => {
    setSelectedObservation(observation);
    setObservationDetailParent(screen);
    setScreen('observation-detail');
  }, [screen]);

  const resetSelections = useCallback((plants: Plant[], batches: Batch[], observations: Observation[]) => {
    setSelectedPlant(plants[0] ?? null);
    setSelectedBatch(batches[0] ?? null);
    setSelectedObservation(observations[0] ?? null);
  }, []);

  const backScreen: Screen | null = screen === 'plant-detail'
    ? plantDetailParent
    : screen === 'batches'
      ? batchListParent
      : screen === 'batch-detail'
        ? batchDetailParent
        : screen === 'observation-detail'
          ? observationDetailParent
          : screen === 'result'
            ? 'scanner'
            : screen === 'profile' || screen === 'home' || screen === 'plants'
              || screen === 'scanner' || screen === 'history'
              ? null
              : 'home';

  return {
    screen,
    setScreen: setAppScreen,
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
