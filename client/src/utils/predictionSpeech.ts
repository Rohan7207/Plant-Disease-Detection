
import * as Speech from 'expo-speech';
import type { LanguageCode } from '../types/demo';

type SpeechInput = {
  language: LanguageCode;
  crop: string;
  disease: string;
  confidence: number;
  healthy: boolean;
  diseaseInfo: Record<string, unknown> | null;
};

const languageTags: Record<LanguageCode, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

const labels: Record<LanguageCode, {
  result: string;
  crop: string;
  diagnosis: string;
  confidence: string;
  description: string;
  symptoms: string;
  prevention: string;
  management: string;
  healthy: string;
}> = {
  en: {
    result: 'Your plant diagnosis result.',
    crop: 'Crop',
    diagnosis: 'Diagnosis',
    confidence: 'Confidence',
    description: 'Description',
    symptoms: 'Symptoms',
    prevention: 'Prevention',
    management: 'Management',
    healthy: 'The plant appears healthy.',
  },
  kn: {
    result: 'ನಿಮ್ಮ ಸಸ್ಯದ ರೋಗ ಪರೀಕ್ಷೆಯ ಫಲಿತಾಂಶ.',
    crop: 'ಬೆಳೆ',
    diagnosis: 'ರೋಗದ ವಿವರ',
    confidence: 'ವಿಶ್ವಾಸದ ಮಟ್ಟ',
    description: 'ವಿವರಣೆ',
    symptoms: 'ಲಕ್ಷಣಗಳು',
    prevention: 'ತಡೆಗಟ್ಟುವಿಕೆ',
    management: 'ನಿರ್ವಹಣೆ',
    healthy: 'ಸಸ್ಯವು ಆರೋಗ್ಯಕರವಾಗಿ ಕಾಣುತ್ತದೆ.',
  },
  hi: {
    result: 'आपके पौधे की जाँच का परिणाम।',
    crop: 'फसल',
    diagnosis: 'रोग का नाम',
    confidence: 'विश्वास स्तर',
    description: 'विवरण',
    symptoms: 'लक्षण',
    prevention: 'रोकथाम',
    management: 'उपचार और प्रबंधन',
    healthy: 'पौधा स्वस्थ दिखाई देता है।',
  },
};

function readableValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map(item => typeof item === 'string' ? item : '')
      .filter(Boolean)
      .join('. ');
  }
  return '';
}

export function speakPrediction(input: SpeechInput) {
  const { language, crop, disease, confidence, healthy, diseaseInfo } = input;
  const words = labels[language];

  const sections = [
    words.result,
    `${words.crop}: ${crop}.`,
    healthy
      ? words.healthy
      : `${words.diagnosis}: ${disease}.`,
    `${words.confidence}: ${Math.round(confidence)} percent.`,
    diseaseInfo && readableValue(diseaseInfo.description)
      ? `${words.description}: ${readableValue(diseaseInfo.description)}`
      : '',
    diseaseInfo && readableValue(diseaseInfo.symptoms)
      ? `${words.symptoms}: ${readableValue(diseaseInfo.symptoms)}`
      : '',
    diseaseInfo && readableValue(diseaseInfo.prevention)
      ? `${words.prevention}: ${readableValue(diseaseInfo.prevention)}`
      : '',
    diseaseInfo && readableValue(diseaseInfo.management)
      ? `${words.management}: ${readableValue(diseaseInfo.management)}`
      : '',
  ];

  void Speech.stop();

  Speech.speak(
    sections.filter(Boolean).join('. '),
    {
      language: languageTags[language],
      rate: 0.9,
      onDone: () => {},
    },
  );
}
