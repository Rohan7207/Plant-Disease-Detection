import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { ApiError } from '../api/client';
import {
  createBatch, createPlant, deleteBatch, deletePlant, listBatches, listPlants,
  updateBatch, updatePlant, type ApiBatch, type ApiPlant,
} from '../api/resources';
import { useAuthContext } from '../context/AuthContext';
import { parsePositiveWholeNumber } from '../utils/plantCountValidation';
import type { Batch, CropCatalogItem, DemoFormKind, Plant, PlantCategory } from '../types/demo';

const cropCategory = (crop: string): PlantCategory => {
  const known = crop.toLocaleLowerCase();
  if (['basil', 'mint', 'parsley', 'cilantro'].includes(known)) return 'Herb';
  if (['mango', 'apple', 'grape', 'citrus', 'banana'].includes(known)) return 'Fruit';
  if (['monstera', 'houseplant'].includes(known)) return 'Houseplant';
  return 'Vegetable';
};

const toPlant = (plant: ApiPlant, catalog: CropCatalogItem[]): Plant => {
  const cropName = plant.crop?.name ?? plant.crop?.code ?? 'Unknown crop';
  const crop = catalog.find((item) => item.id === plant.crop?.code);
  return {
    id: plant.id, name: plant.name, cropType: cropName, cropCode: plant.crop?.code, variety: plant.variety ?? '', notes: plant.notes ?? '',
    category: cropCategory(cropName), location: plant.location ?? '', planted: plant.planted_on ?? '',
    emoji: crop?.emoji ?? '🌱', color: crop?.color ?? '#EAF3E7', createdAt: plant.created_at,
  };
};

const toBatch = (batch: ApiBatch, catalog: CropCatalogItem[]): Batch => {
  const cropName = batch.crop?.display_name ?? batch.crop?.code ?? 'Unknown crop';
  const crop = catalog.find((item) => item.id === batch.crop?.code);
  return {
    id: batch.id, name: batch.name, crop: cropName, cropCode: batch.crop?.code, variety: batch.variety ?? '', notes: batch.notes ?? '', plantCount: batch.plant_count,
    location: batch.location ?? '', area: [batch.cultivated_area, batch.area_unit].filter(Boolean).join(' '),
    planted: batch.planted_on ?? '', emoji: crop?.emoji ?? '🌱', color: crop?.color ?? '#EAF3E7', createdAt: batch.created_at,
  };
};

