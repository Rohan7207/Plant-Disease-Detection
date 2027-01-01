import type { ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { DemoUser, LanguageCode } from '../types/demo';
import type { AppStyles } from '../theme/appStyles';
import type { languageOptions } from '../i18n/translations';

interface ProfileScreenProps {
  styles: AppStyles;
  t: (key: string) => string;
  user: DemoUser;
  language: LanguageCode;
  languageOptions: typeof languageOptions;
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
  onChooseLanguage,
  onLogout,
  renderHeader,
}: ProfileScreenProps) {
  return (
    <>
      {renderHeader(t('profileTitle'), t('account').toLocaleUpperCase())}
      <View style={styles.profileCard}>
        <View style={styles.profileAvatar}>
          <Text style={styles.profileAvatarText}>{user.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}</Text>
        </View>
        <Text style={styles.profileName}>{user.fullName}</Text>
        <Text style={styles.profileLocation}>{user.email} · {t('demoAccount')}</Text>
        <View style={styles.memberPill}><Text style={styles.memberPillText}>🌿  {t('plantLover')}</Text></View>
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
          <Text style={styles.aboutTitle}>{t('brand')}</Text>
          <Text style={styles.mutedText}>{t('accountFooter')}</Text>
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
