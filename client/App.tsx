import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { File, UploadType } from 'expo-file-system';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

type PredictionResponse = {
  success: boolean;
  crop: string;
  disease: string;
  confidence: number;
  quality?: {
    warnings?: string[];
  };
  error?: {
    code?: string;
    message?: string;
  } | string;
};

type DiseaseDetails = {
  crop: string;
  disease: string;
  language: string;
  name: string;
  scientific_name?: string | null;
  description: string;
  symptoms: string[];
  affected_parts: string[];
  prevention: string[];
  management: string[];
};

type DiseaseResponse = {
  success: boolean;
  data: DiseaseDetails;
};

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:5000'
).replace(/\/$/, '');

export default function App() {
  const [selectedImage, setSelectedImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [diseaseDetails, setDiseaseDetails] = useState<DiseaseDetails | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const validateImage = (asset: ImagePicker.ImagePickerAsset) => {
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
      Alert.alert('Image cannot be scanned', validationError);
      return;
    }

    setSelectedImage(asset);
    setPrediction(null);
    setDiseaseDetails(null);
    setErrorMessage(null);
  };

  const selectImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Gallery Permission',
        'Allow photo access to select a leaf image from your gallery.',
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.9,
      exif: false,
    });

    if (!result.canceled) {
      setValidatedImage(result.assets[0]);
    }
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Camera Permission',
        'Allow camera access to photograph one clear leaf.',
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      quality: 0.9,
      exif: false,
    });

    if (!result.canceled) {
      setValidatedImage(result.assets[0]);
    }
  };

  const fetchDiseaseDetails = async (crop: string, disease: string) => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/diseases/${encodeURIComponent(crop)}/${encodeURIComponent(disease)}?language=en`,
      );

      if (!response.ok) {
        return null;
      }

      const payload = await response.json() as DiseaseResponse;
      return payload.success ? payload.data : null;
    } catch {
      return null;
    }
  };

  const scanLeaf = async () => {
    if (!selectedImage) {
      Alert.alert('No image selected', 'Take a photo or select a leaf image first.');
      return;
    }

    if (isScanning) {
      return;
    }

    setIsScanning(true);
    setErrorMessage(null);
    setPrediction(null);
    setDiseaseDetails(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);

    try {
      const mimeType = selectedImage.mimeType ??
        (selectedImage.uri.toLowerCase().endsWith('.png')
          ? 'image/png'
          : selectedImage.uri.toLowerCase().endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg');
      const imageFile = new File(selectedImage.uri);
      const uploadResult = await imageFile.upload(`${API_BASE_URL}/api/predict`, {
        httpMethod: 'POST',
        uploadType: UploadType.MULTIPART,
        fieldName: 'image',
        mimeType,
        signal: controller.signal,
      });

      let payload: PredictionResponse;
      try {
        payload = JSON.parse(uploadResult.body) as PredictionResponse;
      } catch {
        throw new Error(
          uploadResult.status >= 500
            ? 'The server encountered an error. Please try again.'
            : 'The server returned an unexpected response.',
        );
      }

      if (uploadResult.status < 200 || uploadResult.status >= 300 || !payload.success) {
        if (payload.error && typeof payload.error === 'object') {
          throw new Error(payload.error.message ?? 'The image could not be scanned.');
        }
        throw new Error(typeof payload.error === 'string' ? payload.error : 'The image could not be scanned.');
      }

      setPrediction(payload);
      const details = await fetchDiseaseDetails(payload.crop, payload.disease);
      setDiseaseDetails(details);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        setErrorMessage('The scan timed out. Check your connection and try again.');
      } else if (error instanceof Error) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Unable to connect to the server. Check your network and try again.');
      }
    } finally {
      clearTimeout(timeoutId);
      setIsScanning(false);
    }
  };

  const removeImage = () => {
    setSelectedImage(null);
    setPrediction(null);
    setDiseaseDetails(null);
    setErrorMessage(null);
  };

  const normalizedDisease = prediction?.disease?.replace(/[_\s-]/g, '').toLowerCase() ?? '';
  const isHealthy = normalizedDisease.includes('healthy');

  if (isScanning) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <View style={styles.loadingScreen}>
          <View style={styles.loadingIcon}>
            <Text style={styles.loadingLeaf}>🌿</Text>
          </View>
          <ActivityIndicator size="large" color="#173F35" />
          <Text style={styles.loadingTitle}>Scanning leaf</Text>
          <Text style={styles.loadingText}>
            Checking image quality and analyzing patterns...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (prediction) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.resultHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to scanner"
              style={styles.iconButton}
              onPress={() => setPrediction(null)}
            >
              <Text style={styles.iconButtonText}>‹</Text>
            </Pressable>
            <Text style={styles.headerTitle}>Scan result</Text>
            <View style={styles.iconButtonSpacer} />
          </View>

          <View style={styles.resultImageCard}>
            {selectedImage && (
              <Image source={{ uri: selectedImage.uri }} style={styles.resultImage} />
            )}
            <View
              style={[
                styles.statusPill,
                isHealthy ? styles.healthyPill : styles.diseasePill,
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  isHealthy ? styles.healthyText : styles.diseaseText,
                ]}
              >
                {isHealthy ? 'Healthy' : 'Disease detected'}
              </Text>
            </View>
          </View>

          <View style={styles.resultSummary}>
            <View style={styles.summaryText}>
              <Text style={styles.resultLabel}>Crop</Text>
              <Text style={styles.cropName}>{prediction.crop}</Text>
              <Text style={styles.diseaseName}>
                {diseaseDetails?.name ?? prediction.disease.replace(/_/g, ' ')}
              </Text>
            </View>
            {typeof prediction.confidence === 'number' && (
              <View style={styles.confidenceBadge}>
                <Text style={styles.confidenceValue}>{prediction.confidence.toFixed(1)}%</Text>
                <Text style={styles.confidenceLabel}>confidence</Text>
              </View>
            )}
          </View>

          {diseaseDetails ? (
            <>
              {diseaseDetails.description && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>About</Text>
                  <Text style={styles.detailText}>{diseaseDetails.description}</Text>
                </View>
              )}

              {diseaseDetails.symptoms?.length > 0 && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Symptoms</Text>
                  {diseaseDetails.symptoms.map((item) => (
                    <Text key={item} style={styles.bulletText}>•  {item}</Text>
                  ))}
                </View>
              )}

              {diseaseDetails.affected_parts?.length > 0 && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Affected parts</Text>
                  {diseaseDetails.affected_parts.map((item) => (
                    <Text key={item} style={styles.bulletText}>•  {item}</Text>
                  ))}
                </View>
              )}

              {diseaseDetails.prevention?.length > 0 && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Prevention</Text>
                  {diseaseDetails.prevention.map((item) => (
                    <Text key={item} style={styles.bulletText}>•  {item}</Text>
                  ))}
                </View>
              )}

              {diseaseDetails.management?.length > 0 && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailTitle}>Management</Text>
                  {diseaseDetails.management.map((item) => (
                    <Text key={item} style={styles.bulletText}>•  {item}</Text>
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.detailCard}>
              <Text style={styles.detailTitle}>Additional information unavailable</Text>
              <Text style={styles.detailText}>
                The backend did not return disease guidance for this result.
              </Text>
            </View>
          )}

          <View style={styles.warningCard}>
            <Text style={styles.warningText}>
              AI predictions are decision support, not a substitute for expert field assessment.
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            style={styles.primaryButton}
            onPress={() => setPrediction(null)}
          >
            <Text style={styles.primaryButtonText}>Scan another leaf</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topHeader}>
          <View>
            <Text style={styles.appEyebrow}>LEAF SCANNER</Text>
            <Text style={styles.screenTitle}>Check your plant</Text>
          </View>
          <View style={styles.leafBadge}>
            <Text style={styles.leafBadgeText}>🌿</Text>
          </View>
        </View>

        <View style={styles.captureCard}>
          {selectedImage ? (
            <Image
              source={{ uri: selectedImage.uri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          ) : (
            <View style={styles.emptyPreview}>
              <View style={styles.emptyIcon}>
                <Text style={styles.emptyIconText}>🌱</Text>
              </View>
              <Text style={styles.emptyTitle}>Add a clear leaf photo</Text>
              <Text style={styles.emptyText}>
                Use good lighting and keep the leaf in focus.
              </Text>
            </View>
          )}

          {selectedImage && (
            <View style={styles.previewActions}>
              <Pressable
                accessibilityRole="button"
                style={styles.previewAction}
                onPress={takePhoto}
              >
                <Text style={styles.previewActionText}>Retake</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={styles.previewActionMuted}
                onPress={removeImage}
              >
                <Text style={styles.previewActionMutedText}>Remove</Text>
              </Pressable>
            </View>
          )}
        </View>

        {!selectedImage ? (
          <View style={styles.captureActions}>
            <Pressable
              accessibilityRole="button"
              style={styles.primaryButton}
              onPress={takePhoto}
            >
              <Text style={styles.primaryButtonText}>Open camera</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.secondaryButton}
              onPress={selectImage}
            >
              <Text style={styles.secondaryButtonText}>Choose from gallery</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            style={styles.primaryButton}
            onPress={scanLeaf}
          >
            <Text style={styles.primaryButtonText}>Scan leaf</Text>
          </Pressable>
        )}

        {errorMessage && (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Scan unsuccessful</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
            {selectedImage && (
              <Pressable
                accessibilityRole="button"
                style={styles.retryButton}
                onPress={scanLeaf}
              >
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.tipsCard}>
          <Text style={styles.tipsTitle}>For a better result</Text>
          <Text style={styles.tipText}>• Photograph one clear leaf</Text>
          <Text style={styles.tipText}>• Use bright, natural lighting</Text>
          <Text style={styles.tipText}>• Avoid blur and strong shadows</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F6F8F3',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 40,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  appEyebrow: {
    color: '#6F7F75',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  screenTitle: {
    color: '#173F35',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 4,
  },
  leafBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E2EFDF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leafBadgeText: {
    fontSize: 24,
  },
  captureCard: {
    height: 390,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4EAE5',
  },
  emptyPreview: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  emptyIcon: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#EDF5EA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyIconText: {
    fontSize: 44,
  },
  emptyTitle: {
    color: '#173F35',
    fontSize: 20,
    fontWeight: '800',
  },
  emptyText: {
    color: '#748078',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
  },
  previewImage: {
    width: '100%',
    height: 330,
    backgroundColor: '#111827',
  },
  previewActions: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    gap: 8,
  },
  previewAction: {
    backgroundColor: '#173F35',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  previewActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  previewActionMuted: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CCD6CE',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  previewActionMutedText: {
    color: '#52615A',
    fontSize: 14,
    fontWeight: '700',
  },
  captureActions: {
    marginTop: 16,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: '#173F35',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryButton: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#B9C7BD',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  secondaryButtonText: {
    color: '#173F35',
    fontSize: 16,
    fontWeight: '800',
  },
  tipsCard: {
    borderRadius: 18,
    backgroundColor: '#EDF4E9',
    marginTop: 18,
    padding: 18,
  },
  tipsTitle: {
    color: '#173F35',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 8,
  },
  tipText: {
    color: '#59675F',
    fontSize: 14,
    lineHeight: 23,
  },
  errorCard: {
    backgroundColor: '#FFF1EF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F3C9C2',
    padding: 16,
    marginTop: 16,
  },
  errorTitle: {
    color: '#8A3428',
    fontSize: 16,
    fontWeight: '800',
  },
  errorText: {
    color: '#7A514A',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  retryButtonText: {
    color: '#8A3428',
    fontSize: 14,
    fontWeight: '800',
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  loadingIcon: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#E3EFE0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  loadingLeaf: {
    fontSize: 52,
  },
  loadingTitle: {
    color: '#173F35',
    fontSize: 24,
    fontWeight: '800',
    marginTop: 18,
  },
  loadingText: {
    color: '#748078',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
  },
  resultHeader: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E1E7E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonText: {
    color: '#173F35',
    fontSize: 30,
    lineHeight: 32,
  },
  iconButtonSpacer: {
    width: 40,
  },
  headerTitle: {
    color: '#173F35',
    fontSize: 18,
    fontWeight: '800',
  },
  resultImageCard: {
    height: 300,
    borderRadius: 24,
    overflow: 'hidden',
    marginTop: 12,
  },
  resultImage: {
    width: '100%',
    height: '100%',
  },
  statusPill: {
    position: 'absolute',
    left: 14,
    bottom: 14,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  healthyPill: {
    backgroundColor: '#E8F5E6',
  },
  diseasePill: {
    backgroundColor: '#FFF0EE',
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  healthyText: {
    color: '#2D6A43',
  },
  diseaseText: {
    color: '#9A4A3E',
  },
  resultSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 20,
  },
  summaryText: {
    flex: 1,
    paddingRight: 12,
  },
  resultLabel: {
    color: '#7C8981',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  cropName: {
    color: '#173F35',
    fontSize: 20,
    fontWeight: '800',
    marginTop: 3,
  },
  diseaseName: {
    color: '#52615A',
    fontSize: 15,
    marginTop: 3,
  },
  confidenceBadge: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: '#E5EFE1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confidenceValue: {
    color: '#173F35',
    fontSize: 17,
    fontWeight: '800',
  },
  confidenceLabel: {
    color: '#748078',
    fontSize: 10,
  },
  detailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5EAE6',
    padding: 16,
    marginBottom: 12,
  },
  detailTitle: {
    color: '#173F35',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 8,
  },
  detailText: {
    color: '#59675F',
    fontSize: 14,
    lineHeight: 21,
  },
  bulletText: {
    color: '#59675F',
    fontSize: 14,
    lineHeight: 22,
  },
  warningCard: {
    backgroundColor: '#FFF7DF',
    borderRadius: 14,
    padding: 14,
    marginTop: 4,
  },
  warningText: {
    color: '#715F35',
    fontSize: 13,
    lineHeight: 19,
  },
});