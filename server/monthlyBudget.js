// Monthly spending guard.
//
// The only part of the Fly bill that can grow with use is data sent out to
// players ($0.02/GB in North America and Europe). Everything else is fixed:
// one shared-cpu-1x 512MB machine at most all month ($3.69) plus the 1GB
// volume ($0.15) = $3.84. So this counts every byte the server sends and,
// once the month's allowance is used up, stops serving players until the
// first day of the next month (UTC), when it opens again by itself.
//
// Default allowance: 40 GB ($0.80), keeping the worst case near $4.64,
// under the $4.75 limit. Override with BANDWIDTH_BUDGET_GB.
//
// Second guard, the real bill: with the secrets FLY_BILLING_TOKEN (a read-only
// org token: fly tokens create readonly) and FLY_ORG set, the server asks Fly
// for this month's usage every hour and rests once it reaches
// SPEND_LIMIT_CENTS (default 475). It counts usage before any free credit, so
// it errs on the safe side. Fly's figure can lag by some hours; the fixed
// costs and the data allowance above cover that gap.

import fs from 'fs';
import path from 'path';

const monthKey = () => new Date().toISOString().slice(0, 7); // "2026-12"

export function createMonthlyBudget({ server, app, io, dataDir, log = console }) {
  const budgetGb = Number(process.env.BANDWIDTH_BUDGET_GB) > 0 ? Number(process.env.BANDWIDTH_BUDGET_GB) : 40;
  const budgetBytes = budgetGb * 1024 ** 3;
  const file = path.join(dataDir, 'usage.json');

  let usage = { month: monthKey(), bytesOut: 0 };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved && saved.month === usage.month && Number.isFinite(saved.bytesOut)) usage = saved;
  } catch (e) { /* first start */ }

  // Bytes written on connections that have closed since the last save, plus
  // live connections measured each tick (counted only by their growth).
  const live = new Map(); // socket -> bytesWritten already counted
  const countSocket = (sock) => {
    const before = live.get(sock) || 0;
    const now = sock.bytesWritten || 0;
    if (now > before) usage.bytesOut += now - before;
    live.set(sock, now);
  };
  server.on('connection', (sock) => {
    live.set(sock, 0);
    sock.on('close', () => { countSocket(sock); live.delete(sock); });
  });

  // Real usage from Fly's billing, when a read-only token is configured.
  const billingToken = (process.env.FLY_BILLING_TOKEN || '').trim();
  const org = (process.env.FLY_ORG || '').trim();
  const spendLimitCents = Number(process.env.SPEND_LIMIT_CENTS) > 0 ? Number(process.env.SPEND_LIMIT_CENTS) : 475;
  let billing = null; // { month, usageCents, checkedAt, error }
  const checkBilling = async () => {
    if (!billingToken || !org) return;
    try {
      const res = await fetch(`https://fly.io/api/v1/organizations/${encodeURIComponent(org)}/billing`, {
        headers: {
          Authorization: billingToken.startsWith('FlyV1 ') ? billingToken : `Bearer ${billingToken}`,
          Accept: 'application/json'
        }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const period = data && data.period;
      if (!period || !Number.isFinite(period.usage_cents)) throw new Error('no usage in reply');
      billing = { month: String(period.start || '').slice(0, 7) || monthKey(), usageCents: period.usage_cents, checkedAt: new Date().toISOString() };
    } catch (e) {
      billing = { ...(billing || {}), error: String(e.message || e), checkedAt: new Date().toISOString() };
      log.warn('[budget] billing check failed:', e.message || e);
    }
    tick();
  };
  if (billingToken && org) {
    setTimeout(checkBilling, 5000).unref();
    setInterval(checkBilling, 60 * 60 * 1000).unref();
  }
  const overSpend = () => !!(billing && billing.month === monthKey() && Number.isFinite(billing.usageCents) && billing.usageCents >= spendLimitCents);

  const overBudget = () => (usage.month === monthKey() && usage.bytesOut >= budgetBytes) || overSpend();
  let wasOver = overBudget();

  const save = () => {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(usage));
      fs.renameSync(tmp, file);
    } catch (e) {
      log.error('[budget] could not save usage', e);
    }
  };

  const tick = () => {
    for (const sock of live.keys()) countSocket(sock);
    if (usage.month !== monthKey()) {
      log.log(`[budget] new month; ${usage.month} used ${(usage.bytesOut / 1024 ** 3).toFixed(2)} GB`);
      usage = { month: monthKey(), bytesOut: 0 };
      for (const sock of live.keys()) live.set(sock, sock.bytesWritten || 0);
    }
    const over = overBudget();
    if (over && !wasOver) {
      log.warn(`[budget] monthly limit reached (sent ${(usage.bytesOut / 1024 ** 3).toFixed(2)} GB, Fly usage ${billing && billing.usageCents != null ? '$' + (billing.usageCents / 100).toFixed(2) : 'unknown'}); resting until next month`);
      io.disconnectSockets(true);
    } else if (!over && wasOver) {
      log.log('[budget] open again');
    }
    wasOver = over;
    save();
  };
  setInterval(tick, 60 * 1000).unref();

  const restingMessage = 'The game server has used this month’s free allowance and is resting until the 1st. Your matches are saved.';

  app.use((req, res, next) => {
    if (req.path === '/health' || !overBudget()) return next();
    res.status(503).json({ error: restingMessage, resting: true });
  });

  io.use((socket, next) => {
    if (!overBudget()) return next();
    const err = new Error(restingMessage);
    err.data = { resting: true };
    next(err);
  });

  return {
    status: () => ({
      month: usage.month,
      sentGb: Number((usage.bytesOut / 1024 ** 3).toFixed(3)),
      budgetGb,
      flyUsage: billing && billing.usageCents != null ? `$${(billing.usageCents / 100).toFixed(2)}` : (billingToken ? 'checking' : 'not configured'),
      flyLimit: `$${(spendLimitCents / 100).toFixed(2)}`,
      flyCheckedAt: billing ? billing.checkedAt : null,
      flyCheckError: billing && billing.error ? billing.error : undefined,
      resting: overBudget()
    })
  };
}
