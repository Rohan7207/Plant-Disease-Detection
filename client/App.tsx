import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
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
import { authenticateLocalUser, LocalAuthError, registerLocalUser } from './src/auth/localAuth';
import { cropCatalog, demoPrediction, initialBatches, initialObservations, initialPlants } from './src/data/demoData';
import { languageOptions, translations } from './src/i18n/translations';
import {
  loadPreferredLanguage,
  persistScanImage,
  saveLocalUserData,
  savePreferredLanguage,
} from './src/storage/userDataStore';
import { palette, radii, spacing } from './src/theme/tokens';
import type {
  Batch,
  DemoFormKind,
  DemoUser,
  LanguageCode,
  Observation,
  PersistedUserData,
  Plant,
  PlantCategory,
  Screen,
  Tab,
} from './src/types/demo';

const tabItems: { id: Tab; icon: string; key: string }[] = [
  { id: 'home', icon: '⌂', key: 'home' },
  { id: 'plants', icon: '♧', key: 'plants' },
  { id: 'scanner', icon: '⌕', key: 'scan' },
  { id: 'history', icon: '◷', key: 'history' },
  { id: 'profile', icon: '●', key: 'profile' },
];

const parentScreens: Partial<Record<Screen, Screen>> = {
  'plant-detail': 'plants',
  batches: 'plants',
  'batch-detail': 'batches',
  'observation-detail': 'history',
  result: 'scanner',
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [authScreen, setAuthScreen] = useState<'welcome' | 'login' | 'signup'>('welcome');
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(null);
  const [isAppReady, setIsAppReady] = useState(false);
  const [userDataReady, setUserDataReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [persistenceError, setPersistenceError] = useState('');
  const [authForm, setAuthForm] = useState({ fullName: '', email: '', password: '', confirmPassword: '' });
  const [selectedImage, setSelectedImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedPlant, setSelectedPlant] = useState<Plant>(initialPlants[0]);
  const [selectedBatch, setSelectedBatch] = useState<Batch>(initialBatches[0]);
  const [selectedObservation, setSelectedObservation] = useState<Observation>(initialObservations[0]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [isScanning, setIsScanning] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [plantSearch, setPlantSearch] = useState('');
  const [plantCategory, setPlantCategory] = useState<PlantCategory | 'All'>('All');
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'All' | Observation['status']>('All');
  const [formKind, setFormKind] = useState<DemoFormKind | null>(null);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState({
    name: '',
    crop: '',
    location: '',
    planted: '',
    plantCount: '',
    area: '',
  });

  const t = (key: string) => translations[language][key] ?? key;
  const activeTab: Tab = screen === 'result'
    ? 'scanner'
    : screen === 'batches' || screen === 'batch-detail' || screen === 'plant-detail'
      ? 'plants'
      : screen === 'observation-detail'
        ? 'history'
        : screen;

  const visiblePlants = useMemo(() => {
    const query = plantSearch.trim().toLocaleLowerCase();
    return plants.filter((plant) => {
      const matchesCategory = plantCategory === 'All' || plant.category === plantCategory;
      const matchesQuery = !query || `${plant.name} ${plant.cropType} ${plant.location}`.toLocaleLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [plantCategory, plantSearch, plants]);

  const visibleObservations = useMemo(() => {
    const query = historySearch.trim().toLocaleLowerCase();
    return observations.filter((item) => {
      const matchesFilter = historyFilter === 'All' || item.status === historyFilter;
      const matchesQuery = !query || `${item.crop} ${item.disease} ${item.date}`.toLocaleLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });
  }, [historyFilter, historySearch, observations]);

  useEffect(() => {
    let active = true;
    void loadPreferredLanguage()
      .then((savedLanguage) => {
        if (active) setLanguage(savedLanguage);
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthError(error instanceof Error ? error.message : t('accountStorageError'));
        }
      })
      .finally(() => {
        if (active) setIsAppReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!currentUser || !userDataReady) return undefined;

    const savedData: PersistedUserData = {
      user: currentUser,
      plants,
      batches,
      observations,
      remindersEnabled,
    };
    void saveLocalUserData(savedData)
      .then(() => setPersistenceError(''))
      .catch((error: unknown) => {
        setPersistenceError(error instanceof Error ? error.message : t('accountStorageError'));
      });
    return undefined;
  }, [batches, currentUser, observations, plants, remindersEnabled, userDataReady]);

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
        setFormKind(null);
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
  }, [authScreen, currentUser, formKind, screen]);

  const activateUser = (data: PersistedUserData) => {
    setCurrentUser(data.user);
    setLanguage(data.user.language);
    setPlants(data.plants);
    setBatches(data.batches);
    setObservations(data.observations);
    setRemindersEnabled(data.remindersEnabled);
    setSelectedPlant(data.plants[0] ?? initialPlants[0]);
    setSelectedBatch(data.batches[0] ?? initialBatches[0]);
    setSelectedObservation(data.observations[0] ?? initialObservations[0]);
    setSelectedImage(null);
    setPersistenceError('');
    setUserDataReady(true);
    setScreen('home');
    setAuthForm({ fullName: '', email: '', password: '', confirmPassword: '' });
  };

  const chooseLanguage = (code: LanguageCode) => {
    setLanguage(code);
    setAuthError('');
    if (currentUser) {
      setCurrentUser((user) => user ? { ...user, language: code } : user);
    } else {
      void savePreferredLanguage(code).catch((error: unknown) => {
        setAuthError(error instanceof Error ? error.message : t('accountStorageError'));
      });
    }
  };

  const submitAuthForm = async () => {
    const normalizedEmail = authForm.email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (authScreen === 'signup') {
      if (authForm.fullName.trim().length < 2) {
        setAuthError(t('nameRequired'));
        return;
      }
      if (!emailPattern.test(normalizedEmail)) {
        setAuthError(t('emailInvalid'));
        return;
      }
      if (authForm.password.length < 8) {
        setAuthError(t('passwordShort'));
        return;
      }
      if (authForm.password !== authForm.confirmPassword) {
        setAuthError(t('passwordMismatch'));
        return;
      }
    } else if (!emailPattern.test(normalizedEmail) || !authForm.password) {
      setAuthError(t('requiredFields'));
      return;
    }

    setAuthBusy(true);
    setAuthError('');
    try {
      const data = authScreen === 'signup'
        ? await registerLocalUser(authForm.fullName, normalizedEmail, authForm.password, language)
        : await authenticateLocalUser(normalizedEmail, authForm.password);
      activateUser(data);
    } catch (error) {
      if (error instanceof LocalAuthError) {
        setAuthError(error.reason === 'emailExists'
          ? t('emailExists')
          : error.reason === 'invalidCredentials'
            ? t('credentialsInvalid')
            : `${t('accountStorageError')} ${error.message}`);
      } else {
        setAuthError(error instanceof Error ? error.message : t('accountStorageError'));
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const logout = async () => {
    if (!currentUser || !userDataReady) return;

    try {
      await saveLocalUserData({
        user: currentUser,
        plants,
        batches,
        observations,
        remindersEnabled,
      });
    } catch (error) {
      Alert.alert(
        t('accountStorageError'),
        error instanceof Error ? error.message : t('accountStorageError'),
      );
      return;
    }

    try {
      await savePreferredLanguage(currentUser.language);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : t('accountStorageError'));
    }

    setUserDataReady(false);
    setCurrentUser(null);
    setPlants([]);
    setBatches([]);
    setObservations([]);
    setRemindersEnabled(true);
    setSelectedImage(null);
    setScreen('home');
    setAuthScreen('welcome');
    setAuthForm({ fullName: '', email: '', password: '', confirmPassword: '' });
    setPersistenceError('');
  };

  const openDemoForm = (kind: DemoFormKind, batch?: Batch) => {
    setEditingBatchId(batch?.id ?? null);
    setFormValues({
      name: batch?.name ?? '',
      crop: batch?.crop ?? '',
      location: batch?.location ?? '',
      planted: batch?.planted ?? '',
      plantCount: batch ? String(batch.plantCount) : '',
      area: batch?.area ?? '',
    });
    setFormKind(kind);
  };

  const closeDemoForm = () => {
    setFormKind(null);
    setEditingBatchId(null);
  };

  const saveDemoForm = () => {
    const name = formValues.name.trim();
    const crop = formValues.crop.trim();
    if (!name || !crop) {
      Alert.alert('Required information', 'Enter a name and crop to save this demo item.');
      return;
    }

    if (formKind === 'plant') {
      const cropItem = cropCatalog.find((item) => item.name.toLocaleLowerCase() === crop.toLocaleLowerCase());
      const normalizedCrop = crop.toLocaleLowerCase();
      const category: PlantCategory = normalizedCrop === 'basil' || normalizedCrop === 'herb'
        ? 'Herb'
        : normalizedCrop === 'mango' || normalizedCrop === 'fruit'
          ? 'Fruit'
          : normalizedCrop === 'monstera' || normalizedCrop === 'houseplant'
            ? 'Houseplant'
            : 'Vegetable';
      const newPlant: Plant = {
        id: `p${Date.now()}`,
        name,
        cropType: crop,
        variety: crop,
        category,
        location: formValues.location.trim() || 'Home garden',
        planted: formValues.planted.trim() || 'Today',
        emoji: cropItem?.emoji ?? '🌱',
        color: cropItem?.color ?? '#EAF3E7',
        status: 'Growing well',
        water: 'Water when the top soil feels dry',
      };
      setPlants((current) => [newPlant, ...current]);
      setSelectedPlant(newPlant);
    } else {
      const parsedCount = Number.parseInt(formValues.plantCount, 10);
      if (!Number.isInteger(parsedCount) || parsedCount < 1) {
        Alert.alert('Invalid plant count', 'Enter a whole number greater than zero.');
        return;
      }
      const existing = batches.find((batch) => batch.id === editingBatchId);
      const cropItem = cropCatalog.find((item) => item.name.toLocaleLowerCase() === crop.toLocaleLowerCase());
      const updatedBatch: Batch = {
        id: existing?.id ?? `b${Date.now()}`,
        name,
        crop,
        plantCount: parsedCount,
        location: formValues.location.trim() || 'Demo garden',
        area: formValues.area.trim() || 'Sample plot',
        planted: formValues.planted.trim() || 'Today',
        stage: existing?.stage ?? 'Growing',
        emoji: cropItem?.emoji ?? existing?.emoji ?? '🌱',
        color: cropItem?.color ?? existing?.color ?? '#EAF3E7',
      };
      if (existing) {
        setBatches((current) => current.map((batch) => batch.id === existing.id ? updatedBatch : batch));
      } else {
        setBatches((current) => [updatedBatch, ...current]);
      }
      setSelectedBatch(updatedBatch);
    }

    closeDemoForm();
  };

  const deleteSelectedPlant = () => {
    Alert.alert('Remove plant?', 'This removes the plant from this local demo only.', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          setPlants((current) => current.filter((plant) => plant.id !== selectedPlant.id));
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
          setBatches((current) => current.filter((batch) => batch.id !== selectedBatch.id));
          setScreen('batches');
        },
      },
    ]);
  };

  const validateImage = (asset: ImagePicker.ImagePickerAsset) => {
    const mimeType = asset.mimeType?.toLowerCase() ?? '';
    const extension = asset.uri.split('.').pop()?.toLowerCase().split(':')[0] ?? '';
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const supportedExtensions = ['jpg', 'jpeg', 'png', 'webp'];

    if (
      (mimeType && !supportedTypes.includes(mimeType)) ||
      (!mimeType && !supportedExtensions.includes(extension))
    ) {
      return 'Unsupported image format. Use JPEG, PNG, or WEBP.';
    }

    if (
      typeof asset.width === 'number' &&
      typeof asset.height === 'number' &&
      (asset.width < 128 || asset.height < 128)
    ) {
      return 'Image dimensions are too small. Use an image at least 128 x 128 pixels.';
    }

    if (typeof asset.fileSize === 'number' && asset.fileSize > 10 * 1024 * 1024) {
      return 'Image is too large. Choose a file smaller than 10 MB.';
    }

    return null;
  };

  const setValidatedImage = (asset: ImagePicker.ImagePickerAsset) => {
    const validationError = validateImage(asset);
    if (validationError) {
      Alert.alert('Image cannot be used', validationError);
      return;
    }

    setSelectedImage(asset);
  };

  const selectImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Gallery permission', 'Allow photo access to choose a leaf image.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        exif: false,
      });

      if (!result.canceled) {
        setValidatedImage(result.assets[0]);
      }
    } catch (error) {
      Alert.alert(
        'Could not open gallery',
        error instanceof Error ? error.message : 'Please try selecting a photo again.',
      );
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera permission', 'Allow camera access to photograph a leaf.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.9,
        exif: false,
      });

      if (!result.canceled) {
        setValidatedImage(result.assets[0]);
      }
    } catch (error) {
      Alert.alert(
        'Could not open camera',
        error instanceof Error ? error.message : 'Please try taking a photo again.',
      );
    }
  };

  const removeImage = () => setSelectedImage(null);

  const scanLeaf = async () => {
    if (!selectedImage) {
      Alert.alert('Choose a photo first', 'Take a photo or select a leaf image from your gallery.');
      return;
    }

    if (isScanning || !currentUser) return;

    setIsScanning(true);
    try {
      const savedImageUri = await persistScanImage(currentUser.id, selectedImage.uri, selectedImage.mimeType);
      await new Promise<void>((resolve) => setTimeout(resolve, 1400));
      setObservations((current) => [
        {
          id: `o${Date.now()}`,
          crop: demoPrediction.crop,
          disease: `${demoPrediction.disease} · demo sample`,
          time: 'Just now',
          date: 'Today',
          status: 'Needs attention',
          confidence: demoPrediction.confidence,
          emoji: '🍅',
          imageUri: savedImageUri,
        },
        ...current,
      ]);
      setScreen('result');
    } catch (error) {
      Alert.alert(
        t('scanSaveError'),
        error instanceof Error ? error.message : t('accountStorageError'),
      );
    } finally {
      setIsScanning(false);
    }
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
    <View style={styles.pageHeader}>
      {parentScreens[screen] ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.headerBackButton}
          onPress={() => setScreen(parentScreens[screen] ?? 'home')}
        >
          <Text style={styles.headerBackText}>‹</Text>
        </Pressable>
      ) : null}
      <View style={styles.pageHeaderCopy}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.pageTitle}>{title}</Text>
      </View>
      <View style={styles.headerActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Demo notifications"
          style={styles.notificationButton}
          onPress={() => Alert.alert(t('done'), t('notification'))}
        >
          <Text style={styles.notificationIcon}>🔔</Text>
          <View style={styles.notificationDot} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profileTitle')}
          style={styles.avatar}
          onPress={() => setScreen('profile')}
        >
          <Text style={styles.avatarText}>
            {currentUser?.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  const renderSectionHeading = (title: string, action?: string, onAction?: () => void) => (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={styles.linkText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const renderPlantCard = (plant: Plant, compact = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${plant.name}, ${plant.status}`}
      key={plant.id}
      style={[styles.plantCard, compact && styles.plantCardCompact]}
      onPress={() => openPlant(plant)}
    >
      <View style={[styles.plantArt, { backgroundColor: plant.color }, compact && styles.plantArtCompact]}>
        <Text style={styles.plantEmoji}>{plant.emoji}</Text>
        <View style={styles.artDot} />
      </View>
      <View style={styles.plantCardCopy}>
        <Text style={styles.plantName} numberOfLines={1}>{plant.name}</Text>
        <Text style={styles.mutedText} numberOfLines={1}>{plant.cropType} · {plant.location}</Text>
        <Text style={styles.timeText}>{t('planted')}: {plant.planted}</Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, plant.status === 'Needs attention' && styles.statusDotWarning]} />
          <Text style={[styles.statusText, plant.status === 'Needs attention' && styles.statusTextWarning]} numberOfLines={1}>
            {plant.status} · DEMO
          </Text>
        </View>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );

  const renderBatchCard = (batch: Batch) => (
    <Pressable
      accessibilityRole="button"
      key={batch.id}
      style={styles.batchCard}
      onPress={() => openBatch(batch)}
    >
      <View style={[styles.batchArt, { backgroundColor: batch.color }]}>
        <Text style={styles.batchEmoji}>{batch.emoji}</Text>
      </View>
      <View style={styles.batchCopy}>
        <Text style={styles.plantName}>{batch.name}</Text>
        <Text style={styles.mutedText}>{batch.crop} · {batch.plantCount} plants</Text>
        <Text style={styles.timeText}>{batch.planted} · {batch.location}</Text>
        <Text style={styles.batchStage}>DEMO · {batch.stage} · {batch.area}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );

  const renderObservation = (item: Observation, index: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.crop}, ${item.disease}, demo result`}
      style={styles.observationRow}
      key={item.id}
      onPress={() => openObservation(item)}
    >
      {item.imageUri ? (
        <Image source={{ uri: item.imageUri }} style={styles.observationThumbnail} resizeMode="cover" />
      ) : (
        <View style={[styles.observationArt, index % 2 === 0 ? styles.observationArtWarm : styles.observationArtGreen]}>
          <Text style={styles.observationEmoji}>{item.emoji}</Text>
        </View>
      )}
      <View style={styles.observationCopy}>
        <View style={styles.observationTitleRow}>
          <Text style={styles.plantName}>{item.crop}</Text>
          <View style={[styles.miniStatusDot, item.status === 'Needs attention' && styles.statusDotWarning]} />
        </View>
        <Text style={styles.mutedText} numberOfLines={1}>{item.disease}</Text>
        <Text style={styles.timeText}>{item.time} · DEMO {item.confidence}%</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );

  const renderHome = () => (
    <>
      {renderHeader(`${t('welcomePrefix')}, ${currentUser?.fullName ?? ''}`, '🌿  PLANT DISEASE DETECTION · DEMO')}
      <Text style={styles.welcomeNote}>{t('welcomeSub')}</Text>

      <View style={styles.heroCard}>
        <View style={styles.heroTextBlock}>
          <Text style={styles.heroKicker}>A HEALTHIER GARDEN STARTS HERE</Text>
          <Text style={styles.heroTitle}>{t('heroTitle')}</Text>
          <Text style={styles.heroSubtitle}>{t('heroSubtitle')}</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.heroButton}
            onPress={() => setScreen('scanner')}
          >
            <Text style={styles.heroButtonText}>{t('scanLeaf')}</Text>
            <Text style={styles.heroButtonArrow}>→</Text>
          </Pressable>
        </View>
        <View style={styles.heroIllustration}>
          <View style={styles.heroSun} />
          <Text style={styles.heroPlantEmoji}>🪴</Text>
          <Text style={styles.heroLeafOne}>🌿</Text>
          <Text style={styles.heroLeafTwo}>🍃</Text>
        </View>
        <View style={styles.heroOrb} />
      </View>

      <View style={styles.gardenCard}>
        <View style={styles.gardenHeader}>
          <View>
            <Text style={styles.gardenTitle}>{t('garden')}</Text>
            <Text style={styles.gardenCaption}>DEMO INFORMATION · Sample garden overview</Text>
          </View>
          <View style={styles.gardenIcon}><Text style={styles.gardenIconText}>🌱</Text></View>
        </View>
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{plants.length}</Text>
            <Text style={styles.statLabel}>My plants</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{observations.length}</Text>
            <Text style={styles.statLabel}>{t('demoScans')}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{plants.filter((plant) => plant.status === 'Looking healthy' || plant.status === 'Growing well').length}</Text>
            <Text style={styles.statLabel}>{t('healthyPlants')}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{observations.length}</Text>
            <Text style={styles.statLabel}>{t('observations')}</Text>
          </View>
        </View>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('quickActions'))}
        <View style={styles.quickActions}>
          {[
            { label: t('scanLeaf'), icon: '⌕', screen: 'scanner' as Screen },
            { label: t('myPlants'), icon: '♧', screen: 'plants' as Screen },
            { label: t('batches'), icon: '🌾', screen: 'batches' as Screen },
            { label: t('historyTitle'), icon: '◷', screen: 'history' as Screen },
          ].map((action) => (
            <Pressable
              key={action.screen}
              accessibilityRole="button"
              style={styles.quickAction}
              onPress={() => setScreen(action.screen)}
            >
              <Text style={styles.quickActionIcon}>{action.icon}</Text>
              <Text style={styles.quickActionLabel}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('myPlants'), t('seeAll'), () => setScreen('plants'))}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>
          {plants.slice(0, 3).map((plant) => (
            <Pressable
              key={plant.id}
              accessibilityRole="button"
              style={styles.homePlantCard}
              onPress={() => openPlant(plant)}
            >
              <View style={[styles.homePlantArt, { backgroundColor: plant.color }]}>
                <Text style={styles.homePlantEmoji}>{plant.emoji}</Text>
                <View style={styles.artDot} />
              </View>
              <Text style={styles.homePlantName} numberOfLines={1}>{plant.name}</Text>
              <Text style={styles.mutedText} numberOfLines={1}>{plant.cropType} · {plant.planted}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('recent'), t('seeAll'), () => setScreen('history'))}
        <View style={styles.surfaceCard}>
          {observations.slice(0, 2).map(renderObservation)}
        </View>
      </View>

      <View style={styles.sectionSpace}>
        {renderSectionHeading(t('exploreCrops'))}
        <Text style={styles.catalogDisclaimer}>{t('sampleCatalog')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>
          {cropCatalog.map((crop) => (
            <View key={crop.id} style={styles.cropCard}>
              <View style={[styles.cropArt, { backgroundColor: crop.color }]}>
                <Text style={styles.cropEmoji}>{crop.emoji}</Text>
              </View>
              <Text style={styles.cropName}>{crop.name}</Text>
              <Text style={styles.cropSample}>SAMPLE</Text>
            </View>
          ))}
        </ScrollView>
      </View>

      <Pressable style={styles.batchShortcut} onPress={() => setScreen('batches')} accessibilityRole="button">
        <View style={styles.batchShortcutIcon}><Text style={styles.gardenIconText}>🌾</Text></View>
        <View style={styles.batchShortcutCopy}>
          <Text style={styles.plantName}>{t('batches')}</Text>
          <Text style={styles.mutedText}>Keep every growing season in view</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
    </>
  );

  const renderScanner = () => (
    <>
      {renderHeader(t('scannerTitle'), 'YOUR LEAF CHECK')}
      <Text style={styles.welcomeNote}>{t('scannerSub')}</Text>
      <View style={styles.scannerInfo}>
        <View style={styles.scannerInfoIcon}><Text style={styles.scannerInfoEmoji}>✨</Text></View>
        <View style={styles.scannerInfoCopy}>
          <Text style={styles.scannerInfoTitle}>A calm, simple check-in</Text>
          <Text style={styles.scannerInfoText}>Your photo stays on this device and is never analyzed or uploaded.</Text>
        </View>
      </View>

      <View style={styles.captureCard}>
        {selectedImage ? (
          <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
        ) : (
          <View style={styles.emptyPreview}>
            <View style={styles.emptyHalo}>
              <Text style={styles.emptyLeaf}>🌿</Text>
            </View>
            <Text style={styles.emptyTitle}>A little leaf goes a long way</Text>
            <Text style={styles.emptyText}>Place one leaf in the frame and make sure it is in focus.</Text>
            <View style={styles.frameCorners}>
              <View style={[styles.frameCorner, styles.frameTopLeft]} />
              <View style={[styles.frameCorner, styles.frameTopRight]} />
              <View style={[styles.frameCorner, styles.frameBottomLeft]} />
              <View style={[styles.frameCorner, styles.frameBottomRight]} />
            </View>
          </View>
        )}
        {selectedImage ? (
          <View style={styles.previewControls}>
            <Pressable accessibilityRole="button" style={styles.smallAction} onPress={takePhoto}>
              <Text style={styles.smallActionText}>{t('retake')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.smallAction} onPress={selectImage}>
              <Text style={styles.smallActionText}>{t('replace')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.smallActionGhost} onPress={removeImage}>
              <Text style={styles.smallActionGhostText}>{t('remove')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {!selectedImage ? (
        <View style={styles.pickerActions}>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={takePhoto}>
            <Text style={styles.actionIcon}>◉</Text>
            <Text style={styles.primaryButtonText}>{t('camera')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={selectImage}>
            <Text style={styles.secondaryButtonText}>▧</Text>
            <Text style={styles.secondaryButtonLabel}>{t('gallery')}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={scanLeaf}>
          <Text style={styles.actionIcon}>✦</Text>
          <Text style={styles.primaryButtonText}>{t('scanNow')}</Text>
        </Pressable>
      )}

      <View style={styles.tipsCard}>
        <Text style={styles.tipsTitle}>{t('tips')}</Text>
        <Text style={styles.tipText}>•  Capture one clear leaf</Text>
        <Text style={styles.tipText}>•  Use natural lighting and keep the leaf in focus</Text>
        <Text style={styles.tipText}>•  Avoid blur and excessive background</Text>
      </View>
      <Text style={styles.localNotice}>DEMO MODE  ·  A fixed sample result is shown. No AI model analyzes your photo.</Text>
    </>
  );

  const renderResult = () => (
    <>
      <View style={styles.resultTopBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to scanner" style={styles.backButton} onPress={() => setScreen('scanner')}>
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>
        <Text style={styles.resultTopTitle}>{t('resultTitle')}</Text>
        <View style={styles.headerBalance} />
      </View>

      <View style={styles.demoLabel}>
        <Text style={styles.demoLabelIcon}>✦</Text>
        <Text style={styles.demoLabelText}>SIMULATED DEMO RESULT</Text>
      </View>
      <Text style={styles.resultIntro}>Here’s a sample plant-care card</Text>

      <View style={styles.resultPhoto}>
        {selectedImage ? (
          <Image source={{ uri: selectedImage.uri }} style={styles.resultImage} resizeMode="cover" />
        ) : (
          <View style={styles.resultPlaceholder}>
            <Text style={styles.resultPlaceholderEmoji}>🍅</Text>
            <Text style={styles.resultPlaceholderText}>Tomato leaf · sample</Text>
          </View>
        )}
        <View style={styles.photoCaption}><Text style={styles.photoCaptionText}>SAMPLE GUIDANCE</Text></View>
      </View>

      <View style={styles.resultSummary}>
        <View style={styles.resultSummaryCopy}>
          <Text style={styles.resultEyebrow}>SAMPLE CROP</Text>
          <Text style={styles.resultCrop}>{demoPrediction.crop}</Text>
          <Text style={styles.resultDisease}>{demoPrediction.disease}</Text>
        </View>
        <View style={styles.confidenceBadge}>
          <Text style={styles.confidenceValue}>{demoPrediction.confidence}%</Text>
          <Text style={styles.confidenceLabel}>DEMO confidence</Text>
        </View>
      </View>

      <View style={styles.confidenceTrack}>
        <View style={[styles.confidenceProgress, { width: `${demoPrediction.confidence}%` }]} />
      </View>

      <View style={styles.simulationNotice}>
        <Text style={styles.simulationNoticeIcon}>ⓘ</Text>
        <Text style={styles.simulationNoticeText}>DEMO RESULT: This is simulated sample information for demonstration purposes. It is not an actual AI diagnosis. Your selected image was not analyzed.</Text>
      </View>

      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>What you might notice</Text>
        {demoPrediction.symptoms.map((item) => (
          <View style={styles.bulletRow} key={item}>
            <View style={styles.bulletDot} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>

      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Affected leaf parts · sample</Text>
        {demoPrediction.affectedParts.map((item) => (
          <View style={styles.bulletRow} key={item}>
            <View style={styles.bulletDot} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>

      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Gentle care steps</Text>
        {demoPrediction.management.map((item) => (
          <View style={styles.bulletRow} key={item}>
            <View style={[styles.bulletDot, styles.bulletDotGreen]} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>

      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => setScreen('home')}>
        <Text style={styles.secondaryButtonLabel}>{t('backHome')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        style={styles.primaryButton}
        onPress={() => {
          setSelectedImage(null);
          setScreen('scanner');
        }}
      >
        <Text style={styles.primaryButtonText}>{t('scanAnother')}</Text>
      </Pressable>
    </>
  );

  const renderPlants = () => (
    <>
      {renderHeader(t('allPlants'), 'A LITTLE GREEN, EVERYWHERE')}
      <Text style={styles.welcomeNote}>Your plants, their care notes and all the small wins.</Text>
      <View style={styles.listSummary}>
        <View style={styles.listSummaryIcon}><Text style={styles.gardenIconText}>🌱</Text></View>
        <View>
          <Text style={styles.listSummaryTitle}>{plants.length} plants in your demo garden</Text>
          <Text style={styles.mutedText}>Locally stored sample collection</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => openDemoForm('plant')}>
        <Text style={styles.primaryButtonText}>＋  {t('addPlant')}</Text>
      </Pressable>
      <TextInput
        accessibilityLabel={t('searchPlants')}
        style={styles.searchInput}
        value={plantSearch}
        onChangeText={setPlantSearch}
        placeholder={t('searchPlants')}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['All', 'Vegetable', 'Herb', 'Fruit', 'Houseplant'] as const).map((category) => (
          <Pressable
            key={category}
            accessibilityRole="button"
            accessibilityState={{ selected: plantCategory === category }}
            style={[styles.filterChip, plantCategory === category && styles.filterChipActive]}
            onPress={() => setPlantCategory(category)}
          >
            <Text style={[styles.filterChipText, plantCategory === category && styles.filterChipTextActive]}>
              {category === 'All' ? t('allCategories') : t(category.toLowerCase())}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.plantList}>
        {visiblePlants.map((plant) => renderPlantCard(plant, true))}
        {visiblePlants.length === 0 ? <Text style={styles.emptyState}>{t('emptyPlants')}</Text> : null}
      </View>
      {renderSectionHeading(t('batches'), t('seeAll'), () => setScreen('batches'))}
      {batches.slice(0, 2).map(renderBatchCard)}
    </>
  );

  const renderPlantDetail = () => (
    <>
      {renderHeader(t('plantDetails'), 'YOUR GARDEN')}
      <View style={[styles.detailHero, { backgroundColor: selectedPlant.color }]}>
        <Text style={styles.detailHeroEmoji}>{selectedPlant.emoji}</Text>
        <Text style={styles.detailHeroName}>{selectedPlant.name}</Text>
        <Text style={styles.detailHeroCaption}>{selectedPlant.cropType} · {selectedPlant.variety}</Text>
        <View style={styles.detailStatusPill}>
          <View style={[styles.statusDot, selectedPlant.status === 'Needs attention' && styles.statusDotWarning]} />
          <Text style={styles.detailStatusText}>{selectedPlant.status}</Text>
        </View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Plant overview · demo</Text>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('location')}</Text><Text style={styles.batchInfoValue}>{selectedPlant.location}</Text></View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}><Text style={styles.batchInfoLabel}>{t('planted')}</Text><Text style={styles.batchInfoValue}>{selectedPlant.planted}</Text></View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Care rhythm</Text>
        <View style={styles.careRow}>
          <Text style={styles.careIcon}>💧</Text>
          <View>
            <Text style={styles.careTitle}>{t('watering')}</Text>
            <Text style={styles.detailText}>{selectedPlant.water}</Text>
          </View>
        </View>
        <View style={styles.careRow}>
          <Text style={styles.careIcon}>☀️</Text>
          <View>
            <Text style={styles.careTitle}>{t('light')}</Text>
            <Text style={styles.detailText}>Bright, indirect sunlight</Text>
          </View>
        </View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>A small reminder</Text>
        <Text style={styles.detailText}>Check the underside of leaves when you water. A quick look can help you notice changes early.</Text>
      </View>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => setScreen('scanner')}>
        <Text style={styles.secondaryButtonText}>⌕</Text>
        <Text style={styles.secondaryButtonLabel}>{t('checkLeaf')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.destructiveButton} onPress={deleteSelectedPlant}>
        <Text style={styles.destructiveButtonText}>{t('removePlant')}</Text>
      </Pressable>
    </>
  );

  const renderBatches = () => (
    <>
      {renderHeader(t('allBatches'), 'GROWING SEASON')}
      <Text style={styles.welcomeNote}>A simple overview of what’s growing and where.</Text>
      <View style={styles.batchSeasonCard}>
        <Text style={styles.batchSeasonIcon}>🌤️</Text>
        <View style={styles.batchSeasonCopy}>
          <Text style={styles.batchSeasonTitle}>A season of good growth</Text>
          <Text style={styles.batchSeasonText}>{batches.length} sample batches · local demo data</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => openDemoForm('batch')}>
        <Text style={styles.primaryButtonText}>＋  {t('addBatch')}</Text>
      </Pressable>
      {batches.map(renderBatchCard)}
      {batches.length === 0 ? <Text style={styles.emptyState}>No crop batches yet. Add a batch to get started.</Text> : null}
      <View style={styles.noteCard}>
        <Text style={styles.noteCardTitle}>Keep an eye on the details</Text>
        <Text style={styles.detailText}>Tap a batch for its crop, area, planting date and current stage.</Text>
      </View>
    </>
  );

  const renderBatchDetail = () => (
    <>
      {renderHeader(t('batchDetails'), 'CROP BATCH')}
      <View style={[styles.detailHero, { backgroundColor: selectedBatch.color }]}>
        <Text style={styles.detailHeroEmoji}>{selectedBatch.emoji}</Text>
        <Text style={styles.detailHeroName}>{selectedBatch.name}</Text>
        <Text style={styles.detailHeroCaption}>{selectedBatch.crop} · {selectedBatch.plantCount} plants</Text>
        <View style={styles.batchDetailStage}><Text style={styles.batchDetailStageText}>{selectedBatch.stage}</Text></View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Batch overview</Text>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('crop')}</Text><Text style={styles.batchInfoValue}>{selectedBatch.crop}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('plantCount')}</Text><Text style={styles.batchInfoValue}>{selectedBatch.plantCount}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('location')}</Text><Text style={styles.batchInfoValue}>{selectedBatch.location}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>Growing area</Text><Text style={styles.batchInfoValue}>{selectedBatch.area}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('planted')}</Text><Text style={styles.batchInfoValue}>{selectedBatch.planted}</Text></View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}><Text style={styles.batchInfoLabel}>Current stage</Text><Text style={styles.batchInfoValue}>{selectedBatch.stage}</Text></View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>Field note</Text>
        <Text style={styles.detailText}>Sample batch details are stored locally for this demo. No farm records are uploaded.</Text>
      </View>
      <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => openDemoForm('batch', selectedBatch)}>
        <Text style={styles.secondaryButtonLabel}>{t('editBatch')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.destructiveButton} onPress={deleteSelectedBatch}>
        <Text style={styles.destructiveButtonText}>{t('deleteBatch')}</Text>
      </Pressable>
    </>
  );

  const renderHistory = () => (
    <>
      {renderHeader(t('historyTitle'), 'YOUR CHECK-INS')}
      <Text style={styles.welcomeNote}>A helpful little timeline of observations.</Text>
      <View style={styles.historyBanner}>
        <Text style={styles.historyBannerIcon}>📒</Text>
        <View>
          <Text style={styles.historyBannerTitle}>Every check-in counts</Text>
          <Text style={styles.historyBannerText}>New demo scans appear here instantly.</Text>
        </View>
      </View>
      <TextInput
        accessibilityLabel={t('searchHistory')}
        style={styles.searchInput}
        value={historySearch}
        onChangeText={setHistorySearch}
        placeholder={t('searchHistory')}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['All', 'Needs attention', 'Looking healthy'] as const).map((filter) => (
          <Pressable
            key={filter}
            accessibilityRole="button"
            accessibilityState={{ selected: historyFilter === filter }}
            style={[styles.filterChip, historyFilter === filter && styles.filterChipActive]}
            onPress={() => setHistoryFilter(filter)}
          >
            <Text style={[styles.filterChipText, historyFilter === filter && styles.filterChipTextActive]}>
              {filter === 'All' ? t('allCategories') : filter === 'Needs attention' ? t('attention') : t('healthy')}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.timelineHeading}>RECENT</Text>
      <View style={styles.surfaceCard}>
        {visibleObservations.map(renderObservation)}
      </View>
      {visibleObservations.length === 0 ? <Text style={styles.emptyState}>{t('emptyHistory')}</Text> : null}
      <Text style={styles.historyFootnote}>Your demo history is saved locally on this device and is visible only to this account.</Text>
    </>
  );

  const renderObservationDetail = () => (
    <>
      {renderHeader(t('observationDetails'), 'DEMO HISTORY')}
      {selectedObservation.imageUri ? (
        <Image source={{ uri: selectedObservation.imageUri }} style={styles.detailObservationImage} resizeMode="cover" />
      ) : null}
      <View style={styles.detailHero}>
        <Text style={styles.detailHeroEmoji}>{selectedObservation.emoji}</Text>
        <Text style={styles.detailHeroName}>{selectedObservation.crop}</Text>
        <Text style={styles.detailHeroCaption}>{selectedObservation.disease}</Text>
        <View style={styles.demoPill}><Text style={styles.demoPillText}>DEMO RESULT</Text></View>
      </View>
      <View style={styles.detailCard}>
        <Text style={styles.detailTitle}>{t('sampleObservation')}</Text>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('date')}</Text><Text style={styles.batchInfoValue}>{selectedObservation.date}</Text></View>
        <View style={styles.batchInfoRow}><Text style={styles.batchInfoLabel}>{t('confidence')}</Text><Text style={styles.batchInfoValue}>{selectedObservation.confidence}% · demo</Text></View>
        <View style={[styles.batchInfoRow, styles.batchInfoLast]}><Text style={styles.batchInfoLabel}>{t('status')}</Text><Text style={styles.batchInfoValue}>{selectedObservation.status}</Text></View>
      </View>
      <View style={styles.simulationNotice}>
        <Text style={styles.simulationNoticeIcon}>ⓘ</Text>
        <Text style={styles.simulationNoticeText}>This sample history is stored locally for this account. It is not a real diagnosis.</Text>
      </View>
    </>
  );

  const renderProfile = () => (
    <>
      {renderHeader(t('profileTitle'), 'GARDEN KEEPER')}
      <View style={styles.profileCard}>
        <View style={styles.profileAvatar}>
          <Text style={styles.profileAvatarText}>
            {currentUser?.fullName.trim().charAt(0).toLocaleUpperCase() || 'P'}
          </Text>
        </View>
        <Text style={styles.profileName}>{currentUser?.fullName}</Text>
        <Text style={styles.profileLocation}>{currentUser?.email} · {t('demoAccount')}</Text>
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
        {languageOptions.map((item) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: language === item.code }}
            key={item.code}
            style={styles.languageRow}
            onPress={() => chooseLanguage(item.code)}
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
          { text: t('logout'), style: 'destructive', onPress: () => { void logout(); } },
        ])}
      >
        <Text style={styles.secondaryButtonLabel}>{t('logout')}</Text>
      </Pressable>
    </>
  );

  const renderContent = () => {
    if (isScanning) {
      return (
        <View style={styles.loadingScreen}>
          <View style={styles.loadingIllustration}>
            <Text style={styles.loadingEmoji}>🌿</Text>
            <View style={styles.loadingSparkle}><Text style={styles.sparkleText}>✦</Text></View>
          </View>
          <ActivityIndicator size="small" color={palette.green} />
          <Text style={styles.loadingTitle}>Preparing your sample</Text>
          <Text style={styles.loadingText}>A short demo moment — no image analysis is taking place.</Text>
        </View>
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

  const renderAuthLanguageOptions = () => (
    <View style={styles.authLanguageOptions}>
      {languageOptions.map((item) => (
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: language === item.code }}
          key={item.code}
          style={[styles.authLanguageOption, language === item.code && styles.authLanguageOptionSelected]}
          onPress={() => chooseLanguage(item.code)}
        >
          <Text style={[styles.authLanguageText, language === item.code && styles.authLanguageTextSelected]}>
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const renderAuthInput = (
    field: keyof typeof authForm,
    label: string,
    placeholder: string,
  ) => (
    <View style={styles.authInputGroup}>
      <Text style={styles.authInputLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={field === 'email' ? 'none' : field === 'password' || field === 'confirmPassword' ? 'none' : 'words'}
        autoComplete={field === 'fullName' ? 'name' : field === 'email' ? 'email' : 'off'}
        keyboardType={field === 'email' ? 'email-address' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        returnKeyType={field === 'confirmPassword' || (authScreen === 'login' && field === 'password') ? 'done' : 'next'}
        secureTextEntry={field === 'password' || field === 'confirmPassword'}
        style={styles.authInput}
        textContentType={field === 'fullName' ? 'name' : field === 'email' ? 'emailAddress' : 'none'}
        value={authForm[field]}
        onChangeText={(value) => setAuthForm((current) => ({ ...current, [field]: value }))}
        onSubmitEditing={() => {
          if (field === 'confirmPassword' || (authScreen === 'login' && field === 'password')) {
            void submitAuthForm();
          }
        }}
      />
    </View>
  );

  const renderAuthScreen = () => (
    <SafeAreaView style={[styles.safeArea, styles.authSafeArea]}>
      <StatusBar style="dark" />
      {!isAppReady ? (
        <View style={styles.authLoading}>
          <ActivityIndicator size="large" color={palette.green} />
          <Text style={styles.authLoadingText}>{t('loading')}</Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.authKeyboard}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.authContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {authScreen === 'welcome' ? (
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
                  {renderAuthLanguageOptions()}
                </View>

                {authError ? <Text style={styles.authError}>{authError}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={authBusy}
                  style={styles.authPrimaryButton}
                  onPress={() => { setAuthScreen('login'); setAuthError(''); }}
                >
                  <Text style={styles.authPrimaryButtonText}>{t('loginAction')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={authBusy}
                  style={styles.authSecondaryButton}
                  onPress={() => { setAuthScreen('signup'); setAuthError(''); }}
                >
                  <Text style={styles.authSecondaryButtonText}>{t('signupAction')}</Text>
                </Pressable>
                <Text style={styles.authDemoNote}>{t('authDemoNote')}</Text>
              </>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('backHome')}
                  style={styles.authBackButton}
                  onPress={() => { setAuthScreen('welcome'); setAuthError(''); }}
                >
                  <Text style={styles.authBackText}>‹</Text>
                  <Text style={styles.authBackLabel}>{t('authWelcome')}</Text>
                </Pressable>
                <View style={styles.authFormHeader}>
                  <View style={styles.authBrandMark}><Text style={styles.authBrandLeaf}>🌿</Text></View>
                  <Text style={styles.authFormTitle}>
                    {authScreen === 'signup' ? t('signupTitle') : t('loginTitle')}
                  </Text>
                  <Text style={styles.authFormSubtitle}>{t('authSubtitle')}</Text>
                </View>
                <View style={styles.authFormCard}>
                  {authScreen === 'signup'
                    ? renderAuthInput('fullName', t('fullName'), t('fullName'))
                    : null}
                  {renderAuthInput('email', t('email'), 'name@example.com')}
                  {renderAuthInput('password', t('password'), '••••••••')}
                  {authScreen === 'signup'
                    ? renderAuthInput('confirmPassword', t('confirmPassword'), '••••••••')
                    : null}
                  {authError ? <Text accessibilityRole="alert" style={styles.authError}>{authError}</Text> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: authBusy }}
                    disabled={authBusy}
                    style={[styles.authPrimaryButton, authBusy && styles.authButtonDisabled]}
                    onPress={() => { void submitAuthForm(); }}
                  >
                    {authBusy
                      ? <ActivityIndicator color={palette.white} />
                      : <Text style={styles.authPrimaryButtonText}>
                        {authScreen === 'signup' ? t('createAccount') : t('loginAction')}
                      </Text>}
                  </Pressable>
                  <View style={styles.authSwitchRow}>
                    <Text style={styles.authSwitchText}>
                      {authScreen === 'signup' ? t('haveAccount') : t('noAccount')}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setAuthScreen(authScreen === 'signup' ? 'login' : 'signup');
                        setAuthError('');
                      }}
                    >
                      <Text style={styles.authSwitchAction}>
                        {authScreen === 'signup' ? t('loginAction') : t('signupAction')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
                <View style={styles.authLanguageBlock}>
                  <Text style={styles.authSectionLabel}>{t('language')}</Text>
                  {renderAuthLanguageOptions()}
                </View>
                <Text style={styles.authDemoNote}>{t('authDemoNote')}</Text>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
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
        {!isScanning ? (
          <View style={styles.bottomBar}>
            {tabItems.map((item) => {
              const isActive = activeTab === item.id;
              const isScanner = item.id === 'scanner';
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(item.key)}
                  accessibilityState={{ selected: isActive }}
                  key={item.id}
                  style={styles.tabButton}
                  onPress={() => setScreen(item.id)}
                >
                  <View style={[styles.tabIconWrap, isActive && !isScanner && styles.tabIconWrapActive, isScanner && styles.scanTabIcon, isActive && isScanner && styles.scanTabIconActive]}>
                    <Text style={[styles.tabIconText, isActive && !isScanner && styles.tabIconTextActive, isScanner && styles.scanTabIconText]}>{item.icon}</Text>
                  </View>
                  <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{t(item.key)}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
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
                <Pressable accessibilityRole="button" style={styles.formSave} onPress={saveDemoForm}>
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
