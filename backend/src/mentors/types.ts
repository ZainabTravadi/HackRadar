export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type MentoringFormat = 'video_call' | 'audio_call' | 'text_chat' | 'async_review' | 'in_person' | 'flexible';
export type MentorshipStage = 'ideation' | 'design' | 'prototype' | 'mvp' | 'deployment' | 'scaling';
export type MentorshipUrgency = 'low' | 'medium' | 'high' | 'critical';
export type MentorshipRequestStatus = 'pending' | 'proposed' | 'accepted' | 'declined' | 'cancelled';
export type MentorshipSessionStatus = 'scheduled' | 'rescheduled' | 'completed' | 'cancelled';
export type MentorshipReviewerRole = 'participant' | 'mentor';
export type CapacityStatus = 'available' | 'limited' | 'full' | 'unavailable';
export type MatchLevel = 'strong' | 'good' | 'partial' | 'limited';

export interface AvailabilitySlot {
  /** 0 = Sunday ... 6 = Saturday (UTC day of week) */
  dayOfWeek: number;
  /** 24-hour HH:MM in UTC */
  startTime: string;
  /** 24-hour HH:MM in UTC */
  endTime: string;
}

export interface SessionTimeSlot {
  /** ISO-8601 timestamp */
  start: string;
  /** ISO-8601 timestamp */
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
  q?: string | null;
  skill?: string | null;
  expertise?: string | null;
  domain?: string | null;
  experience?: ExperienceLevel | null;
  format?: MentoringFormat | null;
  language?: string | null;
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

export interface UpdateRequirementInput extends Partial<CreateRequirementInput> {
  isResolved?: boolean;
}

export interface MatchCriteria {
  projectIdea?: string;
  technicalChallenges?: string;
  requiredTechnologies: string[];
  learningObjectives: string[];
  preferredTopics: string[];
  developmentStage?: MentorshipStage;
  urgency?: MentorshipUrgency;
  preferredFormat?: MentoringFormat;
  spokenLanguages: string[];
  preferredTimeSlots: SessionTimeSlot[];
  hackathonThemes?: string[];
  missingTeamSkills?: string[];
  upcomingDeadlineDays?: number | null;
  includeUnavailable?: boolean;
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

export interface CreateRequestInput {
  mentorUserId: string;
  requirementId?: string | null;
  hackathonId?: string | null;
  teamId?: string | null;
  challengeDescription: string;
  preferredSlots: SessionTimeSlot[];
  format: MentoringFormat;
  shareProjectContext: boolean;
}

export type RequestActionInput =
  | {
      action: 'accept';
      selectedSlot: SessionTimeSlot;
      title?: string;
      meetingLink?: string | null;
      note?: string | null;
    }
  | {
      action: 'decline';
      note?: string | null;
    }
  | {
      action: 'propose_alternative';
      proposedSlots: SessionTimeSlot[];
      note?: string | null;
    }
  | {
      action: 'accept_proposal';
      selectedSlot: SessionTimeSlot;
      title?: string;
    }
  | {
      action: 'cancel';
      note?: string | null;
    };

export interface MentorshipFeedbackDTO {
  id: string;
  sessionId: string;
  reviewerId: string;
  revieweeId: string;
  reviewerRole: MentorshipReviewerRole;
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

export interface UpdateSessionInput {
  title?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
  format?: MentoringFormat;
  status?: 'completed' | 'cancelled';
  meetingLink?: string | null;
  agenda?: string;
  technicalQuestions?: string[];
  referenceLinks?: ReferenceLink[];
  mentorRecommendations?: string;
  actionItems?: ActionItem[];
  sessionNotes?: string;
}

export interface SubmitFeedbackInput {
  technicalRelevance: number;
  communicationQuality: number;
  helpfulness: number;
  practicalRecommendations: number;
  overallRating: number;
  comment?: string | null;
}

export interface ScheduleConflict {
  sessionId: string;
  title: string;
  scheduledStart: string;
  scheduledEnd: string;
  party: 'mentor' | 'participant';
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
