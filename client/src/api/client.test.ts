import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiGet, apiPost, apiRequest, apiUploadImage, fetchCropCatalog } from './client';
import { clearTokens, saveTokens } from '../auth/tokenStore';

const apiBaseUrl = 'https://plantcare.example';

const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

afterEach(async () => {
  await clearTokens();
  if (originalApiBaseUrl === undefined) delete process.env.EXPO_PUBLIC_API_BASE_URL;
  else process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
  vi.unstubAllGlobals();
});

describe('fetchCropCatalog', () => {
  it('requests the public catalog and maps the backend response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      success: true,
      data: {
        total: 2,
        crops: [
          { code: 'tomato', display_name: 'Tomato', scientific_name: 'Solanum lycopersicum' },
          { code: 'unknown', display_name: 'Unknown crop', scientific_name: null },
        ],
      },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const result = await fetchCropCatalog(apiBaseUrl, controller.signal);

    expect(fetchMock.mock.calls[0][0]).toBe(`${apiBaseUrl}/api/crops`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      headers: { Accept: 'application/json' },
      method: 'GET',
    });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(result).toEqual([
      { id: 'tomato', name: 'Tomato', emoji: '🍅', color: '#FCE9DF' },
      { id: 'unknown', name: 'Unknown crop', emoji: '🌱', color: '#EAF3E7' },
    ]);
  });

  it('surfaces backend errors from the standard error envelope', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      success: false,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Catalog temporarily unavailable.' },
    }, 503)));

    await expect(fetchCropCatalog(apiBaseUrl, new AbortController().signal))
      .rejects.toMatchObject({
        code: 'SERVICE_UNAVAILABLE',
        status: 503,
        message: 'PlantCare server is currently unavailable. Try again shortly.',
      });
  });

  it('rejects crop entries that do not match the backend response contract', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      success: true,
      data: { total: 1, crops: [{ code: 'tomato' }] },
    })));

    await expect(fetchCropCatalog(apiBaseUrl, new AbortController().signal))
      .rejects.toThrow('invalid crop catalog entries');
  });

  it('reports network failures clearly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network request failed')));

    await expect(fetchCropCatalog(apiBaseUrl, new AbortController().signal))
      .rejects.toMatchObject({ code: 'NETWORK_ERROR', stage: 'request', retryable: true });
  });

  it('distinguishes invalid API configuration', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = 'not a url';
    await expect(apiGet('/api/crops', false))
      .rejects.toMatchObject({ code: 'API_CONFIGURATION_INVALID', stage: 'configuration', status: 0 });
  });

  it('classifies a caller-aborted request without exposing the native exception', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    const controller = new AbortController();
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('native cancellation details')), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const request = apiRequest('/api/crops', { method: 'GET', authenticated: false, signal: controller.signal });
    const rejected = expect(request).rejects.toMatchObject({ code: 'REQUEST_ABORTED', stage: 'request' });
    controller.abort();
    await rejected;
  });

  it('rejects a non-JSON backend response safely', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private server response', { status: 502 })));

    await expect(apiGet('/api/crops', false)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE', status: 502, message: 'The API returned an invalid response.',
    });
  });
});

