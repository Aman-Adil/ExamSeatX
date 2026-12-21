const API_BASE = '/api/v1';

export function getToken() {
  return localStorage.getItem('examseatx_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('examseatx_token', token);
  else localStorage.removeItem('examseatx_token');
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    body:
      options.body && !(options.body instanceof FormData) && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  if (res.headers.get('content-type')?.includes('application/pdf')) {
    if (!res.ok) throw new Error('Failed to generate PDF.');
    return res.blob();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}
