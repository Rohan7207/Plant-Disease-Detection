import { StatusBar } from 'expo-status-bar';
import { useCallback } from 'react';
import {
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { demoPrediction } from '../data/demoData';
import { languageOptions } from '../i18n/translations';
import { useAuth } from '../hooks/useAuth';
import { useDashboard } from '../hooks/useDashboard';
import { usePredictions } from '../hooks/usePredictions';
import { useAppNavigation } from '../hooks/useAppNavigation';
import { useCropCatalog } from '../hooks/useCropCatalog';
import { styles } from '../theme/appStyles';
import AppHeader from '../components/common/AppHeader';
import Loading from '../components/common/Loading';
import SectionHeading from '../components/common/SectionHeading';
import BottomTabBar from '../components/navigation/BottomTabBar';
import DemoItemModal from '../components/plants/DemoItemModal';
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
} from '../types/demo';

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
    editingPlantId,
    editingBatchId,
    formValues,
    setFormValues,
    openDemoForm,
    closeDemoForm,
    saveDemoForm,
    confirmRemovePlant,
    confirmRemoveBatch,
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
  const {
    catalog: availableCropCatalog,
    status: cropCatalogStatus,
    error: cropCatalogError,
    retry: retryCropCatalog,
  } = useCropCatalog(currentUser?.id ?? null);
  const clearAuthError = useCallback(() => setAuthError(''), [setAuthError]);
  const {
    screen,
    setScreen,
    activeTab,
    selectedPlant,
    setSelectedPlant,
    selectedBatch,
    setSelectedBatch,
    selectedObservation,
    openPlant,
    openBatch,
    openObservation,
    resetSelections,
    backScreen,
  } = useAppNavigation({
    authenticated: currentUser !== null,
    authScreen,
    formOpen: formKind !== null,
    closeForm: closeDemoForm,
    onAuthScreenChange: setAuthScreen,
    onAuthErrorClear: clearAuthError,
  });

  const activateUser = (data: PersistedUserData) => {
    setCurrentUser(data.user);
    setLanguage(data.user.language);
    hydrate(data);
    resetSelections(data.plants, data.batches, data.observations);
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

  const scanLeaf = async () => {
    if (await runDemoScan()) setScreen('result');
  };

  const renderHeader = (title: string, eyebrow?: string) => (
    <AppHeader
      title={title}
      eyebrow={eyebrow}
      backLabel="Back"
      profileLabel={t('profileTitle')}
      userInitial={currentUser?.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}
      onBack={backScreen ? () => setScreen(backScreen) : undefined}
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
      cropCatalog={availableCropCatalog}
      cropCatalogStatus={cropCatalogStatus}
      cropCatalogError={cropCatalogError}
      onRetryCropCatalog={retryCropCatalog}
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
      onEdit={() => openDemoForm('plant', selectedPlant)}
      onDelete={() => confirmRemovePlant(selectedPlant, () => setScreen('plants'))}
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
      onDelete={() => confirmRemoveBatch(selectedBatch, () => setScreen('batches'))}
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
      <DemoItemModal
        styles={styles}
        t={t}
        formKind={formKind}
        editingPlantId={editingPlantId}
        editingBatchId={editingBatchId}
        formValues={formValues}
        setFormValues={setFormValues}
        onClose={closeDemoForm}
        onSave={handleSaveDemoForm}
      />
    </SafeAreaView>
  );
}
