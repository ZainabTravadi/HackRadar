import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from './api';
import { getStoredAuthToken } from './teamApi';

export type TrackedStage = 'saved' | 'registered' | 'participating' | 'completed' | 'withdrawn';
export type TrackedPriority = 'low' | 'medium' | 'high';

export const STAGE_LABELS: Record<TrackedStage, string> = {
  saved: 'Saved',
  registered: 'Registered',
  participating: 'Participating',
  completed: 'Completed',
  withdrawn: 'Withdrawn',
};

export const PRIORITY_LABELS: Record<TrackedPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export type ConflictType =
  | 'event_window_overlap'
  | 'registration_deadline_proximity'
  | 'submission_deadline_proximity';

export type ConflictSeverity = 'high' | 'medium' | 'low';

export interface ConflictEventRef {
  hackathonId: string;
  slug: string;
  title: string;
  stage: TrackedStage;
}

export interface ScheduleConflictDTO {
  id: string;
  type: ConflictType;
  severity: ConflictSeverity;
  events: [ConflictEventRef, ConflictEventRef];
  durationMinutes: number;
  durationHours: number;
  formattedDuration: string;
  startAt: string;
  endAt: string;
  summary: string;
}

export interface IncompleteDateEventDTO {
  hackathonId: string;
  slug: string;
  title: string;
  stage: TrackedStage;
  reasons: string[];
}

export interface ConflictAnalysisDTO {
  proximityWindowHours: number;
  analyzedActiveCount: number;
  excludedInactiveCount: number;
  conflicts: ScheduleConflictDTO[];
  incompleteEvents: IncompleteDateEventDTO[];
}

export interface TrackedHackathonHackathonDTO {
  id: string;
  slug: string;
  title: string;
  platform: string;
  sourceUrl: string;
  imageUrl: string | null;
  organizer: string;
  mode: string;
  status: 'open' | 'closing-soon' | 'ended' | 'upcoming';
  eligibility: string;
  country: string | null;
  location: string | null;
  prize: string | null;
  tags: string[];
  registrationDeadline: string | null;
  submissionDeadline: string | null;
  startDate: string | null;
  eventEndDate: string | null;
}

export interface TrackedHackathonDTO {
  id: string;
  userId: string;
  hackathonId: string;
  stage: TrackedStage;
  priority: TrackedPriority;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  hackathon: TrackedHackathonHackathonDTO;
}

export interface TrackerSummaryDTO {
  total: number;
  byStage: Record<TrackedStage, number>;
  activeCount: number;
  upcomingDeadlinesCount: number;
  conflictCount: number;
}

export interface TrackerListResponseDTO {
  items: TrackedHackathonDTO[];
  summary: TrackerSummaryDTO;
  conflicts: ConflictAnalysisDTO;
}

export const TRACKER_QUERY_KEY = ['tracker'] as const;

export class TrackerApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'TrackerApiError';
  }
}

async function trackerRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new TrackerApiError(data.error || `Request failed with status ${res.status}`, res.status);
  }
  return data;
}

export function getHackathonIcsUrl(slug: string): string {
  return `${getApiBaseUrl()}/api/hackathons/${encodeURIComponent(slug)}/calendar.ics`;
}

export async function fetchTrackedHackathons(
  params: { stage?: TrackedStage | 'all'; windowHours?: number } = {},
  signal?: AbortSignal
): Promise<TrackerListResponseDTO> {
  const qs = new URLSearchParams();
  if (params.stage && params.stage !== 'all') qs.set('stage', params.stage);
  if (params.windowHours) qs.set('windowHours', String(params.windowHours));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return trackerRequest<TrackerListResponseDTO>(`/api/tracker${suffix}`, { signal });
}

