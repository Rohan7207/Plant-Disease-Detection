import { cropCatalog as cropAppearanceFallback } from '../data/demoData';
import { clearTokens, loadTokens, saveTokens, type BackendTokens } from '../auth/tokenStore';
import type { CropCatalogItem } from '../types/demo';
import { File } from 'expo-file-system';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code = 'API_ERROR',
    readonly stage: ApiRequestStage = 'request',
    readonly retryable = false,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type ApiRequestStage = 'configuration' | 'upload' | 'prediction' | 'refresh' | 'request';

const safeMessages: Record<string, string> = {
  API_NOT_CONFIGURED: 'PlantCare API address is not configured.',
  API_CONFIGURATION_INVALID: 'PlantCare API address is invalid. Check the app configuration.',
  NETWORK_ERROR: 'Unable to connect to PlantCare. Check your connection.',
  UPLOAD_NETWORK_ERROR: 'Unable to connect to PlantCare. Check your connection.',
  SERVER_UNAVAILABLE: 'PlantCare server is currently unavailable. Try again shortly.',
  SERVICE_UNAVAILABLE: 'PlantCare server is currently unavailable. Try again shortly.',
  IMAGE_TOO_LARGE: 'This image is too large. Choose a smaller image.',
  UNSUPPORTED_IMAGE: 'This image format is not supported. Select another image.',
  IMAGE_QUALITY_REJECTED: 'Please select a clearer leaf image with sufficient lighting.',
  IMAGE_STORAGE_UNAVAILABLE: 'Image upload is temporarily unavailable. Please try again later.',
  IMAGE_STORAGE_TIMEOUT: 'Image upload took too long. Please try again.',
  IMAGE_STORAGE_AUTH_FAILED: 'Image upload is temporarily unavailable. Please try again later.',
  IMAGE_STORAGE_INVALID_RESPONSE: 'Image upload is temporarily unavailable. Please try again later.',
  PREDICTION_FAILED: "We couldn't analyze this image right now. Please try again.",
  MODEL_RESULT_MISMATCH: 'The active model returned an unsupported result. Please try again later.',
  PREDICTION_PERSISTENCE_FAILED: "We couldn't analyze this image right now. Please try again.",
  MODEL_CATALOG_MISMATCH: "We couldn't analyze this image right now. Please try again.",
  INVALID_IMAGE_ASSET_ID: 'The uploaded image could not be verified. Please upload it again.',
  INVALID_IDEMPOTENCY_KEY: 'The analysis request was invalid. Please try again.',
  INVALID_STORED_IMAGE: 'The uploaded image could not be read. Please upload it again.',
  IMAGE_REQUIRED: 'Select an image before uploading.',
  EMPTY_IMAGE: 'The selected image is empty. Choose another image.',
  IMAGE_PERSISTENCE_FAILED: 'Image upload is temporarily unavailable. Please try again later.',
  INVALID_PREDICTION_ASSOCIATION: 'Choose either a plant or a batch, not both.',
  UNSUPPORTED_STORAGE_PROVIDER: 'The uploaded image could not be retrieved. Please upload it again.',
  UNSUPPORTED_FIELDS: 'The request contains unsupported fields.',
  SESSION_EXPIRED: 'Your session has expired. Please sign in again.',
  INVALID_UPLOAD_RESPONSE: 'The upload response was invalid. Please try again.',
  REQUEST_TIMEOUT: 'The request took too long. Please try again.',
  UPLOAD_TIMEOUT: 'Image upload took too long. Please try again.',
  REQUEST_ABORTED: 'The request was cancelled.',
};

const safeBackendMessageCodes = new Set([
  'VALIDATION_ERROR', 'NOT_FOUND', 'UNAUTHORIZED', 'APP_ERROR',
]);

const messageForError = (code: string | undefined, backendMessage: unknown, status: number): string => {
  if (code && safeMessages[code]) return safeMessages[code];
  if (status === 401) return safeMessages.SESSION_EXPIRED;
  if (status >= 500) return safeMessages.SERVER_UNAVAILABLE;
  if (code && safeBackendMessageCodes.has(code) && typeof backendMessage === 'string' && backendMessage.trim()) return backendMessage;
  return `The API request failed (HTTP ${status}).`;
};

export interface ApiEnvelope<T> {
  success: true;
  data: T;
}

let refreshInFlight: Promise<BackendTokens | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export const setSessionExpiredHandler = (handler: (() => void) | null): (() => void) => {
  sessionExpiredHandler = handler;
  return () => { if (sessionExpiredHandler === handler) sessionExpiredHandler = null; };
};

const notifySessionExpired = () => sessionExpiredHandler?.();

