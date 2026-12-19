type TokenGetter = () => Promise<string | null>;

let tokenGetter: TokenGetter | null = null;

export function setAuthTokenGetter(getter: TokenGetter | null) {
  tokenGetter = getter;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!tokenGetter) {
    throw new Error('Autentikasi belum siap.');
  }
  const token = await tokenGetter();
  if (!token) {
    throw new Error('Sesi pengguna tidak ditemukan. Silakan masuk kembali.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
