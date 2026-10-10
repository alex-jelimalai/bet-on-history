import { langTag, msgs } from '../i18n';
import type { ApiErrorBody } from './types';

/* Thin fetch wrapper. The session is an HttpOnly cookie the browser sends on
   its own; added by hand are the CSRF header, which Spring Security expects to
   echo the readable XSRF-TOKEN cookie on every request that can change state,
   and the chosen language, so the server's messages come back in it. */

export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody;
  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.status = status;
    this.body = body;
  }
}

export const UNAUTHORISED_EVENT = 'boh:unauthorised';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

export function readCookie(name: string): string | null {
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': langTag() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.includes(method.toUpperCase())) {
    const token = readCookie('XSRF-TOKEN');
    if (token) headers['X-XSRF-TOKEN'] = token;
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new ApiError(0, { message: msgs().common.unreachable });
  }
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try { data = JSON.parse(text); } catch { data = undefined; }
  }
  if (!res.ok) {
    const errBody: ApiErrorBody = data && typeof data === 'object' && 'message' in (data as object)
      ? (data as ApiErrorBody)
      : { message: msgs().common.genericError };
    /* An expired session anywhere outside the sign-in endpoints sends the
       user back to sign in rather than leaving a dead page. */
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new CustomEvent(UNAUTHORISED_EVENT));
    }
    throw new ApiError(res.status, errBody);
  }
  return data as T;
}

export const get = <T>(path: string) => request<T>('GET', path);
export const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {});
export const put = <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {});
export const patch = <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {});
export const del = <T>(path: string) => request<T>('DELETE', path);
