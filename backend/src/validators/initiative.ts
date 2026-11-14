import { sql } from 'drizzle-orm';

export type RawApplication = Record<string, any>;

export type CleanApplication = {
  email: string;
  githubUsername?: string | null;
  interests: string[];
  contributionAreas: string[];
  experienceLevel?: string | null;
  availability?: string | null;
  contributionTypes: string[];
  motivation?: string | null;
};

const allowedAreas = ['engineering','frontend','backend','crawler','data','design','documentation','testing','accessibility','community','outreach','translation','partnerships','other'];
const allowedExperience = ['Beginner','Intermediate','Advanced','Professional','beginner','intermediate','advanced','professional',''];
const allowedAvailability = ['1-3 hours/week','3-5 hours/week','5-10 hours/week','10+ hours/week','Flexible / varies',''];

export function validateApplicationPayload(body: RawApplication): CleanApplication {
  if (!body || typeof body !== 'object') throw new Error('Invalid payload');
  if ('status' in body) throw new Error('Client may not set status');
  if (body.privacyAcknowledged !== true) throw new Error('Privacy notice acknowledgement is required');

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Valid email is required');

  const githubUsername = body.githubUsername ? String(body.githubUsername).trim() : null;
  if (githubUsername && githubUsername.length > 39) throw new Error('GitHub username too long');

  const interests = Array.isArray(body.interests) ? body.interests.map(String).slice(0, 20) : [];

  const contributionAreas = Array.isArray(body.contributionAreas) ? body.contributionAreas.map(String) : [];
  if (contributionAreas.length === 0) throw new Error('At least one contribution area is required');
  if (contributionAreas.length > 10) throw new Error('Too many contribution areas');
  for (const a of contributionAreas) if (!allowedAreas.includes(a)) throw new Error('Invalid contribution area');

  const experienceLevel = body.experienceLevel ? String(body.experienceLevel) : null;
  if (experienceLevel && !allowedExperience.includes(experienceLevel)) throw new Error('Invalid experience level');

  const availability = body.availability ? String(body.availability) : null;
  if (availability && !allowedAvailability.includes(availability)) throw new Error('Invalid availability');

  const contributionTypes = Array.isArray(body.contributionTypes) ? body.contributionTypes.map(String).slice(0, 20) : [];

  const motivation = body.motivation ? String(body.motivation).trim() : null;
  if (motivation && motivation.length > 2000) throw new Error('Motivation too long');

  return {
    email,
    githubUsername,
    interests,
    contributionAreas,
    experienceLevel,
    availability,
    contributionTypes,
    motivation,
  };
}
