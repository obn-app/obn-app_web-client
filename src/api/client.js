const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { status, url, payload = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.url = url;
    this.payload = payload;
  }
}

export function isAbortError(err) {
  return err?.name === 'AbortError';
}

export function buildQuery(params = {}) {
  const search = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;

    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item !== undefined && item !== null && item !== '') {
          search.append(key, item instanceof Date ? item.toISOString() : String(item));
        }
      });
      return;
    }

    search.set(key, value instanceof Date ? value.toISOString() : String(value));
  });

  const str = search.toString();
  return str ? `?${str}` : '';
}

export async function apiRequest(path, { params, signal, headers, ...options } = {}) {
  const url = `${API_BASE}${path}${buildQuery(params)}`;

  const res = await fetch(url, {
    ...options,
    signal,
    headers: {
      Accept: 'application/json',
      'ngrok-skip-browser-warning': 'true',
      ...headers,
    },
  });

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  if (!res.ok) {
    let payload = null;
    try {
      payload = isJson ? await res.json() : await res.text();
    } catch {
      payload = null;
    }

    const detail =
      (typeof payload === 'object' && payload?.detail) ||
      `Ошибка ответа сервера: ${res.status}`;

    throw new ApiError(String(detail), { status: res.status, url, payload });
  }

  if (res.status === 204) return null;
  return isJson ? res.json() : res.text();
}