describe('authenticated API requests', () => {
  const tokens = {
    access_token: 'old-access', refresh_token: 'refresh-token', token_type: 'Bearer' as const,
    expires_in: 900, refresh_expires_in: 86400,
  };

  it('attaches the saved bearer token', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiGet<{ ok: boolean }>('/api/auth/me')).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ headers: expect.objectContaining({ Authorization: 'Bearer old-access' }) });
  });

  it('uploads multipart field image with the bearer token and leaves the boundary to fetch', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const entries: { name: string; value: unknown; filename?: string }[] = [];

    class RecordingFormData {
      append(name: string, value: unknown, filename?: string) {
        entries.push({ name, value, filename });
      }
    }

    vi.stubGlobal('FormData', RecordingFormData);
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { id: 42 } }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiUploadImage('content://picker/leaf', 'image/jpeg', 'leaf.jpg')).resolves.toMatchObject({ id: 42 });

    expect(entries).toEqual([
      {
        name: 'image',
        value: { uri: 'content://picker/leaf' },
        filename: 'leaf.jpg',
      },
    ]);

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer old-access');
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
    expect(init.method).toBe('POST');
  });

  it('classifies network failure at the upload stage without exposing native details', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const entries: unknown[] = [];
    class RecordingFormData { append(_name: string, value: unknown) { entries.push(value); } }
    vi.stubGlobal('FormData', RecordingFormData);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('secret native transport detail')));

    await expect(apiUploadImage('file:///leaf.jpg', 'image/jpeg', 'leaf.jpg'))
      .rejects.toMatchObject({ code: 'UPLOAD_NETWORK_ERROR', stage: 'upload', message: 'Unable to connect to PlantCare. Check your connection.' });
  });

  it('classifies upload timeout separately from network failure', async () => {
    vi.useFakeTimers();
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const entries: unknown[] = [];
    class RecordingFormData { append(_name: string, value: unknown) { entries.push(value); } }
    vi.stubGlobal('FormData', RecordingFormData);
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('native abort details')), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const promise = apiUploadImage('file:///leaf.jpg', 'image/jpeg', 'leaf.jpg');
    const rejected = expect(promise).rejects.toMatchObject({ code: 'UPLOAD_TIMEOUT', stage: 'upload', retryable: true });
    await vi.advanceTimersByTimeAsync(90_000);

    await rejected;
    vi.useRealTimers();
  });

  it('maps backend validation codes to safe upload messages', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({
      success: false, error: { code: 'UNSUPPORTED_IMAGE', message: 'internal provider detail' },
    }, 415, { 'X-Request-ID': 'request-test-42' })));
    const entries: unknown[] = [];
    class RecordingFormData { append(_name: string, value: unknown) { entries.push(value); } }
    vi.stubGlobal('FormData', RecordingFormData);

    await expect(apiUploadImage('file:///leaf.bmp', 'image/bmp', 'leaf.bmp'))
      .rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE', status: 415, stage: 'upload', message: 'This image format is not supported. Select another image.', requestId: 'request-test-42' });
  });

  it.each([{ id: undefined }, { id: '42' }, { id: 0 }, { id: -1 }])('rejects an invalid uploaded image id %#', async (data) => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const entries: unknown[] = [];
    class RecordingFormData { append(_name: string, value: unknown) { entries.push(value); } }
    vi.stubGlobal('FormData', RecordingFormData);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true, data }, 201)));

    await expect(apiUploadImage('file:///leaf.jpg', 'image/jpeg', 'leaf.jpg'))
      .rejects.toMatchObject({ code: 'INVALID_UPLOAD_RESPONSE', stage: 'upload' });
  });

  it('allows prediction retry with the same uploaded asset and idempotency key', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const predictionRequest = {
      image_asset_id: 42,
      idempotency_key: '2b875a77-0fa2-48ea-b483-6ba3b12cef35',
    };
    const bodies: unknown[] = [];
    const formEntries: unknown[] = [];
    class RecordingFormData { append(_name: string, value: unknown) { formEntries.push(value); } }
    vi.stubGlobal('FormData', RecordingFormData);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (String(_input).endsWith('/api/images/upload')) {
        return jsonResponse({ success: true, data: { id: 42 } }, 201);
      }
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) return jsonResponse({ success: false, error: { code: 'PREDICTION_FAILED', message: 'private detail' } }, 503);
      return jsonResponse({ success: true, data: { prediction_id: 'p1' } }, 201);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiUploadImage('content://picker/leaf', 'image/jpeg', 'leaf.jpg')).resolves.toMatchObject({ id: 42 });
    await expect(apiPost('/api/predict', predictionRequest)).rejects.toMatchObject({ code: 'PREDICTION_FAILED', stage: 'prediction' });
    await expect(apiPost('/api/predict', predictionRequest)).resolves.toEqual({ prediction_id: 'p1' });
    expect(bodies).toEqual([predictionRequest, predictionRequest]);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/images/upload'))).toHaveLength(1);
    expect(formEntries).toHaveLength(1);
  });

  it('shares one refresh request across concurrent unauthorized requests', async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
    await saveTokens(tokens);
    const refreshed = { ...tokens, access_token: 'new-access', refresh_token: 'rotated-refresh' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input);
      if (url.endsWith('/api/auth/refresh')) {
        expect(JSON.parse(String(init?.body))).toEqual({ refresh_token: 'refresh-token' });
        return jsonResponse({ success: true, data: { tokens: refreshed } });
      }
      const authorization = new Headers(init?.headers).get('Authorization');
      if (authorization === 'Bearer old-access') return jsonResponse({ success: false, error: { message: 'Expired' } }, 401);
      return jsonResponse({ success: true, data: { authorized: authorization } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      apiGet<{ authorized: string }>('/api/first'),
      apiGet<{ authorized: string }>('/api/second'),
    ]);

    expect(first.authorized).toBe('Bearer new-access');
    expect(second.authorized).toBe('Bearer new-access');
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/refresh'))).toHaveLength(1);
  });
});
