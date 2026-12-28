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
import type { DemoFormKind } from '../../types/demo';
import { palette } from '../../theme/tokens';

export type DemoFormValues = {
  name: string;
  crop: string;
  location: string;
  planted: string;
  plantCount: string;
  area: string;
};

interface DemoItemModalProps {
  styles: AppStyles;
  t: (key: string) => string;
  formKind: DemoFormKind | null;
  editingPlantId: string | null;
  editingBatchId: string | null;
  formValues: DemoFormValues;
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
  setFormValues,
  onClose,
  onSave,
}: DemoItemModalProps) {
  const formFields: { key: keyof DemoFormValues; label: string; placeholder: string }[] =
    formKind === 'plant'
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
            Demo changes are saved locally to this account on this device.
          </Text>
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
