import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';
import { getTrackerAccountKey } from './trackerApi';

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type MentoringFormat = 'video_call' | 'audio_call' | 'text_chat' | 'async_review' | 'in_person' | 'flexible';
export type MentorshipStage = 'ideation' | 'design' | 'prototype' | 'mvp' | 'deployment' | 'scaling';
export type MentorshipUrgency = 'low' | 'medium' | 'high' | 'critical';
export type MentorshipRequestStatus = 'pending' | 'proposed' | 'accepted' | 'declined' | 'cancelled';
export type MentorshipSessionStatus = 'scheduled' | 'rescheduled' | 'completed' | 'cancelled';
export type CapacityStatus = 'available' | 'limited' | 'full' | 'unavailable';
export type MatchLevel = 'strong' | 'good' | 'partial' | 'limited';

export const FORMAT_LABELS: Record<MentoringFormat, string> = {
  video_call: 'Video call',
  audio_call: 'Audio call',
  text_chat: 'Text chat',
  async_review: 'Async review',
  in_person: 'In person',
  flexible: 'Flexible',
};

export const STAGE_LABELS: Record<MentorshipStage, string> = {
  ideation: 'Ideation',
  design: 'Design',
  prototype: 'Prototype',
  mvp: 'MVP',
  deployment: 'Deployment',
  scaling: 'Scaling',
};

export const URGENCY_LABELS: Record<MentorshipUrgency, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  expert: 'Expert',
};

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface AvailabilitySlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface SessionTimeSlot {
  start: string;
  end: string;
}

export interface ReferenceLink {
  label: string;
  url: string;
}

export interface ActionItem {
  id: string;
  text: string;
  done: boolean;
}

export interface MentorReputationSummary {
  reviewCount: number;
  completedSessionsCount: number;
  avgTechnicalRelevance: number | null;
  avgCommunicationQuality: number | null;
  avgHelpfulness: number | null;
  avgPracticalRecommendations: number | null;
  avgOverallRating: number | null;
}