export function useDashboard(cropCatalog: CropCatalogItem[]) {
  const { currentUser, setPersistenceError, t } = useAuthContext();
  const [userDataReady, setUserDataReady] = useState(false);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [plantSearch, setPlantSearch] = useState('');
  const [plantCategory, setPlantCategory] = useState<PlantCategory | 'All'>('All');
  const [formKind, setFormKind] = useState<DemoFormKind | null>(null);
  const [editingPlantId, setEditingPlantId] = useState<string | null>(null);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState({ name: '', crop: '', variety: '', location: '', planted: '', plantCount: '', area: '', areaUnit: '', notes: '' });

  const refreshGarden = useCallback(async () => {
    if (!currentUser) return;
    setUserDataReady(false);
    try {
      const [plantPage, batchPage] = await Promise.all([listPlants(), listBatches()]);
      setPlants(plantPage.items.map((plant) => toPlant(plant, cropCatalog)));
      setBatches(batchPage.items.map((batch) => toBatch(batch, cropCatalog)));
      setPersistenceError('');
    } catch (error) {
      setPersistenceError(error instanceof Error ? error.message : t('networkError'));
    } finally {
      setUserDataReady(true);
    }
  }, [currentUser, cropCatalog, setPersistenceError, t]);

  useEffect(() => {
    if (currentUser) void Promise.resolve().then(() => refreshGarden());
    else {
      void Promise.resolve().then(() => {
        setPlants([]); setBatches([]); setUserDataReady(false);
      });
    }
  }, [currentUser, refreshGarden]);

  const visiblePlants = useMemo(() => {
    const query = plantSearch.trim().toLocaleLowerCase();
    return plants.filter((plant) => {
      const categoryMatches = plantCategory === 'All' || plant.category === plantCategory;
      const textMatches = !query || `${plant.name} ${plant.cropType} ${plant.location}`.toLocaleLowerCase().includes(query);
      return categoryMatches && textMatches;
    });
  }, [plantCategory, plantSearch, plants]);

  type OpenDemoForm = { (kind: 'plant', plant?: Plant): void; (kind: 'batch', batch?: Batch): void };
  const openDemoForm: OpenDemoForm = (kind, item?) => {
    const plant = kind === 'plant' && item && 'cropType' in item ? item : undefined;
    const batch = kind === 'batch' && item && 'plantCount' in item ? item : undefined;
    setEditingPlantId(plant?.id ?? null); setEditingBatchId(batch?.id ?? null);
    const areaParts = batch?.area.split(' ') ?? [];
    setFormValues({
      name: plant?.name ?? batch?.name ?? '', crop: plant?.cropType ?? batch?.crop ?? '',
      variety: plant?.variety ?? batch?.variety ?? '', notes: plant?.notes ?? batch?.notes ?? '',
      location: plant?.location ?? batch?.location ?? '', planted: plant?.planted ?? batch?.planted ?? '',
      plantCount: batch?.plantCount == null ? '' : String(batch.plantCount), area: areaParts[0] ?? '',
      areaUnit: areaParts.slice(1).join(' '),
    });
    setFormKind(kind);
  };

  const closeDemoForm = useCallback(() => {
    setFormKind(null); setEditingPlantId(null); setEditingBatchId(null);
  }, []);

  const saveDemoForm = async (): Promise<{ kind: 'plant'; item: Plant } | { kind: 'batch'; item: Batch } | null> => {
    if (!formKind) return null;
    const name = formValues.name.trim();
    const cropName = formValues.crop.trim();
    const crop = cropCatalog.find((item) => item.name.toLocaleLowerCase() === cropName.toLocaleLowerCase() || item.id.toLocaleLowerCase() === cropName.toLocaleLowerCase());
    if (!name || !crop) {
      Alert.alert(t('requiredFields'), t('chooseValidCrop'));
      return null;
    }
    const plantedOn = formValues.planted.trim() || null;
    if (plantedOn && !/^\d{4}-\d{2}-\d{2}$/.test(plantedOn)) {
      Alert.alert(t('invalidDate'), t('dateFormatHint'));
      return null;
    }
    try {
      if (formKind === 'plant') {
        const payload = { name, crop_code: crop.id, variety: formValues.variety.trim() || null, planted_on: plantedOn, location: formValues.location.trim() || null, notes: formValues.notes.trim() || null };
        const result = editingPlantId ? await updatePlant(editingPlantId, payload) : await createPlant(payload);
        const item = toPlant(result, cropCatalog);
        setPlants((items) => editingPlantId ? items.map((plant) => plant.id === item.id ? item : plant) : [item, ...items]);
        closeDemoForm();
        return { kind: 'plant', item };
      }
      const count = formValues.plantCount.trim() ? parsePositiveWholeNumber(formValues.plantCount) : null;
      if (formValues.plantCount.trim() && count === null) {
        Alert.alert(t('invalidPlantCount'), t('positiveWholeNumber'));
        return null;
      }
      const area = formValues.area.trim() || null;
      if (area && (!Number.isFinite(Number(area)) || Number(area) <= 0)) {
        Alert.alert(t('invalidArea'), t('positiveArea'));
        return null;
      }
      const payload = {
        name, crop_code: crop.id, planted_on: plantedOn, location: formValues.location.trim() || null,
        plant_count: count, cultivated_area: area, area_unit: formValues.areaUnit.trim() || null,
        variety: formValues.variety.trim() || null, notes: formValues.notes.trim() || null,
      };
      const result = editingBatchId ? await updateBatch(editingBatchId, payload) : await createBatch(payload);
      const item = toBatch(result, cropCatalog);
      setBatches((items) => editingBatchId ? items.map((batch) => batch.id === item.id ? item : batch) : [item, ...items]);
      closeDemoForm();
      return { kind: 'batch', item };
    } catch (error) {
      Alert.alert(t('saveFailed'), error instanceof Error ? error.message : t('networkError'));
      return null;
    }
  };

  const removePlant = async (id: string): Promise<boolean> => {
    try { await deletePlant(id); setPlants((items) => items.filter((plant) => plant.id !== id)); return true; }
    catch (error) { Alert.alert(t('deleteFailed'), error instanceof ApiError ? error.message : t('networkError')); return false; }
  };
  const removeBatch = async (id: string): Promise<boolean> => {
    try { await deleteBatch(id); setBatches((items) => items.filter((batch) => batch.id !== id)); return true; }
    catch (error) { Alert.alert(t('deleteFailed'), error instanceof ApiError ? error.message : t('networkError')); return false; }
  };
  const confirmRemovePlant = (plant: Plant, onRemoved: () => void) => Alert.alert(t('removePlant'), plant.name, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: () => { void removePlant(plant.id).then((removed) => { if (removed) onRemoved(); }); } },
  ]);
  const confirmRemoveBatch = (batch: Batch, onRemoved: () => void) => Alert.alert(t('deleteBatch'), batch.name, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: () => { void removeBatch(batch.id).then((removed) => { if (removed) onRemoved(); }); } },
  ]);

  return {
    plants, setPlants, batches, setBatches,
    plantSearch, setPlantSearch, plantCategory, setPlantCategory, visiblePlants, userDataReady, refreshGarden,
    formKind, editingPlantId, editingBatchId, formValues, setFormValues, openDemoForm, closeDemoForm,
    saveDemoForm, removePlant, removeBatch, confirmRemovePlant, confirmRemoveBatch,
  };
}
