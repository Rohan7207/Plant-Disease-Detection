import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert } from 'react-native';
import { ApiError } from '../api/client';
import { requestPrediction, uploadPredictionImage, type ApiPrediction, type ModelCapabilities } from '../api/resources';
import { useAuthContext } from '../context/AuthContext';
import type { Batch, Observation, Plant } from '../types/demo';

export function mapPredictionToObservation(prediction: ApiPrediction, imageUri?: string): Observation {
  const crop = typeof prediction.crop === 'string' ? prediction.crop : prediction.crop.display_name;
  const diseaseObject = typeof prediction.disease === 'object' ? prediction.disease : null;
  const diseaseCode = typeof prediction.disease === 'string' ? prediction.disease : diseaseObject?.display_name;
  const healthy = prediction.is_healthy
    ?? diseaseObject?.is_healthy
    ?? diseaseCode?.toLowerCase().includes('healthy')
    ?? false;

  const created = new Date(prediction.created_at);
  const validDate = !Number.isNaN(created.getTime());
  const status: Observation['status'] = healthy ? 'Looking healthy' : 'Needs attention';

  return {
    id: prediction.prediction_id,
    predictionId: prediction.prediction_id,
    crop,
    disease: healthy ? 'Healthy' : diseaseCode ?? 'Unknown result',
    time: validDate ? created.toLocaleString() : '',
    date: validDate ? created.toLocaleDateString() : '',
    status,
    confidence: prediction.confidence,
    emoji: '🌿',
    imageUri: imageUri ?? prediction.image?.url ?? undefined,
    isHealthy: healthy,
    modelVersion: prediction.model_version,
    topPredictions: prediction.top_predictions,
    quality: prediction.quality,
    plantId: prediction.plant_id ?? prediction.plant?.plant_id ?? null,
    batchId: prediction.batch_id ?? prediction.crop_batch?.batch_id ?? null,
    demo: false,
    createdAt: prediction.created_at,
    activityType: 'prediction',
  };
}