export interface MentorProfileDTO {
  id: string;
  userId: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  technicalSkills: string[];
  expertiseAreas: string[];
  domains: string[];
  preferredTopics: string[];
  experienceLevel: ExperienceLevel;
  programmingLanguages: string[];
  techStacks: string[];
  mentoringFormat: MentoringFormat;
  spokenLanguages: string[];
  timezone: string;
  availabilitySlots: AvailabilitySlot[];
  maxCapacity: number;
  activeMentorships: number;
  remainingCapacity: number;
  capacityStatus: CapacityStatus;
  isAcceptingRequests: boolean;
  isPublic: boolean;
  reputation: MentorReputationSummary;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertMentorProfileInput {
  displayName: string;
  headline?: string | null;
  bio?: string | null;
  technicalSkills: string[];
  expertiseAreas: string[];
  domains: string[];
  preferredTopics: string[];
  experienceLevel: ExperienceLevel;
  programmingLanguages: string[];
  techStacks: string[];
  mentoringFormat: MentoringFormat;
  spokenLanguages: string[];
  timezone: string;
  availabilitySlots: AvailabilitySlot[];
  maxCapacity: number;
  isAcceptingRequests: boolean;
  isPublic: boolean;
}

export interface MentorDiscoveryFilters {
  q?: string;
  skill?: string;
  expertise?: string;
  domain?: string;
  experience?: string;
  format?: string;
  language?: string;
  availableOnly?: boolean;
  hasCapacity?: boolean;
}

export interface MentorshipRequirementDTO {
  id: string;
  userId: string;
  hackathonId: string | null;
  hackathonTitle: string | null;
  teamId: string | null;
  teamName: string | null;
  projectIdea: string;
  technicalChallenges: string;
  requiredTechnologies: string[];
  learningObjectives: string[];
  preferredTopics: string[];
  developmentStage: MentorshipStage;
  urgency: MentorshipUrgency;
  preferredFormat: MentoringFormat;
  spokenLanguages: string[];
  preferredTimeSlots: SessionTimeSlot[];
  shareProjectContext: boolean;
  isResolved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRequirementInput {
  hackathonId?: string | null;
  teamId?: string | null;
  projectIdea: string;
  technicalChallenges: string;
  requiredTechnologies: string[];
  learningObjectives: string[];
  preferredTopics: string[];
  developmentStage: MentorshipStage;
  urgency: MentorshipUrgency;
  preferredFormat: MentoringFormat;
  spokenLanguages: string[];
  preferredTimeSlots: SessionTimeSlot[];
  shareProjectContext: boolean;
}

export interface DimensionScores {
  skills: number;
  projectContext: number;
  expertise: number;
  availability: number;
  learningAlignment: number;
  format: number;
  language: number;
  capacity: number;
  reputation: number;
}

export interface MentorMatchDTO {
  mentor: MentorProfileDTO;
  score: number;
  matchLevel: MatchLevel;
  dimensionScores: DimensionScores;
  reasons: string[];
  gaps: string[];
  projectContextTags: string[];
  capacityStatus: CapacityStatus;
  matchingSlots: SessionTimeSlot[];
}

export interface MentorshipRequestDTO {
  id: string;
  mentorUserId: string;
  mentorDisplayName: string;
  participantUserId: string;
  participantDisplayName: string;
  requirementId: string | null;
  hackathonId: string | null;
  teamId: string | null;
  challengeDescription: string;
  projectContext: {
    projectIdea: string;
    technicalChallenges: string;
    developmentStage: MentorshipStage;
    urgency: MentorshipUrgency;
    requiredTechnologies: string[];
  } | null;
  preferredSlots: SessionTimeSlot[];
  proposedSlots: SessionTimeSlot[];
  selectedSlot: SessionTimeSlot | null;
  format: MentoringFormat;
  status: MentorshipRequestStatus;
  mentorResponseNote: string | null;
  shareProjectContext: boolean;
  sessionId: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MentorshipFeedbackDTO {
  id: string;
  sessionId: string;
  reviewerId: string;
  revieweeId: string;
  reviewerRole: 'participant' | 'mentor';
  technicalRelevance: number;
  communicationQuality: number;
  helpfulness: number;
  practicalRecommendations: number;
  overallRating: number;
  comment: string | null;
  createdAt: string;
}

export interface MentorshipSessionDTO {
  id: string;
  requestId: string;
  mentorUserId: string;
  mentorDisplayName: string;
  participantUserId: string;
  participantDisplayName: string;
  hackathonId: string | null;
  teamId: string | null;
  title: string;
  scheduledStart: string;
  scheduledEnd: string;
  format: MentoringFormat;
  status: MentorshipSessionStatus;
  meetingLink: string | null;
  agenda: string;
  technicalQuestions: string[];
  referenceLinks: ReferenceLink[];
  mentorRecommendations: string;
  actionItems: ActionItem[];
  sessionNotes: string;
  completedAt: string | null;
  myFeedbackSubmitted: boolean;
  feedbackCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MentorPersonalAnalyticsDTO {
  asMentor: {
    hasProfile: boolean;
    requestsReceived: number;
    pendingRequests: number;
    proposedRequests: number;
    acceptedRequests: number;
    declinedRequests: number;
    cancelledRequests: number;
    scheduledSessions: number;
    completedSessions: number;
    activeMentorships: number;
    maxCapacity: number;
    reputation: MentorReputationSummary;
  };
  asParticipant: {
    requirementsCount: number;
    unresolvedRequirementsCount: number;
    requestsSent: number;
    pendingRequests: number;
    proposedRequests: number;
    acceptedRequests: number;
    scheduledSessions: number;
    completedSessions: number;
  };
}

export interface MentorshipPlatformSummaryDTO {
  totalPublicMentors: number;
  acceptingMentors: number;
  totalRequests: number;
  completedSessions: number;
  pendingRequests: number;
  highDemandSkills: Array<{ skill: string; count: number }>;
  commonChallenges: Array<{ category: string; count: number }>;
  satisfaction: {
    reviewCount: number;
    avgTechnicalRelevance: number | null;
    avgCommunicationQuality: number | null;
    avgHelpfulness: number | null;
    avgPracticalRecommendations: number | null;
    avgOverallRating: number | null;
  };
}

export class MentorApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly alternatives?: MentorMatchDTO[],
    public readonly conflicts?: Array<{ sessionId: string; title: string; scheduledStart: string; scheduledEnd: string; party: string }>
  ) {
    super(message);
    this.name = 'MentorApiError';
  }
}

async function mentorRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredAuthToken();
  const baseUrl = getApiBaseUrl();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    alternatives?: MentorMatchDTO[];
    conflicts?: Array<{ sessionId: string; title: string; scheduledStart: string; scheduledEnd: string; party: string }>;
  };

