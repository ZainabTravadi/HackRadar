import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { MentorCard } from '@/components/mentors/MentorCard';
import type { MentorMatchDTO, MentorProfileDTO } from '@/lib/mentorApi';

const SAMPLE_MENTOR: MentorProfileDTO = {
  id: 'mp-1',
  userId: '11111111-1111-4111-8111-111111111111',
  displayName: 'Priya Mentor',
  headline: 'Staff ML Engineer',
  bio: 'Helps hackathon teams deploy models reliably.',
  technicalSkills: ['Python', 'PyTorch', 'Docker'],
  expertiseAreas: ['Model Deployment'],
  domains: ['AI/ML'],
  preferredTopics: ['deployment'],
  experienceLevel: 'expert',
  programmingLanguages: ['Python'],
  techStacks: ['FastAPI'],
  mentoringFormat: 'video_call',
  spokenLanguages: ['English'],
  timezone: 'UTC',
  availabilitySlots: [{ dayOfWeek: 1, startTime: '14:00', endTime: '16:00' }],
  maxCapacity: 3,
  activeMentorships: 1,
  remainingCapacity: 2,
  capacityStatus: 'available',
  isAcceptingRequests: true,
  isPublic: true,
  reputation: {
    reviewCount: 4,
    completedSessionsCount: 4,
    avgTechnicalRelevance: 4.8,
    avgCommunicationQuality: 4.8,
    avgHelpfulness: 4.9,
    avgPracticalRecommendations: 4.7,
    avgOverallRating: 4.8,
  },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_MATCH: MentorMatchDTO = {
  mentor: SAMPLE_MENTOR,
  score: 88,
  matchLevel: 'strong',
  dimensionScores: {
    skills: 100,
    projectContext: 100,
    expertise: 85,
    availability: 80,
    learningAlignment: 75,
    format: 100,
    language: 100,
    capacity: 100,
    reputation: 96,
  },
  reasons: ['Matches technical skills: Python, PyTorch, Docker.'],
  gaps: [],
  projectContextTags: ['AI/ML & Deployment'],
  capacityStatus: 'available',
  matchingSlots: [],
};

describe('MentorCard', () => {
  it('renders mentor profile details and explainable match breakdown', () => {
    const onRequest = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <MentorCard mentor={SAMPLE_MENTOR} match={SAMPLE_MATCH} onRequest={onRequest} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Priya Mentor')).toBeInTheDocument();
    expect(screen.getByText('88% match')).toBeInTheDocument();
    expect(screen.getByText('2/3 open')).toBeInTheDocument();
    expect(screen.getByText(/Matches technical skills/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Request mentorship/i })).toBeEnabled();
  });

  it('disables mentorship request button when mentor is at capacity', () => {
    const fullMentor: MentorProfileDTO = {
      ...SAMPLE_MENTOR,
      activeMentorships: 3,
      remainingCapacity: 0,
      capacityStatus: 'full',
    };
    const onViewProfile = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <MentorCard
            mentor={fullMentor}
            onRequest={vi.fn()}
            onViewProfile={onViewProfile}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByRole('button', { name: /At capacity/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /View profile/i })).toBeEnabled();
  });
});
