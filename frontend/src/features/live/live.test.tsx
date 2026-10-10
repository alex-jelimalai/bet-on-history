import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { liveStrategy, preview } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';

describe('live alerts', () => {
  it('shows a due alert, raises it once, and marks it placed', async () => {
    const { calls } = mockApi({ 'GET /api/live/strategies': [liveStrategy], 'PUT /api/live/marks/7%7CL401%7Carsenal%7Cp1': null });
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Live alerts/ }));

    const feed = (await screen.findByText('Bet now')).closest('.feed') as HTMLElement;
    expect(await within(feed).findByText('Arsenal to win · 1 @ 1.95')).toBeInTheDocument();
    expect(await screen.findByText('Bet alert: Arsenal v Liverpool')).toBeInTheDocument();
    expect(screen.getByText(/fixture list here is synthetic/)).toBeInTheDocument();
    expect(screen.getByText('Waits on UCL game,', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Pattern fires')).toBeInTheDocument();
    expect(document.querySelector('.bell-count')?.textContent).toBe('1');

    fireEvent.click(within(feed).getByRole('button', { name: /I placed it/ }));
    await screen.findByText('Bet now');
    expect(calls.some((c) => c.method === 'PUT' && c.path.startsWith('/api/live/marks/') && (c.body as { mark: string }).mark === 'PLACED')).toBe(true);
  });

  it('shows each side\'s last five at the demo clock behind an alert\'s info icon', async () => {
    const form = { home: preview.home.form, away: [] };
    const { calls } = mockApi({ 'GET /api/live/strategies': [liveStrategy], 'GET /api/live/games/L401/form': form });
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Live alerts/ }));
    const feed = (await screen.findByText('Bet now')).closest('.feed') as HTMLElement;
    fireEvent.click(await within(feed).findByRole('button', { name: 'Last five games for Arsenal and Liverpool' }));

    const tip = await screen.findByRole('tooltip');
    expect(await within(tip).findByText('v Bayern Munchen')).toBeInTheDocument();
    expect(within(tip).getByText('No earlier games on record.')).toBeInTheDocument();
    const call = calls.find((c) => c.path === '/api/live/games/L401/form');
    expect(call).toBeDefined();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('offers a sample strategy when nothing is live', async () => {
    mockApi();
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Live alerts/ }));
    expect(await screen.findByText('No live strategies yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try a sample strategy/ })).toBeInTheDocument();
  });

  it('will not give two live strategies the same name', async () => {
    const second = { ...liveStrategy, id: 8, name: 'Weekend draws' };
    const { calls } = mockApi({ 'GET /api/live/strategies': [liveStrategy, second] });
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Live alerts/ }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Edit leagues and teams' }))[1]);

    const dialog = screen.getByRole('dialog');
    const name = within(dialog).getByLabelText('Name');
    fireEvent.change(name, { target: { value: ' big six STREAKS ' } });
    expect(within(dialog).getByText(/You already have a live strategy called "big six STREAKS"/)).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByRole('button', { name: 'Save changes' })).toBeDisabled();

    fireEvent.change(name, { target: { value: 'Weekend draws' } });
    expect(within(dialog).queryByText(/You already have/)).toBeNull();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Save changes' })).toBeEnabled());
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('asks before stopping and removing a live strategy', async () => {
    const { calls } = mockApi({ 'GET /api/live/strategies': [liveStrategy], 'DELETE /api/live/strategies/7': null });
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Live alerts/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop and remove' }));

    const dialog = screen.getByRole('alertdialog', { name: 'Stop and remove "Big six streaks"?' });
    expect(within(dialog).getByText(/placed marks are removed/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Stop and remove' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Stop and remove' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/live/strategies/7')).toBe(true));
  });
});
