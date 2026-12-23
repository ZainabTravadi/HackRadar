import { db } from '../../db';
import { crawlState } from '../../db/schema';
import { eq, sql } from 'drizzle-orm';
import crypto from 'crypto';

export interface CrawlStateData {
  source: string;
  lastCrawledAt?: Date;
  lastSuccessfulCrawlAt?: Date;
  contentHash?: string;
  etag?: string;
  lastModified?: Date;
  consecutiveFailures: number;
  totalCrawls: number;
  totalSuccesses: number;
  totalFailures: number;
  health: 'healthy' | 'degraded' | 'unhealthy';
  lastError?: string;
}

type CrawlStateUpdate = Partial<Omit<CrawlStateData, 'lastError'>> & {
  // A null error clears the stored value. An omitted error leaves it alone.
  lastError?: string | null;
};

export class CrawlStateService {
  async getState(source: string): Promise<CrawlStateData | null> {
    const result = await db.select().from(crawlState).where(eq(crawlState.source, source as any)).limit(1);
    if (result.length === 0) return null;
    const row = result[0];
    return {
      source: row.source,
      lastCrawledAt: row.lastCrawledAt ?? undefined,
      lastSuccessfulCrawlAt: row.lastSuccessfulCrawlAt ?? undefined,
      contentHash: row.contentHash ?? undefined,
      etag: row.etag ?? undefined,
      lastModified: row.lastModified ?? undefined,
      consecutiveFailures: row.consecutiveFailures,
      totalCrawls: row.totalCrawls,
      totalSuccesses: row.totalSuccesses,
      totalFailures: row.totalFailures,
      health: row.health,
      lastError: row.lastError ?? undefined,
    };
  }

  async updateState(source: string, updates: CrawlStateUpdate): Promise<void> {
    const updateData: Record<string, any> = { updatedAt: new Date() };
    if (updates.lastCrawledAt !== undefined) updateData.lastCrawledAt = updates.lastCrawledAt;
    if (updates.lastSuccessfulCrawlAt !== undefined) updateData.lastSuccessfulCrawlAt = updates.lastSuccessfulCrawlAt;
    if (updates.contentHash !== undefined) updateData.contentHash = updates.contentHash;
    if (updates.etag !== undefined) updateData.etag = updates.etag;
    if (updates.lastModified !== undefined) updateData.lastModified = updates.lastModified;
    if (updates.consecutiveFailures !== undefined) updateData.consecutiveFailures = updates.consecutiveFailures;
    if (updates.totalCrawls !== undefined) updateData.totalCrawls = updates.totalCrawls;
    if (updates.totalSuccesses !== undefined) updateData.totalSuccesses = updates.totalSuccesses;
    if (updates.totalFailures !== undefined) updateData.totalFailures = updates.totalFailures;
    if (updates.health !== undefined) updateData.health = updates.health;
    if (updates.lastError !== undefined) updateData.lastError = updates.lastError;

    await db.insert(crawlState).values({
      source: source as any,
      ...updateData,
    }).onConflictDoUpdate({
      target: crawlState.source,
      set: updateData,
    });
  }

  async recordCrawlStart(source: string): Promise<void> {
    const now = new Date();
    await db.insert(crawlState).values({
      source: source as any,
      lastCrawledAt: now,
      totalCrawls: 1,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: crawlState.source,
      set: {
        lastCrawledAt: now,
        totalCrawls: sql`${crawlState.totalCrawls} + 1`,
        updatedAt: now,
      },
    });
  }

  async recordCrawlSuccess(source: string, contentHash?: string, etag?: string, lastModified?: Date): Promise<void> {
    const now = new Date();
    await db.insert(crawlState).values({
      source: source as any,
      lastSuccessfulCrawlAt: now,
      ...(contentHash ? { contentHash } : {}),
      ...(etag ? { etag } : {}),
      ...(lastModified ? { lastModified } : {}),
      consecutiveFailures: 0,
      totalSuccesses: 1,
      health: 'healthy',
      lastError: null,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: crawlState.source,
      set: {
        lastSuccessfulCrawlAt: now,
        ...(contentHash ? { contentHash } : {}),
        ...(etag ? { etag } : {}),
        ...(lastModified ? { lastModified } : {}),
        consecutiveFailures: 0,
        totalSuccesses: sql`${crawlState.totalSuccesses} + 1`,
        health: 'healthy',
        lastError: null,
        updatedAt: now,
      },
    });
  }

  async recordCrawlFailure(source: string, error: string): Promise<void> {
    const now = new Date();
    await db.insert(crawlState).values({
      source: source as any,
      consecutiveFailures: 1,
      totalFailures: 1,
      health: 'healthy',
      lastError: error,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: crawlState.source,
      set: {
        consecutiveFailures: sql`${crawlState.consecutiveFailures} + 1`,
        totalFailures: sql`${crawlState.totalFailures} + 1`,
        health: sql`CASE WHEN ${crawlState.consecutiveFailures} + 1 >= 3 THEN 'unhealthy'::source_health_enum WHEN ${crawlState.consecutiveFailures} + 1 >= 2 THEN 'degraded'::source_health_enum ELSE 'healthy'::source_health_enum END`,
        lastError: error,
        updatedAt: now,
      },
    });
  }

  async isContentUnchanged(source: string, contentHash: string, etag?: string, lastModified?: Date): Promise<boolean> {
    const state = await this.getState(source);
    if (!state) return false;

    if (contentHash && state.contentHash === contentHash) return true;
    if (etag && state.etag === etag) return true;
    if (lastModified && state.lastModified && state.lastModified.getTime() === lastModified.getTime()) return true;

    return false;
  }

  computeContentHash(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }
}

export const crawlStateService = new CrawlStateService();
