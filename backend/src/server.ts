import 'dotenv/config';

import { handleHealthRoute } from './api/healthRoutes';
import { handleCrawlerRoute } from './api/crawlerRoutes';
import { handleHackathonRoute } from './api/hackathonRoutes';
import { handleInitiativeConclusionRoute } from './api/initiativeConclusionRoutes';
import { handleInitiativeApplicationRoute } from './api/handleInitiativeApplicationRoute';
import { handleFellowshipRoute } from './api/handleFellowshipRoute';
import { handleInternalCrawlerRoute } from './api/handleInternalCrawlerRoute';
import { handleTeamRoute } from './api/teamRoutes';
import { handleLearningRoute } from './api/learningRoutes';
import { handleAnalyticsRoute } from './api/analyticsRoutes';
import { handleAuditorRoute } from './api/auditorRoutes';
import { handleRiskAnalyzerRoute } from './api/riskAnalyzerRoutes';
import { handleHistoricalRoute } from './api/historicalRoutes';
import { handleTrackerRoute } from './api/trackerRoutes';
import { handlePolicyMonitorRoute } from './api/policyMonitorRoutes';
import { handleFeasibilityRoute } from './api/feasibilityRoutes';
import { handleWorkloadRoute } from './api/workloadRoutes';
import { handleTrustRoute } from './api/trustRoutes';
import { handleBudgetRoute } from './api/budgetRoutes';
import { handleMentorRoute } from './api/mentorRoutes';

import { createServer, type ServerResponse, type IncomingMessage } from 'node:http';
import { URL } from 'node:url';
import { timingSafeEqual } from 'node:crypto';

import { consumePublicRateLimit, getClientIp, getRateLimitWindowSeconds } from './middleware/publicRateLimit';
import { isMaintainerBearer } from './utils/maintainerAuth';
import { logPrivacySafeFailure } from './utils/safeLog';
import { handleNotificationRoute } from './notificationRoutes';

const PORT = Number(process.env.PORT || 3001);
const HOST = '0.0.0.0';
const FRONTEND_URL = process.env.FRONTEND_URL?.trim().replace(/\/$/, '');
const FRONTEND_ORIGINS = new Set([
  FRONTEND_URL,
  ...(process.env.FRONTEND_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim().replace(/\/$/, '')),
].filter((value): value is string => Boolean(value)));
const INTERNAL_SECRET = process.env.HACKRADAR_INTERNAL_SECRET || process.env.INTERNAL_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-secret-change-in-production');
const MAINTAINER_SECRET = process.env.HACKRADAR_MAINTAINER_SECRET || '';

function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || /^https?:\/\/\[::1\](?::\d+)?$/.test(origin);
}

function isAllowedOrigin(origin: string): boolean {
  if (!origin) {
    return false;
  }

  if (FRONTEND_ORIGINS.has(origin)) {
    return true;
  }

  return isLocalOrigin(origin);
}

function getCorsHeaders(origin?: string | null) {
  const allowedOrigin = origin && isAllowedOrigin(origin) ? origin : null;

  return {
    ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...getCorsHeaders(origin),
  });
  if (statusCode === 204) {
    res.end();
    return;
  }

  res.end(JSON.stringify(body));
}

function parseBody(req: IncomingMessage, maxBytes = 32 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = '';
    let bytesRead = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      bytesRead += Buffer.byteLength(chunk);
      if (bytesRead > maxBytes) {
        tooLarge = true;
        reject(new Error('Request body too large'));
        return;
      }

      body += chunk;
    });

    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

