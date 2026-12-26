import type { Express, NextFunction, Request, Response } from 'express';
import type { WorkspacePlanTier } from '../src/types/credits.ts';
import {
  adminAdjustAllUsersCredits,
  adminAdjustUserCredits,
  createRedeemCodesBatch,
  createNotification,
  findRecipientByUsername,
  getUserCreditSummary,
  isOwnerUser,
  isPrimaryOwnerUser,
  normalizePlatformConfig,
  redeemCodeForUser,
  removeOwnCredits,
  resolveUserRole,
  transferUserCredits,
} from './creditsService.ts';
import {
  applyUserPlanChange,
  setUserDowngradeKeepSelection,
  syncUserCardsRetentionOnPlanChange,
} from './retentionService.ts';
import type { StoreData, StoredUser } from './storeTypes.ts';

export interface CreditRouteDeps {
  readStoreAsync: () => Promise<StoreData>;
  withStoreLock: <T>(fn: (store: StoreData) => Promise<T> | T) => Promise<T>;
  requireAuth: (req: Request & { authUser?: StoredUser }, res: Response, next: NextFunction) => Promise<void> | void;
  requireOwnerAuth: (req: Request & { authUser?: StoredUser }, res: Response, next: NextFunction) => Promise<void> | void;
  requirePrimaryOwnerAuth?: (req: Request & { authUser?: StoredUser }, res: Response, next: NextFunction) => Promise<void> | void;
  runRetentionMaintenance?: () => Promise<void>;
}

