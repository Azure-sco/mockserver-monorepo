const endpoint = '/mockserver/session';

export async function sessionRequest(method: 'GET' | 'POST' | 'DELETE', authorization?: string) {
  if (window.location.protocol !== 'https:') throw new Error('HTTPS is required');
  const response = await fetch(endpoint, {
    method,
    cache: 'no-store',
    mode: 'same-origin',
    credentials: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'same-origin',
    signal: AbortSignal.timeout(15000),
    headers: {
      'X-MockServer-Session': '1',
      ...(authorization ? { Authorization: authorization } : {}),
    },
  });
  return response.status;
}

export function login(username: string, password: string) {
  // Basic carries UTF-8 bytes. The browser never navigates with these credentials.
  const bytes = new TextEncoder().encode(username + ':' + password);
  return sessionRequest('POST', 'Basic ' + btoa(String.fromCharCode(...bytes)));
}
