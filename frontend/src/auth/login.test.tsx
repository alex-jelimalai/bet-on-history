import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/mockApi';
import { renderApp } from '../test/render';
import { en } from '../i18n/en';
import { ro } from '../i18n/ro';
import { forgetRef } from '../lib/referral';

describe('sign-in page', () => {
  it('shows a signed-out visitor the front page at / and the server message on failure', async () => {
    mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/login': new Response(JSON.stringify({ message: 'Email or password is incorrect.' }), { status: 401 })
    });
    renderApp('/');
    expect(await screen.findByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(en.auth.pitchTitle);
    expect(document.title).toBe('PastPitch | Football backtesting simulator');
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

  it('sends the channel tag from the link with the registration, lower-cased', async () => {
    forgetRef();
    const { calls } = mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/register': new Response(JSON.stringify({ id: 7, name: 'New Punter', email: 'new@example.com', favCompetition: null, favTeam: null, demo: false, plan: null }), { status: 201 })
    });
    try {
      renderApp('/?ref=HN');
      fireEvent.click(await screen.findByRole('tab', { name: 'Create account' }));
      fireEvent.change(await screen.findByLabelText('Full name'), { target: { value: 'New Punter' } });
      fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.com' } });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'green meadow compass 9' } });
      fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'green meadow compass 9' } });
      /* The terms label carries links, so it is picked by id. */
      fireEvent.click(screen.getByLabelText(en.auth.adult));
      fireEvent.click(document.getElementById('reg-terms') as HTMLElement);
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
      await waitFor(() => expect(calls.find((c) => c.path === '/api/auth/register')).toBeTruthy());
      expect(calls.find((c) => c.path === '/api/auth/register')?.body).toMatchObject({ email: 'new@example.com', ref: 'hn' });
    } finally {
      forgetRef();
      /* The register tab leaves #register in the shared jsdom URL; later tests expect the sign-in card. */
      window.history.replaceState(null, '', '/');
    }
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

describe('new password page', () => {
  it('sets a new password from the link and refuses a used link with a way to ask again', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/reset/confirm': new Response(null, { status: 204 })
    });
    renderApp('/reset?token=abc123');
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
    expect(document.title).toBe('Choose a New Password | PastPitch');
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'green meadow compass 9' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/api/auth/reset/confirm')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'green meadow compass 9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText('Password changed')).toBeInTheDocument();
    const sent = calls.find((c) => c.path === '/api/auth/reset/confirm');
    expect(sent?.body).toEqual({ token: 'abc123', password: 'green meadow compass 9' });
  });

  it('shows the server message for a stale link', async () => {
    mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/reset/confirm': new Response(JSON.stringify({ message: 'This reset link is no longer valid.' }), { status: 400 })
    });
    renderApp('/reset?token=old');
    fireEvent.change(await screen.findByLabelText('New password'), { target: { value: 'green meadow compass 9' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'green meadow compass 9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText('This reset link is no longer valid.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a new link' })).toBeInTheDocument();
  });

  it('asks for a link when the page is opened without a token', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/reset');
    expect(await screen.findByText('This link is missing its code. Ask for a new reset link.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeInTheDocument();
  });
});

describe('before any football data is loaded', () => {
  const empty = { dataset: null, competitions: [], seasons: [], liveSeason: null };

  it('the front page renders without the synthetic badge', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false }, 'GET /api/catalogue': empty });
    renderApp('/');
    expect(await screen.findByText('Welcome back')).toBeInTheDocument();
    expect(screen.queryByText('Synthetic data')).not.toBeInTheDocument();
  });

  it('the simulator shows the no-data notice instead of its panels', async () => {
    mockApi({ 'GET /api/catalogue': empty });
    renderApp('/');
    expect(await screen.findByText(en.sim.noData)).toBeInTheDocument();
  });
});
