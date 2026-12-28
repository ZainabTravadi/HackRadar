import type { IncomingMessage, ServerResponse } from 'node:http';
import type { URL } from 'node:url';
import { getAuthUser } from '../teams/auth';
import { getHackathonAuditSource, getHackathonByIdOrSlug } from '../teams/service';
import { sanitizeString, sanitizeUrl } from '../teams/validation';
import { auditGitHubRepository } from '../auditor/githubAuditor';
import {
  addEvidenceRecord,
  applyGitHubChecksToChecklist,
  checklistItemBelongsToAudit,
  addRequirementWithChecklistItem,
  createSubmissionAudit,
  deleteOwnedAudit,
  getAuditChecklist,
  getOwnedAudit,
  listUserAudits,
  recalculateAndPersistAuditScore,
  updateRequirementForAudit,
  updateChecklistItemStatus,
} from '../auditor/service';
import type { ChecklistStatus, RequirementCategory } from '../auditor/types';

type SendJson = (res: ServerResponse, statusCode: number, body: unknown, origin?: string | null) => void;
type ParseBody = (req: IncomingMessage, maxBytes?: number) => Promise<unknown>;

const VALID_CATEGORIES: RequirementCategory[] = [
  'documentation',
  'repository',
  'demo_video',
  'pitch_deck',
  'deployment',
  'technical',
  'team',
  'additional',
];

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function handleAuditorRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
  parseBody: ParseBody
): Promise<boolean> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (!path.startsWith('/api/submission-audits')) {
    return false;
  }

  const auth = getAuthUser(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Authentication required.' }, origin);
    return true;
  }

  // POST /api/submission-audits
  if (path === '/api/submission-audits' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const hackathonRef = sanitizeString(body.hackathonId ?? body.hackathonSlug, 200);
      const projectName = sanitizeString(body.projectName, 120);
      if (!hackathonRef || !projectName) {
        sendJson(res, 400, { error: 'Hackathon and project name are required.' }, origin);
        return true;
      }
      const hackathon = await getHackathonByIdOrSlug(hackathonRef);
      if (!hackathon) {
        sendJson(res, 404, { error: 'Hackathon not found.' }, origin);
        return true;
      }
      const repositoryUrl = body.repositoryUrl ? sanitizeUrl(body.repositoryUrl) : null;
      const audit = await createSubmissionAudit({
        userId: auth.userId,
        hackathonId: hackathon.id,
        projectName,
        repositoryUrl,
      });
      sendJson(res, 201, { audit }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Could not create audit.' }, origin);
    }
    return true;
  }

  // GET /api/submission-audits
  if (path === '/api/submission-audits' && method === 'GET') {
    const audits = await listUserAudits(auth.userId);
    sendJson(res, 200, { audits }, origin);
    return true;
  }

  const subMatch = path.match(/^\/api\/submission-audits\/([^/]+)(?:\/(.*))?$/);
  if (!subMatch) return false;

  const auditId = subMatch[1];
  const rest = subMatch[2] ?? '';
  if (!isUuid(auditId)) {
    sendJson(res, 400, { error: 'Invalid audit ID.' }, origin);
    return true;
  }

  const audit = await getOwnedAudit(auth.userId, auditId);
  if (!audit) {
    sendJson(res, 404, { error: 'Audit not found.' }, origin);
    return true;
  }

  // GET /api/submission-audits/:id
  if (!rest && method === 'GET') {
    const hackathon = await getHackathonAuditSource(audit.hackathonId);
    const checklist = await getAuditChecklist(audit.id);
    sendJson(res, 200, { audit, hackathon, ...checklist }, origin);
    return true;
  }

  // DELETE /api/submission-audits/:id
  if (!rest && method === 'DELETE') {
    await deleteOwnedAudit(auth.userId, audit.id);
    sendJson(res, 200, { deletedId: audit.id }, origin);
    return true;
  }

  // POST /api/submission-audits/:id/analyze
  if (rest === 'analyze' && method === 'POST') {
    const existingChecklist = await getAuditChecklist(audit.id);
    if (existingChecklist.items.length > 0) {
      sendJson(res, 200, {
        extracted: [],
        note: 'Requirements already extracted for this audit. Review or edit the existing checklist instead of extracting duplicates.',
        readiness: existingChecklist.readiness,
      }, origin);
      return true;
    }
    const hackathon = await getHackathonAuditSource(audit.hackathonId);
    const sourceUrl = hackathon?.sourceUrl ?? null;
    if (!hackathon?.description?.trim()) {
      sendJson(res, 200, {
        extracted: [],
        note: 'No supported requirements were found in the stored hackathon description. Add the official requirements manually and include their source URLs.',
        ...(await recalculateAndPersistAuditScore(audit.id)),
      }, origin);
      return true;
    }
    const sentences = hackathon.description.split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter(Boolean);
    const candidates = [
      { pattern: /github|repository|repo/i, title: 'GitHub Repository', category: 'repository' as const },
      { pattern: /readme|documentation|setup instructions/i, title: 'README & Setup Documentation', category: 'documentation' as const },
      { pattern: /demo video|video demonstration/i, title: 'Demo Video', category: 'demo_video' as const },
      { pattern: /pitch deck|presentation|slides/i, title: 'Presentation / Pitch Deck', category: 'pitch_deck' as const },
      { pattern: /deploy|live link|hosted/i, title: 'Live Deployment', category: 'deployment' as const },
      { pattern: /technical description|implementation details|technologies/i, title: 'Technical Implementation Details', category: 'technical' as const },
      { pattern: /team members|team information/i, title: 'Team Information', category: 'team' as const },
    ];
    const baseline = candidates.flatMap((candidate) => {
      const excerpt = sentences.find((sentence) => candidate.pattern.test(sentence));
      if (!excerpt) return [];
      return [{
        title: candidate.title,
        description: excerpt,
        category: candidate.category,
        isMandatory: /required|must|mandatory|submit/i.test(excerpt),
        sourceUrl,
        sourceExcerpt: excerpt.slice(0, 400),
        extractionStatus: 'extracted' as const,
      }];
    });

    const created = [];
    for (const reqItem of baseline) {
      created.push(await addRequirementWithChecklistItem({ auditId: audit.id, ...reqItem }));
    }
    const summary = await recalculateAndPersistAuditScore(audit.id);
    sendJson(res, 200, {
      extracted: created,
      note: baseline.length > 0
        ? 'Requirements were extracted from the hackathon description and linked to its source URL. Review and edit them against the official rules.'
        : 'No supported requirements were found in the stored hackathon description. Add the official requirements manually and include their source URLs.',
      ...summary,
    }, origin);
    return true;
  }

  // GET /api/submission-audits/:id/checklist
  if (rest === 'checklist' && method === 'GET') {
    const checklist = await getAuditChecklist(audit.id);
    sendJson(res, 200, checklist, origin);
    return true;
  }

  // POST /api/submission-audits/:id/checklist (add custom requirement)
  if (rest === 'checklist' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const title = sanitizeString(body.title, 150);
      if (!title) {
        sendJson(res, 400, { error: 'Requirement title is required.' }, origin);
        return true;
      }
      const category = VALID_CATEGORIES.includes(body.category as RequirementCategory)
        ? (body.category as RequirementCategory)
        : 'additional';
      const created = await addRequirementWithChecklistItem({
        auditId: audit.id,
        title,
        description: sanitizeString(body.description, 500),
        category,
        isMandatory: typeof body.isMandatory === 'boolean' ? body.isMandatory : true,
        sourceUrl: body.sourceUrl ? sanitizeUrl(body.sourceUrl) : null,
        sourceExcerpt: sanitizeString(body.sourceExcerpt, 400),
        extractionStatus: 'manual',
      });
      const summary = await recalculateAndPersistAuditScore(audit.id);
      sendJson(res, 201, { ...created, ...summary }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
    }
    return true;
  }

  // PATCH /api/submission-audits/:id/checklist/:itemId
  const itemMatch = rest.match(/^checklist\/([^/]+)$/);
  if (itemMatch && method === 'PATCH') {
    const itemId = itemMatch[1];
    if (!isUuid(itemId)) {
      sendJson(res, 400, { error: 'Invalid checklist item ID.' }, origin);
      return true;
    }
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const status = body.status === 'completed' || body.status === 'pending'
        ? (body.status as ChecklistStatus)
        : undefined;
      const verificationStatus = body.verificationStatus === 'passed' || body.verificationStatus === 'failed' || body.verificationStatus === 'unverified'
        ? body.verificationStatus
        : undefined;
      const updatedRequirement = await updateRequirementForAudit(audit.id, itemId, {
        ...(typeof body.title === 'string' ? { title: sanitizeString(body.title, 150) ?? undefined } : {}),
        ...(typeof body.description === 'string' ? { description: sanitizeString(body.description, 500) } : {}),
        ...(typeof body.isMandatory === 'boolean' ? { isMandatory: body.isMandatory } : {}),
        ...(body.sourceUrl === null || typeof body.sourceUrl === 'string'
          ? { sourceUrl: body.sourceUrl ? sanitizeUrl(body.sourceUrl) : null }
          : {}),
      });
      const updated = await updateChecklistItemStatus(audit.id, itemId, { status, verificationStatus });
      if (!updated) {
        sendJson(res, 404, { error: 'Checklist item not found.' }, origin);
        return true;
      }
      sendJson(res, 200, { ...updated, requirement: updatedRequirement }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Invalid payload.' }, origin);
    }
    return true;
  }

  // POST /api/submission-audits/:id/evidence
  if (rest === 'evidence' && method === 'POST') {
    try {
      const body = (await parseBody(req)) as Record<string, unknown>;
      const checklistItemId = sanitizeString(body.checklistItemId, 64);
      const evidenceUrl = sanitizeUrl(body.evidenceUrl);
      const evidenceType = sanitizeString(body.evidenceType, 40) ?? 'link';
      if (!checklistItemId || !isUuid(checklistItemId) || !evidenceUrl) {
        sendJson(res, 400, { error: 'Valid checklistItemId and evidenceUrl (http/https) are required.' }, origin);
        return true;
      }
      if (!(await checklistItemBelongsToAudit(audit.id, checklistItemId))) {
        sendJson(res, 404, { error: 'Checklist item not found for this audit.' }, origin);
        return true;
      }
      const evidence = await addEvidenceRecord({
        auditId: audit.id,
        checklistItemId,
        evidenceType,
        evidenceUrl,
      });
      sendJson(res, 201, { evidence }, origin);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : 'Could not add evidence.' }, origin);
    }
    return true;
  }

  // POST /api/submission-audits/:id/verify
  if (rest === 'verify' && method === 'POST') {
    if (!audit.repositoryUrl) {
      sendJson(res, 400, { error: 'No GitHub repository URL configured for this audit.' }, origin);
      return true;
    }
    const repoAudit = await auditGitHubRepository(audit.repositoryUrl);
    await applyGitHubChecksToChecklist(audit.id, repoAudit.checks);
    const summary = await recalculateAndPersistAuditScore(audit.id);
    sendJson(res, 200, { githubAudit: repoAudit, ...summary }, origin);
    return true;
  }

  // GET /api/submission-audits/:id/report
  if (rest === 'report' && method === 'GET') {
    const hackathon = await getHackathonAuditSource(audit.hackathonId);
    const checklist = await getAuditChecklist(audit.id);
    const recommendations: string[] = [];
    if (checklist.readiness.failedCount > 0) {
      recommendations.push('Address failed verification checks before submitting.');
    }
    if (checklist.readiness.unverifiedCount > 0) {
      recommendations.push('Attach supporting evidence URLs for unverified requirements.');
    }
    if (checklist.readiness.pendingCount > 0) {
      recommendations.push(`Complete the remaining ${checklist.readiness.pendingCount} pending checklist item(s).`);
    }
    sendJson(res, 200, {
      audit,
      hackathon,
      readiness: checklist.readiness,
      checklist: checklist.items,
      recommendations,
      generatedAt: new Date().toISOString(),
    }, origin);
    return true;
  }

  return false;
}
