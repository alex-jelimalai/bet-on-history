import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { savedStrategy } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';

/* The page opens with one pattern; the backtest fixture answers for two, so
   these tests add the "Bounce back" preset first. */
async function openWithTwoPatterns() {
  fireEvent.click(await screen.findByRole('tab', { name: /Auto patterns/ }));
  expect(await screen.findByText('Fires on 9 games')).toBeInTheDocument();
  expect(screen.queryByText('Pattern 2')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Bounce back/ }));
  await screen.findByText('Pattern 2');
}

describe('auto patterns', () => {
  it('runs a backtest and keeps the honesty features', async () => {
    const { calls } = mockApi();
    renderApp();
    await openWithTwoPatterns();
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
    const body = run?.body as { scope: { competitions: string[]; teams: string[]; meeting: string }; bankroll: number };
    expect(body.scope.competitions).toEqual(['EPL']);
    expect(body.scope.teams).toEqual(['arsenal', 'liverpool', 'man-city', 'newcastle', 'tottenham']);
    expect(body.scope.meeting).toBe('home');
    expect(body.bankroll).toBe(1000);
    /* Each ledger row marks the club the bet was placed for. */
    const marked = Array.from(document.querySelectorAll('#a-ledger td .fx em'));
    expect(marked.map((e) => e.textContent)).toEqual(['Arsenal', 'Arsenal']);
    expect(marked[0]).toHaveAttribute('title', 'Bet placed for Arsenal');
  });

  it('lets the user pick which side to follow when two chosen clubs meet', async () => {
    const { calls } = mockApi();
    renderApp();
    await openWithTwoPatterns();
    const side = screen.getByRole('combobox', { name: 'Side followed when two chosen clubs meet' });
    expect(side).toHaveValue('home');
    fireEvent.change(side, { target: { value: 'away' } });
    fireEvent.click(screen.getByRole('button', { name: /Run simulation/ }));
    await screen.findByText('Every bet');
    const run = calls.find((c) => c.method === 'POST' && c.path === '/api/backtest');
    expect((run?.body as { scope: { meeting: string } }).scope.meeting).toBe('away');
  });

  it('shows both sides\' last five behind each ledger row\'s info icon, fetched on first hover', async () => {
    const { calls } = mockApi();
    renderApp();
    await openWithTwoPatterns();
    fireEvent.click(screen.getByRole('button', { name: /Run simulation/ }));
    const info = await screen.findByRole('button', { name: 'Last five games for Arsenal and Bayern Munchen' });
    expect(calls.some((c) => c.path === '/api/fixtures/501/preview')).toBe(false);

    fireEvent.pointerEnter(info, { pointerType: 'mouse' });
    const tip = await screen.findByRole('tooltip');
    expect(await within(tip).findByText('v Liverpool')).toBeInTheDocument();
    expect(within(tip).getByText('09/03/2024')).toBeInTheDocument();
    expect(within(tip).getByText('No earlier games on record.')).toBeInTheDocument();
    expect(info).toHaveAttribute('aria-describedby', tip.id);

    fireEvent.pointerLeave(info, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(info);
    expect(await screen.findByRole('tooltip')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('bets every game when the pattern is set to every game', async () => {
    const { calls } = mockApi();
    renderApp();
    await openWithTwoPatterns();
    const when = screen.getAllByRole('combobox', { name: 'When to bet' })[0];
    fireEvent.change(when, { target: { value: 'every' } });
    expect(screen.getAllByRole('combobox', { name: 'Trigger' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Run simulation/ }));

    await screen.findByText('Skill or luck?');
    const run = calls.find((c) => c.method === 'POST' && c.path === '/api/backtest');
    const body = run?.body as { patterns: { n: number }[] };
    expect(body.patterns.map((p) => p.n)).toEqual([0, 2]);
  });

  it('excludes an opponent from one pattern only, and lets it back in', async () => {
    const { calls } = mockApi();
    renderApp();
    await openWithTwoPatterns();
    const pick = screen.getAllByRole('combobox', { name: 'Exclude an opponent' })[0];
    fireEvent.change(pick, { target: { value: 'liverpool' } });
    expect(screen.getByRole('button', { name: 'Bet against Liverpool again' })).toBeInTheDocument();
    fireEvent.change(screen.getAllByRole('combobox', { name: 'Exclude an opponent' })[0], { target: { value: 'tottenham' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bet against Tottenham again' }));
    fireEvent.click(screen.getByRole('button', { name: /Run simulation/ }));

    await screen.findByText('Skill or luck?');
    const run = calls.find((c) => c.method === 'POST' && c.path === '/api/backtest');
    const body = run?.body as { patterns: { exclude: string[] }[] };
    expect(body.patterns.map((p) => p.exclude)).toEqual([['liverpool'], []]);
  });

  it('asks before deleting a saved strategy', async () => {
    const { calls } = mockApi({ 'GET /api/strategies': [savedStrategy], 'DELETE /api/strategies/3': null });
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Auto patterns/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete saved strategy' }));

    const dialog = screen.getByRole('alertdialog', { name: 'Delete "Arsenal bounces"?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Delete saved strategy' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete strategy' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/strategies/3')).toBe(true));
  });

  it('asks before deleting a pattern', async () => {
    mockApi();
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Auto patterns/ }));
    await screen.findByText('Pattern 1');
    expect(screen.queryByText('Pattern 2')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete pattern' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText('Pattern 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete pattern' }));
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Delete pattern 1?' })).getByRole('button', { name: 'Delete pattern' }));
    await waitFor(() => expect(screen.queryByText('Pattern 1')).not.toBeInTheDocument());
  });
});
