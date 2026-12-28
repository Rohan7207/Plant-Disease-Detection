import type { Dispatch, SetStateAction } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import type { AuthFormValues } from '../../context/AuthContext';
import type { AppStyles } from '../../navigation/AppNavigator';
import { palette } from '../../theme/tokens';

export interface AuthFormScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  mode: 'login' | 'signup';
  authBusy: boolean;
  authError: string;
  form: AuthFormValues;
  setForm: Dispatch<SetStateAction<AuthFormValues>>;
  onSubmit: () => void;
  onBack: () => void;
  onSwitchMode: () => void;
}

export default function AuthFormScreen({
  styles,
  t,
  mode,
  authBusy,
  authError,
  form,
  setForm,
  onSubmit,
  onBack,
  onSwitchMode,
}: AuthFormScreenProps) {
  const isSignup = mode === 'signup';
  const renderInput = (field: keyof AuthFormValues, label: string, placeholder: string) => (
    <View style={styles.authInputGroup} key={field}>
      <Text style={styles.authInputLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={field === 'email' || field === 'password' || field === 'confirmPassword' ? 'none' : 'words'}
        autoComplete={field === 'fullName' ? 'name' : field === 'email' ? 'email' : 'off'}
        keyboardType={field === 'email' ? 'email-address' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        returnKeyType={field === 'confirmPassword' || (!isSignup && field === 'password') ? 'done' : 'next'}
        secureTextEntry={field === 'password' || field === 'confirmPassword'}
        style={styles.authInput}
        textContentType={field === 'fullName' ? 'name' : field === 'email' ? 'emailAddress' : 'none'}
        value={form[field]}
        onChangeText={(value) => setForm((current) => ({ ...current, [field]: value }))}
        onSubmitEditing={() => {
          if (field === 'confirmPassword' || (!isSignup && field === 'password')) onSubmit();
        }}
      />
    </View>
  );

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('backHome')} style={styles.authBackButton} onPress={onBack}>
        <Text style={styles.authBackText}>‹</Text>
        <Text style={styles.authBackLabel}>{t('authWelcome')}</Text>
      </Pressable>
      <View style={styles.authFormHeader}>
        <View style={styles.authBrandMark}><Text style={styles.authBrandLeaf}>🌿</Text></View>
        <Text style={styles.authFormTitle}>{isSignup ? t('signupTitle') : t('loginTitle')}</Text>
        <Text style={styles.authFormSubtitle}>{t('authSubtitle')}</Text>
      </View>
      <View style={styles.authFormCard}>
        {isSignup ? renderInput('fullName', t('fullName'), t('fullName')) : null}
        {renderInput('email', t('email'), 'name@example.com')}
        {renderInput('password', t('password'), '••••••••')}
        {isSignup ? renderInput('confirmPassword', t('confirmPassword'), '••••••••') : null}
        {authError ? <Text accessibilityRole="alert" style={styles.authError}>{authError}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: authBusy }}
          disabled={authBusy}
          style={[styles.authPrimaryButton, authBusy && styles.authButtonDisabled]}
          onPress={onSubmit}
        >
          {authBusy
            ? <ActivityIndicator color={palette.white} />
            : <Text style={styles.authPrimaryButtonText}>{isSignup ? t('createAccount') : t('loginAction')}</Text>}
        </Pressable>
        <View style={styles.authSwitchRow}>
          <Text style={styles.authSwitchText}>{isSignup ? t('haveAccount') : t('noAccount')}</Text>
          <Pressable accessibilityRole="button" onPress={onSwitchMode}>
            <Text style={styles.authSwitchAction}>{isSignup ? t('loginAction') : t('signupAction')}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={styles.authDemoNote}>{t('authDemoNote')}</Text>
    </>
  );
}
