import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert } from 'react-native';
import { demoPrediction } from '../data/demoData';
import { useAuthContext } from '../context/AuthContext';
import { persistScanImage } from '../storage/userDataStore';
import type { Observation } from '../types/demo';

export function usePredictions(
  setObservations: React.Dispatch<React.SetStateAction<Observation[]>>,
) {
  const { currentUser, t } = useAuthContext();
  const [selectedImage, setSelectedImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const validateImage = (asset: ImagePicker.ImagePickerAsset): string | null => {
    const mimeType = asset.mimeType?.toLowerCase() ?? '';
    const extension = asset.uri.split('.').pop()?.toLowerCase().split(':')[0] ?? '';
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const supportedExtensions = ['jpg', 'jpeg', 'png', 'webp'];

    if (
      (mimeType && !supportedTypes.includes(mimeType)) ||
      (!mimeType && !supportedExtensions.includes(extension))
    ) {
      return 'Unsupported image format. Use JPEG, PNG, or WEBP.';
    }

    if (
      typeof asset.width === 'number' &&
      typeof asset.height === 'number' &&
      (asset.width < 128 || asset.height < 128)
    ) {
      return 'Image dimensions are too small. Use an image at least 128 x 128 pixels.';
    }

    if (typeof asset.fileSize === 'number' && asset.fileSize > 10 * 1024 * 1024) {
      return 'Image is too large. Choose a file smaller than 10 MB.';
    }

    return null;
  };

  const setValidatedImage = (asset: ImagePicker.ImagePickerAsset) => {
    const validationError = validateImage(asset);
    if (validationError) {
      Alert.alert('Image cannot be used', validationError);
      return;
    }
    setSelectedImage(asset);
  };

  const selectImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Gallery permission', 'Allow photo access to choose a leaf image.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        exif: false,
      });

      if (!result.canceled) setValidatedImage(result.assets[0]);
    } catch (error) {
      Alert.alert(
        'Could not open gallery',
        error instanceof Error ? error.message : 'Please try selecting a photo again.',
      );
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera permission', 'Allow camera access to photograph a leaf.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.9,
        exif: false,
      });

      if (!result.canceled) setValidatedImage(result.assets[0]);
    } catch (error) {
      Alert.alert(
        'Could not open camera',
        error instanceof Error ? error.message : 'Please try taking a photo again.',
      );
    }
  };

  const scanLeaf = async () => {
    if (!selectedImage) {
      Alert.alert('Choose a photo first', 'Take a photo or select a leaf image from your gallery.');
      return false;
    }
    if (isScanning || !currentUser) return false;

    setIsScanning(true);
    try {
      const savedImageUri = await persistScanImage(
        currentUser.id,
        selectedImage.uri,
        selectedImage.mimeType,
      );
      await new Promise<void>((resolve) => setTimeout(resolve, 1400));
      setObservations((current) => [
        {
          id: `o${Date.now()}`,
          crop: demoPrediction.crop,
          disease: `${demoPrediction.disease} · demo sample`,
          time: 'Just now',
          date: 'Today',
          status: 'Needs attention',
          confidence: demoPrediction.confidence,
          emoji: '🍅',
          imageUri: savedImageUri,
        },
        ...current,
      ]);
      return true;
    } catch (error) {
      Alert.alert(
        t('scanSaveError'),
        error instanceof Error ? error.message : t('accountStorageError'),
      );
      return false;
    } finally {
      setIsScanning(false);
    }
  };

  return {
    selectedImage,
    setSelectedImage,
    isScanning,
    selectImage,
    takePhoto,
    removeImage: () => setSelectedImage(null),
    scanLeaf,
  };
}
