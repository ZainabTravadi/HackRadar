import type { Hackathon as DbHackathon } from '../db/schema';

const PLATFORM_LABELS: Record<DbHackathon['source'], string> = {
  devpost: 'Devpost', mlh: 'MLH', devfolio: 'Devfolio', unstop: 'Unstop', dorahacks: 'DoraHacks',
  taikai: 'TAIKAI', hackerearth: 'HackerEarth', hack2skill: 'Hack2Skill', reskilll: 'Reskilll',
  lablab: 'lablab.ai', ethglobal: 'ETHGlobal', angelhack: 'AngelHack', hackclub: 'Hack Club',
  university: 'University', eventbrite: 'Eventbrite', luma: 'Luma', meetup: 'Meetup',
  github: 'GitHub Events', reddit: 'Reddit', discord: 'Discord', telegram: 'Telegram',
  linkedin: 'LinkedIn', twitter: 'X', facebook: 'Facebook', google: 'Google Events', manual: 'Manual',
};

const PLATFORM_LOOKUP = new Map<string, DbHackathon['source']>(
  (Object.entries(PLATFORM_LABELS) as Array<[DbHackathon['source'], string]>).flatMap(
    ([source, label]) => [
      [source.toLowerCase(), source],
      [label.toLowerCase(), source],
    ],
  ),
);

export function resolvePlatformSource(platform: string): DbHackathon['source'] | null {
  const normalized = platform.trim().toLowerCase();
  if (!normalized) return null;
  return PLATFORM_LOOKUP.get(normalized) ?? null;
}

export function toPlatformLabel(source: DbHackathon['source']): string {
  return PLATFORM_LABELS[source] ?? source;
}
