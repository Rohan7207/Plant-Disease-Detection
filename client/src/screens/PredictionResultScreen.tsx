
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Image, Pressable, Text, View } from 'react-native';
import { getDisease } from '../api/resources';
import type { ApiPrediction } from '../api/resources';
import type { LanguageCode } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';

interface PredictionResultScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  language: LanguageCode;
  prediction: ApiPrediction | null;
  selectedImage: ImagePickerAsset | null;
  onNavigate: (screen: 'home' | 'scanner' | 'history') => void;
  onClearImage: () => void;
}

const speechLocales: Record<LanguageCode, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

const speechButtonLabels: Record<LanguageCode, { listen: string; stop: string }> = {
  en: { listen: 'Listen to result', stop: 'Stop speaking' },
  kn: { listen: 'ಫಲಿತಾಂಶವನ್ನು ಕೇಳಿ', stop: 'ಮಾತು ನಿಲ್ಲಿಸಿ' },
  hi: { listen: 'परिणाम सुनें', stop: 'बोलना बंद करें' },
};

const getVoiceForLanguage = async (language: LanguageCode) => {
  const voices = await Speech.getAvailableVoicesAsync();

  const locale = speechLocales[language].toLowerCase();

  const matchingVoices = voices.filter(
    (voice) => voice.language.toLowerCase() === locale
  );

  return matchingVoices.sort((a, b) => {
    const score = (quality: string) =>
      quality === 'Enhanced' ? 2 : quality === 'Default' ? 1 : 0;

    return score(b.quality) - score(a.quality);
  })[0];
};

function getSpeechLines(value: unknown): string[] {
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }

  if (Array.isArray(value)) {
    return value
      .filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0
      )
      .map((item) => item.trim());
  }

  return [];
}

