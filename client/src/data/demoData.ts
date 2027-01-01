import type { CropCatalogItem } from '../types/demo';

// Decorative metadata only; catalogue entries always come from the backend.
export const cropCatalog: CropCatalogItem[] = [
  { id: 'tomato', name: 'Tomato', emoji: '🍅', color: '#FCE9DF' },
  { id: 'potato', name: 'Potato', emoji: '🥔', color: '#F1E9DD' },
  { id: 'rice', name: 'Rice', emoji: '🌾', color: '#F3F0DA' },
  { id: 'mango', name: 'Mango', emoji: '🥭', color: '#F8F1D9' },
  { id: 'pepper', name: 'Pepper', emoji: '🌶️', color: '#F9EEDF' },
  { id: 'basil', name: 'Basil', emoji: '🌿', color: '#E8F2E4' },
];
