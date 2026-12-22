const ACCESS_KEY = 'hirewise_access_token';
const REFRESH_KEY = 'hirewise_refresh_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken?: string): void {
  localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_KEY, refreshToken);
  }
}

export function clearStoredTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res = await fetch(path, { ...options, headers });

  // Attempt one automatic refresh on 401
  if (res.status === 401 && localStorage.getItem(REFRESH_KEY) && !path.includes('/auth/')) {
    const refreshRes = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: localStorage.getItem(REFRESH_KEY) }),
    });
    if (refreshRes.ok) {
      const pair = (await refreshRes.json()) as {
        accessToken: string;
        refreshToken: string;
      };
      setStoredTokens(pair.accessToken, pair.refreshToken);
      headers.set('Authorization', `Bearer ${pair.accessToken}`);
      res = await fetch(path, { ...options, headers });
    } else {
      clearStoredTokens();
    }
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // ignore non-json body
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

export async function downloadWithAuth(path: string, fileName: string): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
