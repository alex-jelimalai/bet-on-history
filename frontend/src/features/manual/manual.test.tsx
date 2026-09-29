import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';

const market = (label: string) =>
  screen.getAllByRole('button').find((b) => b.querySelector('.lbl')?.textContent === label) as HTMLElement;

describe('manual play', () => {
  it('says so when no football data is loaded, instead of loading forever', async () => {
    mockApi({ 'GET /api/catalogue': { dataset: null, competitions: [], seasons: [], liveSeason: null } });
    renderApp();
    expect(await screen.findByText(/No football data is loaded yet/)).toBeInTheDocument();
    expect(screen.queryByText('Loading the simulator.')).not.toBeInTheDocument();
  });

  it('shows the preview, then reveals the result with the knockout outcome', async () => {
    const { calls } = mockApi();
    renderApp();
    const start = await screen.findByRole('button', { name: /Start simulation/ });
    await screen.findByText('52 games to call');
    fireEvent.click(start);

    /* Before kick-off: round, first leg, cross-competition form, prices. No score. */
    expect(await screen.findByText('Round of 16, second leg')).toBeInTheDocument();
    expect(await screen.findByText('First leg: Bayern Munchen 1-1 Arsenal')).toBeInTheDocument();
    expect(screen.getByText('Last five games in any competition, most recent first')).toBeInTheDocument();
    const form = document.querySelector('.form-list') as HTMLElement;
    expect(within(form).getByText('EPL')).toBeInTheDocument();
    expect(within(form).getByText('UCL')).toBeInTheDocument();
    expect(screen.queryByText('FULL TIME')).not.toBeInTheDocument();

    fireEvent.click(market('1'));
    fireEvent.click(screen.getByRole('button', { name: /Place bet/ }));

    expect(await screen.findByText('Won +$14.00')).toBeInTheDocument();
    expect(screen.getByText('FULL TIME')).toBeInTheDocument();
    expect(screen.getByText(/Arsenal go through 3-1 on aggregate\./)).toBeInTheDocument();
    const reveal = calls.find((c) => c.path === '/api/fixtures/501/reveal');
    expect(reveal?.body).toEqual({ market: '1', stake: 10 });
  });

  it('picks markets from the keyboard and skips with S', async () => {
    const { calls } = mockApi({ 'POST /api/fixtures/501/reveal': { homeGoals: 1, awayGoals: 1, winningMarkets: ['X', '1X', 'X2', 'U'], bet: null, tie: null } });
    renderApp();
    await screen.findByText('52 games to call');
    fireEvent.click(await screen.findByRole('button', { name: /Start simulation/ }));
    await screen.findByText('First leg: Bayern Munchen 1-1 Arsenal');
    fireEvent.keyDown(document, { key: 'x' });
    await waitFor(() => expect(market('X')).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.keyDown(document, { key: 's' });
    expect(await screen.findByText('Game skipped')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/api/fixtures/501/reveal')?.body).toEqual({ market: null, stake: null });
  });
});
