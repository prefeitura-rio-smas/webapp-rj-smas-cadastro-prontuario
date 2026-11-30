import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiFetch } from './api-client';

const fetchMock = vi.fn();

vi.stubGlobal('fetch', fetchMock);

afterEach(() => {
  fetchMock.mockReset();
});

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('apiFetch', () => {
  it('envia o token Bearer e devolve o JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { email: 'x@prefeitura.rio' }));

    const result = await apiFetch<{ email: string }>('/me', { token: 'abc' });

    expect(result).toEqual({ email: 'x@prefeitura.rio' });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8000/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer abc' }),
      }),
    );
  });

  it('lança ApiError com o detail da API', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { detail: 'sem token' }));

    await expect(apiFetch('/me')).rejects.toBeInstanceOf(ApiError);
  });
});
