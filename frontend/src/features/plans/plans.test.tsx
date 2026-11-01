import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freePlan, monthlyPlan, plans, savedStrategy } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';

const member = (plan = freePlan) => ({
  user: { id: 2, name: 'Sam Punter', email: 'sam@example.com', favCompetition: null, favTeam: null, demo: false, plan },
  demoEnabled: false
});

describe('plans', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows a competition outside the free plan locked, and offers the plans page', async () => {
    const { calls } = mockApi({ 'GET /api/auth/me': member() });
    renderApp();
    const locked = (await screen.findAllByRole('button', { name: /Champions League/ }))[0];
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveAttribute('title', 'Champions League is on the paid plans');
    fireEvent.click(locked);

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Champions League is on the monthly and yearly plans. The free plan covers Premier League.')).toBeInTheDocument();
    /* Pressing it never asked the server for the competition. */
    expect(calls.some((c) => c.method === 'POST' && JSON.stringify(c.body ?? '').includes('UCL'))).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'See plans' }));
    expect(await screen.findByRole('heading', { name: 'Plans' })).toBeInTheDocument();
  });

  it('leaves every competition open on a paid plan', async () => {
    mockApi({ 'GET /api/auth/me': member(monthlyPlan) });
    renderApp();
    const chip = (await screen.findAllByRole('button', { name: /Champions League/ }))[0];
    expect(chip).not.toHaveAttribute('aria-disabled');
    expect(chip).toHaveAttribute('aria-pressed', 'false');
  });

  it('sends a free account to the provider\'s checkout for the plan chosen', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const { calls } = mockApi({
      'GET /api/auth/me': member(),
      'POST /api/billing/checkout': { url: 'https://shop.example.test/checkout/c1' }
    });
    renderApp('/plans');
    expect(await screen.findByText('$70')).toBeInTheDocument();
    expect(screen.getByText('Save 42% on 12 months of the monthly plan')).toBeInTheDocument();
    expect(screen.getByText('Covers Premier League')).toBeInTheDocument();
    expect(screen.getByText('A paid plan opens more competitions. It does not make any strategy more likely to win.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Your plan/ })).toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Choose' })[1]);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://shop.example.test/checkout/c1'));
    expect(calls.find((c) => c.path === '/api/billing/checkout')?.body).toEqual({ plan: 'YEARLY' });
  });

  it('waits for the provider after checkout, then confirms the plan', async () => {
    let paid = false;
    const { calls } = mockApi({
      'GET /api/auth/me': () => member(paid ? monthlyPlan : freePlan),
      'POST /api/billing/sync': () => { paid = true; return monthlyPlan; }
    });
    renderApp('/plans?checkout=done');
    expect(await screen.findByText('Your paid plan is active. Every competition is open.')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/api/billing/sync')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Your plan/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Manage billing' })).toHaveLength(1);
  });

  it('keeps the demo account on the free plan without a checkout', async () => {
    mockApi();
    renderApp('/plans');
    expect(await screen.findByText('The demo account stays on the free plan. Create your own account to upgrade.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose' })).toBeNull();
  });

  it('keeps a strategy the plan no longer covers, locked', async () => {
    mockApi({
      'GET /api/auth/me': member(),
      'GET /api/strategies': [{ ...savedStrategy, scope: { ...savedStrategy.scope, competitions: ['UCL'] }, locked: true }]
    });
    renderApp();
    fireEvent.click(await screen.findByRole('tab', { name: /Auto patterns/ }));
    expect(await screen.findByText('Locked: needs a paid plan')).toBeInTheDocument();
    const item = screen.getByText('Locked: needs a paid plan').closest('.saved-item') as HTMLElement;
    expect(within(item).queryByRole('button', { name: 'Load' })).toBeNull();
    expect(within(item).queryByRole('button', { name: /Go live/ })).toBeNull();
    fireEvent.click(within(item).getByRole('button', { name: 'See plans' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  it('offers the free plan alone when it covers every competition and nothing is for sale', async () => {
    mockApi({
      'GET /api/auth/me': member({ ...freePlan, competitions: null }),
      'GET /api/billing/plans': { ...plans, available: false, freeCompetitions: null }
    });
    renderApp('/plans');
    expect(await screen.findByText('Every competition the simulator holds is free for now, so there is nothing to buy.')).toBeInTheDocument();
    expect(screen.getByText('Every competition the simulator holds')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Your plan/ })).toBeDisabled();
    expect(screen.queryByText('$70')).toBeNull();
    expect(screen.queryByText('Paid plans are not available yet.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Choose' })).toBeNull();

    /* Nothing is locked, and the account menu offers no upgrade. */
    fireEvent.click(screen.getByRole('link', { name: 'Back to the simulator' }));
    const chip = (await screen.findAllByRole('button', { name: /Champions League/ }))[0];
    expect(chip).not.toHaveAttribute('aria-disabled');
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.getByText('Free plan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upgrade' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Plans and billing' })).toBeInTheDocument();
  });

  it('shows the plan and the way to upgrade in the account menu', async () => {
    mockApi({ 'GET /api/auth/me': member() });
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Account' }));
    expect(screen.getByText('Free plan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    expect(await screen.findByRole('heading', { name: 'Plans' })).toBeInTheDocument();
  });
});
