import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { liveStrategy } from '../../test/fixtures';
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

  it('offers a sample strategy when nothing is live', async () => {
    mockApi();
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Live alerts/ }));
    expect(await screen.findByText('No live strategies yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try a sample strategy/ })).toBeInTheDocument();
  });
});
