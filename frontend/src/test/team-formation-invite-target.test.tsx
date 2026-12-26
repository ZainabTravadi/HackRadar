import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  getRecommendations: vi.fn(),
  createTeam: vi.fn(),
  suggestTeams: vi.fn(),
  getMyTeams: vi.fn(),
  getTeamDetail: vi.fn(),
  getInvitations: vi.fn(),
  sendInvitation: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../lib/teamApi', () => ({
  teamApi: {
    me: mocks.me,
    getMyTeams: mocks.getMyTeams,
    getTeamDetail: mocks.getTeamDetail,
    getInvitations: mocks.getInvitations,
    sendInvitation: mocks.sendInvitation,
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

const savedProfile = {
  id: 'profile-1', userId: 'user-1', displayName: 'Test Developer', bio: null, avatarUrl: null,
  languages: [], frameworks: [], databases: [], tools: [], domains: [], experienceLevel: 'intermediate',
  preferredRoles: [], collaborationStyle: null, availability: 'flexible', participationMode: 'online',
  githubUsername: null, githubUrl: null, githubSummary: null, isPublic: true, openToMatching: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const teammateProfile = {
  ...savedProfile,
  id: 'profile-2', userId: 'user-2', displayName: 'Teammate Two',
};

const teamB = { id: 'team-b', hackathonId: 'event-2', ownerId: 'user-1', name: 'Team B', description: null, objectives: null, targetSize: 4, requiredRoles: [], requiredSkills: [], isOpen: true };
const teamA = { id: 'team-a', hackathonId: 'event-1', ownerId: 'user-1', name: 'Team A', description: null, objectives: null, targetSize: 4, requiredRoles: [], requiredSkills: [], isOpen: true };

describe('TeamFormation invite target (issue #297)', () => {
  beforeEach(() => {
    mocks.me.mockResolvedValue({ user: { id: 'user-1', email: 'test@example.com' }, profile: savedProfile });
    mocks.getMyTeams.mockResolvedValue({ teams: [teamB, teamA] });
    mocks.getTeamDetail.mockResolvedValue({ skillGap: null, members: [] });
    mocks.getInvitations.mockResolvedValue({ received: [], sent: [] });
    mocks.sendInvitation.mockResolvedValue({ invitation: { id: 'invite-1' } });
    mocks.getRecommendations.mockResolvedValue({
      hackathon: {
        id: 'event-1', slug: 'event-one', title: 'Event One', themes: [],
        mode: 'online', eligibility: 'open', needsConfirmation: false,
      },
      recommendations: [{
        candidate: teammateProfile,
        score: 90,
        factors: [],
        sharedSkills: [],
        complementarySkills: [],
        missingSkills: [],
        collaborationStrengths: [],
        explanation: [],
      }],
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('sends invites to the workspace-selected team, not the searched event team', async () => {
    render(<MemoryRouter initialEntries={['/teams']}><TeamFormation /></MemoryRouter>);

    await waitFor(() => expect(mocks.getMyTeams).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Team B')).toBeInTheDocument());

    fireEvent.change(screen.getByDisplayValue('Team B'), { target: { value: 'team-a' } });
    fireEvent.change(screen.getByDisplayValue('Team A'), { target: { value: 'team-b' } });
    fireEvent.change(screen.getAllByPlaceholderText('Hackathon slug or ID (optional)')[0]!, {
      target: { value: 'event-one' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Find Compatible Teammates' }));
    await waitFor(() => expect(mocks.getRecommendations).toHaveBeenCalledWith(expect.objectContaining({
      hackathon: 'event-one',
    })));

    expect(await screen.findByText(/Event One/)).toBeInTheDocument();
    expect(await screen.findByText('Teammate Two')).toBeInTheDocument();
    const inviteButton = await screen.findByRole('button', { name: 'Invite to Team B' });
    expect(inviteButton).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Invite to Team A' })).not.toBeInTheDocument();
    fireEvent.click(inviteButton);
    await waitFor(() => expect(mocks.sendInvitation).toHaveBeenCalledWith({
      teamId: 'team-b',
      recipientId: 'user-2',
    }));
  });
});
