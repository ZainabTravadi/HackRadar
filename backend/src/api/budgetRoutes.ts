import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { budgetExpenses, budgetPlans } from '../db/schema';
import { getAuthUser } from '../teams/auth';
import { sanitizeString } from '../teams/validation';
import { compareBudgetReports, estimateParticipationBudget } from '../budget/engine';
import type { BudgetEstimateInput, EventFormat, ExpenseCategory, ExpenseLineItem } from '../budget/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;
const VALID_FORMATS: EventFormat[] = ['online', 'in_person', 'hybrid'];
const VALID_CATEGORIES: ExpenseCategory[] = ['registration', 'transportation', 'accommodation', 'food', 'internet', 'hardware', 'cloud', 'software_api', 'other'];

function parseInput(body: Record<string, unknown>): BudgetEstimateInput {
  const format = VALID_FORMATS.includes(body.format as EventFormat) ? body.format as EventFormat : 'online';
  const currency = (sanitizeString(body.currency, 6) ?? 'USD').toUpperCase();
  const raw = Array.isArray(body.expenses) ? body.expenses : [];
  const expenses: ExpenseLineItem[] = raw.slice(0, 40).filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object')).map((e) => {
    const category = VALID_CATEGORIES.includes(e.category as ExpenseCategory) ? e.category as ExpenseCategory : 'other';
    const unknown = e.amount === null || e.amount === undefined || e.amount === '' || e.status === 'unknown';
    return { category, amount: unknown ? null : Math.max(0, Number(e.amount) || 0), currency, mandatory: e.mandatory !== false, status: unknown ? 'unknown' : e.status === 'verified' ? 'verified' : 'estimated', notes: sanitizeString(e.notes, 200) };
  });
  return { eventTitle: sanitizeString(body.eventTitle, 150) ?? 'Hackathon Event', format, currency, maxBudget: Math.max(0, Number(body.maxBudget ?? 0) || 0), expenses, mealsProvided: body.mealsProvided === true, accommodationProvided: body.accommodationProvided === true, travelCovered: body.travelCovered === true, eventDurationDays: Math.max(1, Math.min(30, Number(body.eventDurationDays ?? 1) || 1)), location: sanitizeString(body.location, 160), pricingSource: sanitizeString(body.pricingSource, 300), pricingUpdatedAt: sanitizeString(body.pricingUpdatedAt, 40) };
}

async function ownedPlan(planId: string, userId: string) { const [plan] = await db.select().from(budgetPlans).where(and(eq(budgetPlans.id, planId), eq(budgetPlans.userId, userId))).limit(1); return plan ?? null; }

export async function handleBudgetRoute(req: IncomingMessage, res: ServerResponse, url: URL, origin: string | undefined, sendJson: SendJson, parseBody: ParseBody): Promise<boolean> {
  const planMatch = url.pathname.match(/^\/api\/budget\/plans\/([0-9a-f-]{36})(?:\/expenses)?$/i);
  const isPlans = url.pathname === '/api/budget/plans' || Boolean(planMatch);
  const isCompare = url.pathname === '/api/budget/compare' && req.method === 'POST';
  if (url.pathname !== '/api/budget/estimate' && !isPlans && !isCompare) return false;
  try {
    const body = (await parseBody(req, 32 * 1024)) as Record<string, unknown>;
    if (url.pathname === '/api/budget/estimate' && req.method === 'POST') { sendJson(res, 200, { report: estimateParticipationBudget(parseInput(body)) }, origin); return true; }
    const auth = getAuthUser(req);
    if (!auth) { sendJson(res, 401, { error: 'Authentication required for saved budgets.' }, origin); return true; }
    if (isCompare) {
      const reports = (Array.isArray(body.events) ? body.events : []).slice(0, 10).filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object')).map((e) => estimateParticipationBudget(parseInput(e)));
      sendJson(res, 200, { comparisons: compareBudgetReports(reports) }, origin); return true;
    }
    if (url.pathname === '/api/budget/plans' && req.method === 'GET') { sendJson(res, 200, { plans: await db.select().from(budgetPlans).where(eq(budgetPlans.userId, auth.userId)) }, origin); return true; }
    if (url.pathname === '/api/budget/plans' && req.method === 'POST') {
      const input = parseInput(body); const [plan] = await db.insert(budgetPlans).values({ userId: auth.userId, eventTitle: input.eventTitle, format: input.format, currency: input.currency, maxBudget: input.maxBudget, eventDurationDays: input.eventDurationDays ?? 1, location: input.location, pricingSource: input.pricingSource, pricingUpdatedAt: input.pricingUpdatedAt ? new Date(input.pricingUpdatedAt) : null }).returning();
      if (input.expenses.length) await db.insert(budgetExpenses).values(input.expenses.map((expense) => ({ planId: plan.id, userId: auth.userId, category: expense.category, plannedAmount: expense.amount, mandatory: expense.mandatory, status: expense.status, notes: expense.notes ?? null })));
      sendJson(res, 201, { plan }, origin); return true;
    }
    if (planMatch && req.method === 'GET') { const plan = await ownedPlan(planMatch[1], auth.userId); if (!plan) { sendJson(res, 404, { error: 'Budget plan not found.' }, origin); return true; } sendJson(res, 200, { plan, expenses: await db.select().from(budgetExpenses).where(eq(budgetExpenses.planId, plan.id)) }, origin); return true; }
    if (planMatch && url.pathname.endsWith('/expenses') && req.method === 'POST') { const plan = await ownedPlan(planMatch[1], auth.userId); if (!plan) { sendJson(res, 404, { error: 'Budget plan not found.' }, origin); return true; } const category = VALID_CATEGORIES.includes(body.category as ExpenseCategory) ? body.category as ExpenseCategory : 'other'; const [expense] = await db.insert(budgetExpenses).values({ planId: plan.id, userId: auth.userId, category, plannedAmount: body.plannedAmount == null ? null : Math.max(0, Number(body.plannedAmount) || 0), actualAmount: body.actualAmount == null ? null : Math.max(0, Number(body.actualAmount) || 0), mandatory: body.mandatory !== false, status: body.status === 'verified' ? 'verified' : 'estimated', notes: sanitizeString(body.notes, 500) }).returning(); sendJson(res, 201, { expense }, origin); return true; }
    sendJson(res, 405, { error: 'Method not allowed.' }, origin); return true;
  } catch (error) { sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid budget request.' }, origin); return true; }
}
