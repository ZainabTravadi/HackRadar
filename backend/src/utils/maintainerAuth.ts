import { timingSafeEqual } from 'node:crypto';

export function isMaintainerBearer(authorization: string | undefined, secret: string, internalSecret = ''): boolean {
  if (!authorization || !secret || secret === internalSecret) return false;
  const supplied = Buffer.from(authorization);
  const expected = Buffer.from(`Bearer ${secret}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