  if (!res.ok) {
    throw new MentorApiError(
      data.error || `Request failed with status ${res.status}`,
      res.status,
      data.alternatives,
      data.conflicts
    );
  }
  return data;
}

export function splitCommaList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getMentorAccountKey(): string {
  return getTrackerAccountKey(getStoredAuthToken());
}

export function usePublicMentors(filters: MentorDiscoveryFilters) {
  return useQuery({
    queryKey: ['mentors', 'list', filters],
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams();
      if (filters.q) qs.set('q', filters.q);
      if (filters.skill) qs.set('skill', filters.skill);
      if (filters.expertise) qs.set('expertise', filters.expertise);
      if (filters.domain) qs.set('domain', filters.domain);
      if (filters.experience && filters.experience !== 'all') qs.set('experience', filters.experience);
      if (filters.format && filters.format !== 'all') qs.set('format', filters.format);
      if (filters.language) qs.set('language', filters.language);
      if (filters.availableOnly) qs.set('availableOnly', 'true');
      if (filters.hasCapacity) qs.set('hasCapacity', 'true');
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return mentorRequest<{ mentors: MentorProfileDTO[] }>(`/api/mentors${suffix}`, { signal });
    },
    staleTime: 20_000,
  });
}

export function usePublicMentorDetail(userId: string | null) {
  return useQuery({
    queryKey: ['mentors', 'detail', userId],
    queryFn: ({ signal }) =>
      mentorRequest<{
        mentor: MentorProfileDTO;
        recentFeedback: Array<{
          id: string;
          technicalRelevance: number;
          communicationQuality: number;
          helpfulness: number;
          practicalRecommendations: number;
          overallRating: number;
          comment: string | null;
          createdAt: string;
        }>;
      }>(`/api/mentors/${encodeURIComponent(userId!)}`, { signal }),
    enabled: Boolean(userId),
    staleTime: 20_000,
  });
}

export function useMyMentorProfile() {
  const token = getStoredAuthToken();
  const accountKey = getMentorAccountKey();
  return useQuery({
    queryKey: ['mentors', 'me', accountKey],
    queryFn: ({ signal }) => mentorRequest<{ mentor: MentorProfileDTO | null }>('/api/mentors/me', { signal }),
    enabled: Boolean(token),
  });
}

export function useUpsertMentorProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpsertMentorProfileInput) =>
      mentorRequest<{ mentor: MentorProfileDTO }>('/api/mentors/me', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentors'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useMyRequirements() {
  const token = getStoredAuthToken();
  const accountKey = getMentorAccountKey();
  return useQuery({
    queryKey: ['mentorship', 'requirements', accountKey],
    queryFn: ({ signal }) =>
      mentorRequest<{ requirements: MentorshipRequirementDTO[] }>('/api/mentorship/requirements', { signal }),
    enabled: Boolean(token),
  });
}

