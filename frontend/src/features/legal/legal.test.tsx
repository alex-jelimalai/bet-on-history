import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { renderApp } from '../../test/render';
import { en } from '../../i18n/en';

describe('legal pages', () => {
  it('shows the terms with every section and a link to the privacy policy', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/terms');
    expect(await screen.findByRole('heading', { level: 1, name: en.legal.terms.title })).toBeInTheDocument();
    expect(document.title).toBe(en.legal.terms.title + ' | PastPitch');
    en.legal.terms.sections.forEach((s) => expect(screen.getByRole('heading', { level: 2, name: s.heading })).toBeInTheDocument());
    expect(screen.getByRole('link', { name: en.legal.privacy.title })).toHaveAttribute('href', '/privacy');
  });

  it('shows the privacy policy', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/privacy');
    expect(await screen.findByRole('heading', { level: 1, name: en.legal.privacy.title })).toBeInTheDocument();
    expect(screen.getByText(/Frankfurt/)).toBeInTheDocument();
  });

  it('links both from the sign-in page and from the registration form', async () => {
    mockApi({ 'GET /api/auth/me': { user: null, demoEnabled: false } });
    renderApp('/login');
    expect(await screen.findByText('Welcome back')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: en.legal.terms.title })).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.getByText(/By creating an account you accept the/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: en.legal.privacy.title }).some((a) => a.getAttribute('target') === '_blank')).toBe(true);
  });
});
