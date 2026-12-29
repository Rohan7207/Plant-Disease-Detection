import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { cropCatalog } from '../data/demoData';
import { saveLocalUserData } from '../storage/userDataStore';
import { useAuthContext } from '../context/AuthContext';
import { parsePositiveWholeNumber } from '../utils/plantCountValidation';
import type {
  Batch,
  DemoFormKind,
  Observation,
  PersistedUserData,
  Plant,
  PlantCategory,
} from '../types/demo';

export function useDashboard() {
  const { currentUser, setPersistenceError, t } = useAuthContext();
  const [userDataReady, setUserDataReady] = useState(false);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [plantSearch, setPlantSearch] = useState('');
  const [plantCategory, setPlantCategory] = useState<PlantCategory | 'All'>('All');
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'All' | Observation['status']>('All');
  const [formKind, setFormKind] = useState<DemoFormKind | null>(null);
  const [editingPlantId, setEditingPlantId] = useState<string | null>(null);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState({
    name: '',
    crop: '',
    location: '',
    planted: '',
    plantCount: '',
    area: '',
  });

  const visiblePlants = useMemo(() => {
    const query = plantSearch.trim().toLocaleLowerCase();
    return plants.filter((plant) => {
      const matchesCategory = plantCategory === 'All' || plant.category === plantCategory;
      const matchesQuery = !query || `${plant.name} ${plant.cropType} ${plant.location}`.toLocaleLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [plantCategory, plantSearch, plants]);

  const visibleObservations = useMemo(() => {
    const query = historySearch.trim().toLocaleLowerCase();
    return observations.filter((item) => {
      const matchesFilter = historyFilter === 'All' || item.status === historyFilter;
      const matchesQuery = !query || `${item.crop} ${item.disease} ${item.date}`.toLocaleLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });
  }, [historyFilter, historySearch, observations]);

  useEffect(() => {
    if (!currentUser || !userDataReady) return undefined;

    const savedData: PersistedUserData = {
      user: currentUser,
      plants,
      batches,
      observations,
      remindersEnabled,
    };
    void saveLocalUserData(savedData)
      .then(() => setPersistenceError(''))
      .catch((error: unknown) => {
        setPersistenceError(error instanceof Error ? error.message : t('accountStorageError'));
      });
    return undefined;
  }, [batches, currentUser, observations, plants, remindersEnabled, setPersistenceError, t, userDataReady]);

  const hydrate = (data: PersistedUserData) => {
    setPlants(data.plants);
    setBatches(data.batches);
    setObservations(data.observations);
    setRemindersEnabled(data.remindersEnabled);
    setUserDataReady(true);
  };

  const clear = () => {
    setUserDataReady(false);
    setPlants([]);
    setBatches([]);
    setObservations([]);
    setRemindersEnabled(true);
  };

  const snapshot = (): PersistedUserData | null => currentUser ? ({
    user: currentUser,
    plants,
    batches,
    observations,
    remindersEnabled,
  }) : null;

  type OpenDemoForm = {
    (kind: 'plant', plant?: Plant): void;
    (kind: 'batch', batch?: Batch): void;
  };
  const openDemoForm: OpenDemoForm = (kind, item?) => {
    const plant = kind === 'plant' && item && 'cropType' in item ? item : undefined;
    const batch = kind === 'batch' && item && 'plantCount' in item ? item : undefined;
    setEditingPlantId(plant?.id ?? null);
    setEditingBatchId(batch?.id ?? null);
    setFormValues({
      name: plant?.name ?? batch?.name ?? '',
      crop: plant?.cropType ?? batch?.crop ?? '',
      location: plant?.location ?? batch?.location ?? '',
      planted: plant?.planted ?? batch?.planted ?? '',
      plantCount: batch ? String(batch.plantCount) : '',
      area: batch?.area ?? '',
    });
    setFormKind(kind);
  };

  const closeDemoForm = useCallback(() => {
    setFormKind(null);
    setEditingPlantId(null);
    setEditingBatchId(null);
  }, []);

  const saveDemoForm = (): { kind: 'plant'; item: Plant } | { kind: 'batch'; item: Batch } | null => {
    if (!formKind) return null;
    const name = formValues.name.trim();
    const crop = formValues.crop.trim();
    if (!name || !crop) {
      Alert.alert('Required information', 'Enter a name and crop to save this demo item.');
      return null;
    }

    if (formKind === 'plant') {
      const existing = plants.find((plant) => plant.id === editingPlantId);
      const cropItem = cropCatalog.find((item) => item.name.toLocaleLowerCase() === crop.toLocaleLowerCase());
      const normalizedCrop = crop.toLocaleLowerCase();
      const category: PlantCategory = normalizedCrop === 'basil' || normalizedCrop === 'herb'
        ? 'Herb'
        : normalizedCrop === 'mango' || normalizedCrop === 'fruit'
          ? 'Fruit'
          : normalizedCrop === 'monstera' || normalizedCrop === 'houseplant'
            ? 'Houseplant'
            : 'Vegetable';
      const item: Plant = {
        id: existing?.id ?? `p${Date.now()}`,
        name,
        cropType: crop,
        variety: existing
          ? existing.cropType === crop ? existing.variety : crop
          : crop,
        category,
        location: formValues.location.trim() || 'Home garden',
        planted: formValues.planted.trim() || 'Today',
        emoji: cropItem?.emoji ?? '🌱',
        color: cropItem?.color ?? '#EAF3E7',
        status: existing?.status ?? 'Growing well',
        water: existing?.water ?? 'Water when the top soil feels dry',
      };
      setPlants((current) => existing
        ? current.map((plant) => plant.id === existing.id ? item : plant)
        : [item, ...current]);
      closeDemoForm();
      return { kind: 'plant', item };
    }

    const parsedCount = parsePositiveWholeNumber(formValues.plantCount);
    if (parsedCount === null) {
      Alert.alert('Invalid plant count', 'Enter a whole number greater than zero.');
      return null;
    }
    const existing = batches.find((batch) => batch.id === editingBatchId);
    const cropItem = cropCatalog.find((item) => item.name.toLocaleLowerCase() === crop.toLocaleLowerCase());
    const item: Batch = {
      id: existing?.id ?? `b${Date.now()}`,
      name,
      crop,
      plantCount: parsedCount,
      location: formValues.location.trim() || 'Demo garden',
      area: formValues.area.trim() || 'Sample plot',
      planted: formValues.planted.trim() || 'Today',
      stage: existing?.stage ?? 'Growing',
      emoji: cropItem?.emoji ?? existing?.emoji ?? '🌱',
      color: cropItem?.color ?? existing?.color ?? '#EAF3E7',
    };
    setBatches((current) => existing
      ? current.map((batch) => batch.id === existing.id ? item : batch)
      : [item, ...current]);
    closeDemoForm();
    return { kind: 'batch', item };
  };

  const removePlant = (plantId: string) => {
    setPlants((current) => current.filter((plant) => plant.id !== plantId));
  };

  const removeBatch = (batchId: string) => {
    setBatches((current) => current.filter((batch) => batch.id !== batchId));
  };

  const confirmRemovePlant = (plant: Plant, onRemoved: () => void) => {
    Alert.alert('Remove plant?', 'This removes the plant from this local demo only.', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          removePlant(plant.id);
          onRemoved();
        },
      },
    ]);
  };

  const confirmRemoveBatch = (batch: Batch, onRemoved: () => void) => {
    Alert.alert('Delete batch?', 'This removes the batch from this local demo only.', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          removeBatch(batch.id);
          onRemoved();
        },
      },
    ]);
  };

  return {
    plants,
    setPlants,
    batches,
    setBatches,
    observations,
    setObservations,
    remindersEnabled,
    setRemindersEnabled,
    plantSearch,
    setPlantSearch,
    plantCategory,
    setPlantCategory,
    historySearch,
    setHistorySearch,
    historyFilter,
    setHistoryFilter,
    visiblePlants,
    visibleObservations,
    userDataReady,
    hydrate,
    clear,
    snapshot,
    formKind,
    editingPlantId,
    editingBatchId,
    formValues,
    setFormValues,
    openDemoForm,
    closeDemoForm,
    saveDemoForm,
    removePlant,
    removeBatch,
    confirmRemovePlant,
    confirmRemoveBatch,
  };
}
