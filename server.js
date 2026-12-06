const express = require('express');
const cors = require('cors');
const path = require('path');
const rateLimit = require('express-rate-limit');
const config = require('./src/config');
const authRouter = require('./src/routes/auth.routes');
const uploadsRouter = require('./src/routes/uploads.routes');
const publicRouter = require('./src/routes/public.routes');
const analyticsRouter = require('./src/routes/analytics.routes');
const publicationsRouter = require('./src/routes/publications.routes');
const adminRouter = require('./src/routes/admin.routes');
const storageService = require('./src/services/storage/storage.service');
const db = require('./src/db/database');
const fs = require('fs');

const app = express();

// Trust proxy for Railway / Cloud reverse proxy deployments
app.set('trust proxy', 1);

// Enable CORS for all frontends (Blogger domain + localhost + Windows App + Standalone Viewer)
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key', 'Range']
}));

app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// Rate Limiter for Authentication Endpoints (Brute-force protection)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per 15 min per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts from this IP. Please try again in 15 minutes.'
    }
  }
});

// Serve Admin UI
app.use('/admin', express.static(path.join(__dirname, 'src/public/admin')));

// Serve Standalone Viewer Static Assets
app.use('/viewer', express.static(path.join(__dirname, 'src/public/viewer')));

// Serve Local Storage files (for dev/local fallback)
app.use('/api/storage', express.static(config.storage.localStorageDir));

// Standalone Public Viewer Route (/view/:publicationId)
// The page is filled in on the server with the flipbook's title, description
// and cover, so link previews on WhatsApp, Facebook, X and LinkedIn look right
// (their crawlers don't run JavaScript).
const viewerTemplatePath = path.join(__dirname, 'src/public/viewer/index.html');
let viewerTemplate = null;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildViewerMeta(req, publicationId) {
  const origin = `${req.protocol}://${req.get('host')}`;
  const pageUrl = `${origin}/view/${encodeURIComponent(publicationId)}`;
  let pub = null;
  try { pub = db.getPublicationById(publicationId); } catch (e) {}

  const isPublicish = pub && (pub.visibility === 'PUBLIC' || pub.visibility === 'UNLISTED' || !pub.visibility);
  const isProtected = pub && pub.visibility === 'PASSWORD_PROTECTED';

  let title = 'FlipView PDF — Interactive 3D Flipbook Reader';
  let description = 'Read digital magazines, brochures, portfolios, catalogs, and reports in an interactive 3D flipbook viewer powered by FlipView.';
  let image = `${origin}/viewer/og-default.png`;
  let robots = 'noindex';

  if (isPublicish) {
    title = `${pub.title || 'Digital Publication'} — FlipView`;
    const desc = String(pub.description || '').replace(/\s+/g, ' ').trim();
    const pages = pub.page_count ? `${pub.page_count}-page ` : '';
    description = desc
      ? (desc.length > 200 ? `${desc.slice(0, 197)}...` : desc)
      : `Read this ${pages}${(pub.category || 'flipbook').toLowerCase()} as an interactive flipbook${pub.author ? ` by ${pub.author}` : ''}.`;
    image = `${origin}/api/public/${encodeURIComponent(pub.id)}/share-image`;
    robots = pub.visibility === 'UNLISTED' ? 'noindex, follow' : 'index, follow';
  } else if (isProtected) {
    title = 'Protected flipbook — FlipView';
    description = 'This flipbook is password protected. Open the link and enter the password to read it.';
  }

  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<link rel="canonical" href="${escapeHtml(pageUrl)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="FlipView" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(isPublicish ? `Cover of ${pub.title || 'the flipbook'}` : 'FlipView flipbook')}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`
  ];
  if (isPublicish) {
    tags.push(`<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'CreativeWork',
      name: pub.title || 'Digital Publication',
      description,
      url: pageUrl,
      image,
      author: pub.author ? { '@type': 'Person', name: pub.author } : undefined,
      numberOfPages: pub.page_count || undefined,
      datePublished: pub.published_at || pub.created_at || undefined
    }).replace(/</g, '\\u003c')}</script>`);
  }
  return tags.join('\n  ');
}

app.get('/view/:publicationId*', (req, res) => {
  try {
    if (!viewerTemplate || process.env.NODE_ENV !== 'production') {
      viewerTemplate = fs.readFileSync(viewerTemplatePath, 'utf8');
    }
    const start = viewerTemplate.indexOf('<!--FV_META_START-->');
    const end = viewerTemplate.indexOf('<!--FV_META_END-->');
    if (start === -1 || end === -1) return res.sendFile(viewerTemplatePath);
    const html = viewerTemplate.slice(0, start) + buildViewerMeta(req, req.params.publicationId) +
      viewerTemplate.slice(end + '<!--FV_META_END-->'.length);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(html);
  } catch (err) {
    console.warn('[Viewer Meta]', err.message);
    return res.sendFile(viewerTemplatePath);
  }
});

// "Made with FlipView" landing page for readers who want to create their own
app.get('/get', (req, res) => {
  res.sendFile(path.join(__dirname, 'src/public/get/index.html'));
});
app.use('/get', express.static(path.join(__dirname, 'src/public/get')));

// Privacy Policy & Terms of Service for Microsoft Store verification
app.get(['/privacy', '/terms'], (req, res) => {
  res.sendFile(path.join(__dirname, 'src/public/privacy/index.html'));
});

// API Routes
app.use('/api/auth', authLimiter, authRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/public', publicRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/publications', publicationsRouter);
app.use('/api', publicationsRouter); // Backward compatibility for /api/upload-chunk, /api/finalize-upload, /api/upload
app.use('/api/admin', adminRouter);

// Health Check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'FlipView Core API',
    version: '4.0.0',
    phase: 'Phase 4: Standalone Public FlipView Viewer & Public Publication API',
    storage: storageService.isR2Configured ? 'cloudflare_r2' : 'local_disk',
    timestamp: new Date().toISOString()
  });
});

app.get('/', (req, res) => {
  res.redirect('/admin');
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Global Error Middleware]', err);
  res.status(err.status || 500).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || 'An unexpected server error occurred.'
    }
  });
});

const backupService = require('./src/services/backup/backup.service');

async function startServer() {
  try {
    console.log('[Server] Initializing database & syncing from Cloudflare R2...');
    await db.initializeDatabase();
    console.log('[Server] Database initialized successfully.');

    // Start automated daily database backup scheduler (Local Disk + Cloudflare R2)
    backupService.startDailyScheduler();
  } catch (err) {
    console.warn('[Server] Database initialization warning:', err.message);
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`\n========================================================`);
    console.log(`🚀 FlipView Production Core API running on port ${config.port}`);
    console.log(`🌐 Admin Dashboard : http://localhost:${config.port}/admin`);
    console.log(`🔐 Auth API        : http://localhost:${config.port}/api/auth`);
    console.log(`📤 Uploads API     : http://localhost:${config.port}/api/uploads`);
    console.log(`📦 Storage Engine  : ${storageService.isR2Configured ? 'Cloudflare R2 (' + config.storage.bucketName + ')' : 'Local Disk Fallback'}`);
    console.log(`📰 Blogger Blog ID : ${config.blogger.blogId}`);
    console.log(`========================================================\n`);
  });

  server.keepAliveTimeout = 120000;
  server.headersTimeout = 120000;
}

startServer();

module.exports = app;
