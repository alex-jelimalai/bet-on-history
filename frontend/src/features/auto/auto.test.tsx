import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';

describe('auto patterns', () => {
  it('runs a backtest and keeps the honesty features', async () => {
    const { calls } = mockApi();
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Auto patterns/ }));
    expect(await screen.findByText('Fires on 9 games')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Run simulation/ }));

    expect(await screen.findByText('Skill or luck?')).toBeInTheDocument();
    expect(screen.getByText('Could easily be chance')).toBeInTheDocument();
    expect(screen.getByText(/Thin sample\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'By competition' })).toBeInTheDocument();
    expect(screen.getByText('Every bet')).toBeInTheDocument();
    /* Each row takes its result's colour, and still says Won or Lost in words. */
    const rows = Array.from(document.querySelectorAll('#a-ledger tbody tr'));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const won = within(r as HTMLElement).queryByText('Won') !== null;
      expect(r.className).toBe(won ? 'won' : 'lost');
    }

    const run = calls.find((c) => c.method === 'POST' && c.path === '/api/backtest');
    const body = run?.body as { scope: { competitions: string[]; teams: string[] }; bankroll: number };
    expect(body.scope.competitions).toEqual(['EPL']);
    expect(body.scope.teams).toEqual(['arsenal', 'liverpool', 'man-city', 'newcastle', 'tottenham']);
    expect(body.bankroll).toBe(1000);
  });
});
