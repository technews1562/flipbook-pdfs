const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const config = require('../config');
const db = require('../db/database');
const authService = require('../services/auth/auth.service');
const storageService = require('../services/storage/storage.service');

// Rate limiting for password verification against brute force
const passwordVerifyLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 30, // 30 attempts per 5 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many password attempts. Please try again in 5 minutes.'
    }
  }
});

// -------------------------------------------------------------
// GET /api/public/:publicationId (Sanitized Reader Metadata DTO)
// -------------------------------------------------------------
router.get('/:publicationId', (req, res) => {
  try {
    const { publicationId } = req.params;
    const pub = db.getPublicationById(publicationId);

    if (!pub) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `Flipbook "${publicationId}" not found.`
        }
      });
    }

    // Enforce Visibility Rules
    if (pub.visibility === 'PRIVATE') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'PUBLICATION_PRIVATE',
          message: 'This flipbook is private.'
        }
      });
    }

    const publicDto = db.getPublicPublicationById(publicationId);

    return res.status(200).json({
      success: true,
      data: {
        publication: publicDto
      }
    });
  } catch (err) {
    console.error('[Public Metadata Error]', err);
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Unable to retrieve publication details.'
      }
    });
  }
});

// -------------------------------------------------------------
// POST /api/public/:publicationId/verify-password
// -------------------------------------------------------------
router.post('/:publicationId/verify-password', passwordVerifyLimiter, async (req, res) => {
  try {
    const { publicationId } = req.params;
    const { password } = req.body || {};

    const pub = db.getPublicationById(publicationId);
    if (!pub) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Flipbook not found.' }
      });
    }

    if (pub.visibility !== 'PASSWORD_PROTECTED') {
      return res.status(400).json({
        success: false,
        error: { code: 'NO_PASSWORD_REQUIRED', message: 'This publication is not password protected.' }
      });
    }

    if (!pub.password_hash) {
      // If marked protected but no hash set, allow access
      const token = authService.generateViewerToken(publicationId, '15m');
      return res.status(200).json({
        success: true,
        data: {
          viewerToken: token,
          expiresIn: 900,
          publicationId
        }
      });
    }

    if (!password || typeof password !== 'string') {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_PASSWORD', message: 'Incorrect password.' }
      });
    }

    const isValid = await authService.verifyPassword(password, pub.password_hash);
    if (!isValid) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_PASSWORD', message: 'Incorrect password.' }
      });
    }

    const viewerToken = authService.generateViewerToken(publicationId, '15m');

    return res.status(200).json({
      success: true,
      data: {
        viewerToken,
        expiresIn: 900,
        publicationId
      }
    });
  } catch (err) {
    console.error('[Password Verify Error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'An unexpected error occurred verifying password.' }
    });
  }
});

// -------------------------------------------------------------
// GET /api/public/:publicationId/pdf (CORS-enabled Range Streaming)
// -------------------------------------------------------------
router.all('/:publicationId/pdf', async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      return res.status(405).send('Method Not Allowed');
    }

    // CORS Headers for PDF.js canvas streaming
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Authorization, Content-Type, Accept');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, ETag, Last-Modified');

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }

    const { publicationId } = req.params;
    const pub = db.getPublicationById(publicationId);

    if (!pub) {
      return res.status(404).send('Flipbook not found');
    }

    // Enforce Visibility
    if (pub.visibility === 'PRIVATE') {
      return res.status(403).send('This publication is private.');
    }

    // Enforce Password Protection
    if (pub.visibility === 'PASSWORD_PROTECTED') {
      let token = req.query.token;
      if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        token = req.headers.authorization.substring(7);
      }

      const isAuthorized = authService.verifyViewerToken(token, publicationId);
      if (!isAuthorized) {
        return res.status(401).send('Viewer authorization token required for password protected publication.');
      }
    }

    // Enforce Download Setting
    if (req.query.download === '1' && pub.download_enabled === 0) {
      return res.status(403).send('Direct download is disabled for this publication.');
    }

    // Common PDF Streaming Headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    const isAttachment = req.query.download === '1' && pub.download_enabled !== 0;
    const disposition = isAttachment ? 'attachment' : 'inline';
    const filename = pub.pdf_filename || `${pub.id}.pdf`;
    res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(filename)}"`);

    // Cache headers
    if (pub.visibility === 'PASSWORD_PROTECTED' || pub.visibility === 'PRIVATE') {
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    }

    const range = req.headers.range;
    const streamResult = await storageService.getReadStream(pub.storage_key, range);

    if (streamResult.eTag) res.setHeader('ETag', streamResult.eTag);
    if (streamResult.lastModified) res.setHeader('Last-Modified', new Date(streamResult.lastModified).toUTCString());

    if (req.method === 'HEAD') {
      if (streamResult.contentLength) res.setHeader('Content-Length', streamResult.contentLength);
      return res.status(200).end();
    }

    if (streamResult.isRange && streamResult.contentRange) {
      res.setHeader('Content-Range', streamResult.contentRange);
      res.setHeader('Content-Length', streamResult.contentLength);
      res.status(206);
    } else {
      if (streamResult.contentLength) res.setHeader('Content-Length', streamResult.contentLength);
      res.status(200);
    }

    // Pipe stream to client
    streamResult.stream.on('error', (streamErr) => {
      console.warn('[PDF ReadStream Error]', streamErr.message);
      if (!res.headersSent) {
        res.status(500).send('Error streaming PDF');
      }
    });

    return streamResult.stream.pipe(res);
  } catch (err) {
    console.error('[Public PDF Stream Error]', err.message);
    if (!res.headersSent) {
      return res.status(500).send('Error retrieving PDF stream');
    }
  }
});

