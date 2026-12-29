import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from '@/components/ui/toaster';
import { TrackButton } from '@/components/tracker/TrackButton';
import { ConflictBanner } from '@/components/tracker/ConflictBanner';
import { TrackerCalendar } from '@/components/tracker/TrackerCalendar';
import { TrackerPipeline } from '@/components/tracker/TrackerPipeline';
import { HackathonCard } from '@/components/HackathonCard';
import MyRadar from '@/pages/MyRadar';
import { extractMilestones } from '@/components/tracker/milestones';
import { getTrackerAccountKey, type TrackerListResponseDTO } from '@/lib/trackerApi';

const AUTH_KEY = 'hackradar_team_auth_token';

function makeResponse(overrides: Partial<TrackerListResponseDTO> = {}): TrackerListResponseDTO {
  const now = new Date();
  const inTwoDays = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
  const inFourDays = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000).toISOString();
  const inThreeDays = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const inFiveDays = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString();

  return {
    items: [
      {
        id: 'track-1',
        userId: 'user-1',
        hackathonId: 'hack-1',
        stage: 'saved',
        priority: 'high',
        notes: 'Check prize tracks',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        hackathon: {
          id: 'hack-1',
          slug: 'ai-builders-sprint',
          title: 'AI Builders Sprint',
          platform: 'Devpost',
          sourceUrl: 'https://example.com/ai-builders',
          imageUrl: null,
          organizer: 'Demo Org',
          mode: 'Online',
          status: 'closing-soon',
          eligibility: 'open',
          country: null,
          location: 'Online',
          prize: '$15,000',
          tags: ['AI'],
          registrationDeadline: inTwoDays,
          submissionDeadline: inFourDays,
          startDate: inTwoDays,
          eventEndDate: inFourDays,
        },
      },
      {
        id: 'track-2',
        userId: 'user-1',
        hackathonId: 'hack-2',
        stage: 'registered',
        priority: 'medium',
        notes: null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        hackathon: {
          id: 'hack-2',
          slug: 'web3-buildathon',
          title: 'Web3 Buildathon',
          platform: 'Devfolio',
          sourceUrl: 'https://example.com/web3',
          imageUrl: null,
          organizer: 'Builders',
          mode: 'Hybrid',
          status: 'open',
          eligibility: 'open',
          country: 'IN',
          location: 'Bengaluru',
          prize: '$25,000',
          tags: ['Web3'],
          registrationDeadline: inThreeDays,
          submissionDeadline: inFiveDays,
          startDate: inThreeDays,
          eventEndDate: inFiveDays,
        },
      },
    ],
    summary: {
      total: 2,
      byStage: { saved: 1, registered: 1, participating: 0, completed: 0, withdrawn: 0 },
      activeCount: 2,
      upcomingDeadlinesCount: 2,
      conflictCount: 1,
    },
    conflicts: {
      proximityWindowHours: 48,
      analyzedActiveCount: 2,
      excludedInactiveCount: 0,
      conflicts: [
        {
          id: 'event_window_overlap:hack-1:hack-2',
          type: 'event_window_overlap',
          severity: 'high',
          events: [
            { hackathonId: 'hack-1', slug: 'ai-builders-sprint', title: 'AI Builders Sprint', stage: 'saved' },
            { hackathonId: 'hack-2', slug: 'web3-buildathon', title: 'Web3 Buildathon', stage: 'registered' },
          ],
          durationMinutes: 1440,
          durationHours: 24,
          formattedDuration: '1d',
          startAt: inThreeDays,
          endAt: inFourDays,
          summary: 'AI Builders Sprint and Web3 Buildathon overlap by 1d.',
        },
      ],
      incompleteEvents: [
        {
          hackathonId: 'hack-3',
          slug: 'tbd-jam',
          title: 'TBD Jam',
          stage: 'saved',
          reasons: ['missing_all_dates'],
        },
      ],
    },
    ...overrides,
  };
}

