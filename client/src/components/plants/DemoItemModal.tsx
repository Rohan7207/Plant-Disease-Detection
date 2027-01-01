import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { AppStyles } from '../../theme/appStyles';
import type { CropCatalogItem, DemoFormKind } from '../../types/demo';
import { palette } from '../../theme/tokens';

export type DemoFormValues = {
  name: string;
  crop: string;
  location: string;
  planted: string;
  plantCount: string;
  area: string;
  areaUnit: string;
  variety: string;
  notes: string;
};

interface DemoItemModalProps {
  styles: AppStyles;
  t: (key: string) => string;
  formKind: DemoFormKind | null;
  editingPlantId: string | null;
  editingBatchId: string | null;
  formValues: DemoFormValues;
  cropCatalog: CropCatalogItem[];
  setFormValues: (update: (current: DemoFormValues) => DemoFormValues) => void;
  onClose: () => void;
  onSave: () => void;
}

export default function DemoItemModal({
  styles,
  t,
  formKind,
  editingPlantId,
  editingBatchId,
  formValues,
  cropCatalog,
  setFormValues,
  onClose,
  onSave,
}: DemoItemModalProps) {
  const formFields: { key: keyof DemoFormValues; label: string; placeholder: string }[] =
    formKind === 'plant'
      ? [
        { key: 'name', label: t('plantName'), placeholder: t('plantName') },
        { key: 'crop', label: t('cropType'), placeholder: t('cropType') },
        { key: 'variety', label: t('variety'), placeholder: t('variety') },
        { key: 'location', label: t('location'), placeholder: t('location') },
        { key: 'planted', label: t('planted'), placeholder: 'YYYY-MM-DD' },
        { key: 'notes', label: t('notes'), placeholder: t('notes') },
      ]
      : [
        { key: 'name', label: t('batchName'), placeholder: t('batchName') },
        { key: 'crop', label: t('crop'), placeholder: t('crop') },
        { key: 'variety', label: t('variety'), placeholder: t('variety') },
        { key: 'plantCount', label: t('plantCount'), placeholder: t('plantCount') },
        { key: 'location', label: t('location'), placeholder: t('location') },
        { key: 'planted', label: t('planted'), placeholder: 'YYYY-MM-DD' },
        { key: 'area', label: t('growingArea'), placeholder: t('growingArea') },
        { key: 'areaUnit', label: t('areaUnit'), placeholder: t('areaUnit') },
        { key: 'notes', label: t('notes'), placeholder: t('notes') },
      ];

  return (
    <Modal
      visible={formKind !== null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.modalBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>
            {formKind === 'plant'
              ? editingPlantId ? t('editPlant') : t('addPlant')
              : editingBatchId ? t('editBatch') : t('addBatch')}
          </Text>
          <Text style={styles.formCaption}>
            {t('formCaption')}
          </Text>
          <ScrollView style={styles.formScroll} keyboardShouldPersistTaps="handled">
            {formFields.map((field) => (
              <View key={field.key} style={styles.formField}>
                <Text style={styles.formLabel}>{field.label}</Text>
                {field.key === 'crop' ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                    {cropCatalog.map((crop) => <Pressable key={crop.id} accessibilityRole="button" accessibilityState={{ selected: formValues.crop === crop.name || formValues.crop === crop.id }} style={[styles.filterChip, (formValues.crop === crop.name || formValues.crop === crop.id) && styles.filterChipActive]} onPress={() => setFormValues((current) => ({ ...current, crop: crop.name }))}><Text style={styles.filterChipText}>{crop.name}</Text></Pressable>)}
                  </ScrollView>
                ) : <TextInput
                  accessibilityLabel={field.label}
                  style={styles.formInput}
                  value={formValues[field.key]}
                  onChangeText={(value) => setFormValues((current) => ({ ...current, [field.key]: value }))}
                  placeholder={field.placeholder}
                  placeholderTextColor={palette.muted}
                  keyboardType={field.key === 'plantCount' ? 'number-pad' : 'default'}
                  multiline={field.key === 'notes'}
                  autoCapitalize={field.key === 'plantCount' ? 'none' : 'sentences'}
                />}
              </View>
            ))}
            <View style={styles.formActions}>
              <Pressable accessibilityRole="button" style={styles.formCancel} onPress={onClose}>
                <Text style={styles.formCancelText}>{t('cancel')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.formSave} onPress={onSave}>
                <Text style={styles.formSaveText}>{t('save')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