const REDEEM_WINDOW_MS = 10 * 60 * 1000;
const REDEEM_MAX_FAILURES = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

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
      await deps.runRetentionMaintenance?.();
      const summary = await deps.withStoreLock((store) => getUserCreditSummary(store, userId));
      res.json(summary);
    }
  );

  // --- Downgrade Grace Period: Select Cards to Retain ---
  app.put(
    '/api/account/downgrade-selection',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const body = (req.body || {}) as Record<string, unknown>;
      const rawCardIds = body['cardIds'];
      if (!Array.isArray(rawCardIds) || rawCardIds.length > 5000) {
        res.status(400).json({ error: 'cardIds must be a list of card IDs.' });
        return;
      }
      const cardIds = rawCardIds.filter((id): id is string => typeof id === 'string');
      const result = await deps.withStoreLock((store) => {
        const outcome = setUserDowngradeKeepSelection(store, {
          userId,
          cardIds,
        });
        if (!outcome.ok) return outcome;
        return {
          ok: true as const,
          keepCardIds: outcome.keepCardIds,
          limit: outcome.limit,
          summary: getUserCreditSummary(store, userId),
        };
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        keepCardIds: result.keepCardIds,
        limit: result.limit,
        summary: result.summary,
      });
    }
  );

  app.get(
    '/api/credits/available-codes',
    (req, res, next) => void deps.requireAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const store = await deps.readStoreAsync();
      const userId = req.authUser.id;
      const now = Date.now();
      const codes = store.redeemCodes
        .filter((code) => {
          if (
            !code.isPublic ||
            !code.active ||
            code.usedCount >= code.maxUses ||
            (typeof code.expiresAtMs === 'number' && code.expiresAtMs <= now)
          ) {
            return false;
          }
          const successfulUses = store.redemptionAttempts.filter(
            (attempt) =>
              attempt.userId === userId && attempt.codeId === code.id && attempt.success
          ).length;
          return successfulUses < code.maxUsesPerUser;
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .map((code) => ({
          id: code.id,
          code: code.code,
          creditReward: code.creditReward,
          expiresAtMs: code.expiresAtMs,
          createdAtMs: code.createdAtMs,
          note: code.note,
        }));
      res.json({ codes });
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
      let store = await deps.readStoreAsync();
      const targetUserId = req.authUser.id;
      const storedUser = store.users.find((u) => u.id === targetUserId);
      if (
        storedUser &&
        !storedUser.passwordHash &&
        !store.notifications.some(
          (n) => n.userId === targetUserId && n.referenceId === 'set_password_reminder'
        )
      ) {
        store = await deps.withStoreLock((locked) => {
          const fresh = locked.users.find((u) => u.id === targetUserId);
          if (
            fresh &&
            !fresh.passwordHash &&
            !locked.notifications.some(
              (n) => n.userId === targetUserId && n.referenceId === 'set_password_reminder'
            )
          ) {
            createNotification(locked, {
              userId: targetUserId,
              type: 'account_security',
              title: 'Set an account password',
              message: `You signed in without a password. Add a backup password in Account so you can also sign in anytime using @${fresh.username}.`,
              referenceId: 'set_password_reminder',
            });
          }
          return locked;
        });
      }
      const notifications = store.notifications
        .filter((n) => n.userId === targetUserId)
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
      const isPublic = body['isPublic'] === true;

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
          isPublic,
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

  app.delete(
    '/api/owner/redeem-codes',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const deleteAll = body['all'] === true;
      const rawIds = body['ids'];
      if (
        (deleteAll && rawIds !== undefined) ||
        (!deleteAll &&
          (!Array.isArray(rawIds) ||
            rawIds.length === 0 ||
            rawIds.length > 5000 ||
            rawIds.some((id) => typeof id !== 'string' || !id.trim())))
      ) {
        res.status(400).json({ error: 'Specify all: true or a non-empty list of code IDs.' });
        return;
      }

      const ids = deleteAll ? null : Array.from(new Set(rawIds as string[]));
      const result = await deps.withStoreLock((store) => {
        if (ids && ids.some((id) => !store.redeemCodes.some((code) => code.id === id))) {
          return null;
        }
        const beforeCount = store.redeemCodes.length;
        store.redeemCodes = deleteAll
          ? []
          : store.redeemCodes.filter((code) => !ids?.includes(code.id));
        return beforeCount - store.redeemCodes.length;
      });

      if (result === null) {
        res.status(404).json({ error: 'One or more redeem codes were not found.' });
        return;
      }
      res.json({ deletedCount: result });
    }
  );

  app.post(
    '/api/owner/announcements',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const title = typeof body['title'] === 'string' ? body['title'].trim() : '';
      const message = typeof body['message'] === 'string' ? body['message'].trim() : '';
      const target = body['target'];
      if (title.length < 2 || title.length > 120 || message.length < 2 || message.length > 400) {
        res.status(400).json({ error: 'Announcement title must be 2–120 characters and message 2–400 characters.' });
        return;
      }

      if (target === 'all' && resolveUserRole(req.authUser) !== 'owner') {
        res.status(403).json({
          error: 'Only the owner can broadcast announcements to all users.',
        });
        return;
      }

      const result = await deps.withStoreLock((store) => {
        let recipients: StoredUser[];
        if (target === 'all') {
          recipients = store.users.filter((user) => !isOwnerUser(user));
        } else if (target === 'users' && Array.isArray(body['identifiers'])) {
          const identifiers = Array.from(
            new Set(
              body['identifiers']
                .filter((value): value is string => typeof value === 'string')
                .map((value) => value.trim().replace(/^@/, '').toLowerCase())
                .filter(Boolean)
            )
          );
          if (identifiers.length === 0 || identifiers.length > 100) {
            return {
              errorStatus: 400,
              error: 'Provide between 1 and 100 usernames or email addresses.',
            } as const;
          }
          const matches = identifiers.map((identifier) =>
            store.users.find(
              (user) =>
                user.username.toLowerCase() === identifier ||
                user.email.trim().toLowerCase() === identifier
            )
          );
          const missing = identifiers.filter((_, index) => !matches[index]);
          if (missing.length > 0) {
            return {
              errorStatus: 404,
              error: `No account found for: ${missing.join(', ')}`,
            } as const;
          }
          recipients = matches.filter((user): user is StoredUser => Boolean(user));
        } else {
          return {
            errorStatus: 400,
            error: 'Choose all users or provide one or more usernames/email addresses.',
          } as const;
        }

        const now = Date.now();
        const announcementId = `announcement_${now}`;
        for (const user of recipients) {
          createNotification(store, {
            userId: user.id,
            type: 'system',
            title,
            message,
            referenceId: announcementId,
            now,
          });
        }
        return { recipientCount: recipients.length, announcementId };
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.post(
    '/api/owner/pro-trials',
    (req, res, next) => void deps.requireOwnerAuth(req as AuthedReq, res, next),
    async (req: AuthedReq, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const days = Number(body['days']);
      const target = body['target'];
      const rawPlan = body['plan'];
      const trialPlan: 'pro' | 'business' =
        rawPlan === undefined || rawPlan === 'pro'
          ? 'pro'
          : rawPlan === 'business'
            ? 'business'
            : ('' as 'pro');
      if (!trialPlan) {
        res.status(400).json({ error: 'Trial plan must be pro or business.' });
        return;
      }
      if (target === 'all' && resolveUserRole(req.authUser) !== 'owner') {
        res.status(403).json({
          error: 'Only the owner can grant all-user plan trials.',
        });
        return;
      }
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        res.status(400).json({ error: 'Trial duration must be between 1 and 3650 whole days.' });
        return;
      }

      const now = Date.now();
      const actorUsername = req.authUser?.username || 'admin';
      const result = await deps.withStoreLock((store) => {
        if (target === 'all') {
          const currentConfig = normalizePlatformConfig(store.platformConfig);
          if (trialPlan === 'business') {
            const expiresAtMs =
              Math.max(now, currentConfig.globalBusinessTrialExpiresAtMs ?? 0) +
              days * DAY_MS;
            store.platformConfig = normalizePlatformConfig({
              ...currentConfig,
              globalBusinessTrialExpiresAtMs: expiresAtMs,
              updatedAtMs: now,
            });
            const eligibleUsers = store.users.filter((user) => user.plan !== 'business');
            for (const user of eligibleUsers) {
              user.businessTrialExpiresAtMs = Math.max(
                user.businessTrialExpiresAtMs ?? 0,
                expiresAtMs
              );
              syncUserCardsRetentionOnPlanChange(store, user, now);
            }
            return {
              target: 'all' as const,
              plan: 'business' as const,
              expiresAtMs,
              affectedUsers: eligibleUsers.length,
            };
          }

          const expiresAtMs =
            Math.max(now, currentConfig.globalProTrialExpiresAtMs ?? 0) +
            days * DAY_MS;
          store.platformConfig = normalizePlatformConfig({
            ...currentConfig,
            globalProTrialExpiresAtMs: expiresAtMs,
            updatedAtMs: now,
          });
          const eligibleUsers = store.users.filter((user) => user.plan === 'starter');
          for (const user of eligibleUsers) {
            user.proTrialExpiresAtMs = Math.max(
              user.proTrialExpiresAtMs ?? 0,
              expiresAtMs
            );
            syncUserCardsRetentionOnPlanChange(store, user, now);
          }
          return {
            target: 'all' as const,
            plan: 'pro' as const,
            expiresAtMs,
            affectedUsers: eligibleUsers.length,
          };
        }

        if (target !== 'users' || !Array.isArray(body['identifiers'])) {
          return {
            errorStatus: 400,
            error: 'Choose all users or provide one or more usernames/email addresses.',
          } as const;
        }
        const identifiers = Array.from(
          new Set(
            body['identifiers']
              .filter((value): value is string => typeof value === 'string')
              .map((value) => value.trim().replace(/^@/, '').toLowerCase())
              .filter(Boolean)
          )
        );
        if (identifiers.length === 0 || identifiers.length > 100) {
          return {
            errorStatus: 400,
            error: 'Provide between 1 and 100 usernames or email addresses.',
          } as const;
        }
        const users = identifiers.map((identifier) =>
          store.users.find(
            (user) =>
              user.username.toLowerCase() === identifier ||
              user.email.trim().toLowerCase() === identifier
          )
        );
        const missing = identifiers.filter((_, index) => !users[index]);
        if (missing.length > 0) {
          return {
            errorStatus: 404,
            error: `No account found for: ${missing.join(', ')}`,
          } as const;
        }
        const eligibleUsers = users.filter((user): user is StoredUser =>
          Boolean(
            user &&
              (trialPlan === 'business'
                ? user.plan !== 'business'
                : user.plan === 'starter')
          )
        );
        for (const user of eligibleUsers) {
          if (trialPlan === 'business') {
            user.businessTrialExpiresAtMs =
              Math.max(now, user.businessTrialExpiresAtMs ?? 0) + days * DAY_MS;
          } else {
            user.proTrialExpiresAtMs =
              Math.max(now, user.proTrialExpiresAtMs ?? 0) + days * DAY_MS;
          }
          syncUserCardsRetentionOnPlanChange(store, user, now);
          createNotification(store, {
            userId: user.id,
            type: 'system',
            title:
              trialPlan === 'business'
                ? `${days}-day Business plan trial granted`
                : `${days}-day Pro plan trial granted`,
            message: `@${actorUsername} granted you a ${days}-day ${
              trialPlan === 'business' ? 'Business' : 'Pro'
            } plan trial.`,
            now,
          });
        }
        return {
          target: 'users' as const,
          plan: trialPlan,
          expiresAtMs: now + days * DAY_MS,
          affectedUsers: eligibleUsers.length,
          usernames: eligibleUsers.map((user) => user.username),
        };
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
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
      const target = body['target'] === 'all' ? 'all' : 'user';
      const username = typeof body['username'] === 'string' ? body['username'] : '';
      const delta = Number(body['delta']);
      const reason = typeof body['reason'] === 'string' ? body['reason'] : '';
      const referenceId =
        typeof body['referenceId'] === 'string' ? body['referenceId'] : undefined;

      const adminId = req.authUser.id;
      const actorRole = resolveUserRole(req.authUser);
      if (target === 'all') {
        if (actorRole !== 'owner') {
          res.status(403).json({
            error: 'Only the owner can drop credits to all users.',
          });
          return;
        }
        const result = await deps.withStoreLock((store) =>
          adminAdjustAllUsersCredits(store, {
            adminUserId: adminId,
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
          target: 'all',
          delta: result.delta,
          affectedUsers: result.affectedUsers,
          skippedUsers: result.skippedUsers,
          referenceId: result.referenceId,
        });
        return;
      }

      const result = await deps.withStoreLock((store) => {
        const cleanTarget = username.trim().replace(/^@/, '').toLowerCase();
        const targetUser = store.users.find(
          (u) => u.username.toLowerCase() === cleanTarget || u.email.trim().toLowerCase() === cleanTarget
        );
        if (targetUser && isPrimaryOwnerUser(targetUser) && actorRole !== 'owner') {
          return {
            ok: false as const,
            status: 403,
            error: 'Only the owner can adjust the owner account balance.',
          };
        }
        return adminAdjustUserCredits(store, {
          adminUserId: adminId,
          targetUsername: username,
          delta,
          reason,
          referenceId,
        });
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        target: 'user',
        transaction: result.transaction,
        balance: result.balance,
      });
    }
  );

  app.get(
    '/api/owner/self-entitlements',
    (req, res, next) =>
      void (deps.requirePrimaryOwnerAuth || deps.requireOwnerAuth)(
        req as AuthedReq,
        res,
        next
      ),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await deps.readStoreAsync();
      const user = store.users.find((item) => item.id === req.authUser?.id);
      if (!user) {
        res.status(404).json({ error: 'Owner account not found.' });
        return;
      }
      res.json({
        plan: user.plan,
        unlimitedCreditsEnabled: user.ownerUnlimitedCreditsEnabled === true,
      });
    }
  );

  app.patch(
    '/api/owner/self-entitlements',
    (req, res, next) =>
      void (deps.requirePrimaryOwnerAuth || deps.requireOwnerAuth)(
        req as AuthedReq,
        res,
        next
      ),
    async (req: AuthedReq, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const hasPlan = body['plan'] !== undefined;
      const hasUnlimited = body['unlimitedCreditsEnabled'] !== undefined;
      if (
        (!hasPlan && !hasUnlimited) ||
        (hasPlan &&
          body['plan'] !== 'starter' &&
          body['plan'] !== 'pro' &&
          body['plan'] !== 'business') ||
        (hasUnlimited && typeof body['unlimitedCreditsEnabled'] !== 'boolean')
      ) {
        res.status(400).json({ error: 'Specify a valid plan or unlimited-credit setting.' });
        return;
      }

      const updated = await deps.withStoreLock((store) => {
        const user = store.users.find((item) => item.id === req.authUser?.id);
        if (!user) return null;
        if (hasPlan) {
          applyUserPlanChange(store, user, body['plan'] as WorkspacePlanTier);
        }
        if (hasUnlimited) {
          user.ownerUnlimitedCreditsEnabled = body['unlimitedCreditsEnabled'] as boolean;
        }
        return {
          plan: user.plan,
          unlimitedCreditsEnabled: user.ownerUnlimitedCreditsEnabled === true,
        };
      });
      if (!updated) {
        res.status(404).json({ error: 'Owner account not found.' });
        return;
      }
      res.json(updated);
    }
  );

  app.get(
    '/api/owner/platform-config',
    (req, res, next) =>
      void (deps.requirePrimaryOwnerAuth || deps.requireOwnerAuth)(
        req as AuthedReq,
        res,
        next
      ),
    async (_req: AuthedReq, res: Response) => {
      const store = await deps.readStoreAsync();
      res.json({ config: normalizePlatformConfig(store.platformConfig) });
    }
  );

  app.patch(
    '/api/owner/platform-config',
    (req, res, next) =>
      void (deps.requirePrimaryOwnerAuth || deps.requireOwnerAuth)(
        req as AuthedReq,
        res,
        next
      ),
    async (req: AuthedReq, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      if (
        body['starterSavedCardLimit'] !== undefined &&
        (!Number.isInteger(Number(body['starterSavedCardLimit'])) ||
          Number(body['starterSavedCardLimit']) < 1 ||
          Number(body['starterSavedCardLimit']) > 10000)
      ) {
        res.status(400).json({ error: 'Starter card limit must be a whole number between 1 and 10000.' });
        return;
      }
      if (
        body['cardCreateCost'] !== undefined &&
        (!Number.isInteger(Number(body['cardCreateCost'])) ||
          Number(body['cardCreateCost']) < 0 ||
          Number(body['cardCreateCost']) > 100000)
      ) {
        res.status(400).json({ error: 'New card credit cost must be a whole number between 0 and 100000.' });
        return;
      }
      if (
        body['businessTeamMemberLimit'] !== undefined &&
        (!Number.isInteger(Number(body['businessTeamMemberLimit'])) ||
          Number(body['businessTeamMemberLimit']) < 2 ||
          Number(body['businessTeamMemberLimit']) > 100)
      ) {
        res.status(400).json({ error: 'Business base seat limit must be a whole number between 2 and 100.' });
        return;
      }
      if (
        body['proTeamMemberLimit'] !== undefined &&
        (!Number.isInteger(Number(body['proTeamMemberLimit'])) ||
          Number(body['proTeamMemberLimit']) < 1 ||
          Number(body['proTeamMemberLimit']) > 25)
      ) {
        res.status(400).json({ error: 'Pro seat limit must be a whole number between 1 and 25.' });
        return;
      }
      if (
        body['officialTeamMemberLimit'] !== undefined &&
        (!Number.isInteger(Number(body['officialTeamMemberLimit'])) ||
          Number(body['officialTeamMemberLimit']) < 1 ||
          Number(body['officialTeamMemberLimit']) > 500)
      ) {
        res.status(400).json({ error: 'Official team seat limit must be a whole number between 1 and 500.' });
        return;
      }
      if (
        body['businessExtraSeatPriceNgn'] !== undefined &&
        (!Number.isFinite(Number(body['businessExtraSeatPriceNgn'])) ||
          Number(body['businessExtraSeatPriceNgn']) < 100 ||
          Number(body['businessExtraSeatPriceNgn']) > 1_000_000)
      ) {
        res.status(400).json({ error: 'Extra seat NGN price must be between 100 and 1,000,000.' });
        return;
      }
      if (
        body['businessExtraSeatPriceUsd'] !== undefined &&
        (!Number.isFinite(Number(body['businessExtraSeatPriceUsd'])) ||
          Number(body['businessExtraSeatPriceUsd']) < 0.5 ||
          Number(body['businessExtraSeatPriceUsd']) > 1000)
      ) {
        res.status(400).json({ error: 'Extra seat USD price must be between 0.50 and 1000.' });
        return;
      }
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
          businessStorageLimit:
            body['businessStorageLimit'] !== undefined
              ? Number(body['businessStorageLimit'])
              : current.businessStorageLimit,
          businessTeamMemberLimit:
            body['businessTeamMemberLimit'] !== undefined
              ? Number(body['businessTeamMemberLimit'])
              : current.businessTeamMemberLimit,
          proTeamMemberLimit:
            body['proTeamMemberLimit'] !== undefined
              ? Number(body['proTeamMemberLimit'])
              : current.proTeamMemberLimit,
          officialTeamMemberLimit:
            body['officialTeamMemberLimit'] !== undefined
              ? Number(body['officialTeamMemberLimit'])
              : current.officialTeamMemberLimit,
          businessExtraSeatPriceNgn:
            body['businessExtraSeatPriceNgn'] !== undefined
              ? Number(body['businessExtraSeatPriceNgn'])
              : current.businessExtraSeatPriceNgn,
          businessExtraSeatPriceUsd:
            body['businessExtraSeatPriceUsd'] !== undefined
              ? Number(body['businessExtraSeatPriceUsd'])
              : current.businessExtraSeatPriceUsd,
          fairUseHourlyLimit:
            body['fairUseHourlyLimit'] !== undefined
              ? Number(body['fairUseHourlyLimit'])
              : current.fairUseHourlyLimit,
          fairUseDailyLimit:
            body['fairUseDailyLimit'] !== undefined
              ? Number(body['fairUseDailyLimit'])
              : current.fairUseDailyLimit,
          apiRenderEnabled:
            typeof body['apiRenderEnabled'] === 'boolean'
              ? body['apiRenderEnabled']
              : current.apiRenderEnabled,
          apiRenderCost:
            body['apiRenderCost'] !== undefined
              ? Number(body['apiRenderCost'])
              : current.apiRenderCost,
          apiRateLimitHourly:
            body['apiRateLimitHourly'] !== undefined
              ? Number(body['apiRateLimitHourly'])
              : current.apiRateLimitHourly,
          apiRateLimitDaily:
            body['apiRateLimitDaily'] !== undefined
              ? Number(body['apiRateLimitDaily'])
              : current.apiRateLimitDaily,
          starterSavedCardLimit:
            body['starterSavedCardLimit'] !== undefined
              ? Number(body['starterSavedCardLimit'])
              : current.starterSavedCardLimit,
          cardCreateCost:
            body['cardCreateCost'] !== undefined
              ? Number(body['cardCreateCost'])
              : current.cardCreateCost,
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
