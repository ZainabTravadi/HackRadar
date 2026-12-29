import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { generateRiskReport } from '../riskAnalyzer/engine';
import { SUPPORTED_LICENSES } from '../riskAnalyzer/licenseCatalog';
import { sanitizeString, sanitizeUrl } from '../teams/validation';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

export async function handleRiskAnalyzerRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (path === '/api/risk-analyzer/licenses' && method === 'GET') {
    sendJson(res, 200, { licenses: Object.values(SUPPORTED_LICENSES) }, origin);
    return true;
  }

  if (path === '/api/risk-analyzer/analyze' && method === 'POST') {
    try {
      // Allow up to 64 KB for terms text & dependency declarations
      const body = (await parseBody(req, 64 * 1024)) as Record<string, unknown>;
      const termsText = typeof body.termsText === 'string' ? body.termsText.replace(/\0/g, '').slice(0, 50_000) : null;
      const sourceUrl = body.sourceUrl ? sanitizeUrl(body.sourceUrl) : null;
      const projectLicense = sanitizeString(body.projectLicense, 40);

      const rawDeps = Array.isArray(body.dependencies) ? body.dependencies : [];
      const dependencies = rawDeps
        .slice(0, 100)
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map((d) => ({
          name: sanitizeString(d.name, 100) ?? '',
          license: sanitizeString(d.license, 40),
        }))
        .filter((d) => d.name.length > 0);

      const report = generateRiskReport({
        termsText,
        sourceUrl,
        projectLicense,
        dependencies,
      });

      sendJson(res, 200, { report }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid request payload.' }, origin);
    }
    return true;
  }

  return false;
}
