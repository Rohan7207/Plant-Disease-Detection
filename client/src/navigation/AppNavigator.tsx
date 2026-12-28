import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { cropCatalog, demoPrediction, initialBatches, initialObservations, initialPlants } from '../data/demoData';
import { languageOptions } from '../i18n/translations';
import { palette, radii, spacing } from '../theme/tokens';
import { useAuth } from '../hooks/useAuth';
import { useDashboard } from '../hooks/useDashboard';
import { usePredictions } from '../hooks/usePredictions';
import AppHeader from '../components/common/AppHeader';
import Loading from '../components/common/Loading';
import SectionHeading from '../components/common/SectionHeading';
import BottomTabBar from '../components/navigation/BottomTabBar';
import PlantCard from '../components/plants/PlantCard';
import BatchCard from '../components/batches/BatchCard';
import ObservationRow from '../components/predictions/ObservationRow';
import HomeScreen from '../screens/HomeScreen';
import ScannerScreen from '../screens/ScannerScreen';
import PredictionResultScreen from '../screens/PredictionResultScreen';
import PlantsScreen from '../screens/PlantsScreen';
import PlantDetailScreen from '../screens/PlantDetailScreen';
import BatchesScreen from '../screens/BatchesScreen';
import BatchDetailScreen from '../screens/BatchDetailScreen';
import HistoryScreen from '../screens/HistoryScreen';
import PredictionDetailScreen from '../screens/PredictionDetailScreen';
import ProfileScreen from '../screens/ProfileScreen';
import AuthScreen from '../screens/auth/AuthScreen';
import type {
  Batch,
  Observation,
  PersistedUserData,
  Plant,
  Screen,
  Tab,
} from '../types/demo';

const parentScreens: Partial<Record<Screen, Screen>> = {
  'plant-detail': 'plants',
  batches: 'plants',
  'batch-detail': 'batches',
  'observation-detail': 'history',
  result: 'scanner',
};

