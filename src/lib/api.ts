import type { UserPublic, UserRole } from '../types/ems';

const TOKEN_KEY = 'nexora_ems_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

export async function loginWithPortal(params: {
  identifier: string;
  password: string;
  portalRole: UserRole;
}): Promise<{ token: string; user: UserPublic }> {
  const res = await apiFetch<{ token: string; user: UserPublic }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setStoredToken(res.token);
  return res;
}

export function subscribeLiveEvents(
  token: string,
  onEvent: (ev: { type: string; ts: number }) => void
): () => void {
  const source = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
  source.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as { type: string; ts: number };
      if (parsed.type && parsed.type !== 'connected') {
        onEvent(parsed);
      }
    } catch {
      // ignore malformed keepalives
    }
  };
  return () => {
    source.close();
  };
}
