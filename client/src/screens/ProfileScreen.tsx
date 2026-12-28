import type { ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { DemoUser, LanguageCode } from '../types/demo';
import type { AppStyles } from '../navigation/AppNavigator';
import type { languageOptions } from '../i18n/translations';

interface ProfileScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  user: DemoUser;
  language: LanguageCode;
  languageOptions: typeof languageOptions;
  remindersEnabled: boolean;
  setRemindersEnabled: (update: (enabled: boolean) => boolean) => void;
  onChooseLanguage: (language: LanguageCode) => void;
  onLogout: () => void;
  renderHeader: (title: string, eyebrow?: string) => ReactNode;
}

export default function ProfileScreen({
  styles,
  t,
  user,
  language,
  languageOptions: languages,
  remindersEnabled,
  setRemindersEnabled,
  onChooseLanguage,
  onLogout,
  renderHeader,
}: ProfileScreenProps) {
  return (
    <>
      {renderHeader(t('profileTitle'), 'GARDEN KEEPER')}
      <View style={styles.profileCard}>
        <View style={styles.profileAvatar}>
          <Text style={styles.profileAvatarText}>{user.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}</Text>
        </View>
        <Text style={styles.profileName}>{user.fullName}</Text>
        <Text style={styles.profileLocation}>{user.email} · {t('demoAccount')}</Text>
        <View style={styles.memberPill}><Text style={styles.memberPillText}>🌿  Plant lover</Text></View>
      </View>
      <View style={styles.settingsSection}>
        <Text style={styles.sectionTitle}>{t('settings')}</Text>
        <View style={styles.settingRow}>
          <View style={styles.settingIcon}><Text style={styles.settingIconText}>◉</Text></View>
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>{t('careReminders')}</Text>
            <Text style={styles.mutedText}>{t('reminderSub')}</Text>
          </View>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: remindersEnabled }}
            accessibilityLabel={t('careReminders')}
            style={[styles.toggle, remindersEnabled && styles.toggleOn]}
            onPress={() => setRemindersEnabled((enabled) => !enabled)}
          >
            <View style={[styles.toggleKnob, remindersEnabled && styles.toggleKnobOn]} />
          </Pressable>
        </View>
      </View>
      <View style={styles.settingsSection}>
        <View style={styles.settingSectionHeading}>
          <View>
            <Text style={styles.sectionTitle}>{t('language')}</Text>
            <Text style={styles.mutedText}>{t('chooseLanguage')}</Text>
          </View>
          <Text style={styles.languageIcon}>文</Text>
        </View>
        {languages.map((item) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: language === item.code }}
            key={item.code}
            style={styles.languageRow}
            onPress={() => onChooseLanguage(item.code)}
          >
            <Text style={styles.languageLabel}>{item.label}</Text>
            <View style={[styles.radio, language === item.code && styles.radioSelected]}>
              {language === item.code ? <View style={styles.radioDot} /> : null}
            </View>
          </Pressable>
        ))}
      </View>
      <View style={styles.aboutCard}>
        <Text style={styles.aboutLeaf}>🌱</Text>
        <View style={styles.aboutCopy}>
          <Text style={styles.aboutTitle}>Plant Disease Detection</Text>
          <Text style={styles.mutedText}>A friendly plant-care demo · Version 1.0</Text>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        style={styles.secondaryButton}
        onPress={() => Alert.alert(t('logoutTitle'), t('logoutText'), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('logout'), style: 'destructive', onPress: onLogout },
        ])}
      >
        <Text style={styles.secondaryButtonLabel}>{t('logout')}</Text>
      </Pressable>
    </>
  );
}
