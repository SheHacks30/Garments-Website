const base = '/api';

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

let refreshing = null;

async function readResponse(response) {
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { message: text.slice(0, 300) || 'The request could not be completed.' };
  }
  if (!response.ok) {
    throw new ApiError(payload.message || 'The request could not be completed.', response.status, payload);
  }
  return payload;
}

export async function refreshSession() {
  if (!refreshing) {
    refreshing = fetch(`${base}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) throw new ApiError('Session expired', 401);
        return response.json();
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function api(path, { method = 'GET', body, headers = {}, signal, retry = true } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    credentials: 'include',
    signal,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401 && retry && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    try {
      await refreshSession();
      return await api(path, { method, body, headers, signal, retry: false });
    } catch {
      // Fall through to the original response for a useful error.
    }
  }
  return readResponse(response);
}

export const get = (path, options) => api(path, options);
export const post = (path, body, options = {}) => api(path, { ...options, method: 'POST', body });
export const patch = (path, body, options = {}) => api(path, { ...options, method: 'PATCH', body });

export function buildQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '' || value === 'all') return;
    search.set(key, value);
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}