export async function trackHackathonApi(input: {
  slug?: string;
  hackathonId?: string;
  stage?: TrackedStage;
  priority?: TrackedPriority;
  notes?: string | null;
}): Promise<{ item: TrackedHackathonDTO }> {
  return trackerRequest<{ item: TrackedHackathonDTO }>('/api/tracker', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateTrackedHackathonApi(
  hackathonId: string,
  patch: { stage?: TrackedStage; priority?: TrackedPriority; notes?: string | null }
): Promise<{ item: TrackedHackathonDTO }> {
  return trackerRequest<{ item: TrackedHackathonDTO }>(`/api/tracker/${encodeURIComponent(hackathonId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function untrackHackathonApi(hackathonId: string): Promise<{ success: boolean }> {
  return trackerRequest<{ success: boolean }>(`/api/tracker/${encodeURIComponent(hackathonId)}`, {
    method: 'DELETE',
  });
}

export function useTrackedHackathons(windowHours = 48) {
  const token = getStoredAuthToken();
  return useQuery({
    queryKey: [...TRACKER_QUERY_KEY, windowHours],
    queryFn: ({ signal }) => fetchTrackedHackathons({ windowHours }, signal),
    enabled: Boolean(token),
    staleTime: 30_000,
    retry: (failureCount, error) => {
      if (error instanceof TrackerApiError && (error.status === 401 || error.status === 403 || error.status === 503)) {
        return false;
      }
      return failureCount < 2;
    },
  });
}

function emptySummary(): TrackerSummaryDTO {
  return {
    total: 0,
    byStage: { saved: 0, registered: 0, participating: 0, completed: 0, withdrawn: 0 },
    activeCount: 0,
    upcomingDeadlinesCount: 0,
    conflictCount: 0,
  };
}

function recomputeCounts(items: TrackedHackathonDTO[]): TrackerSummaryDTO {
  const summary = emptySummary();
  summary.total = items.length;
  for (const item of items) {
    summary.byStage[item.stage]++;
  }
  summary.activeCount = summary.byStage.saved + summary.byStage.registered + summary.byStage.participating;
  return summary;
}

export function useTrackMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: trackHackathonApi,
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: TRACKER_QUERY_KEY });
      const previous = queryClient.getQueriesData<TrackerListResponseDTO>({ queryKey: TRACKER_QUERY_KEY });
      const optimisticId = `optimistic-${variables.slug ?? variables.hackathonId ?? 'item'}`;
      const nowIso = new Date().toISOString();

      queryClient.setQueriesData<TrackerListResponseDTO>({ queryKey: TRACKER_QUERY_KEY }, (old) => {
        if (!old) return old;
        const exists = old.items.some(
          (i) =>
            (variables.hackathonId && i.hackathonId === variables.hackathonId) ||
            (variables.slug && i.hackathon.slug === variables.slug)
        );
        if (exists) return old;

        const nextItem: TrackedHackathonDTO = {
          id: optimisticId,
          userId: '',
          hackathonId: variables.hackathonId ?? optimisticId,
          stage: variables.stage ?? 'saved',
          priority: variables.priority ?? 'medium',
          notes: variables.notes ?? null,
          createdAt: nowIso,
          updatedAt: nowIso,
          hackathon: {
            id: variables.hackathonId ?? optimisticId,
            slug: variables.slug ?? '',
            title: variables.slug ?? 'Hackathon',
            platform: '',
            sourceUrl: '',
            imageUrl: null,
            organizer: '',
            mode: 'Unknown',
            status: 'upcoming',
            eligibility: 'unknown',
            country: null,
            location: null,
            prize: null,
            tags: [],
            registrationDeadline: null,
            submissionDeadline: null,
            startDate: null,
            eventEndDate: null,
          },
        };
        const items = [nextItem, ...old.items];
        return {
          ...old,
          items,
          summary: {
            ...recomputeCounts(items),
            upcomingDeadlinesCount: old.summary.upcomingDeadlinesCount,
            conflictCount: old.summary.conflictCount,
          },
        };
      });

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: TRACKER_QUERY_KEY });
    },
  });
}

export function useUpdateTrackedMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      hackathonId,
      patch,
    }: {
      hackathonId: string;
      patch: { stage?: TrackedStage; priority?: TrackedPriority; notes?: string | null };
    }) => updateTrackedHackathonApi(hackathonId, patch),
    onMutate: async ({ hackathonId, patch }) => {
      await queryClient.cancelQueries({ queryKey: TRACKER_QUERY_KEY });
      const previous = queryClient.getQueriesData<TrackerListResponseDTO>({ queryKey: TRACKER_QUERY_KEY });

      queryClient.setQueriesData<TrackerListResponseDTO>({ queryKey: TRACKER_QUERY_KEY }, (old) => {
        if (!old) return old;
        const items = old.items.map((item) =>
          item.hackathonId === hackathonId
            ? {
                ...item,
                stage: patch.stage ?? item.stage,
                priority: patch.priority ?? item.priority,
                notes: patch.notes !== undefined ? patch.notes : item.notes,
              }
            : item
        );
        return {
          ...old,
          items,
          summary: {
            ...recomputeCounts(items),
            upcomingDeadlinesCount: old.summary.upcomingDeadlinesCount,
            conflictCount: old.summary.conflictCount,
          },
        };
      });

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: TRACKER_QUERY_KEY });
    },
  });
}

export function useUntrackMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (hackathonId: string) => untrackHackathonApi(hackathonId),
    onMutate: async (hackathonId) => {
      await queryClient.cancelQueries({ queryKey: TRACKER_QUERY_KEY });
      const previous = queryClient.getQueriesData<TrackerListResponseDTO>({ queryKey: TRACKER_QUERY_KEY });

      queryClient.setQueriesData<TrackerListResponseDTO>({ queryKey: TRACKER_QUERY_KEY }, (old) => {
        if (!old) return old;
        const items = old.items.filter((item) => item.hackathonId !== hackathonId);
        return {
          ...old,
          items,
          summary: {
            ...recomputeCounts(items),
            upcomingDeadlinesCount: old.summary.upcomingDeadlinesCount,
            conflictCount: old.summary.conflictCount,
          },
        };
      });

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: TRACKER_QUERY_KEY });
    },
  });
}