export default function AppNavigator() {
  const {
    authScreen,
    setAuthScreen,
    currentUser,
    setCurrentUser,
    isAppReady,
    authBusy,
    authError,
    setAuthError,
    authForm,
    setAuthForm,
    language,
    setLanguage,
    chooseLanguage,
    persistenceError,
    setPersistenceError,
    t,
    submitAuthForm: authenticate,
    signOut,
  } = useAuth();
  const {
    plants,
    batches,
    observations,
    setObservations,
    remindersEnabled,
    setRemindersEnabled,
    plantSearch,
    setPlantSearch,
    plantCategory,
    setPlantCategory,
    historySearch,
    setHistorySearch,
    historyFilter,
    setHistoryFilter,
    visiblePlants,
    visibleObservations,
    userDataReady,
    hydrate,
    clear,
    snapshot,
    formKind,
    editingBatchId,
    formValues,
    setFormValues,
    openDemoForm,
    closeDemoForm,
    saveDemoForm,
    removePlant,
    removeBatch,
  } = useDashboard();
  const {
    selectedImage,
    setSelectedImage,
    isScanning,
    selectImage,
    takePhoto,
    removeImage,
    scanLeaf: runDemoScan,
  } = usePredictions(setObservations);
  const [screen, setScreen] = useState<Screen>('home');
  const [selectedPlant, setSelectedPlant] = useState<Plant>(initialPlants[0]);
  const [selectedBatch, setSelectedBatch] = useState<Batch>(initialBatches[0]);
  const [selectedObservation, setSelectedObservation] = useState<Observation>(initialObservations[0]);
  const activeTab: Tab = screen === 'result'
    ? 'scanner'
    : screen === 'batches' || screen === 'batch-detail' || screen === 'plant-detail'
      ? 'plants'
      : screen === 'observation-detail'
        ? 'history'
        : screen;

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!currentUser) {
        if (authScreen !== 'welcome') {
          setAuthScreen('welcome');
          setAuthError('');
          return true;
        }
        return false;
      }

      if (formKind) {
        closeDemoForm();
        return true;
      }

      const backScreen = parentScreens[screen];
      if (backScreen) {
        setScreen(backScreen);
        return true;
      }
      if (screen !== 'home') {
        setScreen('home');
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [authScreen, closeDemoForm, currentUser, formKind, screen, setAuthError, setAuthScreen]);

  const activateUser = (data: PersistedUserData) => {
    setCurrentUser(data.user);
    setLanguage(data.user.language);
    hydrate(data);
    setSelectedPlant(data.plants[0] ?? initialPlants[0]);
    setSelectedBatch(data.batches[0] ?? initialBatches[0]);
    setSelectedObservation(data.observations[0] ?? initialObservations[0]);
    setSelectedImage(null);
    setPersistenceError('');
    setScreen('home');
    setAuthForm({ fullName: '', email: '', password: '', confirmPassword: '' });
  };

  const submitAuthForm = async () => {
    const data = await authenticate();
    if (data) activateUser(data);
  };

  const handleSaveDemoForm = () => {
    const saved = saveDemoForm();
    if (saved?.kind === 'plant') setSelectedPlant(saved.item);
    if (saved?.kind === 'batch') setSelectedBatch(saved.item);
  };

  const logout = async () => {
    if (!currentUser || !userDataReady) return;

    const savedData = snapshot();
    if (!savedData) return;
    if (!await signOut(savedData)) return;

    clear();
    setSelectedImage(null);
    setScreen('home');
  };

  const deleteSelectedPlant = () => {
    Alert.alert('Remove plant?', 'This removes the plant from this local demo only.', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          removePlant(selectedPlant.id);
          setScreen('plants');
        },
      },
    ]);
  };

  const deleteSelectedBatch = () => {
    Alert.alert('Delete batch?', 'This removes the batch from this local demo only.', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          removeBatch(selectedBatch.id);
          setScreen('batches');
        },
      },
    ]);
  };

  const scanLeaf = async () => {
    if (await runDemoScan()) setScreen('result');
  };

  const openPlant = (plant: Plant) => {
    setSelectedPlant(plant);
    setScreen('plant-detail');
  };

  const openBatch = (batch: Batch) => {
    setSelectedBatch(batch);
    setScreen('batch-detail');
  };

  const openObservation = (observation: Observation) => {
    setSelectedObservation(observation);
    setScreen('observation-detail');
  };

  const renderHeader = (title: string, eyebrow?: string) => (
    <AppHeader
      title={title}
      eyebrow={eyebrow}
      backLabel="Back"
      profileLabel={t('profileTitle')}
      userInitial={currentUser?.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}
      onBack={parentScreens[screen] ? () => setScreen(parentScreens[screen] ?? 'home') : undefined}
      onProfile={() => setScreen('profile')}
      notificationTitle={t('done')}
      notificationMessage={t('notification')}
    />
  );

  const renderSectionHeading = (title: string, action?: string, onAction?: () => void) => (
    <SectionHeading title={title} action={action} onAction={onAction} />
  );

  const renderPlantCard = (plant: Plant, compact = false) => (
    <PlantCard key={plant.id} plant={plant} compact={compact} styles={styles} t={t} onPress={openPlant} />
  );

  const renderBatchCard = (batch: Batch) => (
    <BatchCard key={batch.id} batch={batch} styles={styles} onPress={openBatch} />
  );

  const renderObservation = (item: Observation, index: number) => (
    <ObservationRow key={item.id} observation={item} index={index} styles={styles} onPress={openObservation} />
  );

  const renderHome = () => (
    <HomeScreen
      styles={styles}
      t={t}
      userName={currentUser?.fullName ?? ''}
      plants={plants}
      observations={observations}
      cropCatalog={cropCatalog}
      renderHeader={renderHeader}
      renderSectionHeading={renderSectionHeading}
      renderObservation={renderObservation}
      onNavigate={setScreen}
      onOpenPlant={openPlant}
    />
  );

  const renderScanner = () => (
    <ScannerScreen
      styles={styles}
      t={t}
      renderHeader={renderHeader}
      selectedImage={selectedImage}
      onTakePhoto={takePhoto}
      onSelectImage={selectImage}
      onRemoveImage={removeImage}
      onScan={() => { void scanLeaf(); }}
    />
  );

  const renderResult = () => (
    <PredictionResultScreen
      styles={styles}
      t={t}
      demoPrediction={demoPrediction}
      selectedImage={selectedImage}
      onNavigate={setScreen}
      onClearImage={removeImage}
    />
  );

  const renderPlants = () => (
    <PlantsScreen
      styles={styles}
      t={t}
      plants={plants}
      batches={batches}
      visiblePlants={visiblePlants}
      search={plantSearch}
      setSearch={setPlantSearch}
      category={plantCategory}
      setCategory={setPlantCategory}
      renderHeader={renderHeader}
      renderPlantCard={renderPlantCard}
      renderBatchCard={renderBatchCard}
      renderSectionHeading={renderSectionHeading}
      onAddPlant={() => openDemoForm('plant')}
      onShowBatches={() => setScreen('batches')}
    />
  );

  const renderPlantDetail = () => (
    <PlantDetailScreen
      styles={styles}
      t={t}
      plant={selectedPlant}
      renderHeader={renderHeader}
      onNavigate={setScreen}
      onDelete={deleteSelectedPlant}
    />
  );

  const renderBatches = () => (
    <BatchesScreen
      styles={styles}
      t={t}
      batches={batches}
      renderHeader={renderHeader}
      renderBatchCard={renderBatchCard}
      onAddBatch={() => openDemoForm('batch')}
    />
  );

  const renderBatchDetail = () => (
    <BatchDetailScreen
      styles={styles}
      t={t}
      batch={selectedBatch}
      renderHeader={renderHeader}
      onEdit={() => openDemoForm('batch', selectedBatch)}
      onDelete={deleteSelectedBatch}
    />
  );

  const renderHistory = () => (
    <HistoryScreen
      styles={styles}
      t={t}
      search={historySearch}
      setSearch={setHistorySearch}
      filter={historyFilter}
      setFilter={setHistoryFilter}
      visibleObservations={visibleObservations}
      renderHeader={renderHeader}
      renderObservation={renderObservation}
    />
  );

  const renderObservationDetail = () => (
    <PredictionDetailScreen
      styles={styles}
      t={t}
      observation={selectedObservation}
      renderHeader={renderHeader}
    />
  );

  const renderProfile = () => currentUser ? (
    <ProfileScreen
      styles={styles}
      t={t}
      user={currentUser}
      language={language}
      languageOptions={languageOptions}
      remindersEnabled={remindersEnabled}
      setRemindersEnabled={setRemindersEnabled}
      onChooseLanguage={chooseLanguage}
      onLogout={() => { void logout(); }}
      renderHeader={renderHeader}
    />
  ) : null;

  const renderContent = () => {
    if (isScanning) {
      return (
        <Loading
          title="Preparing your sample"
          description="A short demo moment — no image analysis is taking place."
        />
      );
    }

    switch (screen) {
      case 'home': return renderHome();
      case 'scanner': return renderScanner();
      case 'result': return renderResult();
      case 'plants': return renderPlants();
      case 'plant-detail': return renderPlantDetail();
      case 'batches': return renderBatches();
      case 'batch-detail': return renderBatchDetail();
      case 'history': return renderHistory();
      case 'observation-detail': return renderObservationDetail();
      case 'profile': return renderProfile();
    }
  };

  const formFields: { key: keyof typeof formValues; label: string; placeholder: string }[] = formKind === 'plant'
    ? [
      { key: 'name', label: t('plantName'), placeholder: 'e.g. Balcony tomato' },
      { key: 'crop', label: t('cropType'), placeholder: 'e.g. Tomato' },
      { key: 'location', label: t('location'), placeholder: 'e.g. Balcony' },
      { key: 'planted', label: t('planted'), placeholder: 'e.g. Today' },
    ]
    : [
      { key: 'name', label: t('batchName'), placeholder: 'e.g. East garden' },
      { key: 'crop', label: t('crop'), placeholder: 'e.g. Tomato' },
      { key: 'plantCount', label: t('plantCount'), placeholder: 'e.g. 24' },
      { key: 'location', label: t('location'), placeholder: 'e.g. North plot' },
      { key: 'planted', label: t('planted'), placeholder: 'e.g. Today' },
      { key: 'area', label: t('growingArea'), placeholder: 'e.g. 0.3 acre' },
    ];



  const renderAuthScreen = () => (
    <AuthScreen
      styles={styles}
      t={t}
      isAppReady={isAppReady}
      authScreen={authScreen}
      authBusy={authBusy}
      authError={authError}
      authForm={authForm}
      setAuthForm={setAuthForm}
      language={language}
      languages={languageOptions}
      onChooseLanguage={chooseLanguage}
      onSetAuthScreen={(nextScreen) => { setAuthScreen(nextScreen); setAuthError(''); }}
      onSubmit={() => { void submitAuthForm(); }}
    />
  );

  if (!currentUser) {
    return renderAuthScreen();
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.appShell}>
        <ScrollView
          key={screen}
          contentContainerStyle={[
            styles.screenContent,
            (screen === 'result' || screen === 'plant-detail' || screen === 'batch-detail') && styles.detailScreenContent,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {persistenceError ? (
            <Text accessibilityRole="alert" style={styles.persistenceWarning}>
              {t('accountStorageError')} {persistenceError}
            </Text>
          ) : null}
          {renderContent()}
        </ScrollView>
        {!isScanning ? <BottomTabBar activeTab={activeTab} t={t} onNavigate={setScreen} /> : null}
      </View>
      <Modal
        visible={formKind !== null}
        transparent
        animationType="slide"
        onRequestClose={closeDemoForm}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>
              {formKind === 'plant' ? t('addPlant') : editingBatchId ? t('editBatch') : t('addBatch')}
            </Text>
            <Text style={styles.formCaption}>Demo changes are saved locally to this account on this device.</Text>
            <ScrollView style={styles.formScroll} keyboardShouldPersistTaps="handled">
              {formFields.map((field) => (
                <View key={field.key} style={styles.formField}>
                  <Text style={styles.formLabel}>{field.label}</Text>
                  <TextInput
                    accessibilityLabel={field.label}
                    style={styles.formInput}
                    value={formValues[field.key]}
                    onChangeText={(value) => setFormValues((current) => ({ ...current, [field.key]: value }))}
                    placeholder={field.placeholder}
                    placeholderTextColor={palette.muted}
                    keyboardType={field.key === 'plantCount' ? 'number-pad' : 'default'}
                    autoCapitalize={field.key === 'plantCount' ? 'none' : 'sentences'}
                  />
                </View>
              ))}
              <View style={styles.formActions}>
                <Pressable accessibilityRole="button" style={styles.formCancel} onPress={closeDemoForm}>
                  <Text style={styles.formCancelText}>{t('cancel')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.formSave} onPress={handleSaveDemoForm}>
                  <Text style={styles.formSaveText}>{t('save')}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const cardShadow = {
  shadowColor: '#153F32',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: palette.background,
  },
  appShell: {
    flex: 1,
  },
  screenContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: 16,
    paddingBottom: 28,
  },
  detailScreenContent: {
    paddingBottom: 34,
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBackButton: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  headerBackText: {
    color: palette.green,
    fontSize: 24,
    lineHeight: 27,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  notificationButton: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationIcon: {
    color: palette.green,
    fontSize: 20,
  },
  notificationDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: '#D27A55',
    borderWidth: 1,
    borderColor: palette.white,
    position: 'absolute',
    top: 8,
    right: 8,
  },
  pageHeaderCopy: {
    flex: 1,
    paddingRight: 12,
  },
  eyebrow: {
    color: '#829087',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 5,
  },
  pageTitle: {
    color: palette.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E6EFE2',
    borderWidth: 2,
    borderColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: palette.green,
    fontSize: 15,
    fontWeight: '800',
  },
  welcomeNote: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 18,
  },
  heroCard: {
    ...cardShadow,
    minHeight: 216,
    borderRadius: radii.large,
    backgroundColor: palette.deepGreen,
    overflow: 'hidden',
    flexDirection: 'row',
    padding: 18,
    marginBottom: 16,
    position: 'relative',
  },
  heroTextBlock: {
    width: '67%',
    justifyContent: 'center',
    zIndex: 2,
  },
  heroKicker: {
    color: '#C4D8B8',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  heroTitle: {
    color: palette.white,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '800',
    marginTop: 9,
    marginBottom: 8,
  },
  heroSubtitle: {
    color: '#E2EBDD',
    fontSize: 10,
    lineHeight: 15,
    marginBottom: 13,
  },
  heroButton: {
    alignSelf: 'flex-start',
    minHeight: 37,
    borderRadius: 13,
    backgroundColor: '#D9E8C8',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroButtonText: {
    color: palette.deepGreen,
    fontSize: 11,
    fontWeight: '800',
  },
  heroButtonArrow: {
    color: palette.deepGreen,
    fontSize: 16,
    fontWeight: '700',
  },
  heroIllustration: {
    position: 'absolute',
    right: -2,
    bottom: -5,
    width: 135,
    height: 168,
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 1,
  },
  heroSun: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#9AB982',
    opacity: 0.45,
    position: 'absolute',
    right: 12,
    top: 8,
  },
  heroPlantEmoji: {
    fontSize: 85,
    marginBottom: 2,
    marginLeft: 8,
  },
  heroLeafOne: {
    position: 'absolute',
    top: 27,
    left: 3,
    fontSize: 27,
    transform: [{ rotate: '-22deg' }],
  },
  heroLeafTwo: {
    position: 'absolute',
    top: 46,
    right: 1,
    fontSize: 25,
    transform: [{ rotate: '24deg' }],
  },
  heroOrb: {
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    position: 'absolute',
    right: -67,
    top: -99,
  },
  gardenCard: {
    ...cardShadow,
    borderRadius: 20,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 16,
  },
  gardenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  gardenTitle: {
    color: palette.text,
    fontSize: 15,
    fontWeight: '800',
  },
  gardenCaption: {
    color: palette.muted,
    fontSize: 11,
    marginTop: 4,
  },
  gardenIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: '#EEF5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gardenIconText: {
    fontSize: 19,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statNumber: {
    color: palette.green,
    fontSize: 20,
    fontWeight: '800',
  },
  statLabel: {
    color: palette.muted,
    fontSize: 8,
    textAlign: 'center',
    marginTop: 3,
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: palette.border,
  },
  sectionSpace: {
    marginTop: 23,
  },
  sectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '800',
  },
  linkText: {
    color: palette.green,
    fontSize: 11,
    fontWeight: '800',
  },
  horizontalCards: {
    gap: 11,
    paddingRight: 20,
  },
  homePlantCard: {
    ...cardShadow,
    width: 136,
    backgroundColor: palette.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 9,
  },
  homePlantArt: {
    height: 92,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  homePlantEmoji: {
    fontSize: 48,
  },
  artDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.35)',
    position: 'absolute',
    top: 7,
    right: 8,
  },
  homePlantName: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 9,
  },
  mutedText: {
    color: palette.muted,
    fontSize: 10,
    marginTop: 4,
  },
  surfaceCard: {
    ...cardShadow,
    borderRadius: 18,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 13,
  },
  observationRow: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
    gap: 11,
  },
  observationArt: {
    width: 43,
    height: 43,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  observationArtWarm: {
    backgroundColor: '#FCEFE6',
  },
  observationArtGreen: {
    backgroundColor: '#EAF2E6',
  },
  observationEmoji: {
    fontSize: 23,
  },
  observationCopy: {
    flex: 1,
  },
  observationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  plantName: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
  },
  timeText: {
    color: '#9AA59E',
    fontSize: 9,
    marginTop: 4,
  },
  miniStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6DA67A',
  },
  statusDotWarning: {
    backgroundColor: '#D89253',
  },
  chevron: {
    color: '#A6B0A9',
    fontSize: 23,
    fontWeight: '300',
    marginHorizontal: 2,
  },
  batchShortcut: {
    marginTop: 17,
    minHeight: 70,
    borderRadius: 18,
    backgroundColor: '#EFF4EA',
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  batchShortcutIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  batchShortcutCopy: {
    flex: 1,
  },
  plantCard: {
    ...cardShadow,
    width: 220,
    minHeight: 110,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 10,
    marginRight: 10,
  },
  plantCardCompact: {
    width: '100%',
    minHeight: 88,
    marginRight: 0,
    marginBottom: 9,
    borderRadius: 16,
  },
  plantArt: {
    width: 63,
    height: 68,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  plantArtCompact: {
    width: 61,
    height: 64,
  },
  plantEmoji: {
    fontSize: 31,
  },
  plantCardCopy: {
    flex: 1,
    paddingLeft: 10,
    minWidth: 0,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 7,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#67A477',
  },
  statusText: {
    color: '#6D8C72',
    fontSize: 9,
    fontWeight: '700',
  },
  statusTextWarning: {
    color: '#B67C47',
  },
  scannerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDF4E8',
    borderRadius: 16,
    padding: 12,
    marginBottom: 15,
  },
  scannerInfoIcon: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  scannerInfoEmoji: {
    fontSize: 19,
  },
  scannerInfoCopy: {
    flex: 1,
  },
  scannerInfoTitle: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
  },
  scannerInfoText: {
    color: palette.muted,
    fontSize: 10,
    marginTop: 3,
  },
  captureCard: {
    height: 330,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: '#E1E9E1',
  },
  emptyPreview: {
    flex: 1,
    backgroundColor: '#F0F6ED',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    overflow: 'hidden',
  },
  emptyHalo: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#E0EDD9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyLeaf: {
    fontSize: 53,
  },
  emptyTitle: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyText: {
    color: palette.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 7,
    maxWidth: 235,
  },
  frameCorners: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    margin: 15,
  },
  frameCorner: {
    width: 18,
    height: 18,
    position: 'absolute',
    borderColor: '#AFC4A8',
  },
  frameTopLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 7,
  },
  frameTopRight: {
    top: 0,
    right: 0,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 7,
  },
  frameBottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 7,
  },
  frameBottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 7,
  },
  previewImage: {
    width: '100%',
    height: 276,
    backgroundColor: '#E9EFE8',
  },
  previewControls: {
    height: 54,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  smallAction: {
    backgroundColor: palette.deepGreen,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  smallActionText: {
    color: palette.white,
    fontSize: 10,
    fontWeight: '800',
  },
  smallActionGhost: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D9E2DA',
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  smallActionGhostText: {
    color: palette.muted,
    fontSize: 10,
    fontWeight: '800',
  },
  pickerActions: {
    marginTop: 12,
    gap: 9,
  },
  primaryButton: {
    minHeight: 51,
    borderRadius: 15,
    backgroundColor: palette.deepGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 13,
    gap: 8,
  },
  primaryButtonText: {
    color: palette.white,
    fontSize: 13,
    fontWeight: '800',
  },
  actionIcon: {
    color: '#D7E8C8',
    fontSize: 17,
    fontWeight: '800',
  },
  secondaryButton: {
    minHeight: 49,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#D9E2D9',
    backgroundColor: palette.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    gap: 9,
  },
  secondaryButtonText: {
    color: palette.green,
    fontSize: 19,
  },
  secondaryButtonLabel: {
    color: palette.green,
    fontSize: 12,
    fontWeight: '800',
  },
  tipsCard: {
    backgroundColor: palette.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 14,
    marginTop: 17,
  },
  tipsTitle: {
    color: palette.text,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 7,
  },
  tipText: {
    color: '#728077',
    fontSize: 10,
    lineHeight: 19,
  },
  localNotice: {
    color: '#87938A',
    fontSize: 8,
    lineHeight: 13,
    textAlign: 'center',
    letterSpacing: 0.35,
    marginTop: 15,
    marginHorizontal: 12,
  },
  resultTopBar: {
    height: 43,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  backButton: {
    width: 37,
    height: 37,
    borderRadius: 13,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    color: palette.green,
    fontSize: 28,
    lineHeight: 31,
  },
  resultTopTitle: {
    color: palette.text,
    fontSize: 15,
    fontWeight: '800',
  },
  headerBalance: {
    width: 37,
  },
  demoLabel: {
    alignSelf: 'flex-start',
    height: 27,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#FFF2D7',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  demoLabelIcon: {
    color: '#AA752A',
    fontSize: 11,
  },
  demoLabelText: {
    color: '#946A2B',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  resultIntro: {
    color: palette.text,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 9,
    marginBottom: 12,
  },
  resultPhoto: {
    height: 208,
    borderRadius: 21,
    backgroundColor: '#E7F0E3',
    overflow: 'hidden',
    position: 'relative',
  },
  resultImage: {
    width: '100%',
    height: '100%',
  },
  resultPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8F0E4',
  },
  resultPlaceholderEmoji: {
    fontSize: 69,
  },
  resultPlaceholderText: {
    color: '#728277',
    fontSize: 11,
    marginTop: 5,
  },
  photoCaption: {
    position: 'absolute',
    bottom: 11,
    left: 11,
    backgroundColor: 'rgba(21,63,50,0.86)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  photoCaptionText: {
    color: palette.white,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  resultSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
  },
  resultSummaryCopy: {
    flex: 1,
  },
  resultEyebrow: {
    color: '#87938A',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
  },
  resultCrop: {
    color: palette.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 4,
  },
  resultDisease: {
    color: '#B07242',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  confidenceBadge: {
    minWidth: 78,
    height: 66,
    borderRadius: 17,
    backgroundColor: '#EAF2E5',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  confidenceValue: {
    color: palette.green,
    fontSize: 16,
    fontWeight: '900',
  },
  confidenceLabel: {
    color: '#7F8F82',
    fontSize: 8,
    marginTop: 3,
  },
  simulationNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF5E3',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  simulationNoticeIcon: {
    color: '#A97731',
    fontSize: 16,
  },
  simulationNoticeText: {
    flex: 1,
    color: '#78613C',
    fontSize: 10,
    lineHeight: 15,
  },
  detailCard: {
    backgroundColor: palette.white,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 15,
    marginBottom: 11,
  },
  detailTitle: {
    color: palette.text,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 9,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 5,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D99A57',
    marginTop: 5,
    marginRight: 8,
  },
  bulletDotGreen: {
    backgroundColor: '#77A17A',
  },
  bulletText: {
    flex: 1,
    color: '#68766D',
    fontSize: 10,
    lineHeight: 16,
  },
  listSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF5EB',
    borderRadius: 16,
    padding: 13,
    marginBottom: 16,
  },
  listSummaryIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  listSummaryTitle: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
  },
  plantList: {
    marginBottom: 16,
  },
  searchInput: {
    minHeight: 46,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    color: palette.text,
    fontSize: 13,
    marginBottom: 11,
  },
  filterRow: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  filterChip: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 13,
    backgroundColor: palette.white,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: palette.border,
  },
  filterChipActive: {
    backgroundColor: palette.green,
    borderColor: palette.green,
  },
  filterChipText: {
    color: palette.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: palette.white,
  },
  emptyState: {
    color: palette.muted,
    backgroundColor: palette.white,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 18,
    textAlign: 'center',
    fontSize: 12,
    marginVertical: 12,
  },
  destructiveButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    marginTop: 9,
    marginBottom: 8,
    backgroundColor: '#FFF1EC',
  },
  destructiveButtonText: {
    color: '#A64E3D',
    fontSize: 12,
    fontWeight: '800',
  },
  demoPill: {
    marginTop: 11,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: radii.pill,
  },
  demoPillText: {
    color: palette.green,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  confidenceTrack: {
    height: 7,
    overflow: 'hidden',
    backgroundColor: '#E6ECE6',
    borderRadius: radii.pill,
    marginTop: -7,
    marginBottom: 14,
  },
  confidenceProgress: {
    height: '100%',
    backgroundColor: '#79A879',
    borderRadius: radii.pill,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(17, 34, 24, 0.48)',
  },
  formCard: {
    maxHeight: '90%',
    backgroundColor: palette.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: 30,
  },
  formTitle: {
    color: palette.text,
    fontSize: 20,
    fontWeight: '800',
  },
  formCaption: {
    color: palette.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 5,
    marginBottom: 14,
  },
  formField: {
    marginBottom: 11,
  },
  formLabel: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 5,
  },
  formInput: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 12,
    color: palette.text,
    fontSize: 13,
  },
  formScroll: {
    flexShrink: 1,
  },
  formActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 7,
  },
  formCancel: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#F1F4EF',
  },
  formCancelText: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '700',
  },
  formSave: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: palette.green,
  },
  formSaveText: {
    color: palette.white,
    fontSize: 12,
    fontWeight: '800',
  },
  batchCard: {
    ...cardShadow,
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.white,
    padding: 10,
    marginBottom: 10,
  },
  batchArt: {
    width: 62,
    height: 64,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  batchEmoji: {
    fontSize: 31,
  },
  batchCopy: {
    flex: 1,
    paddingLeft: 11,
  },
  batchStage: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    color: '#618269',
    backgroundColor: '#EDF4E9',
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontSize: 8,
    fontWeight: '800',
    marginTop: 6,
  },
  detailObservationImage: {
    width: '100%',
    height: 190,
    borderRadius: radii.card,
    marginBottom: 12,
  },
  detailHero: {
    minHeight: 234,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 13,
    marginBottom: 14,
  },
  detailHeroEmoji: {
    fontSize: 73,
  },
  detailHeroName: {
    color: palette.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 4,
  },
  detailHeroCaption: {
    color: '#718078',
    fontSize: 11,
    marginTop: 4,
  },
  detailStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.72)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginTop: 12,
    gap: 6,
  },
  detailStatusText: {
    color: '#63806A',
    fontSize: 9,
    fontWeight: '800',
  },
  careRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  careIcon: {
    fontSize: 20,
  },
  careTitle: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '800',
  },
  detailText: {
    color: '#6C7A71',
    fontSize: 10,
    lineHeight: 16,
    marginTop: 4,
  },
  batchSeasonCard: {
    minHeight: 81,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF2E5',
    borderRadius: 17,
    padding: 13,
    marginBottom: 15,
  },
  batchSeasonIcon: {
    fontSize: 29,
    marginRight: 11,
  },
  batchSeasonCopy: {
    flex: 1,
  },
  batchSeasonTitle: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
  },
  batchSeasonText: {
    color: palette.muted,
    fontSize: 9,
    marginTop: 4,
  },
  noteCard: {
    backgroundColor: '#FFF8EA',
    borderRadius: 16,
    padding: 14,
    marginTop: 4,
  },
  noteCardTitle: {
    color: '#81653F',
    fontSize: 11,
    fontWeight: '800',
  },
  batchDetailStage: {
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 11,
  },
  batchDetailStageText: {
    color: palette.green,
    fontSize: 9,
    fontWeight: '800',
  },
  batchInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  batchInfoLast: {
    borderBottomWidth: 0,
  },
  batchInfoLabel: {
    color: palette.muted,
    fontSize: 10,
  },
  batchInfoValue: {
    color: palette.text,
    fontSize: 10,
    fontWeight: '800',
  },
  historyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDF4E9',
    borderRadius: 17,
    padding: 14,
    marginBottom: 21,
  },
  historyBannerIcon: {
    fontSize: 29,
    marginRight: 11,
  },
  historyBannerTitle: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
  },
  historyBannerText: {
    color: palette.muted,
    fontSize: 9,
    marginTop: 4,
  },
  timelineHeading: {
    color: '#8B978F',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
    marginBottom: 9,
  },
  historyFootnote: {
    color: '#98A29B',
    fontSize: 9,
    lineHeight: 14,
    textAlign: 'center',
    marginTop: 14,
  },
  profileCard: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 20,
    padding: 19,
    marginTop: 5,
    marginBottom: 18,
  },
  profileAvatar: {
    width: 65,
    height: 65,
    borderRadius: 24,
    backgroundColor: '#E8F1E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: {
    color: palette.green,
    fontSize: 23,
    fontWeight: '900',
  },
  profileName: {
    color: palette.text,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 10,
  },
  profileLocation: {
    color: palette.muted,
    fontSize: 10,
    marginTop: 4,
  },
  memberPill: {
    borderRadius: 11,
    backgroundColor: '#F0F5EC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 11,
  },
  memberPillText: {
    color: '#63816B',
    fontSize: 9,
    fontWeight: '800',
  },
  settingsSection: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.white,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 13,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 13,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#EFF5EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  settingIconText: {
    color: palette.green,
    fontSize: 17,
  },
  settingCopy: {
    flex: 1,
  },
  settingTitle: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '800',
  },
  toggle: {
    width: 40,
    height: 23,
    borderRadius: 12,
    backgroundColor: '#D8E0D9',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  toggleOn: {
    backgroundColor: '#7DA484',
  },
  toggleKnob: {
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: palette.white,
  },
  toggleKnobOn: {
    alignSelf: 'flex-end',
  },
  settingSectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  languageIcon: {
    color: '#91A08F',
    fontSize: 18,
  },
  languageRow: {
    minHeight: 43,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  languageLabel: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '700',
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#C8D2CA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: palette.green,
  },
  radioDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: palette.green,
  },
  aboutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDF4E9',
    borderRadius: 16,
    padding: 13,
    marginTop: 2,
  },
  aboutLeaf: {
    fontSize: 24,
    marginRight: 10,
  },
  aboutCopy: {
    flex: 1,
  },
  aboutTitle: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '800',
  },
  loadingScreen: {
    flex: 1,
    minHeight: 480,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 34,
  },
  loadingIllustration: {
    width: 118,
    height: 118,
    borderRadius: 38,
    backgroundColor: '#E7F0E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 21,
    position: 'relative',
  },
  loadingEmoji: {
    fontSize: 56,
  },
  loadingSparkle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFF4D9',
    position: 'absolute',
    top: 5,
    right: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sparkleText: {
    color: '#AF7D36',
    fontSize: 17,
  },
  loadingTitle: {
    color: palette.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 15,
  },
  loadingText: {
    color: palette.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 7,
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.sm,
  },
  quickAction: {
    ...cardShadow,
    width: '48%',
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    backgroundColor: palette.white,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: palette.border,
  },
  quickActionIcon: {
    color: palette.green,
    fontSize: 22,
    marginRight: 9,
  },
  quickActionLabel: {
    flex: 1,
    color: palette.text,
    fontSize: 11,
    fontWeight: '700',
  },
  cropCard: {
    ...cardShadow,
    width: 100,
    minHeight: 118,
    alignItems: 'center',
    backgroundColor: palette.white,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 8,
  },
  cropArt: {
    width: 80,
    height: 72,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropEmoji: {
    fontSize: 38,
  },
  cropName: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 6,
  },
  cropSample: {
    color: palette.muted,
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 2,
  },
  catalogDisclaimer: {
    color: palette.muted,
    fontSize: 10,
    marginTop: -7,
    marginBottom: 10,
  },
  observationThumbnail: {
    width: 43,
    height: 43,
    borderRadius: 14,
  },
  bottomBar: {
    minHeight: 65,
    backgroundColor: palette.white,
    borderTopWidth: 1,
    borderTopColor: '#E9EEE9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    paddingTop: 5,
    paddingBottom: 3,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
  },
  tabIconWrap: {
    width: 35,
    height: 29,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconWrapActive: {
    backgroundColor: '#EDF4E9',
  },
  tabIconText: {
    color: '#829087',
    fontSize: 21,
    lineHeight: 24,
    fontWeight: '600',
  },
  tabIconTextActive: {
    color: palette.green,
  },
  scanTabIcon: {
    width: 43,
    height: 38,
    borderRadius: 14,
    backgroundColor: palette.deepGreen,
  },
  scanTabIconActive: {
    backgroundColor: '#286247',
  },
  scanTabIconText: {
    color: palette.white,
    fontSize: 23,
    lineHeight: 26,
  },
  tabLabel: {
    color: '#89958D',
    fontSize: 8,
    fontWeight: '600',
    marginTop: 1,
  },
  tabLabelActive: {
    color: palette.green,
    fontWeight: '800',
  },
  authSafeArea: {
    backgroundColor: '#F3F7F1',
  },
  authKeyboard: {
    flex: 1,
  },
  authContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: 24,
    paddingBottom: 28,
  },
  authLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  authLoadingText: {
    color: palette.muted,
    fontSize: 13,
  },
  authBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 22,
  },
  authBrandMark: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: '#E4EFDC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  authBrandLeaf: {
    fontSize: 23,
  },
  authBrandName: {
    color: palette.deepGreen,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  authWelcomeCard: {
    minHeight: 270,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: palette.deepGreen,
    borderRadius: 26,
    padding: 22,
    marginBottom: 22,
  },
  authIllustration: {
    position: 'absolute',
    right: 12,
    top: 10,
    width: 150,
    height: 142,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authIllustrationSun: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    right: 4,
    top: 2,
    backgroundColor: '#9BB888',
    opacity: 0.46,
  },
  authIllustrationPlant: {
    fontSize: 82,
    marginTop: 20,
  },
  authIllustrationLeaf: {
    position: 'absolute',
    right: 2,
    top: 4,
    fontSize: 32,
  },
  authWelcomeTitle: {
    color: '#D5E4CB',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 11,
  },
  authHeadline: {
    maxWidth: '90%',
    color: palette.white,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  authSubtitle: {
    color: '#E0EADF',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 9,
  },
  authLanguageBlock: {
    marginBottom: 18,
  },
  authSectionLabel: {
    color: palette.text,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 9,
  },
  authLanguageOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  authLanguageOption: {
    minHeight: 39,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
    backgroundColor: palette.white,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: palette.border,
  },
  authLanguageOptionSelected: {
    borderColor: palette.green,
    backgroundColor: '#E9F1E5',
  },
  authLanguageText: {
    color: palette.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  authLanguageTextSelected: {
    color: palette.green,
  },
  authPrimaryButton: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: palette.green,
    marginTop: 8,
  },
  authPrimaryButtonText: {
    color: palette.white,
    fontSize: 14,
    fontWeight: '800',
  },
  authButtonDisabled: {
    opacity: 0.7,
  },
  authSecondaryButton: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#C9D7C8',
    backgroundColor: palette.white,
    marginTop: 10,
  },
  authSecondaryButtonText: {
    color: palette.green,
    fontSize: 14,
    fontWeight: '800',
  },
  authDemoNote: {
    color: '#839087',
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 8,
  },
  authError: {
    color: '#A64E3D',
    backgroundColor: '#FFF1EC',
    borderRadius: 12,
    padding: 11,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 7,
    marginBottom: 4,
  },
  authBackButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    marginBottom: 20,
  },
  authBackText: {
    color: palette.green,
    fontSize: 29,
    lineHeight: 32,
    marginRight: 8,
  },
  authBackLabel: {
    color: palette.green,
    fontSize: 12,
    fontWeight: '700',
  },
  authFormHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  authFormTitle: {
    color: palette.text,
    fontSize: 23,
    lineHeight: 29,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 13,
  },
  authFormSubtitle: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 6,
  },
  authFormCard: {
    ...cardShadow,
    backgroundColor: palette.white,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 17,
  },
  authInputGroup: {
    marginBottom: 13,
  },
  authInputLabel: {
    color: palette.text,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 6,
  },
  authInput: {
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: '#FBFCFA',
    paddingHorizontal: 13,
    color: palette.text,
    fontSize: 13,
  },
  authSwitchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 16,
  },
  authSwitchText: {
    color: palette.muted,
    fontSize: 11,
  },
  authSwitchAction: {
    color: palette.green,
    fontSize: 11,
    fontWeight: '800',
  },
  persistenceWarning: {
    color: '#8E493A',
    backgroundColor: '#FFF1EC',
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
    fontSize: 11,
    lineHeight: 16,
  },
});

export type AppStyles = typeof styles;