interface ApiCrop {
  code: string;
  display_name: string;
  scientific_name: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const parseResponse = async <T>(response: Response, stage: ApiRequestStage): Promise<T> => {
  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new ApiError('The API returned an invalid response.', response.status, 'INVALID_RESPONSE', stage, false, response.headers.get('X-Request-ID') ?? undefined);
  }

  if (!response.ok) {
    const envelope = isRecord(payload) ? payload : {};
    const error = isRecord(envelope.error) ? envelope.error : {};
    const code = typeof error.code === 'string' ? error.code : 'HTTP_ERROR';
    const backendMessage = typeof error.message === 'string' ? error.message : envelope.message;
    const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
    throw new ApiError(messageForError(code, backendMessage, response.status), response.status, code, stage, retryable, response.headers.get('X-Request-ID') ?? undefined);
  }

  if (!isRecord(payload) || payload.success !== true || !('data' in payload)) {
    throw new ApiError('The API returned an unexpected response format.', response.status, 'INVALID_RESPONSE', stage, false, response.headers.get('X-Request-ID') ?? undefined);
  }
  return payload.data as T;
};

const fetchWithDiagnostics = async (
  url: string,
  init: RequestInit,
  stage: ApiRequestStage,
  timeoutMs = 30_000,
): Promise<Response> => {
  const controller = new AbortController();
  const originalSignal = init.signal;
  let timedOut = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const abortFromCaller = () => controller.abort();
  if (originalSignal?.aborted) {
    throw new ApiError('The request was cancelled.', 0, 'REQUEST_ABORTED', stage);
  }
  originalSignal?.addEventListener('abort', abortFromCaller, { once: true });
  timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);


  try {

  const response = await fetch(url, {
    ...init,
    signal: controller.signal,
  });

  return response;
  } catch (error) {
    console.error('[UPLOAD DEBUG] Original fetch error:', error);
      console.error(
        '[UPLOAD DEBUG] Error name:',
        error instanceof Error ? error.name : typeof error
      );
      console.error(
        '[UPLOAD DEBUG] Error message:',
        error instanceof Error ? error.message : String(error)
      );

    if (timedOut) {
      const code = stage === 'upload' ? 'UPLOAD_TIMEOUT' : 'REQUEST_TIMEOUT';
      throw new ApiError(messageForError(code, undefined, 0), 0, code, stage, true);
    }
    if (originalSignal?.aborted || controller.signal.aborted) {
      throw new ApiError(messageForError('REQUEST_ABORTED', undefined, 0), 0, 'REQUEST_ABORTED', stage);
    }
    const code = stage === 'upload' ? 'UPLOAD_NETWORK_ERROR' : 'NETWORK_ERROR';
    throw new ApiError(messageForError(code, undefined, 0), 0, code, stage, true);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
    originalSignal?.removeEventListener('abort', abortFromCaller);
  }
};

const refreshSession = async (): Promise<BackendTokens | null> => {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const current = await loadTokens();
    if (!current) return null;
    let baseUrl: string | null;
    try {
      baseUrl = getApiBaseUrl();
    } catch {
      throw new ApiError(safeMessages.API_CONFIGURATION_INVALID, 0, 'API_CONFIGURATION_INVALID', 'configuration');
    }
    if (!baseUrl) return null;
    const response = await fetchWithDiagnostics(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    }, 'refresh');
    try {
      const data = await parseResponse<{ tokens: BackendTokens }>(response, 'refresh');
      await saveTokens(data.tokens);
      return data.tokens;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearTokens();
      throw error;
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
};

export interface ApiRequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
  authenticated?: boolean;
  timeoutMs?: number;
}

