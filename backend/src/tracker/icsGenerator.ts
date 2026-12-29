import { parseStrictUtcDate } from './conflicts';
import type { IcsHackathonInput } from './types';

const CRLF = '\r\n';
const MAX_LINE_OCTETS = 75;
const ONE_HOUR_MS = 60 * 60 * 1000;

/** Escapes text values according to RFC 5545 Section 3.3.11. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Formats an RFC 5545 Section 3.2 property parameter value (e.g., CN=...).
 * Strips control characters (including CR/LF) and double quotes (QSAFE-CHAR rules),
 * and wraps the value in double quotes whenever it contains `;`, `:`, or `,`.
 * Does NOT apply text-value backslash escaping.
 */
export function formatIcsParamValue(value: string): string {
  const sanitized = value
    .replace(/"/g, ' ')
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 0x1f && code !== 0x7f;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sanitized) return '';
  if (/[,;:]/.test(sanitized)) {
    return `"${sanitized}"`;
  }
  return sanitized;
}

/** Strips unsafe control characters for URI properties. */
function sanitizeIcsUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().replace(/[\r\n\0]/g, '');
  } catch {
    return null;
  }
}

/** Formats a Date as an RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ. */
export function formatIcsUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Folds a single content line to at most 75 UTF-8 octets per RFC 5545 Section 3.1,
 * never splitting a multi-byte UTF-8 character across folded segments.
 */
export function foldIcsLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= MAX_LINE_OCTETS) {
    return line;
  }

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const char of line) {
    const charBytes = Buffer.byteLength(char, 'utf8');
    // Continuation lines start with a single space (1 octet), so they hold at most 74 content octets.
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (currentBytes + charBytes > limit && current.length > 0) {
      parts.push(current);
      current = char;
      currentBytes = charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0) {
    parts.push(current);
  }

  return parts.join(`${CRLF} `);
}

/** Produces a safe ASCII attachment filename ending in `.ics` (prevents header injection). */
export function buildSafeIcsFilename(slugOrTitle: string): string {
  const cleaned = slugOrTitle
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return `${cleaned || 'hackathon'}-schedule.ics`;
}

function sanitizeUidSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 120) || 'event';
}

function pushAlarm(lines: string[], trigger: string, description: string): void {
  lines.push('BEGIN:VALARM');
  lines.push('ACTION:DISPLAY');
  lines.push(`TRIGGER:${trigger}`);
  lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  lines.push('END:VALARM');
}

