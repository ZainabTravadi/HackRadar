import { db } from '../../db';
import { distributedLock } from '../../db/schema';
import { eq, and, gt, lte, sql } from 'drizzle-orm';
import crypto from 'crypto';

export interface LockResult {
  acquired: boolean;
  lockId?: string;
  expiresAt?: Date;
  error?: string;
}

const databaseTime = sql<Date>`clock_timestamp()`;

function leaseExpiration(ttlMs: number) {
  return sql<Date>`${databaseTime} + ${ttlMs} * interval '1 millisecond'`;
}

export class DistributedLockService {
  private readonly ownerId: string;
  private readonly defaultTtlMs: number;

  constructor(ownerId?: string, defaultTtlMs = 300000) {
    this.ownerId = ownerId || `crawler-${process.env.HOSTNAME || 'local'}-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
    this.defaultTtlMs = defaultTtlMs;
  }

  async acquire(lockKey: string, lockType: 'scheduler' | 'crawl' = 'scheduler', ttlMs?: number): Promise<LockResult> {
    const duration = ttlMs ?? this.defaultTtlMs;
    if (!Number.isFinite(duration) || duration <= 0) {
      return { acquired: false, error: 'Invalid lock TTL' };
    }

    const lease = {
      id: crypto.randomUUID(),
      lockType,
      ownerId: this.ownerId,
      acquiredAt: databaseTime,
      expiresAt: leaseExpiration(duration),
      metadata: sql<string>`json_build_object('acquiredAt', ${databaseTime}, 'pid', ${process.pid}::integer)::text`,
    };

    try {
      // Use the database clock after waiting for the conflicting row.
      const [acquired] = await db.insert(distributedLock).values({ lockKey, ...lease }).onConflictDoUpdate({
        target: distributedLock.lockKey,
        set: lease,
        setWhere: and(eq(distributedLock.lockType, lockType), lte(distributedLock.expiresAt, databaseTime)),
      }).returning({ id: distributedLock.id, expiresAt: distributedLock.expiresAt });

      if (acquired) {
        return { acquired: true, lockId: acquired.id, expiresAt: acquired.expiresAt };
      }

      const existing = await db.select().from(distributedLock)
        .where(eq(distributedLock.lockKey, lockKey)).limit(1);

      if (existing.length > 0) {
        const lock = existing[0];
        return {
          acquired: false,
          error: `Lock held by ${lock.ownerId} until ${lock.expiresAt.toISOString()}`,
        };
      }

      return { acquired: false, error: 'Lock conflict' };
    } catch (error: unknown) {
      return { acquired: false, error: error instanceof Error && error.message ? error.message : 'Lock acquisition failed' };
    }
  }

  async release(lockKey: string, lockType: 'scheduler' | 'crawl' = 'scheduler', lockId?: string): Promise<boolean> {
    try {
      const conditions = [
        eq(distributedLock.lockType, lockType),
        eq(distributedLock.lockKey, lockKey),
        eq(distributedLock.ownerId, this.ownerId),
      ];
      if (lockId) conditions.push(eq(distributedLock.id, lockId));

      const result = await db.delete(distributedLock).where(and(...conditions));
      return (result.rowCount ?? 0) > 0;
    } catch {
      return false;
    }
  }

  async forceRelease(lockKey: string, lockType: 'scheduler' | 'crawl' = 'scheduler'): Promise<boolean> {
    try {
      const result = await db.delete(distributedLock).where(and(
        eq(distributedLock.lockType, lockType),
        eq(distributedLock.lockKey, lockKey)
      ));
      return (result.rowCount ?? 0) > 0;
    } catch {
      return false;
    }
  }

  async extend(lockKey: string, lockType: 'scheduler' | 'crawl' = 'scheduler', additionalTtlMs?: number, lockId?: string): Promise<boolean> {
    const duration = additionalTtlMs ?? this.defaultTtlMs;
    if (!Number.isFinite(duration) || duration <= 0) return false;

    try {
      const conditions = [
        eq(distributedLock.lockType, lockType),
        eq(distributedLock.lockKey, lockKey),
        eq(distributedLock.ownerId, this.ownerId),
        gt(distributedLock.expiresAt, databaseTime),
      ];
      if (lockId) conditions.push(eq(distributedLock.id, lockId));

      const result = await db.update(distributedLock)
        .set({ expiresAt: leaseExpiration(duration) })
        .where(and(...conditions));
      return (result.rowCount ?? 0) > 0;
    } catch {
      return false;
    }
  }

  async isLocked(lockKey: string, lockType: 'scheduler' | 'crawl' = 'scheduler'): Promise<{ locked: boolean; ownerId?: string; expiresAt?: Date }> {
    const result = await db.select().from(distributedLock).where(and(
      eq(distributedLock.lockType, lockType),
      eq(distributedLock.lockKey, lockKey),
      gt(distributedLock.expiresAt, databaseTime)
    )).limit(1);

    if (result.length === 0) return { locked: false };
    return { locked: true, ownerId: result[0].ownerId, expiresAt: result[0].expiresAt };
  }

  async cleanupExpired(): Promise<number> {
    try {
      const result = await db.delete(distributedLock).where(lte(distributedLock.expiresAt, databaseTime));
      return result.rowCount ?? 0;
    } catch {
      return 0;
    }
  }

  getOwnerId(): string {
    return this.ownerId;
  }
}

export const distributedLockService = new DistributedLockService();
