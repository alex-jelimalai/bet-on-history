import { describe, expect, it, vi } from 'vitest';
import { ApiError, readCookie, request, UNAUTHORISED_EVENT } from './client';
import { mockApi } from '../test/mockApi';

describe('api client', () => {
  it('echoes the XSRF-TOKEN cookie on requests that change state', async () => {
    document.cookie = 'XSRF-TOKEN=abc%2D123; path=/';
    const { calls } = mockApi({ 'POST /api/things': { ok: true }, 'GET /api/things': { ok: true } });
    await request('POST', '/api/things', { a: 1 });
    await request('GET', '/api/things');
    expect(readCookie('XSRF-TOKEN')).toBe('abc-123');
    expect(calls[0].headers['X-XSRF-TOKEN']).toBe('abc-123');
    expect(calls[0].headers['Content-Type']).toBe('application/json');
    expect(calls[1].headers['X-XSRF-TOKEN']).toBeUndefined();
  });

  it('turns an error body into an ApiError with the server message', async () => {
    mockApi({ 'POST /api/auth/login': new Response(JSON.stringify({ message: 'Email or password is incorrect.' }), { status: 401 }) });
    const err = (await request('POST', '/api/auth/login', {}).catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.message).toBe('Email or password is incorrect.');
  });

  it('signals an expired session outside the sign-in endpoints only', async () => {
    const seen = vi.fn();
    window.addEventListener(UNAUTHORISED_EVENT, seen);
    mockApi({
      'GET /api/strategies': new Response(JSON.stringify({ message: 'Sign in first.' }), { status: 401 }),
      'POST /api/auth/login': new Response(JSON.stringify({ message: 'No.' }), { status: 401 })
    });
    await request('GET', '/api/strategies').catch(() => undefined);
    await request('POST', '/api/auth/login', {}).catch(() => undefined);
    window.removeEventListener(UNAUTHORISED_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('gives a readable message when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const err = (await request('GET', '/api/catalogue').catch((e) => e)) as ApiError;
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/could not be reached/);
  });
});
