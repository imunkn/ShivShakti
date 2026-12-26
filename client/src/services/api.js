import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

function getCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Client-side GET cache & in-flight deduplication for master lists & read-heavy endpoints
const getCache = new Map();
const inFlightGets = new Map();

export function invalidateClientCache(prefix = '') {
  if (!prefix) {
    getCache.clear();
    return;
  }
  for (const key of getCache.keys()) {
    if (key.startsWith(prefix)) getCache.delete(key);
  }
}

export async function cachedGet(url, ttlMs = 30000) {
  const now = Date.now();
  const cached = getCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.response;
  }
  if (inFlightGets.has(url)) {
    return inFlightGets.get(url);
  }
  const promise = api
    .get(url)
    .then((res) => {
      getCache.set(url, { response: res, expiresAt: Date.now() + ttlMs });
      inFlightGets.delete(url);
      return res;
    })
    .catch((err) => {
      inFlightGets.delete(url);
      throw err;
    });
  inFlightGets.set(url, promise);
  return promise;
}

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('sse_session_token');
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const csrf = getCookie('sse_csrf');
  if (csrf && !['get', 'head', 'options'].includes(String(config.method || 'get').toLowerCase())) {
    config.headers['X-CSRF-Token'] = csrf;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    const method = String(response.config?.method || 'get').toLowerCase();
    if (!['get', 'head', 'options'].includes(method)) {
      invalidateClientCache();
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/me') && !url.includes('/auth/setup')) {
      sessionStorage.removeItem('sse_session_token');
      invalidateClientCache();
      window.dispatchEvent(new Event('sse:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export function getApiError(error, fallback = 'Something went wrong. Please try again.') {
  if (error?.code === 'ECONNABORTED') return 'Request timed out. Please check your connection and try again.';
  return error?.response?.data?.message || error?.message || fallback;
}

export async function downloadFileFromApi(url, filename) {
  const res = await api.get(url, { responseType: 'blob', timeout: 60000 });
  const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}
