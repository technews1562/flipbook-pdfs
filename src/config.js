const path = require('path');
require('dotenv').config();
const crypto = require('crypto');

// Secrets must come from the environment. When one is missing we fall back to a
// random per-process value (never a value committed to this public repo).
function secretFromEnv(name) {
  const v = process.env[name];
  if (v) return v;
  console.warn(`[config] ${name} is not set; using a random per-process value.`);
  return crypto.randomBytes(48).toString('hex');
}


module.exports = {
  port: parseInt(process.env.PORT, 10) || 8080,
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.APP_URL || 'http://localhost:8080',
  publicViewerBaseUrl: (process.env.PUBLIC_VIEWER_BASE_URL || process.env.APP_URL || 'https://flipviewpdf.com').replace(/\/+$/, ''),

  getPublicViewerUrl(publicationId) {
    const base = (process.env.PUBLIC_VIEWER_BASE_URL || process.env.APP_URL || 'https://flipviewpdf.com').replace(/\/+$/, '');
    return `${base}/view/${publicationId}`;
  },

  // Database
  databaseUrl: process.env.DATABASE_URL || path.join(__dirname, '../../data/flipview.db'),

  // Cloudflare R2 / S3 Storage
  storage: {
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucketName: process.env.R2_BUCKET_NAME || 'flipview-pdfs',
    publicUrl: (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, ''),
    endpoint: process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : ''),
    localStorageDir: path.join(__dirname, '../../data/uploads')
  },

  // Google Blogger Integration
  blogger: {
    blogId: process.env.BLOGGER_BLOG_ID || process.env.BLOG_ID || '5830475951713053686',
    blogDomain: process.env.BLOG_DOMAIN || 'flipviewpdf.blogspot.com',
    clientId: process.env.BLOGGER_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.BLOGGER_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '',
    refreshToken: process.env.BLOGGER_REFRESH_TOKEN || process.env.GOOGLE_REFRESH_TOKEN || '',
    accessToken: process.env.BLOGGER_ACCESS_TOKEN || '',
    resendApiKey: process.env.RESEND_API_KEY || '',
    postEmail: process.env.BLOGGER_POST_EMAIL || '',
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: parseInt(process.env.SMTP_PORT, 10) || 587,
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || ''
  },

  // Email Notification Settings
  email: {
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: parseInt(process.env.SMTP_PORT, 10) || 587,
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    resendApiKey: process.env.RESEND_API_KEY || '',
    fromAddress: process.env.EMAIL_FROM || '"FlipView" <no-reply@flipviewpdf.com>'
  },

  // Admin Security
  adminApiKey: process.env.ADMIN_API_KEY || '',
  adminEmail: process.env.ADMIN_EMAIL || 'technews1562@gmail.com',
  // No default: without ADMIN_PASSWORD_HASH, password sign-in for the master admin is disabled.
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',

  // JWT Authentication
  jwt: {
    secret: secretFromEnv('JWT_SECRET'),
    refreshSecret: secretFromEnv('JWT_REFRESH_SECRET'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresInDays: parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS, 10) || 30
  },

  // Upload Settings
  upload: {
    chunkSize: parseInt(process.env.UPLOAD_CHUNK_SIZE, 10) || 2097152, // 2 MB standard chunk
    sessionTtlMinutes: parseInt(process.env.UPLOAD_SESSION_TTL_MINUTES, 10) || 30,
    tempDir: process.env.UPLOAD_TEMP_DIR || path.join(__dirname, '../../data/tmp_uploads')
  },

  // Legacy Migration Settings
  legacyGithub: {
    repo: process.env.GITHUB_REPO || 'technews1562/flipbook-pdfs',
    token: process.env.GITHUB_TOKEN || ''
  }
};

