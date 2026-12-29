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
  variety: string;
  category: PlantCategory;
  location: string;
  planted: string;
  emoji: string;
  color: string;
  status: string;
  water: string;
}

export interface Batch {
  id: string;
  name: string;
  crop: string;
  plantCount: number;
  location: string;
  area: string;
  planted: string;
  stage: string;
  emoji: string;
  color: string;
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
}

export interface CropCatalogItem {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export interface DemoPrediction {
  crop: string;
  disease: string;
  confidence: number;
  symptoms: string[];
  affectedParts: string[];
  management: string[];
}

export type DemoFormKind = 'plant' | 'batch';

export interface DemoUser {
  id: string;
  fullName: string;
  email: string;
  language: LanguageCode;
  createdAt: string;
}

export interface PersistedUserData {
  user: DemoUser;
  plants: Plant[];
  batches: Batch[];
  observations: Observation[];
  remindersEnabled: boolean;
}
