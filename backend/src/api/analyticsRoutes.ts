import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser, isTeamAuthConfigured } from '../teams/auth';
import { getPersonalAnalytics } from '../analytics/service';
import type { AnalyticsPeriod } from '../analytics/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;

const VALID_PERIODS: AnalyticsPeriod[] = ['monthly', 'yearly', 'all'];

export async function handleAnalyticsRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson
): Promise<boolean> {
  if (url.pathname !== '/api/analytics/personal' || req.method !== 'GET') {
    return false;
  }

  if (!isTeamAuthConfigured()) {
    sendJson(res, 503, { success: false, error: 'Team authentication is unavailable.' }, origin);
    return true;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { success: false, error: 'Authentication required.' }, origin);
    return true;
  }

  const periodRaw = url.searchParams.get('period') ?? 'all';
  if (!VALID_PERIODS.includes(periodRaw as AnalyticsPeriod)) {
    sendJson(res, 400, { success: false, error: 'Invalid period. Use monthly, yearly, or all.' }, origin);
    return true;
  }

  const yearRaw = url.searchParams.get('year');
  let year: number | undefined;
  if (yearRaw !== null && yearRaw !== '') {
    const parsedYear = Number(yearRaw);
    if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      sendJson(res, 400, { success: false, error: 'Invalid year parameter.' }, origin);
      return true;
    }
    year = parsedYear;
  }

  const monthRaw = url.searchParams.get('month');
  let month: number | undefined;
  if (monthRaw !== null && monthRaw !== '') {
    const parsedMonth = Number(monthRaw);
    if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
      sendJson(res, 400, { success: false, error: 'Invalid month parameter. Must be 1-12.' }, origin);
      return true;
    }
    month = parsedMonth;
  }

  const data = await getPersonalAnalytics(auth.userId, {
    period: periodRaw as AnalyticsPeriod,
    year,
    month,
  });

  sendJson(res, 200, { success: true, data }, origin);
  return true;
}
