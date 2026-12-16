import type { Express, NextFunction, Request, Response } from 'express';
import {
  adminAdjustUserCredits,
  createRedeemCodesBatch,
  findRecipientByUsername,
  getUserCreditSummary,
  normalizePlatformConfig,
  redeemCodeForUser,
  removeOwnCredits,
  transferUserCredits,
} from './creditsService.ts';
import type { StoreData, StoredUser } from './storeTypes.ts';

export interface CreditRouteDeps {
  readStoreAsync: () => Promise<StoreData>;
  withStoreLock: <T>(fn: (store: StoreData) => Promise<T> | T) => Promise<T>;
  requireAuth: (req: Request & { authUser?: StoredUser }, res: Response, next: NextFunction) => Promise<void> | void;
  requireOwnerAuth: (req: Request & { authUser?: StoredUser }, res: Response, next: NextFunction) => Promise<void> | void;
  onBeforeCreditSummary?: (store: StoreData) => Promise<void> | void;
}

const REDEEM_WINDOW_MS = 10 * 60 * 1000;
const REDEEM_MAX_FAILURES = 8;

export function createRedeemRateLimiter(maxFailures = REDEEM_MAX_FAILURES, windowMs = REDEEM_WINDOW_MS) {
  const buckets = new Map<string, number[]>();

  const prune = (key: string, now: number) => {
    const entries = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (entries.length === 0) buckets.delete(key);
    else buckets.set(key, entries);
    return entries;
  };

  return {
    isBlocked(keys: string[], now = Date.now()): { blocked: boolean; retryAfterSec: number } {
      let oldestBlocking = 0;
      for (const k of keys) {
        const entries = prune(k, now);
        if (entries.length >= maxFailures) {
          oldestBlocking = Math.max(oldestBlocking, entries[0]);
          const retryMs = Math.max(1000, windowMs - (now - oldestBlocking));
          return { blocked: true, retryAfterSec: Math.ceil(retryMs / 1000) };
        }
      }
      return { blocked: false, retryAfterSec: 0 };
    },
    recordFailure(keys: string[], now = Date.now()) {
      for (const k of keys) {
        const entries = prune(k, now);
        entries.push(now);
        buckets.set(k, entries);
      }
    },
    clearUserKey(key: string) {
      buckets.delete(key);
    },
  };
}

type AuthedReq = Request & { authUser?: StoredUser };

