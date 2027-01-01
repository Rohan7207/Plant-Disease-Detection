import type { ImagePickerAsset } from 'expo-image-picker';
import type { ReactNode } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import type { AppStyles } from '../theme/appStyles';
import AppButton from '../components/common/AppButton';
import type { Batch, CropCatalogItem, Plant } from '../types/demo';

interface ScannerScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  selectedImage: ImagePickerAsset | null;
  onTakePhoto: () => void;
  onSelectImage: () => void;
  onRemoveImage: () => void;
  onScan: () => void;
  capabilitiesLoading: boolean;
  capabilitiesError: string;
  modelVersion: string;
  classCount: number;
  supportedCrops: string[];
  cropCatalog: CropCatalogItem[];
  selectedCropCode: string;
  cropLocked: boolean;
  cropSupported: boolean;
  onSelectCrop: (code: string) => void;
  plants: Plant[];
  batches: Batch[];
  plantId: string | null;
  batchId: string | null;
  onSelectPlant: (id: string | null) => void;
  onSelectBatch: (id: string | null) => void;
  onRetryCapabilities: () => void;
}

export default function ScannerScreen({
  styles,
  t,
  renderHeader,
  selectedImage,
  onTakePhoto,
  onSelectImage,
  onRemoveImage,
  onScan,
  capabilitiesLoading,
  capabilitiesError,
  modelVersion,
  classCount,
  supportedCrops,
  cropCatalog,
  selectedCropCode,
  cropLocked,
  cropSupported,
  onSelectCrop,
  plants,
  batches,
  plantId,
  batchId,
  onSelectPlant,
  onSelectBatch,
  onRetryCapabilities,
}: ScannerScreenProps) {
  return (
    <>
      {renderHeader(t('scannerTitle'), t('scan').toLocaleUpperCase())}
      <Text style={styles.welcomeNote}>{t('scannerSub')}</Text>
      <View style={styles.scannerInfo}>
        <View style={styles.scannerInfoIcon}><Text style={styles.scannerInfoEmoji}>✨</Text></View>
        <View style={styles.scannerInfoCopy}>
          <Text style={styles.scannerInfoTitle}>{t('modelSupport')}</Text>
          <Text style={styles.scannerInfoText}>{capabilitiesLoading ? t('loadingModelInfo') : capabilitiesError || `${modelVersion} · ${classCount} ${t('classes')}`}</Text>
        </View>
      </View>
      {capabilitiesError ? <AppButton accessibilityRole="button" style={styles.secondaryButton} onPress={onRetryCapabilities}><Text style={styles.secondaryButtonLabel}>{t('retry')}</Text></AppButton> : null}
      <Text style={styles.tipsTitle}>{t('chooseCrop')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {supportedCrops.map((code) => {
          const label = cropCatalog.find((crop) => crop.id === code)?.name ?? code;
          return <AppButton key={code} disabled={cropLocked} accessibilityRole="button" accessibilityState={{ selected: selectedCropCode === code, disabled: cropLocked }} style={[styles.filterChip, selectedCropCode === code && styles.filterChipActive, cropLocked && { opacity: 0.65 }]} onPress={() => onSelectCrop(code)}><Text style={[styles.filterChipText, selectedCropCode === code && styles.filterChipTextActive]}>{label}</Text></AppButton>;
        })}
      </ScrollView>
        
      <Text
        accessibilityRole="alert"
        style={styles.persistenceWarning}
      >
        {t('cropSelectionWarning')}
      </Text>

      {!capabilitiesLoading && supportedCrops.length === 0 ? <Text accessibilityRole="alert" style={styles.persistenceWarning}>{t('modelInfoUnavailable')}</Text> : null}
      <Text style={styles.tipsTitle}>{t('associatePlantOrBatch')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        <AppButton accessibilityRole="button" accessibilityState={{ selected: !plantId && !batchId }} style={[styles.filterChip, !plantId && !batchId && styles.filterChipActive]} onPress={() => { onSelectPlant(null); onSelectBatch(null); }}><Text style={styles.filterChipText}>{t('noAssociation')}</Text></AppButton>
        {plants.map((plant) => <AppButton key={plant.id} accessibilityRole="button" accessibilityState={{ selected: plantId === plant.id }} style={[styles.filterChip, plantId === plant.id && styles.filterChipActive]} onPress={() => onSelectPlant(plant.id)}><Text style={styles.filterChipText}>{plant.name}</Text></AppButton>)}
        {batches.map((batch) => <AppButton key={batch.id} accessibilityRole="button" accessibilityState={{ selected: batchId === batch.id }} style={[styles.filterChip, batchId === batch.id && styles.filterChipActive]} onPress={() => onSelectBatch(batch.id)}><Text style={styles.filterChipText}>{batch.name}</Text></AppButton>)}
      </ScrollView>
      <View style={styles.captureCard}>
        {selectedImage ? (
          <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
        ) : (
          <View style={styles.emptyPreview}>
            <View style={styles.emptyHalo}><Text style={styles.emptyLeaf}>🌿</Text></View>
            <Text style={styles.emptyTitle}>{t('leafFrameTitle')}</Text>
            <Text style={styles.emptyText}>{t('leafFrameHint')}</Text>
            <View style={styles.frameCorners}>
              <View style={[styles.frameCorner, styles.frameTopLeft]} />
              <View style={[styles.frameCorner, styles.frameTopRight]} />
              <View style={[styles.frameCorner, styles.frameBottomLeft]} />
              <View style={[styles.frameCorner, styles.frameBottomRight]} />
            </View>
          </View>
        )}
        {selectedImage ? (
          <View style={styles.previewControls}>
            <AppButton accessibilityRole="button" style={styles.smallAction} onPress={onTakePhoto}>
              <Text style={styles.smallActionText}>{t('retake')}</Text>
            </AppButton>
            <AppButton accessibilityRole="button" style={styles.smallAction} onPress={onSelectImage}>
              <Text style={styles.smallActionText}>{t('replace')}</Text>
            </AppButton>
            <AppButton accessibilityRole="button" style={styles.smallActionGhost} onPress={onRemoveImage}>
              <Text style={styles.smallActionGhostText}>{t('remove')}</Text>
            </AppButton>
          </View>
        ) : null}
      </View>
      {!selectedImage ? (
        <View style={styles.pickerActions}>
          <AppButton accessibilityRole="button" style={styles.primaryButton} onPress={onTakePhoto}>
            <Text style={styles.actionIcon}>◉</Text>
            <Text style={styles.primaryButtonText}>{t('camera')}</Text>
          </AppButton>
          <AppButton accessibilityRole="button" style={styles.secondaryButton} onPress={onSelectImage}>
            <Text style={styles.secondaryButtonText}>▧</Text>
            <Text style={styles.secondaryButtonLabel}>{t('gallery')}</Text>
          </AppButton>
        </View>
      ) : (
        <AppButton accessibilityRole="button" disabled={!cropSupported || capabilitiesLoading || Boolean(capabilitiesError)} style={[styles.primaryButton, (!cropSupported || capabilitiesLoading || Boolean(capabilitiesError)) && { opacity: 0.55 }]} onPress={onScan}>
          <Text style={styles.actionIcon}>✦</Text>
          <Text style={styles.primaryButtonText}>{t('scanNow')}</Text>
        </AppButton>
      )}
      <View style={styles.tipsCard}>
        <Text style={styles.tipsTitle}>{t('tips')}</Text>
        <Text style={styles.tipText}>•  {t('tipOne')}</Text>
        <Text style={styles.tipText}>•  {t('tipTwo')}</Text>
        <Text style={styles.tipText}>•  {t('tipThree')}</Text>
      </View>
      {!capabilitiesError && supportedCrops.length > 0 && !supportedCrops.includes(selectedCropCode) ? <Text accessibilityRole="alert" style={styles.persistenceWarning}>{t('unsupportedCropText')}</Text> : null}
    </>
  );
}