export default function PredictionResultScreen({
  styles,
  t,
  language,
  prediction,
  selectedImage,
  onNavigate,
  onClearImage,
}: PredictionResultScreenProps) {
  const [diseaseInfo, setDiseaseInfo] = useState<Record<string, unknown> | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const cropCode =
    typeof prediction?.crop === 'string'
      ? prediction.crop
      : prediction?.crop.code;

  const diseaseCode =
    typeof prediction?.disease === 'string'
      ? prediction.disease
      : prediction?.disease?.code;

  const healthy =
    prediction?.is_healthy ??
    (typeof prediction?.disease === 'object' && prediction.disease !== null
      ? prediction.disease.is_healthy
      : diseaseCode?.includes('healthy')) ??
    false;

  const cropName =
    typeof prediction?.crop === 'string'
      ? prediction.crop
      : prediction?.crop.display_name;

  const diseaseName = healthy
    ? t('healthyResult')
    : typeof prediction?.disease === 'object' && prediction.disease !== null
      ? prediction.disease.display_name
      : diseaseCode ?? t('diseaseUnknown');

  const displayDiseaseName =
    typeof diseaseInfo?.name === 'string'
      ? diseaseInfo.name
      : diseaseName;

  const diseaseLoading = Boolean(cropCode && diseaseCode && !diseaseInfo);

  useEffect(() => {
    return () => {
      void Speech.stop();
    };
  }, []);

  useEffect(() => {
    let active = true;

    if (!cropCode || !diseaseCode) {
      return () => {
        active = false;
      };
    }

    void getDisease(cropCode, diseaseCode, language)
      .then((info) => {
        if (active) {
          setDiseaseInfo(info);
        }
      })
      .catch(() => {
        if (active) {
          setDiseaseInfo(null);
        }
      });

    return () => {
      active = false;
    };
  }, [cropCode, diseaseCode, language]);

  const handleSpeak = async () => {
    if (!prediction) return;

    if (isSpeaking) {
      void Speech.stop();
      setIsSpeaking(false);
      return;
    }

    const sections: string[] = [
      `${t('predictedCrop')}: ${cropName ?? cropCode ?? t('notAvailable')}.`,
      `${t('predictionDetails')}: ${displayDiseaseName}.`,
      `${t('confidence')}: ${prediction.confidence.toFixed(1)} percent.`,
    ];

    if (typeof diseaseInfo?.scientific_name === 'string') {
      sections.push(`${diseaseInfo.scientific_name}.`);
    }

    const fields = [
      'description',
      'symptoms',
      'affected_parts',
      'prevention',
      'management',
    ] as const;

    for (const field of fields) {
      const lines = getSpeechLines(diseaseInfo?.[field]);

      if (lines.length > 0) {
        sections.push(`${t(field)}: ${lines.join('. ')}.`);
      }
    }

    if (diseaseLoading) {
      sections.push(t('loadingDiseaseInfo'));
    }

    void Speech.stop();

    const text = sections.join(' ');
    const voice = await getVoiceForLanguage(language);

    Speech.speak(text, {
      language: speechLocales[language],
      ...(voice ? { voice: voice.identifier } : {}),
      rate: 0.85,
      onStart: () => setIsSpeaking(true),
      onDone: () => setIsSpeaking(false),
      onStopped: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  };

  const navigate = (screen: 'home' | 'scanner' | 'history') => {
    void Speech.stop();
    setIsSpeaking(false);
    onNavigate(screen);
  };

  const handleScanAnother = () => {
    void Speech.stop();
    setIsSpeaking(false);
    onClearImage();
    onNavigate('scanner');
  };

  if (!prediction) {
    return (
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>{t('noPrediction')}</Text>
      </View>
    );
  }

  const quality = prediction.quality ?? {};

  const warnings = Array.isArray(quality.warnings)
    ? quality.warnings.filter((item): item is string => typeof item === 'string')
    : [];

  const timestamp = new Date(prediction.created_at);

  const dateLabel = Number.isNaN(timestamp.getTime())
    ? prediction.created_at
    : timestamp.toLocaleString();

  return (
    <>
      <View style={styles.resultTopBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('backToScanner')}
          style={styles.backButton}
          onPress={() => navigate('scanner')}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <Text style={styles.resultTopTitle}>{t('predictionResult')}</Text>
        <View style={styles.headerBalance} />
      </View>

      <View style={[styles.demoLabel, healthy ? styles.demoPill : undefined]}>
        <Text style={styles.demoLabelText}>
          {healthy ? t('healthyResult') : t('aiPrediction')}
        </Text>
      </View>

      <View style={styles.resultPhoto}>
        {selectedImage?.uri || prediction.image?.url ? (
          <Image
            source={{ uri: selectedImage?.uri ?? prediction.image?.url ?? undefined }}
            style={styles.resultImage}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.resultPlaceholder}>
            <Text style={styles.resultPlaceholderEmoji}>🌿</Text>
          </View>
        )}
      </View>

      <View style={styles.resultSummary}>
        <View style={styles.resultSummaryCopy}>
          <Text style={styles.resultEyebrow}>{t('predictedCrop')}</Text>
          <Text style={styles.resultCrop}>{cropName}</Text>

          <Text style={styles.resultDisease} numberOfLines={4}>
            {displayDiseaseName}
          </Text>

          {typeof diseaseInfo?.scientific_name === 'string' ? (
            <Text style={styles.mutedText}>
              {diseaseInfo.scientific_name}
            </Text>
          ) : null}
        </View>

        <View style={styles.confidenceBadge}>
          <Text style={styles.confidenceValue}>
            {prediction.confidence.toFixed(1)}%
          </Text>
          <Text style={styles.confidenceLabel}>{t('confidence')}</Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isSpeaking
            ? speechButtonLabels[language].stop
            : speechButtonLabels[language].listen
        }
        accessibilityState={{ selected: isSpeaking }}
        style={styles.secondaryButton}
        onPress={handleSpeak}
      >
        <Text style={styles.secondaryButtonLabel}>
          {isSpeaking
            ? speechButtonLabels[language].stop
            : `🔊 ${speechButtonLabels[language].listen}`}
        </Text>
      </Pressable>

      <View style={styles.confidenceTrack}>
        <View
          style={[
            styles.confidenceProgress,
            {
              width: `${Math.max(0, Math.min(100, prediction.confidence))}%`,
            },
          ]}
        />
      </View>

      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>{t('predictionDetails')}</Text>

        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('modelVersion')}</Text>
          <Text style={styles.batchInfoValue} numberOfLines={2}>
            {prediction.model_version ?? t('notAvailable')}
          </Text>
        </View>

        <View style={[styles.batchInfoRow, styles.batchInfoLast]}>
          <Text style={styles.batchInfoLabel}>{t('date')}</Text>
          <Text style={styles.batchInfoValue}>{dateLabel}</Text>
        </View>
      </View>

      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>{t('imageQuality')}</Text>

        <Text style={styles.detailText}>
          {quality.valid === true
            ? t('imageQualityPassed')
            : t('imageQualityNotReported')}
        </Text>

        {typeof quality.width === 'number' &&
        typeof quality.height === 'number' ? (
          <Text style={styles.detailText}>
            {quality.width} × {quality.height} px
          </Text>
        ) : null}

        {warnings.map((warning, index) => (
          <Text key={`${index}-${warning}`} style={styles.detailText}>
            • {warning}
          </Text>
        ))}
      </View>

      {prediction.top_predictions?.length ? (
        <View style={styles.detailCard}>
          <Text style={styles.detailTitle}>{t('topPredictions')}</Text>

          {prediction.top_predictions.map((item, index) => (
            <View
              key={`${item.crop}-${item.disease}-${index}`}
              style={styles.batchInfoRow}
            >
              <Text style={styles.batchInfoLabel}>
                {item.crop} · {item.disease}
              </Text>
              <Text style={styles.batchInfoValue}>
                {item.confidence.toFixed(1)}%
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {diseaseLoading ? (
        <Text style={styles.detailText}>{t('loadingDiseaseInfo')}</Text>
      ) : null}

      {diseaseInfo ? (
        <>
          {(
            [
              'description',
              'symptoms',
              'affected_parts',
              'prevention',
              'management',
            ] as const
          ).map((field) => {
            const value = diseaseInfo[field];

            if (typeof value !== 'string' && !Array.isArray(value)) {
              return null;
            }

            const lines = Array.isArray(value) ? value : [value];

            return (
              <View style={styles.detailCard} key={field}>
                <Text style={styles.detailTitle}>{t(field)}</Text>

                {lines.map((line, index) => (
                  <Text
                    style={styles.detailText}
                    key={`${field}-${index}`}
                  >
                    • {String(line)}
                  </Text>
                ))}
              </View>
            );
          })}
        </>
      ) : null}

      <Pressable
        accessibilityRole="button"
        style={styles.secondaryButton}
        onPress={() => navigate('history')}
      >
        <Text style={styles.secondaryButtonLabel}>
          {t('viewHistory')}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.primaryButton}
        onPress={handleScanAnother}
      >
        <Text style={styles.primaryButtonText}>
          {t('scanAnother')}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.secondaryButton}
        onPress={() => navigate('home')}
      >
        <Text style={styles.secondaryButtonLabel}>
          {t('backHome')}
        </Text>
      </Pressable>
    </>
  );
}
