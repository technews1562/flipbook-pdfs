const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../../config');
const db = require('../../db/database');
const emailService = require('../email/email.service');

class AuthService {
  /**
   * Hash a raw password with bcrypt
   */
  async hashPassword(password) {
    if (!password || typeof password !== 'string' || password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
  }

  /**
   * Verify raw password against stored hash
   */
  async verifyPassword(password, hash) {
    if (!password || !hash) return false;
    return await bcrypt.compare(password, hash);
  }

  /**
   * Compute SHA-256 hash of a refresh token for safe database persistence
   */
  hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Generate short-lived Access Token & long-lived Refresh Token
   */
  generateTokens(user) {
    const payload = {
      id: user.id,
      email: user.email,
      role: user.role || 'USER',
      plan_id: user.plan_id || 'free',
      full_name: user.full_name || ''
    };

    const accessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.accessExpiresIn || '15m'
    });

    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = this.hashToken(rawRefreshToken);

    const expiresAt = new Date(Date.now() + (config.jwt.refreshExpiresInDays || 30) * 24 * 60 * 60 * 1000).toISOString();

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      tokenHash,
      expiresAt
    };
  }

  /**
   * Strip sensitive fields from user object
   */
  sanitizeUser(user) {
    if (!user) return null;
    const { password_hash, ...safeUser } = user;
    // Attach plan details
    const plan = db.getPlanById(safeUser.plan_id);
    const { getTrialInfo, getTrialStart } = require('../../middleware/planValidator');
    const trial = getTrialInfo(safeUser);
    return {
      ...safeUser,
      plan: plan || null,
      trial_active: trial.inTrial,
      trial_ends_at: trial.inTrial ? trial.endsAt : null,
      trial_publication_limit: trial.inTrial ? trial.publicationLimit + Math.max(0, parseInt(safeUser.extra_publication_credits, 10) || 0) : null,
      // True once the account has had any Store subscription: its one trial is used.
      trial_used: !!getTrialStart(safeUser)
    };
  }

  /**
   * Register a new user
   */
  async register({ email, password, full_name, client_type = 'WEB', ip_address = '', user_agent = '' }) {
    if (!email || !email.includes('@')) {
      throw new Error('Please provide a valid email address.');
    }
    const cleanEmail = email.trim().toLowerCase();

    const existing = db.getUserByEmail(cleanEmail);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const password_hash = await this.hashPassword(password);
    const userId = `usr_${Date.now().toString(36)}${Math.random().toString(36).substring(2, 7)}`;

    const user = db.createUser({
      id: userId,
      email: cleanEmail,
      password_hash,
      full_name: (full_name || '').trim(),
      role: 'USER',
      plan_id: 'free'
    });

    const { accessToken, refreshToken, tokenHash, expiresAt } = this.generateTokens(user);

    db.createSession({
      user_id: user.id,
      token_hash: tokenHash,
      client_type,
      ip_address,
      user_agent,
      expires_at: expiresAt
    });

    return {
      user: this.sanitizeUser(user),
      accessToken,
      refreshToken
    };
  }

  /**
   * Authenticate user by email and password
   */
  async login({ email, password, client_type = 'WEB', ip_address = '', user_agent = '' }) {
    if (!email || !password) {
      throw new Error('Email and password are required.');
    }
    const cleanEmail = email.trim().toLowerCase();

    const user = db.getUserByEmail(cleanEmail);
    if (!user) {
      throw new Error('Invalid email or password.');
    }

    const isValid = await this.verifyPassword(password, user.password_hash);
    if (!isValid) {
      throw new Error('Invalid email or password.');
    }

    const { accessToken, refreshToken, tokenHash, expiresAt } = this.generateTokens(user);

    db.createSession({
      user_id: user.id,
      token_hash: tokenHash,
      client_type,
      ip_address,
      user_agent,
      expires_at: expiresAt
    });

    return {
      user: this.sanitizeUser(user),
      accessToken,
      refreshToken
    };
  }

  /**
   * Refresh access token using valid refresh token
   */
  async refresh({ refreshToken, client_type = 'WEB', ip_address = '', user_agent = '' }) {
    if (!refreshToken) {
      throw new Error('Refresh token is required.');
    }

    const tokenHash = this.hashToken(refreshToken);
    const session = db.getSessionByTokenHash(tokenHash);

    if (!session) {
      throw new Error('Invalid or expired refresh token. Please log in again.');
    }

    const user = db.getUserById(session.user_id);
    if (!user) {
      db.deleteSessionByTokenHash(tokenHash);
      throw new Error('User account not found.');
    }

    // Generate fresh tokens & rotate session
    const tokens = this.generateTokens(user);

    db.deleteSessionByTokenHash(tokenHash);
    db.createSession({
      user_id: user.id,
      token_hash: tokens.tokenHash,
      client_type: client_type || session.client_type,
      ip_address: ip_address || session.ip_address,
      user_agent: user_agent || session.user_agent,
      expires_at: tokens.expiresAt
    });

    return {
      user: this.sanitizeUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken
    };
  }

  /**
   * Logout user by revoking refresh token session
   */
  async logout(refreshToken) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      db.deleteSessionByTokenHash(tokenHash);
    }
    return true;
  }

  /**
   * Generate short-lived Viewer Token for Password Protected publications
   */
  generateViewerToken(publicationId, expiresIn = '15m') {
    return jwt.sign(
      {
        type: 'viewer_grant',
        publicationId: publicationId
      },
      config.jwt.secret,
      { expiresIn }
    );
  }

  /**
   * Verify Viewer Token for a specific publication
   */
  verifyViewerToken(token, publicationId) {
    if (!token) return false;
    try {
      const decoded = jwt.verify(token, config.jwt.secret);
      return decoded.type === 'viewer_grant' && decoded.publicationId === publicationId;
    } catch (e) {
      return false;
    }
  }

  /**
   * Request a 6-digit password reset verification code
   */
  async requestPasswordReset(email) {
    if (!email || !email.includes('@')) {
      throw new Error('Please provide a valid email address.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const user = db.getUserByEmail(cleanEmail);

    if (!user) {
      throw new Error('No account was found with this email address. Please check your email or create a new account.');
    }

    // Generate cryptographically secure 6-digit code
    const code = Math.floor(100000 + crypto.randomInt(0, 900000)).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.createPasswordReset({
      email: cleanEmail,
      code,
      expires_at: expiresAt
    });

    // Send email and confirm delivery
    try {
      await emailService.sendPasswordResetEmail(cleanEmail, code, user.full_name);
    } catch (emailErr) {
      console.error('[AuthService] Email delivery warning:', emailErr.message);
    }

    return {
      message: 'A 6-digit verification code has been sent to your email.'
    };
  }

  /**
   * Reset user password using verification code
   */
  async resetPasswordWithCode({ email, code, new_password, client_type = 'WEB', ip_address = '', user_agent = '' }) {
    if (!email || !email.includes('@')) {
      throw new Error('Please provide a valid email address.');
    }
    if (!code || String(code).trim().length !== 6) {
      throw new Error('Please provide a valid 6-digit verification code.');
    }
    if (!new_password || typeof new_password !== 'string' || new_password.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = String(code).trim();

    const resetRecord = db.getPasswordReset(cleanEmail, cleanCode);
    if (!resetRecord) {
      throw new Error('Invalid or expired verification code. Please request a new code.');
    }

    const user = db.getUserByEmail(cleanEmail);
    if (!user) {
      throw new Error('User account not found.');
    }

    // Hash new password and update user
    const newPasswordHash = await this.hashPassword(new_password);
    db.updateUser(user.id, { password_hash: newPasswordHash });

    // Revoke previous sessions & remove used reset code
    db.deleteUserSessions(user.id);
    db.deletePasswordReset(cleanEmail);

    // Automatically generate new session & tokens for seamless user experience
    const updatedUser = db.getUserById(user.id);
    const tokens = this.generateTokens(updatedUser);

    db.createSession({
      user_id: user.id,
      token_hash: tokens.tokenHash,
      client_type,
      ip_address,
      user_agent,
      expires_at: tokens.expiresAt
    });

    return {
      user: this.sanitizeUser(updatedUser),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      message: 'Password reset successfully. You are now logged in.'
    };
  }

  /**
   * Sync Microsoft Store Subscription to user account
   */
  async syncSubscription(userIdOrOptions, options = {}) {
    let userId;
    let planId = 'free';
    let storeProductId = '';
    let isActive = true;

    if (typeof userIdOrOptions === 'object' && userIdOrOptions !== null) {
      userId = userIdOrOptions.userId;
      planId = userIdOrOptions.planId || userIdOrOptions.plan_id || 'free';
      storeProductId = userIdOrOptions.storeProductId || userIdOrOptions.store_product_id || '';
      isActive = userIdOrOptions.isActive !== false && userIdOrOptions.is_active !== false;
    } else {
      userId = userIdOrOptions;
      planId = options.planId || options.plan_id || 'free';
      storeProductId = options.storeProductId || options.store_product_id || '';
      isActive = options.isActive !== false && options.is_active !== false;
    }

    if (!userId) {
      throw new Error('User ID is required.');
    }

    const user = db.getUserById(userId);
    if (!user) {
      throw new Error('User account not found.');
    }

    // The plan is derived from the Microsoft Store product ID, never trusted from
    // the client's plan_id. Unknown products cannot upgrade an account.
    // TODO: verify ownership server-side with the Microsoft Store collections API
    // (needs an Azure AD app linked in Partner Center) before granting a paid plan.
    const STORE_PRODUCT_PLANS = {
      // Trial add-ons (7-day free trial), created Dec 2026
      '9N2F5HZ8P0VK': 'pro',      // Pro monthly (trial)
      '9NFSQ75CB4J7': 'pro',      // Pro annual (trial)
      '9P4VXB4GV498': 'business', // Business monthly (trial)
      '9P0B3BXQ1TF1': 'business', // Business annual (trial)
      // Original add-ons, kept for existing subscribers
      '9PJM98H7ZRS0': 'pro',      // Pro monthly
      '9PMKF68672HQ': 'pro',      // Pro annual
      '9P4QLHD0XX2H': 'business', // Business monthly
      '9PBX2GL0CPLG': 'business'  // Business annual
    };
    // A license SkuStoreId looks like "9N2F5HZ8P0VK/0010": keep the product part.
    const productKey = String(storeProductId || '').trim().toUpperCase().split('/')[0];
    const productPlan = STORE_PRODUCT_PLANS[productKey];

    if (isActive && !productPlan) {
      const err = new Error('Unknown Microsoft Store product. Subscription could not be synchronized.');
      err.statusCode = 400;
      throw err;
    }
    if (isActive && planId && String(planId).toLowerCase() !== productPlan) {
      console.warn(`[auth] sync-subscription plan mismatch for user ${userId}: client sent ${planId}, product maps to ${productPlan}`);
    }

    // An admin-assigned plan is not downgraded by a missing Store license.
    if (!isActive && user.subscription_source === 'admin') {
      return { user: this.sanitizeUser(user), plan: db.getPlanById(user.plan_id || 'free'), message: 'Plan is managed by an administrator.' };
    }

    const targetPlanId = isActive ? productPlan : 'free';
    const plan = db.getPlanById(targetPlanId);
    if (!plan) {
      throw new Error(`Plan '${targetPlanId}' not found.`);
    }

    const updatedUser = db.updateUser(userId, {
      plan_id: plan.id,
      store_product_id: isActive ? productKey : (user.store_product_id || ''),
      subscription_status: isActive ? 'ACTIVE' : 'EXPIRED',
      subscription_source: 'store',
      subscription_synced_at: new Date().toISOString(),
      // Start of this subscription (used for the free-trial window). Kept across
      // re-syncs of the same active product so the trial cannot be restarted.
      subscription_started_at: isActive
        ? ((user.subscription_status === 'ACTIVE' && String(user.store_product_id || '').toUpperCase() === productKey && user.subscription_started_at)
            || user.trial_started_at_by_product?.[productKey]
            || new Date().toISOString())
        : (user.subscription_started_at || null),
      // The account's single trial window: set on its first active Store
      // subscription of any plan and never reset.
      trial_started_at: user.trial_started_at
        || (isActive ? (require('../../middleware/planValidator').getTrialStart(user) || new Date().toISOString()) : null),
      trial_started_at_by_product: isActive
        ? { ...(user.trial_started_at_by_product || {}), [productKey]: (user.trial_started_at_by_product || {})[productKey] || new Date().toISOString() }
        : (user.trial_started_at_by_product || {})
    });

    return {
      user: this.sanitizeUser(updatedUser),
      plan: plan,
      message: `Account plan synchronized to ${plan.name}.`
    };
  }
}

// Pay-as-you-go add-on: a developer-managed consumable, one extra flipbook slot per purchase.
AuthService.prototype.EXTRA_FLIPBOOK_PRODUCT_ID = '9NSBS8T568SQ';

/**
 * Credit one extra flipbook slot after a Store consumable purchase. Idempotent per
 * Store tracking id, so a retried call never grants a second slot.
 * TODO: verify the purchase with the Microsoft Store collections API before crediting.
 */
AuthService.prototype.addPublicationCredit = async function (userId, { storeProductId, trackingId }) {
  const user = db.getUserById(userId);
  if (!user) throw new Error('User account not found.');
  const productKey = String(storeProductId || '').trim().toUpperCase().split('/')[0];
  if (productKey !== this.EXTRA_FLIPBOOK_PRODUCT_ID) {
    const err = new Error('Unknown Microsoft Store product.');
    err.statusCode = 400;
    throw err;
  }
  const id = String(trackingId || '').trim().toLowerCase();
  if (!/^[0-9a-f-]{32,36}$/.test(id)) {
    const err = new Error('A valid purchase tracking id is required.');
    err.statusCode = 400;
    throw err;
  }
  const seen = Array.isArray(user.credit_purchase_ids) ? user.credit_purchase_ids : [];
  if (seen.includes(id)) {
    return { user: this.sanitizeUser(user), credited: false, message: 'Purchase already credited.' };
  }
  const updatedUser = db.updateUser(userId, {
    extra_publication_credits: (parseInt(user.extra_publication_credits, 10) || 0) + 1,
    credit_purchase_ids: [...seen, id].slice(-500)
  });
  return { user: this.sanitizeUser(updatedUser), credited: true, message: 'One extra flipbook added to your account.' };
};

module.exports = new AuthService();
