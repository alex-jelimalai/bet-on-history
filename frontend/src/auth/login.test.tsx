import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/mockApi';
import { renderApp } from '../test/render';

describe('sign-in page', () => {
  it('redirects a signed-out visitor and shows the server message on failure', async () => {
    mockApi({
      'GET /api/auth/me': { user: null, demoEnabled: false },
      'POST /api/auth/login': new Response(JSON.stringify({ message: 'Email or password is incorrect.' }), { status: 401 })
    });
    renderApp('/');
    expect(await screen.findByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByText('Sign in to open the simulator.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /demo account/ })).not.toBeInTheDocument();
    expect(await screen.findByText('Synthetic data')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope nope nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();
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
});
