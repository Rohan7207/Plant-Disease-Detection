import { StatusBar } from 'expo-status-bar';
import { useCallback } from 'react';
import {
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { languageOptions } from '../i18n/translations';
import { useAuth } from '../hooks/useAuth';
import { useDashboard } from '../hooks/useDashboard';
import { mapPredictionToObservation, usePredictions } from '../hooks/usePredictions';
import { useModelCapabilities } from '../hooks/useModelCapabilities';
import { usePredictionHistory } from '../hooks/usePredictionHistory';
import { useAnalyticsDashboard } from '../hooks/useAnalyticsDashboard';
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
    catalog: availableCropCatalog,
    status: cropCatalogStatus,
    error: cropCatalogError,
    retry: retryCropCatalog,
  } = useCropCatalog(currentUser?.id ?? null);
  const {
    capabilities,
    loading: capabilitiesLoading,
    error: capabilitiesError,
    retry: retryCapabilities,
  } = useModelCapabilities(Boolean(currentUser));
  const predictionHistory = usePredictionHistory(Boolean(currentUser));
  const analytics = useAnalyticsDashboard(Boolean(currentUser));
  const {
    plants,
    batches,
    plantSearch,
    setPlantSearch,
    plantCategory,
    setPlantCategory,
    visiblePlants,
    userDataReady,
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
  } = useDashboard(availableCropCatalog);
  const {
    selectedImage,
    setSelectedImage,
    isScanning,
    selectImage,
    takePhoto,
    removeImage,
    scanLeaf,
    prediction,
    setSelectedCropCode,
    activeCropCode,
    isCropSupported,
    plantId,
    batchId,
    choosePlant,
    chooseBatch,
  } = usePredictions(capabilities, plants, batches);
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

  const activateUser = (user: NonNullable<typeof currentUser>) => {
    setCurrentUser(user);
    setLanguage(user.language);
    choosePlant(null);
    chooseBatch(null);
    resetSelections([], [], []);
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
    void saveDemoForm().then((saved) => {
      if (saved?.kind === 'plant') setSelectedPlant(saved.item);
      if (saved?.kind === 'batch') setSelectedBatch(saved.item);
    });
  };

  const logout = async () => {
    if (!currentUser || !userDataReady) return;
    await signOut();
    setSelectedImage(null);
    choosePlant(null);
    chooseBatch(null);
    setScreen('home');
  };

  const runScan = async () => {
    const result = await scanLeaf();
    if (result) {
      predictionHistory.refresh();
      analytics.refresh();
      setScreen('result');
    }
  };

  const renderHeader = (title: string, eyebrow?: string) => (
    <AppHeader
      title={title}
      eyebrow={eyebrow}
      backLabel={t('back')}
      profileLabel={t('profileTitle')}
      userInitial={currentUser?.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}
      onBack={backScreen ? () => setScreen(backScreen) : undefined}
      onProfile={() => setScreen('profile')}
    />
  );

  const renderSectionHeading = (title: string, action?: string, onAction?: () => void) => (
    <SectionHeading title={title} action={action} onAction={onAction} />
  );

  const renderPlantCard = (plant: Plant, compact = false) => (
    <PlantCard key={plant.id} plant={plant} compact={compact} styles={styles} t={t} onPress={openPlant} />
  );

  const renderBatchCard = (batch: Batch) => (
    <BatchCard key={batch.id} batch={batch} styles={styles} t={t} onPress={openBatch} />
  );

  const renderObservation = (item: Observation, index: number) => (
    <ObservationRow key={item.id} observation={item} index={index} styles={styles} t={t} onPress={openObservation} />
  );

  const renderHome = () => (
    <HomeScreen
      styles={styles}
      t={t}
      userName={currentUser?.fullName ?? ''}
      plants={plants}
      observations={(analytics.data?.recent_predictions ?? []).map((item) => mapPredictionToObservation(item))}
      dashboard={analytics.data}
      dashboardLoading={analytics.loading}
      dashboardError={analytics.error}
      dashboardPeriod={analytics.period}
      setDashboardPeriod={analytics.setPeriod}
      onRetryDashboard={analytics.refresh}
      cropCatalog={availableCropCatalog}
      cropCatalogStatus={cropCatalogStatus}
      cropCatalogError={cropCatalogError}
      onRetryCropCatalog={retryCropCatalog}
      renderHeader={renderHeader}
      renderSectionHeading={renderSectionHeading}
      renderObservation={renderObservation}
      onNavigate={setScreen}
      onOpenPlant={openPlant}
      batches={batches}
      onOpenBatch={openBatch}
      onOpenObservation={openObservation}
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
      onScan={() => { void runScan(); }}
      capabilitiesLoading={capabilitiesLoading}
      capabilitiesError={capabilitiesError}
      modelVersion={capabilities?.model_version ?? ''}
      classCount={capabilities?.class_count ?? 0}
      supportedCrops={capabilities?.supported_crops ?? []}
      cropCatalog={availableCropCatalog}
      selectedCropCode={activeCropCode}
      cropLocked={Boolean(plantId || batchId)}
      cropSupported={isCropSupported}
      onSelectCrop={setSelectedCropCode}
      plants={plants}
      batches={batches}
      plantId={plantId}
      batchId={batchId}
      onSelectPlant={choosePlant}
      onSelectBatch={chooseBatch}
      onRetryCapabilities={retryCapabilities}
    />
  );

  const renderResult = () => (
    <PredictionResultScreen
      styles={styles}
      t={t}
      prediction={prediction}
      selectedImage={selectedImage}
      language={language}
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

  const renderPlantDetail = () => selectedPlant ? (
    <PlantDetailScreen
      styles={styles}
      t={t}
      plant={selectedPlant}
      renderHeader={renderHeader}
      onNavigate={setScreen}
      onEdit={() => openDemoForm('plant', selectedPlant)}
      onDelete={() => confirmRemovePlant(selectedPlant, () => setScreen('plants'))}
    />
  ) : null;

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

  const renderBatchDetail = () => selectedBatch ? (
    <BatchDetailScreen
      styles={styles}
      t={t}
      batch={selectedBatch}
      renderHeader={renderHeader}
      onEdit={() => openDemoForm('batch', selectedBatch)}
      onDelete={() => confirmRemoveBatch(selectedBatch, () => setScreen('batches'))}
    />
  ) : null;

  const renderHistory = () => (
    <HistoryScreen
      styles={styles}
      t={t}
      search={predictionHistory.query}
      setSearch={predictionHistory.setQuery}
      filter={predictionHistory.filter}
      setFilter={predictionHistory.setFilter}
      visibleObservations={predictionHistory.observations}
      renderHeader={renderHeader}
      renderObservation={renderObservation}
      loading={predictionHistory.loading}
      error={predictionHistory.error}
      total={predictionHistory.total}
      hasNext={predictionHistory.hasNext}
      onLoadMore={predictionHistory.loadMore}
      onRetry={predictionHistory.refresh}
    />
  );

  const renderObservationDetail = () => selectedObservation ? (
    <PredictionDetailScreen
      styles={styles}
      t={t}
      observation={selectedObservation}
      language={language}
      renderHeader={renderHeader}
    />
  ) : null;

  const renderProfile = () => currentUser ? (
    <ProfileScreen
      styles={styles}
      t={t}
      user={currentUser}
      language={language}
      languageOptions={languageOptions}
      onChooseLanguage={chooseLanguage}
      onLogout={() => { void logout(); }}
      renderHeader={renderHeader}
    />
  ) : null;

  const renderContent = () => {
    if (isScanning) {
      return (
        <Loading
          title={t('analyzingImage')}
          description={t('uploadingForAnalysis')}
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
        cropCatalog={availableCropCatalog}
        setFormValues={setFormValues}
        onClose={closeDemoForm}
        onSave={handleSaveDemoForm}
      />
    </SafeAreaView>
  );
}