export const apiRequest = async <T>(path: string, options: ApiRequestOptions = {}): Promise<T> => {
  const { authenticated = true, body: requestBody, headers: requestHeaders, timeoutMs, ...requestInit } = options;
  const stage: ApiRequestStage = path === '/api/images/upload'
    ? 'upload'
    : path === '/api/predict' ? 'prediction' : 'request';
  let baseUrl: string | null;
  try {
    baseUrl = getApiBaseUrl();
  } catch {
    throw new ApiError(safeMessages.API_CONFIGURATION_INVALID, 0, 'API_CONFIGURATION_INVALID', 'configuration');
  }
  if (!baseUrl) throw new ApiError(safeMessages.API_NOT_CONFIGURED, 0, 'API_NOT_CONFIGURED', 'configuration');

  const send = async (accessToken?: string): Promise<Response> => {
    const headers: Record<string, string> = { Accept: 'application/json', ...requestHeaders };
    let body: BodyInit | undefined;
    if (requestBody instanceof FormData) {
      body = requestBody;
    } else if (requestBody !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(requestBody);
    }
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      return await fetchWithDiagnostics(`${baseUrl}${path}`, {
        ...requestInit,
        headers,
        body,
      }, stage, timeoutMs ?? (stage === 'upload' ? 90_000 : 30_000));
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('The request could not be completed.', 0, 'REQUEST_ERROR', stage);
    }
  };

  const tokens = authenticated === false ? null : await loadTokens();
  if (authenticated !== false && !tokens?.access_token) {
    notifySessionExpired();
    throw new ApiError('Your session has expired. Please log in again.', 401, 'SESSION_EXPIRED');
  }

  let response = await send(tokens?.access_token);
  if (response.status === 401 && authenticated !== false) {
    let refreshed: BackendTokens | null;
    try { refreshed = await refreshSession(); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) notifySessionExpired();
      throw error;
    }
    if (!refreshed) {
      notifySessionExpired();
      throw new ApiError('Your session has expired. Please log in again.', 401, 'SESSION_EXPIRED');
    }
    response = await send(refreshed.access_token);
  }
  return parseResponse<T>(response, stage);
};

export const apiUploadImage = async (
  uri: string,
  mimeType: string,
  filename: string,
): Promise<Record<string, unknown>> => {
  const file = new File(uri);

  const form = new FormData();
  form.append('image', file, filename);

  const uploaded = await apiRequest<Record<string, unknown>>(
    '/api/images/upload',
    {
      method: 'POST',
      body: form,
      timeoutMs: 90_000,
    },
  );

  if (
    !isRecord(uploaded)
    || typeof uploaded.id !== 'number'
    || !Number.isInteger(uploaded.id)
    || uploaded.id <= 0
  ) {
    throw new ApiError(
      safeMessages.INVALID_UPLOAD_RESPONSE,
      0,
      'INVALID_UPLOAD_RESPONSE',
      'upload',
    );
  }

  return uploaded;
};

export const apiGet = <T>(path: string, authenticated = true): Promise<T> =>
  apiRequest<T>(path, { method: 'GET', authenticated });

export const apiPost = <T>(path: string, body: unknown, authenticated = true): Promise<T> =>
  apiRequest<T>(path, { method: 'POST', body, authenticated });

export const apiPatch = <T>(path: string, body: unknown): Promise<T> =>
  apiRequest<T>(path, { method: 'PATCH', body });

export const apiDelete = <T>(path: string): Promise<T> =>
  apiRequest<T>(path, { method: 'DELETE' });

export const getApiBaseUrl = (): string | null => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!configuredUrl || configuredUrl.includes('YOUR_DEVELOPMENT_MACHINE_LAN_IP')) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new ApiError(safeMessages.API_CONFIGURATION_INVALID, 0, 'API_CONFIGURATION_INVALID', 'configuration');
  }

  if (
    (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:')
    || parsedUrl.username
    || parsedUrl.password
  ) {
    throw new ApiError(safeMessages.API_CONFIGURATION_INVALID, 0, 'API_CONFIGURATION_INVALID', 'configuration');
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
  const appearance = cropAppearanceFallback.find((item) =>
    item.id.toLowerCase() === crop.code.toLowerCase()
    || item.name.toLowerCase() === crop.display_name.toLowerCase(),
  );

  return {
    id: crop.code,
    name: crop.display_name,
    emoji: appearance?.emoji ?? '🌱',
    color: appearance?.color ?? '#EAF3E7',
  };
};

export const fetchCropCatalog = async (
  baseUrl: string,
  signal: AbortSignal,
): Promise<CropCatalogItem[]> => {
  let response: Response;
  try {
    response = await fetchWithDiagnostics(`${baseUrl}/api/crops`, {
      headers: { Accept: 'application/json' },
      method: 'GET',
      signal,
    }, 'request');
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('The request could not be completed.', 0, 'REQUEST_ERROR', 'request');
  }

  const payload = await parseResponse<{ crops: unknown[]; total: number }>(response, 'request');

  if (
    !isRecord(payload)
    || !Array.isArray(payload.crops)
    || typeof payload.total !== 'number'
    || !Number.isInteger(payload.total)
    || payload.total < 0
  ) {
    throw new Error('The PlantCare API returned an unexpected crop catalog format.');
  }

  const crops = payload.crops.map(parseCrop);
  const validCrops = crops.filter((crop): crop is ApiCrop => crop !== null);
  if (validCrops.length !== crops.length || validCrops.length !== payload.total) {
    throw new Error('The PlantCare API returned invalid crop catalog entries.');
  }

  return validCrops.map(toCropCatalogItem);
};
