import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FINDINGS, verdict } from '../../findings/findings';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';

const baseline = FINDINGS.find((f) => f.slug === 'every-home-team')!;

describe('findings', () => {
  it('lists every finding with its headline numbers, and opens one', async () => {
    mockApi();
    renderApp('/findings');
    expect(await screen.findByRole('heading', { name: 'Findings' })).toBeInTheDocument();
    for (const f of FINDINGS) expect(screen.getByRole('heading', { name: f.title })).toBeInTheDocument();
    const card = screen.getByRole('heading', { name: baseline.title }).closest('a') as HTMLElement;
    expect(card).toHaveAttribute('href', '/findings/every-home-team');
    expect(within(card).getByText('t ' + baseline.result.t.toFixed(2))).toBeInTheDocument();
    fireEvent.click(card);
    expect(await screen.findByRole('heading', { level: 1, name: baseline.title })).toBeInTheDocument();
  });

  it('shows the rule, the numbers and the verdict the numbers allow', async () => {
    mockApi();
    renderApp('/findings/every-home-team');
    expect(await screen.findByRole('heading', { level: 1, name: baseline.title })).toBeInTheDocument();
    expect(screen.getByText('Every game, bet on the team to win, home games only.')).toBeInTheDocument();
    expect(screen.getByText('Skill or luck?')).toBeInTheDocument();
    /* The baseline loses steadily: the verdict says so, and the bankroll notice shows. */
    expect(verdict(baseline.result)).toBe('loses');
    expect(screen.getByText(/the loss is too steady to be bad luck/)).toBeInTheDocument();
    expect(screen.getByText('Bankroll ran out at bet ' + baseline.result.ruinAt + '.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Season by season' })).toBeInTheDocument();
    expect(screen.getAllByRole('table')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Open the simulator' })).toHaveAttribute('href', '/auto');
  });

  it('sends an unknown finding back to the index', async () => {
    mockApi();
    renderApp('/findings/no-such-finding');
    expect(await screen.findByRole('heading', { name: 'Findings' })).toBeInTheDocument();
  });

  it('is linked from the front page footer', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Findings' })).toHaveAttribute('href', '/findings');
  });
});