function renderWithProviders(ui: React.ReactElement, initialRoute = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialRoute]}>
        {ui}
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('My Radar frontend', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated TrackButton click to /teams', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/" element={<TrackButton slug="ai-builders" title="AI Builders" variant="card" />} />
        <Route path="/teams" element={<div>Teams Sign In Page</div>} />
      </Routes>
    );

    fireEvent.click(screen.getByRole('button', { name: /save ai builders to my radar/i }));
    await waitFor(() => {
      expect(screen.getByText('Teams Sign In Page')).toBeInTheDocument();
    });
  });

  it('rolls back optimistic save when POST /api/tracker fails', async () => {
    window.localStorage.setItem(AUTH_KEY, 'test-token');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ error: 'Server rejected save' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify(
          makeResponse({
            items: [],
            summary: {
              total: 0,
              byStage: { saved: 0, registered: 0, participating: 0, completed: 0, withdrawn: 0 },
              activeCount: 0,
              upcomingDeadlinesCount: 0,
              conflictCount: 0,
            },
            conflicts: {
              proximityWindowHours: 48,
              analyzedActiveCount: 0,
              excludedInactiveCount: 0,
              conflicts: [],
              incompleteEvents: [],
            },
          })
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    renderWithProviders(<TrackButton slug="new-hack" title="New Hack" variant="detail" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /save to radar/i }));

    await waitFor(() => {
      expect(screen.getByText(/could not save hackathon/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /save to radar/i })).toHaveAttribute('aria-pressed', 'false');
    });
  });

  it('shows sign-in card on /my-radar when unauthenticated', () => {
    renderWithProviders(<MyRadar />, '/my-radar');
    expect(screen.getByText('Sign in required')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/teams');
  });

  it('renders empty state on /my-radar when authenticated user has no tracked events', async () => {
    window.localStorage.setItem(AUTH_KEY, 'test-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify(
          makeResponse({
            items: [],
            summary: {
              total: 0,
              byStage: { saved: 0, registered: 0, participating: 0, completed: 0, withdrawn: 0 },
              activeCount: 0,
              upcomingDeadlinesCount: 0,
              conflictCount: 0,
            },
            conflicts: {
              proximityWindowHours: 48,
              analyzedActiveCount: 0,
              excludedInactiveCount: 0,
              conflicts: [],
              incompleteEvents: [],
            },
          })
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithProviders(<MyRadar />, '/my-radar');
    await waitFor(() => {
      expect(screen.getByText('Your radar is empty')).toBeInTheDocument();
    });
  });

  it('renders conflict banner, incomplete date toggle, and pipeline cards on /my-radar', async () => {
    window.localStorage.setItem(AUTH_KEY, 'test-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(makeResponse()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderWithProviders(<MyRadar />, '/my-radar');
    await waitFor(() => {
      expect(screen.getByText(/1 schedule conflict detected/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/AI Builders Sprint and Web3 Buildathon overlap by 1d/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /1 active event has incomplete date data/i }));
    expect(screen.getByText('TBD Jam')).toBeInTheDocument();
    expect(screen.getByText(/No dates available/i)).toBeInTheDocument();
  });

  it('supports ConflictBanner independently with zero conflicts', () => {
    const { container } = render(
      <MemoryRouter>
        <ConflictBanner
          analysis={{
            proximityWindowHours: 48,
            analyzedActiveCount: 1,
            excludedInactiveCount: 0,
            conflicts: [],
            incompleteEvents: [],
          }}
        />
      </MemoryRouter>
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('navigates months in TrackerCalendar', () => {
    const data = makeResponse();
    const milestones = extractMilestones(data.items, new Set(['hack-1', 'hack-2']));
    renderWithProviders(<TrackerCalendar milestones={milestones} />);

    const currentMonthHeading = new Intl.DateTimeFormat(undefined, {
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    expect(screen.getByText(currentMonthHeading)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /next month/i }));
    const nextDate = new Date();
    nextDate.setDate(1);
    nextDate.setMonth(nextDate.getMonth() + 1);
    const nextMonthHeading = new Intl.DateTimeFormat(undefined, {
      month: 'long',
      year: 'numeric',
    }).format(nextDate);
    expect(screen.getByText(nextMonthHeading)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /previous month/i }));
    expect(screen.getByText(currentMonthHeading)).toBeInTheDocument();

    // Verify proper ARIA grid -> row -> columnheader/gridcell semantics
    const grid = screen.getByRole('grid');
    expect(grid.querySelectorAll('[role="row"]').length).toBeGreaterThanOrEqual(5);
    expect(grid.querySelectorAll('[role="columnheader"]').length).toBe(7);
    expect(grid.querySelectorAll('[role="gridcell"]').length).toBeGreaterThanOrEqual(28);
  });

  it('derives non-secret account keys and isolates cache across account switches', async () => {
    const makeFakeToken = (userId: string) => {
      const payload = btoa(JSON.stringify({ userId, email: `${userId}@example.com`, exp: 9999999999 }))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      return `${payload}.fake-secret-signature`;
    };

    const tokenA = makeFakeToken('user-alpha');
    const tokenB = makeFakeToken('user-beta');
    expect(getTrackerAccountKey(null)).toBe('anonymous');
    expect(getTrackerAccountKey(tokenA)).toBe('user:user-alpha');
    expect(getTrackerAccountKey(tokenB)).toBe('user:user-beta');
    const opaqueKey = getTrackerAccountKey('super-secret-opaque-token');
    expect(opaqueKey).toMatch(/^session:[0-9a-f]{8}$/);
    expect(opaqueKey).not.toContain('super-secret-opaque-token');

    const sharedClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (auth === `Bearer ${tokenA}`) {
        return new Response(JSON.stringify(makeResponse()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify(
          makeResponse({
            items: [],
            summary: {
              total: 0,
              byStage: { saved: 0, registered: 0, participating: 0, completed: 0, withdrawn: 0 },
              activeCount: 0,
              upcomingDeadlinesCount: 0,
              conflictCount: 0,
            },
            conflicts: {
              proximityWindowHours: 48,
              analyzedActiveCount: 0,
              excludedInactiveCount: 0,
              conflicts: [],
              incompleteEvents: [],
            },
          })
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    window.localStorage.setItem(AUTH_KEY, tokenA);
    const { unmount } = render(
      <QueryClientProvider client={sharedClient}>
        <MemoryRouter initialEntries={['/my-radar']}>
          <MyRadar />
          <Toaster />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(screen.getAllByText('AI Builders Sprint').length).toBeGreaterThan(0);
    });
    unmount();

    // Switch to User B on the exact same QueryClient without clearing cache manually.
    window.localStorage.setItem(AUTH_KEY, tokenB);
    render(
      <QueryClientProvider client={sharedClient}>
        <MemoryRouter initialEntries={['/my-radar']}>
          <MyRadar />
          <Toaster />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByText('AI Builders Sprint')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Your radar is empty')).toBeInTheDocument();
    });
  });

  it('renders HackathonCard TrackButton outside the card link (valid HTML5 nesting)', () => {
    renderWithProviders(
      <HackathonCard
        h={{
          slug: 'alpha-hack',
          title: 'Alpha Hack',
          platform: 'Devpost',
          description: 'Test hackathon',
          imageUrl: null,
          registrationDeadline: '2030-01-01T00:00:00.000Z',
          submissionDeadline: null,
          eventEndDate: null,
          mode: 'Online',
          status: 'Open',
          location: 'Online',
          tags: ['AI'],
          organizer: 'Devpost',
          url: 'https://example.com/alpha',
          updatedHoursAgo: 1,
        }}
      />
    );

    const link = screen.getByRole('link', { name: /view alpha hack hackathon details/i });
    const button = screen.getByRole('button', { name: /save alpha hack to my radar/i });
    expect(link.contains(button)).toBe(false);
  });

  it('syncs TrackerPipeline draftNotes on prop update and uses accessible group/label semantics', () => {
    const first = makeResponse().items[0];
    const { rerender } = renderWithProviders(
      <TrackerPipeline items={[first]} conflictHackathonIds={new Set()} />
    );

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    const filterGroup = screen.getByRole('group', { name: /filter by participation stage/i });
    expect(filterGroup).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /all \(1\)/i })).toHaveAttribute('aria-pressed', 'true');

    const notesInput = screen.getByLabelText('Personal notes') as HTMLTextAreaElement;
    expect(notesInput.value).toBe('Check prize tracks');
    fireEvent.change(notesInput, { target: { value: 'Unsaved local draft' } });
    expect(notesInput.value).toBe('Unsaved local draft');
    expect(screen.getByRole('button', { name: /save notes/i })).toBeInTheDocument();

    // Simulate external refetch / rollback updating item.notes
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <TrackerPipeline
            items={[{ ...first, notes: 'Server authoritative note' }]}
            conflictHackathonIds={new Set()}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect((screen.getByLabelText('Personal notes') as HTMLTextAreaElement).value).toBe(
      'Server authoritative note'
    );
    expect(screen.queryByRole('button', { name: /save notes/i })).not.toBeInTheDocument();
  });
});
