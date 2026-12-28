import type { ImagePickerAsset } from 'expo-image-picker';
import type { ReactNode } from 'react';
import { Image, Text, View } from 'react-native';
import type { AppStyles } from '../navigation/AppNavigator';
import AppButton from '../components/common/AppButton';

interface ScannerScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
  selectedImage: ImagePickerAsset | null;
  onTakePhoto: () => void;
  onSelectImage: () => void;
  onRemoveImage: () => void;
  onScan: () => void;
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
}: ScannerScreenProps) {
  return (
    <>
      {renderHeader(t('scannerTitle'), 'YOUR LEAF CHECK')}
      <Text style={styles.welcomeNote}>{t('scannerSub')}</Text>
      <View style={styles.scannerInfo}>
        <View style={styles.scannerInfoIcon}><Text style={styles.scannerInfoEmoji}>✨</Text></View>
        <View style={styles.scannerInfoCopy}>
          <Text style={styles.scannerInfoTitle}>A calm, simple check-in</Text>
          <Text style={styles.scannerInfoText}>Your photo stays on this device and is never analyzed or uploaded.</Text>
        </View>
      </View>
      <View style={styles.captureCard}>
        {selectedImage ? (
          <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
        ) : (
          <View style={styles.emptyPreview}>
            <View style={styles.emptyHalo}><Text style={styles.emptyLeaf}>🌿</Text></View>
            <Text style={styles.emptyTitle}>A little leaf goes a long way</Text>
            <Text style={styles.emptyText}>Place one leaf in the frame and make sure it is in focus.</Text>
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
        <AppButton accessibilityRole="button" style={styles.primaryButton} onPress={onScan}>
          <Text style={styles.actionIcon}>✦</Text>
          <Text style={styles.primaryButtonText}>{t('scanNow')}</Text>
        </AppButton>
      )}
      <View style={styles.tipsCard}>
        <Text style={styles.tipsTitle}>{t('tips')}</Text>
        <Text style={styles.tipText}>•  Capture one clear leaf</Text>
        <Text style={styles.tipText}>•  Use natural lighting and keep the leaf in focus</Text>
        <Text style={styles.tipText}>•  Avoid blur and excessive background</Text>
      </View>
      <Text style={styles.localNotice}>DEMO MODE  ·  A fixed sample result is shown. No AI model analyzes your photo.</Text>
    </>
  );
}
