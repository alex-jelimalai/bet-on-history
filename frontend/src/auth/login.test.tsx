import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/mockApi';
import { renderApp } from '../test/render';
import { en } from '../i18n/en';
import { ro } from '../i18n/ro';

describe('sign-in page', () => {
  it('shows a signed-out visitor the front page at / and the server message on failure', async () => {
    mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/login': new Response(JSON.stringify({ message: 'Email or password is incorrect.' }), { status: 401 })
    });
    renderApp('/');
    expect(await screen.findByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(en.auth.pitchTitle);
    expect(document.title).toBe('PastPitch | Football betting simulator');
    expect(screen.queryByText('Sign in to open the simulator.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /demo account/ })).not.toBeInTheDocument();
    expect(await screen.findByText('Synthetic data')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope nope nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();
  });

  it('sends a signed-out visitor from another page to sign in, with a way back', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/plans');
    expect(await screen.findByText('Sign in to open the simulator.')).toBeInTheDocument();
    expect(document.title).toBe('Sign In | PastPitch');
  });

  it('counts down on the button while an email is locked', async () => {
    mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: true },
      'POST /api/auth/login': new Response(JSON.stringify({ message: 'Too many attempts. Try again in 30 seconds.', retryAfterSeconds: 30 }), { status: 429 })
    });
    renderApp('/login');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('button', { name: 'Try again in 30s' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /demo account/ })).toBeInTheDocument();
  });

  it('switches language from the picker and asks the server for the same one', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/login': new Response(JSON.stringify({ message: 'Adresa de email și parola nu corespund unui cont.' }), { status: 401 })
    });
    renderApp('/login');
    expect(await screen.findByText('Welcome back')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'ro' } });
    expect(await screen.findByRole('heading', { name: ro.auth.welcomeBack })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('ro-RO');
    expect(localStorage.getItem('boh-sim-lang')).toBe('ro');
    fireEvent.click(screen.getByRole('button', { name: ro.auth.signIn }));
    expect(await screen.findByText('Adresa de email și parola nu corespund unui cont.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/api/auth/login')?.headers['Accept-Language']).toBe('ro-RO');
  });
});