function pushMilestoneEvent(
  lines: string[],
  params: {
    uid: string;
    dtStamp: string;
    start: Date;
    end: Date;
    summary: string;
    description: string;
    url: string | null;
    location: string | null;
    organizer: string | null;
    alarms: Array<{ trigger: string; description: string }>;
  }
): void {
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${params.uid}`);
  lines.push(`DTSTAMP:${params.dtStamp}`);
  lines.push(`DTSTART:${formatIcsUtcTimestamp(params.start)}`);
  lines.push(`DTEND:${formatIcsUtcTimestamp(params.end)}`);
  lines.push(`SUMMARY:${escapeIcsText(params.summary)}`);
  lines.push(`DESCRIPTION:${escapeIcsText(params.description)}`);
  if (params.location) {
    lines.push(`LOCATION:${escapeIcsText(params.location)}`);
  }
  if (params.url) {
    lines.push(`URL:${params.url}`);
  }
  if (params.organizer) {
    const formattedCn = formatIcsParamValue(params.organizer);
    if (formattedCn) {
      lines.push(`ORGANIZER;CN=${formattedCn}:mailto:noreply@hackradar.local`);
    } else {
      lines.push('ORGANIZER:mailto:noreply@hackradar.local');
    }
  }
  for (const alarm of params.alarms) {
    pushAlarm(lines, alarm.trigger, alarm.description);
  }
  lines.push('STATUS:CONFIRMED');
  lines.push('END:VEVENT');
}

/**
 * Generates an RFC 5545-compliant `.ics` calendar string for a single hackathon.
 * Emits separate VEVENTs for valid registration deadline, submission deadline,
 * and event window. Missing or invalid dates are skipped gracefully without
 * fabricating timestamps.
 */
export function generateHackathonIcs(
  hackathon: IcsHackathonInput,
  options: { now?: Date } = {}
): string {
  const now = options.now && Number.isFinite(options.now.getTime()) ? options.now : new Date();
  const dtStamp = formatIcsUtcTimestamp(now);
  const uidBase = sanitizeUidSegment(hackathon.id || hackathon.slug);
  const title = hackathon.title.trim() || 'Hackathon';
  const safeUrl = sanitizeIcsUrl(hackathon.sourceUrl);
  const location = hackathon.location?.trim() || (hackathon.mode === 'online' ? 'Online' : null);
  const organizer = hackathon.organizerName?.trim() || null;

  const baseDescParts: string[] = [];
  if (hackathon.description?.trim()) {
    baseDescParts.push(hackathon.description.trim().slice(0, 500));
  }
  if (safeUrl) {
    baseDescParts.push(`Official event page: ${safeUrl}`);
  }
  const baseDesc = baseDescParts.join('\n\n') || `Hackathon tracked with HackRadar: ${title}`;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HackRadar//My Radar Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${title} - HackRadar`)}`,
  ];

  const regDate = parseStrictUtcDate(hackathon.registrationDeadline);
  if (regDate) {
    pushMilestoneEvent(lines, {
      uid: `${uidBase}-registration@hackradar`,
      dtStamp,
      start: regDate,
      end: new Date(regDate.getTime() + ONE_HOUR_MS),
      summary: `[Registration Deadline] ${title}`,
      description: `Registration deadline for ${title}.\n\n${baseDesc}`,
      url: safeUrl,
      location,
      organizer,
      alarms: [
        { trigger: '-P1D', description: `Registration closes in 1 day: ${title}` },
        { trigger: '-PT3H', description: `Registration closes in 3 hours: ${title}` },
      ],
    });
  }

  const subDate = parseStrictUtcDate(hackathon.submissionDeadline);
  if (subDate) {
    pushMilestoneEvent(lines, {
      uid: `${uidBase}-submission@hackradar`,
      dtStamp,
      start: subDate,
      end: new Date(subDate.getTime() + ONE_HOUR_MS),
      summary: `[Submission Deadline] ${title}`,
      description: `Project submission deadline for ${title}.\n\n${baseDesc}`,
      url: safeUrl,
      location,
      organizer,
      alarms: [
        { trigger: '-P1D', description: `Submission due in 1 day: ${title}` },
        { trigger: '-PT3H', description: `Submission due in 3 hours: ${title}` },
      ],
    });
  }

  const startDate = parseStrictUtcDate(hackathon.startDate);
  const endDate = parseStrictUtcDate(hackathon.endDate);
  if (startDate && endDate && endDate.getTime() > startDate.getTime()) {
    pushMilestoneEvent(lines, {
      uid: `${uidBase}-event@hackradar`,
      dtStamp,
      start: startDate,
      end: endDate,
      summary: title,
      description: `Hackathon event window for ${title}.\n\n${baseDesc}`,
      url: safeUrl,
      location,
      organizer,
      alarms: [{ trigger: '-P1D', description: `Event starts in 1 day: ${title}` }],
    });
  } else if (startDate) {
    pushMilestoneEvent(lines, {
      uid: `${uidBase}-event-start@hackradar`,
      dtStamp,
      start: startDate,
      end: new Date(startDate.getTime() + ONE_HOUR_MS),
      summary: `[Event Start] ${title}`,
      description: `Event start for ${title} (end date not specified by organizer).\n\n${baseDesc}`,
      url: safeUrl,
      location,
      organizer,
      alarms: [{ trigger: '-P1D', description: `Event starts in 1 day: ${title}` }],
    });
  } else if (endDate) {
    pushMilestoneEvent(lines, {
      uid: `${uidBase}-event-end@hackradar`,
      dtStamp,
      start: endDate,
      end: new Date(endDate.getTime() + ONE_HOUR_MS),
      summary: `[Event End] ${title}`,
      description: `Event end for ${title} (start date not specified by organizer).\n\n${baseDesc}`,
      url: safeUrl,
      location,
      organizer,
      alarms: [{ trigger: '-P1D', description: `Event ends in 1 day: ${title}` }],
    });
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}