export function useCreateRequirement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRequirementInput) =>
      mentorRequest<{ requirement: MentorshipRequirementDTO }>('/api/mentorship/requirements', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'requirements'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useUpdateRequirement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<CreateRequirementInput> & { isResolved?: boolean } }) =>
      mentorRequest<{ requirement: MentorshipRequirementDTO }>(
        `/api/mentorship/requirements/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'requirements'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useDeleteRequirement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      mentorRequest<{ success: boolean }>(`/api/mentorship/requirements/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'requirements'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useFindMentorMatches() {
  return useMutation({
    mutationFn: (payload: {
      requirementId?: string | null;
      projectIdea?: string;
      technicalChallenges?: string;
      requiredTechnologies?: string[];
      learningObjectives?: string[];
      preferredTopics?: string[];
      developmentStage?: MentorshipStage;
      urgency?: MentorshipUrgency;
      preferredFormat?: MentoringFormat;
      spokenLanguages?: string[];
      preferredTimeSlots?: SessionTimeSlot[];
      includeUnavailable?: boolean;
      limit?: number;
    }) =>
      mentorRequest<{
        matches: MentorMatchDTO[];
        excludedUnavailableCount: number;
        projectContextTags: string[];
      }>('/api/mentorship/matches', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

export function useMyRequests(role: 'all' | 'sent' | 'received' = 'all') {
  const token = getStoredAuthToken();
  const accountKey = getMentorAccountKey();
  return useQuery({
    queryKey: ['mentorship', 'requests', accountKey, role],
    queryFn: ({ signal }) =>
      mentorRequest<{ requests: MentorshipRequestDTO[] }>(
        `/api/mentorship/requests${role === 'all' ? '' : `?role=${role}`}`,
        { signal }
      ),
    enabled: Boolean(token),
  });
}

export function useCreateMentorshipRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      mentorUserId: string;
      requirementId?: string | null;
      hackathonId?: string | null;
      teamId?: string | null;
      challengeDescription: string;
      preferredSlots: SessionTimeSlot[];
      format: MentoringFormat;
      shareProjectContext: boolean;
    }) =>
      mentorRequest<{ request: MentorshipRequestDTO }>('/api/mentorship/requests', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'requests'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useRespondToRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      mentorRequest<{ request: MentorshipRequestDTO; sessionId: string | null }>(
        `/api/mentorship/requests/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'requests'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['mentors'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useMySessions() {
  const token = getStoredAuthToken();
  const accountKey = getMentorAccountKey();
  return useQuery({
    queryKey: ['mentorship', 'sessions', accountKey],
    queryFn: ({ signal }) =>
      mentorRequest<{ sessions: MentorshipSessionDTO[] }>('/api/mentorship/sessions', { signal }),
    enabled: Boolean(token),
  });
}

export function useSessionDetail(sessionId: string | null) {
  const token = getStoredAuthToken();
  const accountKey = getMentorAccountKey();
  return useQuery({
    queryKey: ['mentorship', 'session-detail', accountKey, sessionId],
    queryFn: ({ signal }) =>
      mentorRequest<{ session: MentorshipSessionDTO; feedback: MentorshipFeedbackDTO[] }>(
        `/api/mentorship/sessions/${encodeURIComponent(sessionId!)}`,
        { signal }
      ),
    enabled: Boolean(token && sessionId),
  });
}

export function useUpdateSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      mentorRequest<{ session: MentorshipSessionDTO }>(
        `/api/mentorship/sessions/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'session-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['mentors'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function useSubmitFeedback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      body,
    }: {
      sessionId: string;
      body: {
        technicalRelevance: number;
        communicationQuality: number;
        helpfulness: number;
        practicalRecommendations: number;
        overallRating: number;
        comment?: string | null;
      };
    }) =>
      mentorRequest<{ feedback: MentorshipFeedbackDTO }>(
        `/api/mentorship/sessions/${encodeURIComponent(sessionId)}/feedback`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'session-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['mentors'] });
      void queryClient.invalidateQueries({ queryKey: ['mentorship', 'analytics'] });
    },
  });
}

export function usePersonalMentorshipAnalytics() {
  const token = getStoredAuthToken();
  const accountKey = getMentorAccountKey();
  return useQuery({
    queryKey: ['mentorship', 'analytics', 'me', accountKey],
    queryFn: ({ signal }) =>
      mentorRequest<MentorPersonalAnalyticsDTO>('/api/mentorship/analytics/me', { signal }),
    enabled: Boolean(token),
  });
}

export function usePlatformMentorshipSummary() {
  return useQuery({
    queryKey: ['mentorship', 'analytics', 'summary'],
    queryFn: ({ signal }) =>
      mentorRequest<MentorshipPlatformSummaryDTO>('/api/mentorship/analytics/summary', { signal }),
    staleTime: 30_000,
  });
}
