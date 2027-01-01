import { apiDelete, apiGet, apiPatch, apiPost, apiUploadImage } from './client';

export interface Page<T> {
  items: T[];
  pagination: { page: number; per_page: number; total: number; pages: number; has_next?: boolean; has_previous?: boolean };
}

export interface ApiCrop {
  code: string;
  display_name: string;
  scientific_name: string | null;
}

export interface ApiCropDisease {
  code: string;
  display_name: string;
  scientific_name: string | null;
  is_healthy: boolean;
  class_name: string;
}

export interface ModelCapabilities {
  model_variant: 'phase2' | 'curated_23';
  model_version: string;
  class_count: number;
  max_upload_size_bytes?: number;
  supported_crops: string[];
  supported_classes: { crop: string; disease: string; class_name: string }[];
}

export interface ApiPlant {
  id: string;
  name: string;
  crop: { code: string; name: string };
  variety: string | null;
  planted_on: string | null;
  location: string | null;
  notes: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ApiBatch {
  id: string;
  name: string;
  crop: { code: string; display_name: string } | null;
  variety: string | null;
  planted_on: string | null;
  cultivated_area: string | null;
  area_unit: string | null;
  plant_count: number | null;
  location: string | null;
  notes: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ApiPrediction {
  prediction_id: string;
  created_at: string;
  image_asset_id?: number;
  plant_id?: string | null;
  batch_id?: string | null;
  is_healthy?: boolean;
  crop: string | { code: string; display_name: string };
  disease: string | { code: string; display_name: string; scientific_name?: string | null; is_healthy: boolean } | null;
  confidence: number;
  model_version?: string;
  top_predictions?: { crop: string; disease: string; class?: string; confidence: number }[];
  crop_probabilities: Record<string, number>;
  quality?: Record<string, unknown>;
  image?: { image_asset_id: number; url: string | null; original_filename?: string; mime_type?: string; file_size_bytes?: number; created_at?: string };
  plant?: { plant_id: string; name: string } | null;
  crop_batch?: { batch_id: string; name: string } | null;
}

export interface ApiDashboard {
  period: '7d' | '30d' | 'all';
  summary: { total_scans: number; healthy_scans: number; diseased_scans: number; active_plants: number; active_batches: number; unclassified_scans: number };
  scan_trends: { date: string; total_scans: number }[];
  health_distribution: { healthy: number; diseased: number };
  crop_statistics: { crop_code: string; crop_name: string; total_scans: number }[];
  disease_statistics: { disease_code: string; disease_name: string; crop_name: string; total_scans: number }[];
  recent_predictions: ApiPrediction[];
}

export const listCrops = () => apiGet<{ total: number; crops: ApiCrop[] }>('/api/crops', false);
export const getCrop = (code: string) => apiGet<ApiCrop>(`/api/crops/${encodeURIComponent(code)}`, false);
export const listCropDiseases = (code: string) => apiGet<{ crop: string; display_name: string; total_classes: number; classes: ApiCropDisease[] }>(`/api/crops/${encodeURIComponent(code)}/diseases`, false);
export const getDisease = (crop: string, disease: string, language: string) => apiGet<Record<string, unknown>>(`/api/diseases/${encodeURIComponent(crop)}/${encodeURIComponent(disease)}?language=${encodeURIComponent(language)}`, false);
export const getModelCapabilities = () => apiGet<ModelCapabilities>('/api/model/capabilities', false);

export const listPlants = (page = 1, perPage = 100) => apiGet<Page<ApiPlant>>(`/api/plants?page=${page}&per_page=${perPage}`);
export const createPlant = (data: Record<string, unknown>) => apiPost<ApiPlant>('/api/plants', data);
export const getPlant = (id: string) => apiGet<ApiPlant>(`/api/plants/${encodeURIComponent(id)}`);
export const updatePlant = (id: string, data: Record<string, unknown>) => apiPatch<ApiPlant>(`/api/plants/${encodeURIComponent(id)}`, data);
export const deletePlant = (id: string) => apiDelete<{ id: string; deleted: boolean }>(`/api/plants/${encodeURIComponent(id)}`);

export const listBatches = (page = 1, perPage = 100) => apiGet<Page<ApiBatch>>(`/api/crop-batches?page=${page}&per_page=${perPage}`);
export const createBatch = (data: Record<string, unknown>) => apiPost<ApiBatch>('/api/crop-batches', data);
export const getBatch = (id: string) => apiGet<ApiBatch>(`/api/crop-batches/${encodeURIComponent(id)}`);
export const updateBatch = (id: string, data: Record<string, unknown>) => apiPatch<ApiBatch>(`/api/crop-batches/${encodeURIComponent(id)}`, data);
export const deleteBatch = (id: string) => apiDelete<{ id: string; deleted: boolean }>(`/api/crop-batches/${encodeURIComponent(id)}`);

export const getDashboard = (period: '7d' | '30d' | 'all') => apiGet<ApiDashboard>(`/api/dashboard?period=${period}`);
export const listPredictions = (page = 1, perPage = 10, filters: { crop_code?: string; disease_code?: string } = {}) => {
  const query = new URLSearchParams({ page: String(page), per_page: String(perPage), ...filters });
  return apiGet<Page<ApiPrediction>>(`/api/predictions?${query.toString()}`);
};
export const getPrediction = (id: string) => apiGet<ApiPrediction>(`/api/predictions/${encodeURIComponent(id)}`);
export const uploadPredictionImage = (uri: string, mimeType: string, filename: string) => apiUploadImage(uri, mimeType, filename);
export const requestPrediction = (data: {
  image_asset_id: number;
  idempotency_key: string;
  crop_code: string;
  plant_id?: string;
  batch_id?: string;
}) => apiPost<ApiPrediction>('/api/predict', data);