export function usePredictions(
  capabilities: ModelCapabilities | null,
  plants: Plant[],
  batches: Batch[],
) {
  const { t } = useAuthContext();
  const [selectedImage, setSelectedImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [selectedCropCode, setSelectedCropCode] = useState('');
  const [plantId, setPlantId] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<ApiPrediction | null>(null);
  const [retry, setRetry] = useState<{
    imageUri: string;
    imageAssetId: number;
    idempotencyKey: string;
    mimeType: string;
    filename: string;
    plantId: string | null;
    batchId: string | null;
    cropCode: string;
  } | null>(null);

  const effectiveSelectedCropCode = capabilities?.supported_crops.includes(selectedCropCode)
    ? selectedCropCode
    : capabilities?.supported_crops[0] ?? selectedCropCode;
  const selectedPlant = plants.find((plant) => plant.id === plantId);
  const selectedBatch = batches.find((batch) => batch.id === batchId);
  const activeCropCode = selectedPlant?.cropCode ?? selectedBatch?.cropCode ?? effectiveSelectedCropCode;
  const isCropSupported = Boolean(capabilities?.supported_crops.includes(activeCropCode));

  const validateImage = (asset: ImagePicker.ImagePickerAsset): string | null => {
    const mimeType = asset.mimeType?.toLowerCase() ?? '';
    const metadataName = asset.fileName || asset.uri.split(/[?#]/, 1)[0];
    const extension = metadataName.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase() ?? '';
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const supportedExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    const appearsToBeImage = asset.type === 'image' || (asset.width > 0 && asset.height > 0);
    if (!asset.uri?.trim() || (mimeType && !supportedTypes.includes(mimeType)) || (!mimeType && !appearsToBeImage && !supportedExtensions.includes(extension))) {
      return t('unsupportedImage');
    }
    if (typeof asset.width === 'number' && typeof asset.height === 'number' && (asset.width < 128 || asset.height < 128)) {
      return t('imageTooSmall');
    }
    const maxImageBytes = capabilities?.max_upload_size_bytes ?? 9 * 1024 * 1024;
    if (typeof asset.fileSize === 'number' && asset.fileSize > maxImageBytes) return t('imageTooLarge');
    return null;
  };

  const setValidatedImage = (asset: ImagePicker.ImagePickerAsset) => {
    const error = validateImage(asset);
    if (error) { Alert.alert(t('invalidImage'), error); return; }
    setSelectedImage(asset);
    setPrediction(null);
    setRetry(null);
  };

  const selectImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { Alert.alert(t('galleryPermission'), t('galleryPermissionText')); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9, exif: false });
      if (!result.canceled) setValidatedImage(result.assets[0]);
    } catch { Alert.alert(t('pickerError'), t('tryAgain')); }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) { Alert.alert(t('cameraPermission'), t('cameraPermissionText')); return; }
      const result = await ImagePicker.launchCameraAsync({ allowsEditing: false, quality: 0.9, exif: false });
      if (!result.canceled) setValidatedImage(result.assets[0]);
    } catch { Alert.alert(t('pickerError'), t('tryAgain')); }
  };

  const changeSelectedCrop = (cropCode: string) => {
    if (plantId || batchId) return;

    if (!capabilities?.supported_crops.includes(cropCode)) return;

    setSelectedCropCode(cropCode);
    setPrediction(null);
    setRetry(null);
  };

  const choosePlant = (id: string | null) => {
    setPlantId(id);
    setBatchId(null);
    setPrediction(null);
    setRetry(null);
  };

  const chooseBatch = (id: string | null) => {
    setBatchId(id);
    setPlantId(null);
    setPrediction(null);
    setRetry(null);
  };

  const scanLeaf = async (): Promise<ApiPrediction | null> => {
    if (!selectedImage && !retry) { Alert.alert(t('choosePhoto'), t('choosePhotoText')); return null; }
    if (!capabilities) { Alert.alert(t('modelInfoUnavailable'), t('retryModelInfo')); return null; }
    if (!isCropSupported) { Alert.alert(t('unsupportedCrop'), t('unsupportedCropText')); return null; }
    if (isScanning) return null;

    setIsScanning(true);
    try {
      let pending = retry;
      if (!pending) {
        const image = selectedImage!;
        const pickedMimeType = image.mimeType?.toLowerCase();
        const pickedName = image.fileName?.trim() ?? '';
        const filenameFromPicker = pickedName.split(/[\\/]/).pop()?.trim() ?? '';
        const inferredExtension = (filenameFromPicker || image.uri.split(/[?#]/, 1)[0]).match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
        const mimeType = pickedMimeType
          ?? (inferredExtension === 'png' ? 'image/png' : inferredExtension === 'webp' ? 'image/webp' : 'image/jpeg');
        const filename = filenameFromPicker || `leaf.${mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'}`;
        const uploaded = await uploadPredictionImage(image.uri, mimeType, filename);
        const imageAssetId = uploaded.id;
        if (typeof imageAssetId !== 'number' || !Number.isInteger(imageAssetId) || imageAssetId <= 0) {
          throw new ApiError(t('invalidUploadResponse'), 0, 'INVALID_UPLOAD_RESPONSE', 'upload');
        }
        pending = {
          imageUri: image.uri,
          imageAssetId,
          idempotencyKey: Crypto.randomUUID(),
          mimeType,
          filename,
          plantId,
          batchId,
          cropCode: activeCropCode,
        };
        setRetry(pending);
      }
      const body: {
        image_asset_id: number;
        idempotency_key: string;
        crop_code: string;
        plant_id?: string;
        batch_id?: string;
      } = {
        image_asset_id: pending.imageAssetId,
        idempotency_key: pending.idempotencyKey,
        crop_code: pending.cropCode,
      };

      if (pending.plantId) body.plant_id = pending.plantId;
      if (pending.batchId) body.batch_id = pending.batchId

      const result = await requestPrediction(body);

      console.log(
        '[Plant Disease] Full prediction response:',
        JSON.stringify(result, null, 2)
      );

      // Log the model's unrestricted crop probabilities for evaluation.
      console.log('[Plant Disease] Selected crop:', pending.cropCode);

      if (result.crop_probabilities) {
        const rankedCrops = Object.entries(result.crop_probabilities)
          .sort(([, a], [, b]) => b - a)
          .map(([crop, probability]) => ({
            crop,
            probability: `${probability.toFixed(2)}%`,
          }));

        console.table(rankedCrops);
      } else {
        console.warn('[Plant Disease] Crop probabilities missing from API response.');
      }

      const returnedCropCode =
        typeof result.crop === 'string' ? result.crop : result.crop.code;

      if (
        returnedCropCode !== pending.cropCode ||
        !capabilities.supported_crops.includes(returnedCropCode)
      ) {
        throw new ApiError(
          t('modelResultMismatch'),
          0,
          'MODEL_RESULT_MISMATCH',
          'prediction',
        );
      }

      setPrediction(result);
      setRetry(null);

      return result;
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : t('predictionFailed');
      Alert.alert(t('predictionFailed'), message);
      return null;
    } finally { setIsScanning(false); }
  };

  return {
    selectedImage, setSelectedImage, isScanning, prediction, setPrediction,
    selectImage, takePhoto,
    scanLeaf,
    selectedCropCode: effectiveSelectedCropCode,
    setSelectedCropCode: changeSelectedCrop,
    activeCropCode,
    isCropSupported,
    plantId, batchId, choosePlant, chooseBatch,
    removeImage: () => { setSelectedImage(null); setPrediction(null); setRetry(null); },
  };
}