// -------------------------------------------------------------
// Cover helpers
// -------------------------------------------------------------
function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// SVG served from our own origin must never run script, even if its content
// came from a user (custom data: cover or a title in the placeholder).
function setSafeSvgHeaders(res) {
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function placeholderCoverSvg(title, category) {
  const safeTitle = escapeXml(String(title || 'Publication').slice(0, 30));
  const safeCategory = escapeXml(String(category || 'Magazine').toUpperCase().slice(0, 30));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="850" viewBox="0 0 600 850">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="600" height="850" fill="url(#g)"/>
  <rect x="30" y="30" width="540" height="790" fill="none" stroke="#38bdf8" stroke-width="2" stroke-opacity="0.3" rx="12"/>
  <text x="50" y="100" fill="#38bdf8" font-family="sans-serif" font-size="20" font-weight="bold" letter-spacing="3">${safeCategory}</text>
  <text x="50" y="180" fill="#ffffff" font-family="sans-serif" font-size="34" font-weight="bold">${safeTitle}</text>
  <text x="50" y="780" fill="#94a3b8" font-family="sans-serif" font-size="16">FLIPVIEW PDF READER</text>
</svg>`;
}

// Raster cover stored by the uploader (the Windows app sends webp or jpg)
async function findRasterCover(pub) {
  const base = `users/${pub.user_id}/publications/${pub.id}`;
  const candidates = [
    { key: `${base}/cover.webp`, type: 'image/webp' },
    { key: `${base}/cover.jpg`, type: 'image/jpeg' }
  ];
  for (const c of candidates) {
    try {
      if (await storageService.exists(c.key)) return c;
    } catch (e) {}
  }
  return null;
}

// -------------------------------------------------------------
// GET /api/public/:publicationId/cover (Cover Image Stream)
// -------------------------------------------------------------
router.get('/:publicationId/cover', async (req, res) => {
  try {
    const { publicationId } = req.params;
    const pub = db.getPublicationById(publicationId);

    if (!pub) {
      return res.status(404).send('Publication not found');
    }

    res.setHeader('Access-Control-Allow-Origin', '*');

    // The admin dashboard and the owner's app still show covers of private and
    // password-protected flipbooks, so serve them, but keep them out of shared
    // caches and search engines.
    if (pub.visibility === 'PRIVATE' || pub.visibility === 'PASSWORD_PROTECTED') {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }

    if (pub.cover_url) {
      if (pub.cover_url.startsWith('https://') || pub.cover_url.startsWith('http://')) {
        return res.redirect(302, pub.cover_url);
      }
      if (pub.cover_url.startsWith('data:image/svg+xml')) {
        const svgData = decodeURIComponent(pub.cover_url.split(',')[1] || '');
        setSafeSvgHeaders(res);
        return res.send(svgData);
      }
    }

    const raster = await findRasterCover(pub);
    if (raster) {
      const streamResult = await storageService.getReadStream(raster.key);
      res.setHeader('Content-Type', raster.type);
      return streamResult.stream.pipe(res);
    }

    const svgKey = `users/${pub.user_id}/publications/${pub.id}/cover.svg`;
    try {
      if (await storageService.exists(svgKey)) {
        const streamResult = await storageService.getReadStream(svgKey);
        setSafeSvgHeaders(res);
        return streamResult.stream.pipe(res);
      }
    } catch (e) {}

    setSafeSvgHeaders(res);
    return res.send(placeholderCoverSvg(pub.title, pub.category));
  } catch (err) {
    console.error('[Public Cover Stream Error]', err);
    return res.status(500).send('Error loading cover');
  }
});

// -------------------------------------------------------------
// GET /api/public/:publicationId/share-image
// Image for link previews (WhatsApp, Facebook, X, LinkedIn). Those apps
// don't show SVG, so fall back to a branded PNG when there's no raster cover.
// -------------------------------------------------------------
router.get('/:publicationId/share-image', async (req, res) => {
  const fallback = '/viewer/og-default.png';
  try {
    const pub = db.getPublicationById(req.params.publicationId);
    if (!pub || pub.visibility === 'PRIVATE' || pub.visibility === 'PASSWORD_PROTECTED') {
      return res.redirect(302, fallback);
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (pub.cover_url && /^https?:\/\/.+\.(png|jpe?g|webp)(\?|$)/i.test(pub.cover_url)) {
      return res.redirect(302, pub.cover_url);
    }
    const raster = await findRasterCover(pub);
    if (!raster) return res.redirect(302, fallback);
    const streamResult = await storageService.getReadStream(raster.key);
    res.setHeader('Content-Type', raster.type);
    return streamResult.stream.pipe(res);
  } catch (err) {
    return res.redirect(302, fallback);
  }
});

module.exports = router;
