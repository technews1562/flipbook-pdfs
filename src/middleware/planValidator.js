const db = require('../db/database');

/**
 * Helper to fetch user's active plan
 */
function getUserPlan(user) {
  if (!user || !user.plan_id) return db.getPlanById('free');
  return db.getPlanById(user.plan_id);
}

// Free-trial rules. Every paid add-on (Pro and Business, monthly and annual) can
// carry a 7-day Store trial. The Store does not reliably report whether a license
// is in its trial, so the trial is modelled per account: the first TRIAL_DAYS after
// the account's FIRST Store subscription of any plan. An account gets one trial
// window only; switching or re-subscribing never starts a new one. The app also
// stops offering trial SKUs once trial_used is true.
const TRIAL_PRODUCT_IDS = [
  '9N2F5HZ8P0VK', '9NFSQ75CB4J7', '9P4VXB4GV498', '9P0B3BXQ1TF1', // trial add-ons (Dec 2026)
  '9PJM98H7ZRS0', '9PMKF68672HQ', '9P4QLHD0XX2H', '9PBX2GL0CPLG'  // original add-ons
];
const TRIAL_DAYS = 7;
const TRIAL_PUBLICATION_LIMIT = 5;

/**
 * When the account's one trial window started, or null if it never subscribed.
 */
function getTrialStart(user) {
  if (!user) return null;
  if (user.trial_started_at) return user.trial_started_at;
  const starts = Object.values(user.trial_started_at_by_product || {})
    .map((v) => Date.parse(v))
    .filter((t) => !Number.isNaN(t));
  if (starts.length) return new Date(Math.min(...starts)).toISOString();
  return user.subscription_started_at || null;
}

function getTrialInfo(user) {
  if (!user || user.subscription_status !== 'ACTIVE' || user.subscription_source === 'admin') return { inTrial: false };
  if (!TRIAL_PRODUCT_IDS.includes(String(user.store_product_id || '').toUpperCase())) return { inTrial: false };
  const started = Date.parse(getTrialStart(user) || '');
  if (Number.isNaN(started)) return { inTrial: false };
  const endsAt = started + TRIAL_DAYS * 24 * 60 * 60 * 1000;
  if (Date.now() >= endsAt) return { inTrial: false };
  return { inTrial: true, endsAt: new Date(endsAt).toISOString(), publicationLimit: TRIAL_PUBLICATION_LIMIT };
}

/**
 * Effective max publications for a user, including the trial cap.
 */
function getEffectiveMaxPublications(user, plan) {
  // Pay-as-you-go: each "One Extra Flipbook" purchase adds a permanent slot.
  const credits = Math.max(0, parseInt(user && user.extra_publication_credits, 10) || 0);
  // Credits are added after the trial cap so a bought slot always counts, even during the trial.
  const base = plan.max_publications;
  const trial = getTrialInfo(user);
  if (!trial.inTrial) return base === -1 ? -1 : base + credits;
  const capped = base === -1 ? trial.publicationLimit : Math.min(base, trial.publicationLimit);
  return capped + credits;
}

/**
 * Middleware: Check if user has reached their maximum allowed active publications
 */
function checkPublicationLimit(req, res, next) {
  if (!req.user) return next();
  if (req.user.role === 'ADMIN') return next();

  const user = db.getUserById(req.user.id);
  const plan = getUserPlan(user);
  const maxAllowed = getEffectiveMaxPublications(user, plan);

  if (maxAllowed !== -1 && (user.publication_count || 0) >= maxAllowed) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'PUBLICATION_LIMIT_REACHED',
        message: `You have reached your limit of ${maxAllowed} publications on the ${plan.name} plan. Please upgrade to Pro for higher limits.`,
        currentCount: user.publication_count,
        maxAllowed,
        plan: plan.name
      }
    });
  }

  return next();
}

/**
 * Middleware: Check if upload will exceed user's allocated storage quota
 */
function checkStorageQuota(req, res, next) {
  if (!req.user) return next();
  if (req.user.role === 'ADMIN') return next();

  const user = db.getUserById(req.user.id);
  const plan = getUserPlan(user);
  const incomingSize = req.file ? req.file.size : (req.body.fileSize ? parseInt(req.body.fileSize, 10) : 0);

  if ((user.storage_used_bytes || 0) + incomingSize > plan.max_storage_bytes) {
    const usedMb = ((user.storage_used_bytes || 0) / (1024 * 1024)).toFixed(1);
    const maxMb = (plan.max_storage_bytes / (1024 * 1024)).toFixed(1);
    return res.status(403).json({
      success: false,
      error: {
        code: 'STORAGE_QUOTA_EXCEEDED',
        message: `Uploading this file exceeds your storage limit (${usedMb} MB used of ${maxMb} MB). Please upgrade your plan.`,
        storageUsedBytes: user.storage_used_bytes,
        maxStorageBytes: plan.max_storage_bytes,
        plan: plan.name
      }
    });
  }

  return next();
}

/**
 * Middleware: Check single PDF upload file size limit against plan
 */
function checkPdfSizeLimit(req, res, next) {
  if (!req.user) return next();
  if (req.user.role === 'ADMIN') return next();

  const plan = getUserPlan(req.user);
  const fileSize = req.file ? req.file.size : (req.body.fileSize ? parseInt(req.body.fileSize, 10) : 0);

  if (fileSize > plan.max_pdf_size_bytes) {
    const maxMb = (plan.max_pdf_size_bytes / (1024 * 1024)).toFixed(0);
    return res.status(413).json({
      success: false,
      error: {
        code: 'FILE_TOO_LARGE_FOR_PLAN',
        message: `This PDF exceeds the maximum file size limit of ${maxMb} MB for the ${plan.name} plan.`,
        maxPdfSizeBytes: plan.max_pdf_size_bytes,
        plan: plan.name
      }
    });
  }

  return next();
}

/**
 * Middleware Factory: Enforce plan-gated features (e.g. password protection, custom branding)
 */
function requirePlanFeature(featureKey) {
  return (req, res, next) => {
    if (!req.user) return next();
    if (req.user.role === 'ADMIN') return next();

    const plan = getUserPlan(req.user);
    if (!plan[featureKey]) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FEATURE_NOT_IN_PLAN',
          message: `The feature "${featureKey}" is not included in your ${plan.name} plan. Please upgrade to unlock this feature.`,
          feature: featureKey,
          plan: plan.name
        }
      });
    }

    return next();
  };
}

module.exports = {
  getUserPlan,
  getTrialInfo,
  getTrialStart,
  getEffectiveMaxPublications,
  TRIAL_PUBLICATION_LIMIT,
  checkPublicationLimit,
  checkStorageQuota,
  checkPdfSizeLimit,
  requirePlanFeature
};
