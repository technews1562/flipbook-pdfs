const db = require('../db/database');

/**
 * Helper to fetch user's active plan
 */
function getUserPlan(user) {
  if (!user || !user.plan_id) return db.getPlanById('free');
  return db.getPlanById(user.plan_id);
}

// Free-trial rules. The Store does not reliably report whether an add-on license is
// in its trial, so the trial is modelled as the first TRIAL_DAYS after an account's
// subscription to a trial-enabled product starts (the Store always begins an
// eligible purchase with the trial).
const TRIAL_PRODUCT_IDS = ['9PMKF68672HQ']; // Pro Annual
const TRIAL_DAYS = 7;
const TRIAL_PUBLICATION_LIMIT = 5;

function getTrialInfo(user) {
  if (!user || user.subscription_status !== 'ACTIVE' || !user.subscription_started_at) return { inTrial: false };
  if (!TRIAL_PRODUCT_IDS.includes(String(user.store_product_id || '').toUpperCase())) return { inTrial: false };
  const started = Date.parse(user.subscription_started_at);
  if (Number.isNaN(started)) return { inTrial: false };
  const endsAt = started + TRIAL_DAYS * 24 * 60 * 60 * 1000;
  if (Date.now() >= endsAt) return { inTrial: false };
  return { inTrial: true, endsAt: new Date(endsAt).toISOString(), publicationLimit: TRIAL_PUBLICATION_LIMIT };
}

/**
 * Effective max publications for a user, including the trial cap.
 */
function getEffectiveMaxPublications(user, plan) {
  const max = plan.max_publications;
  const trial = getTrialInfo(user);
  if (!trial.inTrial) return max;
  return max === -1 ? trial.publicationLimit : Math.min(max, trial.publicationLimit);
}

/**
 * Middleware: Check if user has reached their maximum allowed active publications
 */
function checkPublicationLimit(req, res, next) {
  if (!req.user) return next();
  if (req.user.role === 'ADMIN') return next();

  const user = db.getUserById(req.user.id);
  const plan = getUserPlan(user);

  if (plan.max_publications !== -1 && (user.publication_count || 0) >= plan.max_publications) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'PUBLICATION_LIMIT_REACHED',
        message: `You have reached your limit of ${plan.max_publications} publications on the ${plan.name} plan. Please upgrade to Pro for higher limits.`,
        currentCount: user.publication_count,
        maxAllowed: plan.max_publications,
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
  getEffectiveMaxPublications,
  TRIAL_PUBLICATION_LIMIT,
  checkPublicationLimit,
  checkStorageQuota,
  checkPdfSizeLimit,
  requirePlanFeature
};
