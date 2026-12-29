import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCropCatalog } from './client';

const apiBaseUrl = 'https://plantcare.example';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => {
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

    expect(fetchMock).toHaveBeenCalledWith(`${apiBaseUrl}/api/crops`, {
      headers: { Accept: 'application/json' },
      method: 'GET',
      signal: controller.signal,
    });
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
      .rejects.toThrow('Catalog temporarily unavailable.');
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
      .rejects.toThrow('Could not reach the PlantCare API.');
  });
});
