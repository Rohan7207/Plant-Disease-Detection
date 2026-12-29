import { cropCatalog as sampleCropCatalog } from '../data/demoData';
import type { CropCatalogItem } from '../types/demo';

interface ApiCrop {
  code: string;
  display_name: string;
  scientific_name: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const getApiBaseUrl = (): string | null => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!configuredUrl || configuredUrl.includes('YOUR_DEVELOPMENT_MACHINE_LAN_IP')) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be a valid HTTP or HTTPS URL.');
  }

  if (
    (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:')
    || parsedUrl.username
    || parsedUrl.password
  ) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must be a valid HTTP or HTTPS URL.');
  }

  return configuredUrl.replace(/\/+$/, '');
};

const parseCrop = (value: unknown): ApiCrop | null => {
  if (
    !isRecord(value)
    || typeof value.code !== 'string'
    || !value.code.trim()
    || typeof value.display_name !== 'string'
    || !value.display_name.trim()
    || (value.scientific_name !== null && typeof value.scientific_name !== 'string')
  ) {
    return null;
  }

  return {
    code: value.code.trim(),
    display_name: value.display_name.trim(),
    scientific_name: value.scientific_name,
  };
};

const toCropCatalogItem = (crop: ApiCrop): CropCatalogItem => {
  const sample = sampleCropCatalog.find((item) =>
    item.id.toLowerCase() === crop.code.toLowerCase()
    || item.name.toLowerCase() === crop.display_name.toLowerCase(),
  );

  return {
    id: crop.code,
    name: crop.display_name,
    emoji: sample?.emoji ?? '🌱',
    color: sample?.color ?? '#EAF3E7',
  };
};

export const fetchCropCatalog = async (
  baseUrl: string,
  signal: AbortSignal,
): Promise<CropCatalogItem[]> => {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/crops`, {
      headers: { Accept: 'application/json' },
      method: 'GET',
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('Could not reach the PlantCare API. Check the server address and your connection.');
  }

  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new Error(`The PlantCare API returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const message = isRecord(payload)
      && isRecord(payload.error)
      && typeof payload.error.message === 'string'
      ? payload.error.message
      : `The PlantCare API request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }

  if (
    !isRecord(payload)
    || payload.success !== true
    || !isRecord(payload.data)
    || !Array.isArray(payload.data.crops)
    || typeof payload.data.total !== 'number'
    || !Number.isInteger(payload.data.total)
    || payload.data.total < 0
  ) {
    throw new Error('The PlantCare API returned an unexpected crop catalog format.');
  }

  const crops = payload.data.crops.map(parseCrop);
  const validCrops = crops.filter((crop): crop is ApiCrop => crop !== null);
  if (validCrops.length !== crops.length || validCrops.length !== payload.data.total) {
    throw new Error('The PlantCare API returned invalid crop catalog entries.');
  }

  return validCrops.map(toCropCatalogItem);
};
