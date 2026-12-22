import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getRecommendations: vi.fn(),
  createTeam: vi.fn(),
  suggestTeams: vi.fn(),
  getMyTeams: vi.fn(),
  getInvitations: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../lib/teamApi', () => ({
  teamApi: {
    me: vi.fn().mockResolvedValue({ user: { id: 'user-1', email: 'test@example.com' }, profile: null }),
    getMyTeams: mocks.getMyTeams,
    getInvitations: mocks.getInvitations,
    getRecommendations: mocks.getRecommendations,
    createTeam: mocks.createTeam,
    suggestTeams: mocks.suggestTeams,
  },
  getStoredAuthToken: () => 'test-token',
  setStoredAuthToken: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));
vi.mock('../components/Navbar', () => ({ Navbar: () => null }));
vi.mock('../components/Footer', () => ({ Footer: () => null }));
vi.mock('../components/ui/tabs', async () => {
  const React = await import('react');
  const wrapper = ({ children }: { children: React.ReactNode }) => React.createElement('div', null, children);
  return { Tabs: wrapper, TabsList: wrapper, TabsContent: wrapper, TabsTrigger: wrapper };
});

import TeamFormation from '../pages/TeamFormation';

describe('restricted hackathon team actions', () => {
  beforeEach(() => {
    mocks.getMyTeams.mockResolvedValue({ teams: [] });
    mocks.getInvitations.mockResolvedValue({ received: [], sent: [] });
    mocks.getRecommendations.mockResolvedValue({
      hackathon: {
        id: 'event-1', slug: 'restricted-event', title: 'Restricted Event', themes: [],
        mode: 'online', eligibility: 'student_only', needsConfirmation: true,
      },
      recommendations: [],
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    mocks.getMyTeams.mockResolvedValue({ teams: [] });
    mocks.getInvitations.mockResolvedValue({ received: [], sent: [] });
    mocks.getRecommendations.mockResolvedValue({
      hackathon: {
        id: 'event-1', slug: 'restricted-event', title: 'Restricted Event', themes: [],
        mode: 'online', eligibility: 'student_only', needsConfirmation: true,
      },
      recommendations: [],
    });
  });

  it('blocks team creation until eligibility is confirmed', async () => {
    render(<MemoryRouter initialEntries={['/teams?hackathon=restricted-event']}><TeamFormation /></MemoryRouter>);
    await waitFor(() => expect(mocks.getMyTeams).toHaveBeenCalled());
    await screen.findByPlaceholderText('Team name');
    fireEvent.change(screen.getByPlaceholderText('Team name'), { target: { value: 'Test Team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Team' }));

    await waitFor(() => expect(mocks.getRecommendations).toHaveBeenCalledWith({ hackathon: 'restricted-event' }));
    expect(mocks.createTeam).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining('Confirm your eligibility'));
  });

  it('blocks team suggestions until eligibility is confirmed', async () => {
    render(<MemoryRouter initialEntries={['/teams?hackathon=restricted-event']}><TeamFormation /></MemoryRouter>);
    await waitFor(() => expect(mocks.getMyTeams).toHaveBeenCalled());
    await screen.findByRole('button', { name: 'Generate Balanced Team Suggestions' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Balanced Team Suggestions' }));

    await waitFor(() => expect(mocks.getRecommendations).toHaveBeenCalledWith({ hackathon: 'restricted-event' }));
    expect(mocks.suggestTeams).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining('Confirm your eligibility'));
  });
});
