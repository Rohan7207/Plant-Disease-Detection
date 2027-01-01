
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { getDisease, getPrediction, type ApiPrediction } from '../api/resources';
import type { Observation, LanguageCode } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';

interface PredictionDetailScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  observation: Observation;
  language: LanguageCode;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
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

export default function PredictionDetailScreen({
  styles,
  t,
  observation,
  language,
  renderHeader,
}: PredictionDetailScreenProps) {
  const requestId = observation.predictionId ?? observation.id;
  const requestKey = `${requestId}:${language}`;

  const [detailState, setDetailState] = useState<{
    key: string;
    prediction: ApiPrediction | null;
    diseaseInfo: Record<string, unknown> | null;
    error: string;
    loading: boolean;
  }>({
    key: '',
    prediction: null,
    diseaseInfo: null,
    error: '',
    loading: true,
  });

  const currentState =
    detailState.key === requestKey
      ? detailState
      : {
          key: requestKey,
          prediction: null,
          diseaseInfo: null,
          error: '',
          loading: true,
        };

  const { prediction, diseaseInfo, error, loading } = currentState;
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      void Speech.stop();
    };
  }, []);

  useEffect(() => {
    let active = true;

    void getPrediction(requestId)
      .then(async (result) => {
        if (!active) return;

        let info: Record<string, unknown> | null = null;

        if (result) {
          const cropCode =
            typeof result.crop === 'string'
              ? result.crop
              : result.crop.code;

          const diseaseCode =
            typeof result.disease === 'string'
              ? result.disease
              : result.disease?.code;

          if (cropCode && diseaseCode) {
            try {
              info = await getDisease(cropCode, diseaseCode, language);
            } catch {
              info = null;
            }
          }
        }

        if (active) {
          setDetailState({
            key: requestKey,
            prediction: result,
            diseaseInfo: info,
            error: '',
            loading: false,
          });
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setDetailState({
            key: requestKey,
            prediction: null,
            diseaseInfo: null,
            error:
              cause instanceof Error
                ? cause.message
                : t('networkError'),
            loading: false,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [requestId, requestKey, language, t]);

  const crop = prediction
    ? typeof prediction.crop === 'string'
      ? prediction.crop
      : prediction.crop.display_name
    : observation.crop;

  const disease = prediction
    ? typeof prediction.disease === 'string'
      ? prediction.disease
      : prediction.disease?.display_name ?? t('diseaseUnknown')
    : observation.disease;

  const healthy = prediction?.is_healthy ?? observation.isHealthy ?? false;

  const displayDiseaseName =
    typeof diseaseInfo?.name === 'string'
      ? diseaseInfo.name
      : healthy
        ? t('healthyResult')
        : disease;

  const confidence = prediction?.confidence ?? observation.confidence;

  const quality = prediction?.quality ?? {};
  const timestamp = prediction ? new Date(prediction.created_at) : null;

  const date =
    timestamp && !Number.isNaN(timestamp.getTime())
      ? timestamp.toLocaleString()
      : observation.time;

  const detailImage = prediction?.image?.url ?? observation.imageUri;

  const handleSpeak = async () => {
    if (isSpeaking) {
      void Speech.stop();
      setIsSpeaking(false);
      return;
    }

    const sections: string[] = [
      `${t('predictedCrop')}: ${crop}.`,
      `${t('predictionDetails')}: ${displayDiseaseName}.`,
      `${t('confidence')}: ${confidence.toFixed(1)} percent.`,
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

  return (
    <>
      {renderHeader(
        t('observationDetails'),
        t('predictionHistory').toLocaleUpperCase()
      )}

      {detailImage ? (
        <Image
          source={{ uri: detailImage }}
          style={styles.detailObservationImage}
          resizeMode="cover"
        />
      ) : null}

      <View style={styles.detailHero}>
        <Text style={styles.detailHeroEmoji}>{observation.emoji}</Text>
        <Text style={styles.detailHeroName}>{crop}</Text>
        <Text style={styles.detailHeroCaption}>
          {displayDiseaseName}
        </Text>

        <View style={styles.demoPill}>
          <Text style={styles.demoPillText}>
            {healthy ? t('healthyResult') : t('aiPrediction')}
          </Text>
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

      {loading ? (
        <ActivityIndicator
          accessibilityLabel={t('loading')}
          color="#1D503D"
        />
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" style={styles.persistenceWarning}>
          {error}
        </Text>
      ) : null}

      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>
          {t('predictionDetails')}
        </Text>

        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('date')}</Text>
          <Text style={styles.batchInfoValue}>{date}</Text>
        </View>

        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('confidence')}</Text>
          <Text style={styles.batchInfoValue}>
            {confidence.toFixed(1)}%
          </Text>
        </View>

        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('modelVersion')}</Text>
          <Text style={styles.batchInfoValue}>
            {prediction?.model_version ??
              observation.modelVersion ??
              t('notAvailable')}
          </Text>
        </View>

        <View style={styles.batchInfoRow}>
          <Text style={styles.batchInfoLabel}>{t('status')}</Text>
          <Text style={styles.batchInfoValue}>
            {healthy ? t('healthyResult') : t('attention')}
          </Text>
        </View>

        {prediction?.plant?.name || prediction?.crop_batch?.name ? (
          <View style={[styles.batchInfoRow, styles.batchInfoLast]}>
            <Text style={styles.batchInfoLabel}>
              {t('association')}
            </Text>
            <Text style={styles.batchInfoValue}>
              {prediction.plant?.name ?? prediction.crop_batch?.name}
            </Text>
          </View>
        ) : null}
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
      </View>

      {prediction?.top_predictions?.length ? (
        <View style={styles.detailCard}>
          <Text style={styles.detailTitle}>
            {t('topPredictions')}
          </Text>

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

      {diseaseInfo
        ? (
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
          })
        : null}
    </>
  );
}
