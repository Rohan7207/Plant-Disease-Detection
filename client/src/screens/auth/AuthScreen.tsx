import { ActivityIndicator, KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { AuthFormValues, AuthScreen as AuthScreenMode } from '../../context/AuthContext';
import type { AppStyles } from '../../navigation/AppNavigator';
import type { LanguageCode } from '../../types/demo';
import type { languageOptions } from '../../i18n/translations';
import type { AuthFormScreenProps } from './AuthFormScreen';
import LoginScreen from './LoginScreen';
import SignupScreen from './SignupScreen';
import WelcomeScreen, { LanguageOptions } from './WelcomeScreen';

interface AuthScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  isAppReady: boolean;
  authScreen: AuthScreenMode;
  authBusy: boolean;
  authError: string;
  authForm: AuthFormValues;
  setAuthForm: React.Dispatch<React.SetStateAction<AuthFormValues>>;
  language: LanguageCode;
  languages: typeof languageOptions;
  onChooseLanguage: (language: LanguageCode) => void;
  onSetAuthScreen: (screen: AuthScreenMode) => void;
  onSubmit: () => void;
}

export default function AuthScreen({
  styles,
  t,
  isAppReady,
  authScreen,
  authBusy,
  authError,
  authForm,
  setAuthForm,
  language,
  languages,
  onChooseLanguage,
  onSetAuthScreen,
  onSubmit,
}: AuthScreenProps) {
  const onBack = () => {
    onSetAuthScreen('welcome');
  };
  const onSwitchMode = () => {
    onSetAuthScreen(authScreen === 'signup' ? 'login' : 'signup');
  };

  return (
    <SafeAreaView style={[styles.safeArea, styles.authSafeArea]}>
      <StatusBar style="dark" />
      {!isAppReady ? (
        <KeyboardAvoidingView style={styles.authLoading} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ActivityIndicator size="large" color="#1D503D" />
          <Text style={styles.authLoadingText}>{t('loading')}</Text>
        </KeyboardAvoidingView>
      ) : (
        <KeyboardAvoidingView style={styles.authKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.authContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {authScreen === 'welcome' ? (
              <WelcomeScreen
                styles={styles}
                t={t}
                languages={languages}
                language={language}
                authError={authError}
                authBusy={authBusy}
                onChooseLanguage={onChooseLanguage}
                onShowLogin={() => { onSetAuthScreen('login'); }}
                onShowSignup={() => { onSetAuthScreen('signup'); }}
              />
            ) : (
              <><AuthForm
                mode={authScreen}
                styles={styles}
                t={t}
                authBusy={authBusy}
                authError={authError}
                form={authForm}
                setForm={setAuthForm}
                onSubmit={onSubmit}
                onBack={onBack}
                onSwitchMode={onSwitchMode}
              /><WelcomeScreenLanguage
                styles={styles}
                t={t}
                languages={languages}
                language={language}
                onChooseLanguage={onChooseLanguage}
              /></>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

function WelcomeScreenLanguage(props: {
  styles: AppStyles;
  t: (key: string) => string;
  languages: typeof languageOptions;
  language: LanguageCode;
  onChooseLanguage: (language: LanguageCode) => void;
}) {
  return (
    <View style={props.styles.authLanguageBlock}>
      <Text style={props.styles.authSectionLabel}>{props.t('language')}</Text>
      <LanguageOptions {...props} />
    </View>
  );
}

function AuthForm({ mode, ...formProps }: Omit<AuthFormScreenProps, 'mode'> & { mode: 'login' | 'signup' }) {
  return mode === 'login'
    ? <LoginScreen {...formProps} />
    : <SignupScreen {...formProps} />;
}
