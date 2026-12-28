import type { ImagePickerAsset } from 'expo-image-picker';
import { Image, Pressable, Text, View } from 'react-native';
import type { DemoPrediction, Screen } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';

interface PredictionResultScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  demoPrediction: DemoPrediction;
  selectedImage: ImagePickerAsset | null;
  onNavigate: (screen: Screen) => void;
  onClearImage: () => void;
}

export default function PredictionResultScreen({
  styles,
  t,
  demoPrediction,
  selectedImage,
  onNavigate,
  onClearImage,
}: PredictionResultScreenProps) {
  return (
    <>
      <View style={styles.resultTopBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to scanner"
          style={styles.backButton}
          onPress={() => onNavigate('scanner')}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>
        <Text style={styles.resultTopTitle}>{t('resultTitle')}</Text>
        <View style={styles.headerBalance} />
      </View>
      <View style={styles.demoLabel}>
        <Text style={styles.demoLabelIcon}>✦</Text>
        <Text style={styles.demoLabelText}>SIMULATED DEMO RESULT</Text>
      </View>
      <Text style={styles.resultIntro}>Here’s a sample plant-care card</Text>
      <View style={styles.resultPhoto}>
        {selectedImage ? (
          <Image source={{ uri: selectedImage.uri }} style={styles.resultImage} resizeMode="cover" />
        ) : (
          <View style={styles.resultPlaceholder}>
            <Text style={styles.resultPlaceholderEmoji}>🍅</Text>
            <Text style={styles.resultPlaceholderText}>Tomato leaf · sample</Text>
          </View>
        )}
        <View style={styles.photoCaption}><Text style={styles.photoCaptionText}>SAMPLE GUIDANCE</Text></View>
      </View>
      <View style={styles.resultSummary}>
        <View style={styles.resultSummaryCopy}>
          <Text style={styles.resultEyebrow}>SAMPLE CROP</Text>
          <Text style={styles.resultCrop}>{demoPrediction.crop}</Text>
          <Text style={styles.resultDisease}>{demoPrediction.disease}</Text>
        </View>
        <View style={styles.confidenceBadge}>
          <Text style={styles.confidenceValue}>{demoPrediction.confidence}%</Text>
          <Text style={styles.confidenceLabel}>DEMO confidence</Text>
        </View>
      </View>
      <View style={styles.confidenceTrack}>
        <View style={[styles.confidenceProgress, { width: `${demoPrediction.confidence}%` }]} />
      </View>
      <View style={styles.simulationNotice}>
        <Text style={styles.simulationNoticeIcon}>ⓘ</Text>
        <Text style={styles.simulationNoticeText}>
          DEMO RESULT: This is simulated sample information for demonstration purposes. It is not an actual AI diagnosis. Your selected image was not analyzed.
        </Text>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>What you might notice</Text>
        {demoPrediction.symptoms.map((item) => (
          <View style={styles.bulletRow} key={item}>
            <View style={styles.bulletDot} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Affected leaf parts · sample</Text>
        {demoPrediction.affectedParts.map((item) => (
          <View style={styles.bulletRow} key={item}>
            <View style={styles.bulletDot} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Gentle care steps</Text>
        {demoPrediction.management.map((item) => (
          <View style={styles.bulletRow} key={item}>
            <View style={[styles.bulletDot, styles.bulletDotGreen]} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => onNavigate('home')}>
        <Text style={styles.secondaryButtonLabel}>{t('backHome')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        style={styles.primaryButton}
        onPress={() => {
          onClearImage();
          onNavigate('scanner');
        }}
      >
        <Text style={styles.primaryButtonText}>{t('scanAnother')}</Text>
      </Pressable>
    </>
  );
}
