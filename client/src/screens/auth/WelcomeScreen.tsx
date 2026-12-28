import { Pressable, Text, View } from 'react-native';
import type { AppStyles } from '../../navigation/AppNavigator';
import type { LanguageCode } from '../../types/demo';
import type { languageOptions } from '../../i18n/translations';

interface WelcomeScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  languages: typeof languageOptions;
  language: LanguageCode;
  authError: string;
  authBusy: boolean;
  onChooseLanguage: (language: LanguageCode) => void;
  onShowLogin: () => void;
  onShowSignup: () => void;
}

export default function WelcomeScreen({
  styles,
  t,
  languages,
  language,
  authError,
  authBusy,
  onChooseLanguage,
  onShowLogin,
  onShowSignup,
}: WelcomeScreenProps) {
  return (
    <>
      <View style={styles.authBrand}>
        <View style={styles.authBrandMark}><Text style={styles.authBrandLeaf}>🌿</Text></View>
        <Text style={styles.authBrandName}>{t('brand')}</Text>
      </View>
      <View style={styles.authWelcomeCard}>
        <View style={styles.authIllustration}>
          <View style={styles.authIllustrationSun} />
          <Text style={styles.authIllustrationPlant}>🪴</Text>
          <Text style={styles.authIllustrationLeaf}>🍃</Text>
        </View>
        <Text style={styles.authWelcomeTitle}>{t('authWelcome')}</Text>
        <Text style={styles.authHeadline}>{t('authHeadline')}</Text>
        <Text style={styles.authSubtitle}>{t('authSubtitle')}</Text>
      </View>
      <View style={styles.authLanguageBlock}>
        <Text style={styles.authSectionLabel}>{t('chooseLanguage')}</Text>
        <LanguageOptions
          styles={styles}
          languages={languages}
          language={language}
          onChooseLanguage={onChooseLanguage}
        />
      </View>
      {authError ? <Text style={styles.authError}>{authError}</Text> : null}
      <Pressable accessibilityRole="button" disabled={authBusy} style={styles.authPrimaryButton} onPress={onShowLogin}>
        <Text style={styles.authPrimaryButtonText}>{t('loginAction')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={authBusy} style={styles.authSecondaryButton} onPress={onShowSignup}>
        <Text style={styles.authSecondaryButtonText}>{t('signupAction')}</Text>
      </Pressable>
      <Text style={styles.authDemoNote}>{t('authDemoNote')}</Text>
    </>
  );
}

export function LanguageOptions({
  styles,
  languages,
  language,
  onChooseLanguage,
}: Pick<WelcomeScreenProps, 'styles' | 'languages' | 'language' | 'onChooseLanguage'>) {
  return (
    <View style={styles.authLanguageOptions}>
      {languages.map((item) => (
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: language === item.code }}
          key={item.code}
          style={[styles.authLanguageOption, language === item.code && styles.authLanguageOptionSelected]}
          onPress={() => onChooseLanguage(item.code)}
        >
          <Text style={[styles.authLanguageText, language === item.code && styles.authLanguageTextSelected]}>
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
