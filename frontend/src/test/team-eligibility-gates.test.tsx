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
  toastError: vi.fn(),
}));

vi.mock('../lib/teamApi', () => ({
  teamApi: {
    me: mocks.me,
    getMyTeams: mocks.getMyTeams,
    getTeamDetail: mocks.getTeamDetail,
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

const savedProfile = {
  id: 'profile-1', userId: 'user-1', displayName: 'Test Developer', bio: null, avatarUrl: null,
  languages: [], frameworks: [], databases: [], tools: [], domains: [], experienceLevel: 'intermediate',
  preferredRoles: [], collaborationStyle: null, availability: 'flexible', participationMode: 'online',
  githubUsername: null, githubUrl: null, githubSummary: null, isPublic: true, openToMatching: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('restricted hackathon team actions', () => {
  beforeEach(() => {
    mocks.me.mockResolvedValue({ user: { id: 'user-1', email: 'test@example.com' }, profile: savedProfile });
    mocks.getMyTeams.mockResolvedValue({ teams: [] });
    mocks.getTeamDetail.mockResolvedValue({ skillGap: null, members: [] });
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
    mocks.getTeamDetail.mockResolvedValue({ skillGap: null, members: [] });
    mocks.getInvitations.mockResolvedValue({ received: [], sent: [] });
    mocks.getRecommendations.mockResolvedValue({
      hackathon: {
        id: 'event-1', slug: 'restricted-event', title: 'Restricted Event', themes: [],
        mode: 'online', eligibility: 'student_only', needsConfirmation: true,
      },
      recommendations: [],
    });
  });

  it('blocks team creation and prompts profile-less users to save their profile', async () => {
    mocks.me.mockResolvedValue({ user: { id: 'user-1', email: 'test@example.com' }, profile: null });
    render(<MemoryRouter initialEntries={['/teams?hackathon=restricted-event']}><TeamFormation /></MemoryRouter>);
    await screen.findByPlaceholderText('Team name');
    fireEvent.change(screen.getByPlaceholderText('Team name'), { target: { value: 'Test Team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Team' }));

    expect(mocks.createTeam).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith('Please complete your developer profile first.');
  });

  it('creates team via lightweight preflight without calling recommendations', async () => {
    mocks.createTeam.mockResolvedValue({ team: { id: 'team-1', hackathonId: 'event-1', ownerId: 'user-1', name: 'Test Team', description: null, objectives: null, targetSize: 4, requiredRoles: [], requiredSkills: [], isOpen: true } });
    render(<MemoryRouter initialEntries={['/teams?hackathon=restricted-event']}><TeamFormation /></MemoryRouter>);
    await waitFor(() => expect(mocks.getMyTeams).toHaveBeenCalled());
    await screen.findByPlaceholderText('Team name');
    fireEvent.change(screen.getByPlaceholderText('Team name'), { target: { value: 'Test Team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Team' }));

    // Lightweight preflight checks profile existence via me(); full
    // eligibility validation is handled by the create-team endpoint (#301).
    await waitFor(() => expect(mocks.createTeam).toHaveBeenCalledTimes(1));
    expect(mocks.getRecommendations).not.toHaveBeenCalled();
  });

  it('suggests teams via lightweight preflight without calling recommendations', async () => {
    mocks.suggestTeams.mockResolvedValue({ suggestions: [] });
    render(<MemoryRouter initialEntries={['/teams?hackathon=restricted-event']}><TeamFormation /></MemoryRouter>);
    await waitFor(() => expect(mocks.getMyTeams).toHaveBeenCalled());
    await screen.findByRole('button', { name: 'Generate Balanced Team Suggestions' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Balanced Team Suggestions' }));

    await waitFor(() => expect(mocks.suggestTeams).toHaveBeenCalledTimes(1));
    expect(mocks.getRecommendations).not.toHaveBeenCalled();
  });

  it('preserves match results and surfaces server eligibility errors for create and suggest', async () => {
    const eligibilityMessage = 'Confirm your eligibility for this hackathon before continuing.';
    mocks.getRecommendations.mockResolvedValue({
      hackathon: {
        id: 'event-1', slug: 'restricted-event', title: 'Restricted Event', themes: [],
        mode: 'online', eligibility: 'student_only', needsConfirmation: true,
      },
      recommendations: [{
        candidate: {
          userId: 'candidate-1', displayName: 'Match Candidate', experienceLevel: 'intermediate',
          availability: 'flexible', participationMode: 'online', bio: 'A match', preferredRoles: [],
        },
        score: 85, explanation: [], sharedSkills: [], complementarySkills: [],
      }],
    });
    mocks.createTeam.mockRejectedValue(new Error(eligibilityMessage));
    mocks.suggestTeams.mockRejectedValue(new Error(eligibilityMessage));

    render(<MemoryRouter initialEntries={['/teams?hackathon=restricted-event']}><TeamFormation /></MemoryRouter>);
    await screen.findByPlaceholderText('Team name');
    fireEvent.click(screen.getByRole('button', { name: 'Find Compatible Teammates' }));
    expect(await screen.findByText(/Restricted Event/)).toBeInTheDocument();
    expect(await screen.findByText('Match Candidate')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Team name'), { target: { value: 'Test Team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Team' }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(eligibilityMessage));
    expect(mocks.getRecommendations).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Restricted Event/)).toBeInTheDocument();
    expect(screen.getByText('Match Candidate')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Generate Balanced Team Suggestions' }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(2));
    expect(mocks.toastError).toHaveBeenLastCalledWith(eligibilityMessage);
    expect(mocks.getRecommendations).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Restricted Event/)).toBeInTheDocument();
    expect(screen.getByText('Match Candidate')).toBeInTheDocument();
  });

  it('keeps match and team required skills independent in their API payloads', async () => {
    mocks.createTeam.mockResolvedValue({ team: { id: 'team-1' } });
    mocks.getRecommendations.mockResolvedValue({
      hackathon: { id: 'event-1', slug: 'open-event', title: 'Open Event', themes: [], mode: 'online', eligibility: 'open', needsConfirmation: false },
      recommendations: [],
    });
    render(<MemoryRouter initialEntries={['/teams']}><TeamFormation /></MemoryRouter>);
    await screen.findByPlaceholderText('Team name');

    const requiredSkillInputs = screen.getAllByPlaceholderText('Required skills (comma-separated)');
    expect(requiredSkillInputs).toHaveLength(3);
    fireEvent.change(requiredSkillInputs[0]!, { target: { value: 'React, TypeScript' } });
    fireEvent.change(requiredSkillInputs[1]!, { target: { value: 'PostgreSQL, Redis' } });
    fireEvent.change(screen.getByPlaceholderText('Team name'), { target: { value: 'Payload Team' } });
    fireEvent.change(screen.getByPlaceholderText('Hackathon slug or UUID'), { target: { value: 'open-event' } });

    fireEvent.click(screen.getByRole('button', { name: 'Find Compatible Teammates' }));
    await waitFor(() => expect(mocks.getRecommendations).toHaveBeenCalledWith(expect.objectContaining({
      requiredSkills: 'React, TypeScript',
    })));

    fireEvent.click(screen.getByRole('button', { name: 'Create Team' }));
    await waitFor(() => expect(mocks.createTeam).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Payload Team',
      requiredSkills: ['PostgreSQL', 'Redis'],
    })));
  });

  it('keeps match and team hackathon targets independent and initializes both from the URL', async () => {
    mocks.createTeam.mockResolvedValue({ team: { id: 'team-1' } });
    mocks.suggestTeams.mockResolvedValue({ suggestions: [] });
    mocks.getRecommendations.mockResolvedValue({
      hackathon: { id: 'event-1', slug: 'open-event', title: 'Open Event', themes: [], mode: 'online', eligibility: 'open', needsConfirmation: false },
      recommendations: [],
    });
    render(<MemoryRouter initialEntries={['/teams?hackathon=initial-event']}><TeamFormation /></MemoryRouter>);
    await screen.findByPlaceholderText('Team name');

    const optionalHackathonInputs = screen.getAllByPlaceholderText('Hackathon slug or ID (optional)');
    const createHackathonInput = screen.getByPlaceholderText('Hackathon slug or UUID');
    expect(optionalHackathonInputs).toHaveLength(2);
    expect(optionalHackathonInputs[0]).toHaveValue('initial-event');
    expect(createHackathonInput).toHaveValue('initial-event');
    expect(optionalHackathonInputs[1]).toHaveValue('initial-event');

    fireEvent.change(optionalHackathonInputs[0]!, { target: { value: 'match-event' } });
    fireEvent.change(createHackathonInput, { target: { value: 'team-event' } });
    fireEvent.change(screen.getByPlaceholderText('Team name'), { target: { value: 'Target Team' } });
    expect(optionalHackathonInputs[0]).toHaveValue('match-event');
    expect(createHackathonInput).toHaveValue('team-event');
    expect(optionalHackathonInputs[1]).toHaveValue('team-event');

    fireEvent.click(screen.getByRole('button', { name: 'Find Compatible Teammates' }));
    await waitFor(() => expect(mocks.getRecommendations).toHaveBeenCalledWith(expect.objectContaining({
      hackathon: 'match-event',
    })));

    fireEvent.click(screen.getByRole('button', { name: 'Create Team' }));
    await waitFor(() => expect(mocks.createTeam).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Target Team',
      hackathonSlug: 'team-event',
    })));

    fireEvent.click(screen.getByRole('button', { name: 'Generate Balanced Team Suggestions' }));
    await waitFor(() => expect(mocks.suggestTeams).toHaveBeenCalledWith(expect.objectContaining({
      hackathonSlug: 'team-event',
    })));
  });
});