async function getProductionScheduler() {
  const { productionScheduler } = await import('./crawler/core/productionScheduler');
  return productionScheduler;
}
function checkInternalAuth(req: IncomingMessage): boolean {
  if (!INTERNAL_SECRET) {
    return false;
  }

  const auth = req.headers.authorization;
  if (!auth) return false;

  const supplied = Buffer.from(auth);
  const expected = Buffer.from(`Bearer ${INTERNAL_SECRET}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function checkMaintainerAuth(req: IncomingMessage): boolean {
  return isMaintainerBearer(req.headers.authorization, MAINTAINER_SECRET, INTERNAL_SECRET);
}

export const server = createServer((req, res) => {
  void handleRequest(req, res).catch((error: unknown) => {
    logPrivacySafeFailure('request_handler_failed');
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }

    sendJson(res, 503, { error: 'Service temporarily unavailable.' }, req.headers.origin);
  });
});

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

  if (req.method === 'OPTIONS') {
    if (origin && !isAllowedOrigin(origin)) {
      sendJson(res, 403, { error: 'Origin not allowed' }, origin);
      return;
    }

    sendJson(res, 204, {}, origin);
    return;
  }

  if (await handleInternalCrawlerRoute(req, res, url, origin, sendJson, checkInternalAuth)) return;

  if (await handleInitiativeConclusionRoute(req, res, url, origin, sendJson, checkMaintainerAuth)) return;

  if (await handleHealthRoute(req, res, url, origin, sendJson)) return;

  if (await handleCrawlerRoute(req, res, url, origin, sendJson, checkInternalAuth)) return;

  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/crawler/')) {
    const rateLimit = await consumePublicRateLimit(getClientIp(req));
    const headers = {
      'RateLimit-Limit': String(rateLimit.limit),
      'RateLimit-Remaining': String(rateLimit.remaining),
      'RateLimit-Reset': String(rateLimit.resetAt),
      'RateLimit-Policy': `${rateLimit.limit};w=${Math.ceil(getRateLimitWindowSeconds())}`,
      ...(rateLimit.limited ? { 'Retry-After': String(rateLimit.retryAfterSeconds) } : {}),
    };
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    if (rateLimit.limited) {
      sendJson(res, 429, { error: 'Too many requests. Please retry after the rate limit window resets.' }, origin);
      return;
    }
  }

  if (await handleNotificationRoute(req, res, url, origin && isAllowedOrigin(origin) ? origin : undefined)) return;

  if (await handleTeamRoute(req, res, url, origin, sendJson, parseBody)) return;

  if (await handleLearningRoute(req, res, url, origin, sendJson, parseBody)) return;

  if (await handleAnalyticsRoute(req, res, url, origin, sendJson)) return;

  if (await handleAuditorRoute(req, res, url, origin, sendJson, parseBody)) return;

  if (await handleRiskAnalyzerRoute(req, res, url, origin, sendJson, parseBody)) return;

  if (await handleHistoricalRoute(req, res, url, origin, sendJson, checkInternalAuth, parseBody)) return;
  if (await handleTrackerRoute(req, res, url, origin, sendJson, parseBody)) return;
  if (await handlePolicyMonitorRoute(req, res, url, origin, sendJson, parseBody)) return;
  if (await handleFeasibilityRoute(req, res, url, origin, sendJson, parseBody)) return;
  if (await handleWorkloadRoute(req, res, url, origin, sendJson, parseBody)) return;
  if (await handleTrustRoute(req, res, url, origin, sendJson, parseBody)) return;
  if (await handleBudgetRoute(req, res, url, origin, sendJson, parseBody)) return;
  if (await handleMentorRoute(req, res, url, origin, sendJson, parseBody)) return;

  // Allow POST for the initiative application endpoint; otherwise only GET is permitted
  if (
    req.method !== 'GET' &&
    !(url.pathname === '/api/initiative/applications' && req.method === 'POST') &&
    !(url.pathname === '/internal/initiatives/community-contributors/conclude' && req.method === 'POST') &&
    !(url.pathname === '/internal/fellowship/contributions' && req.method === 'POST')
  ) {
    sendJson(res, 405, { error: 'Method not allowed' }, origin);
    return;
  }

  if (await handleFellowshipRoute(req, res, url, origin, sendJson, checkInternalAuth, parseBody)) return;

  if (await handleHackathonRoute(req, res, url, origin, sendJson)) return;

  if (await handleInitiativeApplicationRoute(req, res, url, origin, sendJson, parseBody)) return;

  sendJson(res, 404, { error: 'Not found' }, origin);
}

server.listen(PORT, HOST, () => {
  console.info(`HackRadar API listening on http://${HOST}:${PORT}`);
  console.info(`Internal endpoints available at /internal/* (requires HACKRADAR_INTERNAL_SECRET)`);
  console.info(`Crawler operational endpoints: /crawler/status, /crawler/history, /crawler/metrics, /crawler/queue, /crawler/cache (requires HACKRADAR_INTERNAL_SECRET)`);
  console.info(`Health endpoints: /health, /health/ready`);
});

let localSchedulerInterval: NodeJS.Timeout | null = null;
if (process.env.LOCAL_SCHEDULER === 'true' && process.env.NODE_ENV !== 'production') {
  const intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS) || 300000;
  console.info(`[Local Scheduler] Starting with interval ${intervalMs}ms`);
  localSchedulerInterval = setInterval(async () => {
    try {
      const productionScheduler = await getProductionScheduler();
      await productionScheduler.runFullCycle();
    } catch (e) {
      console.error('[Local Scheduler] Error:', e);
    }
  }, intervalMs);
}

process.on('SIGTERM', () => {
  console.info('SIGTERM received, shutting down...');
  if (localSchedulerInterval) clearInterval(localSchedulerInterval);
  // The active crawl releases its own lease. Otherwise the lease expires.
  server.close(() => process.exit(0));
});
