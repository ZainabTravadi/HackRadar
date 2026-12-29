import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { estimateParticipationBudget } from '../budget/engine';
import type { EventFormat, ExpenseCategory, ExpenseLineItem } from '../budget/types';
import { sanitizeString } from '../teams/validation';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

const VALID_FORMATS: EventFormat[] = ['online', 'in_person', 'hybrid'];
const VALID_CATEGORIES: ExpenseCategory[] = [
  'registration',
  'transportation',
  'accommodation',
  'food',
  'internet',
  'hardware',
  'cloud',
  'software_api',
  'other',
];

export async function handleBudgetRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  if (url.pathname !== '/api/budget/estimate' || req.method !== 'POST') {
    return false;
  }

  try {
    const body = (await parseBody(req, 32 * 1024)) as Record<string, unknown>;
    const eventTitle = sanitizeString(body.eventTitle, 150) ?? 'Hackathon Event';
    const format: EventFormat = VALID_FORMATS.includes(body.format as EventFormat)
      ? (body.format as EventFormat)
      : 'online';
    const currency = (sanitizeString(body.currency, 6) ?? 'USD').toUpperCase();
    const maxBudget = Math.max(0, Number(body.maxBudget ?? 0) || 0);

    const rawExpenses = Array.isArray(body.expenses) ? body.expenses : [];
    const expenses: ExpenseLineItem[] = rawExpenses
      .slice(0, 40)
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .map((e) => {
        const category: ExpenseCategory = VALID_CATEGORIES.includes(e.category as ExpenseCategory)
          ? (e.category as ExpenseCategory)
          : 'other';
        const isUnknown = e.amount === null || e.amount === undefined || e.amount === '' || e.status === 'unknown';
        const amount = isUnknown ? null : Math.max(0, Number(e.amount) || 0);
        return {
          category,
          amount,
          currency,
          mandatory: e.mandatory !== false,
          status: isUnknown ? 'unknown' : (e.status === 'verified' ? 'verified' : 'estimated'),
          notes: sanitizeString(e.notes, 200),
        };
      });

    const report = estimateParticipationBudget({
      eventTitle,
      format,
      currency,
      maxBudget,
      expenses,
      mealsProvided: body.mealsProvided === true,
      accommodationProvided: body.accommodationProvided === true,
      travelCovered: body.travelCovered === true,
    });

    sendJson(res, 200, { report }, origin);
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
  }

  return true;
}
