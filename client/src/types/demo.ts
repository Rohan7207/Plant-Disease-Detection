export type LanguageCode = 'en' | 'kn' | 'hi';
export type Tab = 'home' | 'plants' | 'scanner' | 'history' | 'profile';
export type Screen =
  | Tab
  | 'batches'
  | 'plant-detail'
  | 'batch-detail'
  | 'observation-detail'
  | 'result';
export type PlantCategory = 'Vegetable' | 'Herb' | 'Fruit' | 'Houseplant';

export interface Plant {
  id: string;
  name: string;
  cropType: string;
  cropCode?: string;
  variety: string;
  notes?: string;
  category: PlantCategory;
  location: string;
  planted: string;
  emoji: string;
  color: string;
  status?: string;
  water?: string;
  createdAt?: string | null;
}

export interface Batch {
  id: string;
  name: string;
  crop: string;
  cropCode?: string;
  variety?: string;
  notes?: string;
  plantCount: number | null;
  location: string;
  area: string;
  planted: string;
  stage?: string;
  emoji: string;
  color: string;
  createdAt?: string | null;
}

export interface Observation {
  id: string;
  crop: string;
  disease: string;
  time: string;
  date: string;
  status: 'Needs attention' | 'Looking healthy';
  confidence: number;
  emoji: string;
  imageUri?: string;
  isHealthy?: boolean;
  modelVersion?: string;
  predictionId?: string;
  topPredictions?: { crop: string; disease: string; confidence: number }[];
  quality?: Record<string, unknown>;
  plantId?: string | null;
  batchId?: string | null;
  demo?: boolean;
  createdAt?: string;
  activityType?: 'prediction';
}

export interface CropCatalogItem {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export type DemoFormKind = 'plant' | 'batch';

export interface DemoUser {
  id: string;
  fullName: string;
  email: string;
  language: LanguageCode;
  createdAt: string;
}

