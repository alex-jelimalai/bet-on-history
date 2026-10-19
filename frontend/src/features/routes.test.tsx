import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { savedStrategy } from '../test/fixtures';
import { mockApi } from '../test/mockApi';
import { renderApp } from '../test/render';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';
const selected = (name: RegExp) => screen.getByRole('tab', { name }).getAttribute('aria-selected');

describe('each mode is a page', () => {
  it('opens the tab the address names and moves with the tabs', async () => {
    mockApi();
    renderApp('/live');
    await screen.findByRole('tab', { name: /Live alerts/ });
    expect(selected(/Live alerts/)).toBe('true');
    expect(document.title).toBe('Live alerts | PastPitch');

    fireEvent.click(screen.getByRole('tab', { name: /Auto patterns/ }));
    expect(selected(/Auto patterns/)).toBe('true');
    expect(selected(/Live alerts/)).toBe('false');
    await waitFor(() => expect(document.title).toBe('Auto patterns | PastPitch'));

    fireEvent.click(screen.getByRole('tab', { name: /Manual play/ }));
    expect(selected(/Manual play/)).toBe('true');
  });

  it('keeps a run\'s results when the user switches tabs', async () => {
    mockApi();
    renderApp('/auto');
    expect(await screen.findByText('Fires on 9 games')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Bounce back/ }));
    fireEvent.click(screen.getByRole('button', { name: /Run simulation/ }));
    expect(await screen.findByText('Skill or luck?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Live alerts/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Auto patterns/ }));
    expect(screen.getByText('Skill or luck?')).toBeInTheDocument();
  });

  it('sends a signed-out visitor to sign in with the page they wanted', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/live');
    expect(await screen.findByText('Sign in to open the simulator.')).toBeInTheDocument();
  });
});

describe('sharing a saved strategy', () => {
  it('copies a link the owner can send', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { calls } = mockApi({ 'GET /api/strategies': [savedStrategy], ['POST /api/strategies/' + savedStrategy.id + '/share']: { token: TOKEN } });
    renderApp('/auto');
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText('Link copied')).toBeInTheDocument();
    expect(screen.getByText(/Anyone signed in who opens the link gets a copy of "Arsenal bounces"/)).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toBe(window.location.origin + '/s/' + TOKEN);
    expect(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/share'))).toHaveLength(1);
  });

  it('shows the link when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new Error('denied'); }) }, configurable: true });
    mockApi({ 'GET /api/strategies': [savedStrategy], ['POST /api/strategies/' + savedStrategy.id + '/share']: { token: TOKEN } });
    renderApp('/auto');
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText('Could not copy the link')).toBeInTheDocument();
    expect(screen.getByText('Copy it from here: ' + window.location.origin + '/s/' + TOKEN)).toBeInTheDocument();
  });

  it('opens a shared link on the auto tab, loaded and run, ready to save as the visitor\'s own', async () => {
    const { calls } = mockApi({
      /* Two patterns, since the backtest fixture answers for two. */
      ['GET /api/strategies/shared/' + TOKEN]: {
        name: 'Arsenal bounces', scope: savedStrategy.scope, bankroll: 500,
        patterns: savedStrategy.patterns.concat({ ...savedStrategy.patterns[0], id: 'p2', n: 3, trigger: 'L' })
      }
    });
    renderApp('/s/' + TOKEN);
    expect(await screen.findByText('Opened from a shared link')).toBeInTheDocument();
    expect(selected(/Auto patterns/)).toBe('true');
    expect(screen.getByText(/"Arsenal bounces" was shared with you/)).toBeInTheDocument();
    expect(screen.getByLabelText('Strategy name')).toHaveValue('Arsenal bounces');
    expect(await screen.findByText('Skill or luck?')).toBeInTheDocument();
    const run = calls.find((c) => c.method === 'POST' && c.path === '/api/backtest');
    const body = run?.body as { scope: { teams: string[] }; bankroll: number; patterns: { n: number }[] };
    expect(body.bankroll).toBe(500);
    expect(body.scope.teams).toEqual(['arsenal']);
    expect(body.patterns.map((p) => p.n)).toEqual([2, 3]);
    /* Nothing is saved for the visitor until they choose to. */
    expect(calls.some((c) => c.method === 'POST' && c.path === '/api/strategies')).toBe(false);
    expect(screen.getByRole('button', { name: 'Save strategy' })).toBeInTheDocument();
  });

  it('says so when the link no longer works', async () => {
    mockApi({ ['GET /api/strategies/shared/gone']: new Response(JSON.stringify({ message: 'This shared link no longer works.' }), { status: 404 }) });
    renderApp('/s/gone');
    expect(await screen.findByText('Could not open the shared strategy')).toBeInTheDocument();
    expect(screen.getByText('This shared link no longer works.')).toBeInTheDocument();
  });
});