export function registerCreditRoutes(app: Express, deps: CreditRouteDeps) {
  const redeemLimiter = createRedeemRateLimiter();

  // --- User Credit Balance & Ledger Summary ---
  app.get(
    '/api/credits/summary',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const summary = await deps.withStoreLock(async (store) => {
        if (deps.onBeforeCreditSummary) {
          await deps.onBeforeCreditSummary(store);
        }
        return getUserCreditSummary(store, userId);
      });
      res.json(summary);
    }
  );

  // --- Lookup Recipient Username Before Confirmation ---
  app.get(
    '/api/credits/recipient-lookup',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const rawUsername =
        typeof req.query['username'] === 'string' ? req.query['username'] : '';
      const clean = rawUsername.trim().replace(/^@/, '').toLowerCase();
      if (clean.length < 3) {
        res.status(400).json({ error: 'Enter at least 3 characters of a username.' });
        return;
      }

      const store = await deps.readStoreAsync();
      const target = findRecipientByUsername(store, clean);
      if (!target) {
        res.status(404).json({ error: `No user found matching @${clean}.` });
        return;
      }
      if (target.id === req.authUser.id) {
        res.status(400).json({ error: 'You cannot transfer credits to your own account.' });
        return;
      }

      res.json({
        recipient: {
          username: target.username,
          fullName: target.fullName,
        },
      });
    }
  );

  // --- Atomic Credit Transfer (Irreversible Once Confirmed) ---
  app.post(
    '/api/credits/transfer',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const recipientUsername =
        typeof body['recipientUsername'] === 'string' ? body['recipientUsername'] : '';
      const amount = Number(body['amount']);
      const note = typeof body['note'] === 'string' ? body['note'] : '';
      const confirmed = body['confirmed'] === true;
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' ? body['idempotencyKey'] : undefined;

      const userId = req.authUser.id;
      const result = await deps.withStoreLock((store) => {
        const resTransfer = transferUserCredits(store, {
          senderUserId: userId,
          recipientUsername,
          amount,
          note,
          confirmed,
          idempotencyKey,
        });
        if (!resTransfer.ok) return resTransfer;
        return {
          ...resTransfer,
          summary: getUserCreditSummary(store, userId),
        };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(201).json({
        transferId: result.transferId,
        recipient: result.recipient,
        transaction: result.senderTransaction,
        deduplicated: Boolean(result.deduplicated),
        summary: result.summary,
      });
    }
  );

  // --- Voluntary Removal of Unused Credits ---
  app.post(
    '/api/credits/remove',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const amount = Number(body['amount']);
      const reason = typeof body['reason'] === 'string' ? body['reason'] : '';
      const confirmed = body['confirmed'] === true;
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' ? body['idempotencyKey'] : undefined;

      const userId = req.authUser.id;
      const result = await deps.withStoreLock((store) => {
        const resRemove = removeOwnCredits(store, {
          userId,
          amount,
          reason,
          confirmed,
          idempotencyKey,
        });
        if (!resRemove.ok) return resRemove;
        return {
          ...resRemove,
          summary: getUserCreditSummary(store, userId),
        };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        transaction: result.transaction,
        deduplicated: Boolean(result.deduplicated),
        summary: result.summary,
      });
    }
  );

  // --- Redeem Code Submission (Brute-Force & Duplicate Protected) ---
  app.post(
    '/api/credits/redeem',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const userId = req.authUser.id;
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const limiterKeys = [`user:${userId}`, `ip:${clientIp}`];
      const gate = redeemLimiter.isBlocked(limiterKeys);
      if (gate.blocked) {
        res.status(429).json({
          error: `Too many failed redemption attempts. Wait ${Math.ceil(
            gate.retryAfterSec / 60
          )} minute(s) before trying again.`,
          retryAfterSec: gate.retryAfterSec,
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const code = typeof body['code'] === 'string' ? body['code'] : '';
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' ? body['idempotencyKey'] : undefined;

      const result = await deps.withStoreLock((store) => {
        const outcome = redeemCodeForUser(store, {
          userId,
          rawCode: code,
          idempotencyKey,
        });
        const summary = getUserCreditSummary(store, userId);
        return { outcome, summary };
      });

      if (!result.outcome.ok) {
        redeemLimiter.recordFailure(limiterKeys);
        res.status(result.outcome.status).json({
          error: result.outcome.error,
          attempt: result.outcome.attempt,
          summary: result.summary,
        });
        return;
      }

      redeemLimiter.clearUserKey(`user:${userId}`);
      res.json({
        creditsAwarded: result.outcome.creditsAwarded,
        attempt: result.outcome.attempt,
        transaction: result.outcome.transaction,
        deduplicated: Boolean(result.outcome.deduplicated),
        summary: result.summary,
      });
    }
  );

  // --- User Notifications ---
  app.get(
    '/api/notifications',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await deps.readStoreAsync();
      const notifications = store.notifications
        .filter((n) => n.userId === req.authUser?.id)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 60);
      res.json({
        notifications,
        unreadCount: notifications.filter((n) => !n.read).length,
      });
    }
  );

  app.post(
    '/api/notifications/mark-read',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const body = (req.body || {}) as Record<string, unknown>;
      const notificationId =
        typeof body['notificationId'] === 'string' ? body['notificationId'].trim() : '';

      const updated = await deps.withStoreLock((store) => {
        for (const item of store.notifications) {
          if (item.userId !== userId) continue;
          if (!notificationId || item.id === notificationId) {
            item.read = true;
          }
        }
        return store.notifications
          .filter((n) => n.userId === userId)
          .sort((a, b) => b.createdAtMs - a.createdAtMs)
          .slice(0, 60);
      });

      res.json({
        notifications: updated,
        unreadCount: updated.filter((n) => !n.read).length,
      });
    }
  );

  // --- Owner / Admin Redeem Code & Platform Credit Configuration ---
  app.get(
    '/api/owner/redeem-codes',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (_req: AuthedReq, res: Response) => {
      const store = await deps.readStoreAsync();
      const codes = [...store.redeemCodes].sort((a, b) => b.createdAtMs - a.createdAtMs);
      const attempts = [...store.redemptionAttempts]
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 200);
      res.json({ codes, attempts });
    }
  );

  app.post(
    '/api/owner/redeem-codes',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const singleCode =
        typeof body['code'] === 'string' ? body['code'].trim() : undefined;
      const count = body['count'] !== undefined ? Number(body['count']) : 1;
      const prefix = typeof body['prefix'] === 'string' ? body['prefix'] : undefined;
      const creditReward = Number(body['creditReward']);
      const maxUses = Number(body['maxUses'] ?? 1);
      const maxUsesPerUser = Number(body['maxUsesPerUser'] ?? 1);
      const rawExpiresAt = body['expiresAtMs'];
      const expiresAtMs =
        typeof rawExpiresAt === 'number' && Number.isFinite(rawExpiresAt)
          ? rawExpiresAt
          : typeof body['expiresAt'] === 'string' && body['expiresAt'].trim()
            ? Date.parse(body['expiresAt'])
            : null;
      const note = typeof body['note'] === 'string' ? body['note'] : undefined;

      if (expiresAtMs !== null && Number.isNaN(expiresAtMs)) {
        res.status(400).json({ error: 'Invalid expiration date format.' });
        return;
      }

      const adminId = req.authUser.id;
      const result = await deps.withStoreLock((store) =>
        createRedeemCodesBatch(store, {
          adminUserId: adminId,
          singleCode,
          count,
          prefix,
          creditReward,
          maxUses,
          maxUsesPerUser,
          expiresAtMs,
          note,
        })
      );

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(201).json({ codes: result.codes });
    }
  );

  app.patch(
    '/api/owner/redeem-codes/:id',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      if (typeof body['active'] !== 'boolean') {
        res.status(400).json({ error: 'Specify active: true or false.' });
        return;
      }
      const nextActive = body['active'];
      const updated = await deps.withStoreLock((store) => {
        const record = store.redeemCodes.find((c) => c.id === id);
        if (!record) return null;
        record.active = nextActive;
        return record;
      });
      if (!updated) {
        res.status(404).json({ error: 'Redeem code not found.' });
        return;
      }
      res.json({ code: updated });
    }
  );

  app.post(
    '/api/owner/credits/adjust',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const username = typeof body['username'] === 'string' ? body['username'] : '';
      const delta = Number(body['delta']);
      const reason = typeof body['reason'] === 'string' ? body['reason'] : '';
      const referenceId =
        typeof body['referenceId'] === 'string' ? body['referenceId'] : undefined;

      const adminId = req.authUser.id;
      const result = await deps.withStoreLock((store) =>
        adminAdjustUserCredits(store, {
          adminUserId: adminId,
          targetUsername: username,
          delta,
          reason,
          referenceId,
        })
      );

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        transaction: result.transaction,
        balance: result.balance,
      });
    }
  );

  app.get(
    '/api/owner/platform-config',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (_req: AuthedReq, res: Response) => {
      const store = await deps.readStoreAsync();
      res.json({ config: normalizePlatformConfig(store.platformConfig) });
    }
  );

  app.patch(
    '/api/owner/platform-config',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const updated = await deps.withStoreLock((store) => {
        const current = normalizePlatformConfig(store.platformConfig);
        const nextConfig = normalizePlatformConfig({
          ...current,
          proRetentionDays:
            body['proRetentionDays'] === null
              ? null
              : body['proRetentionDays'] !== undefined
                ? Number(body['proRetentionDays'])
                : current.proRetentionDays,
          retentionWarningDays: Array.isArray(body['retentionWarningDays'])
            ? (body['retentionWarningDays'] as number[])
            : current.retentionWarningDays,
          autoDeleteExpiredCards:
            typeof body['autoDeleteExpiredCards'] === 'boolean'
              ? body['autoDeleteExpiredCards']
              : current.autoDeleteExpiredCards,
          proStorageLimit:
            body['proStorageLimit'] !== undefined
              ? Number(body['proStorageLimit'])
              : current.proStorageLimit,
          proCreditAllocation:
            body['proCreditAllocation'] === null
              ? null
              : body['proCreditAllocation'] !== undefined
                ? Number(body['proCreditAllocation'])
                : current.proCreditAllocation,
          creditPurchasesEnabled:
            typeof body['creditPurchasesEnabled'] === 'boolean'
              ? body['creditPurchasesEnabled']
              : current.creditPurchasesEnabled,
          updatedAtMs: Date.now(),
        });
        store.platformConfig = nextConfig;
        return nextConfig;
      });

      res.json({ config: updated });
    }
  );
}
