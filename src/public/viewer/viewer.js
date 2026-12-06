/**
 * ==========================================================================
 * FLIPVIEW PDF STANDALONE VIEWER JAVASCRIPT ENGINE
 * HEYZINE-GRADE 3D PHYSICS, LIGHT THEME & AUTHENTIC SOUND SYSTEM
 * COMPLETE MOBILE RESPONSIVE ENGINE & INTERACTIVE ZOOM/PANNING
 * ==========================================================================
 */

(function () {
  'use strict';

  // --- State Variables ---
  let publicationId = '';
  let publicationData = null;
  let viewerToken = '';
  let currentPdfDoc = null;
  let currentActivePageFlip = null;
  let cachedPages = [];
  let currentZoom = 1.0;
  let soundEnabled = localStorage.getItem('fv_sound_enabled') !== 'false';
  let isDarkMode = localStorage.getItem('fv_theme') === 'dark';
  let autoplayTimer = null;
  let isAutoplaying = false;
  let toastTimeout = null;
  let viewEventRecorded = false;
  let lastPageTurnTime = 0;

  // Zoom & Pan State
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastTapTime = 0;

  // Pinch Zoom State
  let initialPinchDistance = null;
  let initialPinchZoom = 1.0;

  // Touch Swipe Page Turn State
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;

  // --- DOM Elements Cache ---
  const el = {};

  function cacheElements() {
    el.docTitle = document.getElementById('fvDocTitle');
    el.categoryPill = document.getElementById('fvCategoryPill');
    el.brandBadge = document.getElementById('fvBrandBadge');
    el.madeWith = document.getElementById('fvMadeWith');
    el.stage = document.getElementById('fvStage');
    el.viewport = document.getElementById('fvViewport');
    el.bookContainer = document.getElementById('fvBookContainer');
    el.prevArrow = document.getElementById('fvPrevArrow');
    el.nextArrow = document.getElementById('fvNextArrow');
    el.prevBtn = document.getElementById('fvPrevBtn');
    el.nextBtn = document.getElementById('fvNextBtn');
    el.firstBtn = document.getElementById('fvFirstBtn');
    el.lastBtn = document.getElementById('fvLastBtn');
    el.currentPage = document.getElementById('fvCurrentPage');
    el.totalPages = document.getElementById('fvTotalPages');
    el.scrubber = document.getElementById('fvScrubber');
    el.scrubberTooltip = document.getElementById('fvScrubberTooltip');
    el.zoomInBtn = document.getElementById('fvZoomInBtn');
    el.zoomOutBtn = document.getElementById('fvZoomOutBtn');
    el.zoomLevel = document.getElementById('fvZoomLevel');
    el.fullscreenBtn = document.getElementById('fvFullscreenBtn');
    el.autoplayBtn = document.getElementById('fvAutoplayBtn');
    el.soundBtn = document.getElementById('fvSoundBtn');
    el.themeToggleBtn = document.getElementById('fvThemeToggleBtn');
    el.thumbnailsBtn = document.getElementById('fvThumbnailsBtn');
    el.thumbnailsTray = document.getElementById('fvThumbnailsTray');
    el.thumbScroll = document.getElementById('fvThumbScroll');
    el.closeTrayBtn = document.getElementById('fvCloseTrayBtn');
    el.infoBtn = document.getElementById('fvInfoBtn');
    el.infoDrawer = document.getElementById('fvInfoDrawer');
    el.closeDrawerBtn = document.getElementById('fvCloseDrawerBtn');
    el.shareBtn = document.getElementById('fvShareBtn');
    el.shareModal = document.getElementById('fvShareModal');
    el.qrBtn = document.getElementById('fvQrBtn');
    el.qrModal = document.getElementById('fvQrModal');
    el.searchBtn = document.getElementById('fvSearchBtn');
    el.searchModal = document.getElementById('fvSearchModal');
    el.downloadBtn = document.getElementById('fvDownloadBtn');
    el.mobileMenuBtn = document.getElementById('fvMobileMenuBtn');
    el.mobileSheetModal = document.getElementById('fvMobileSheetModal');
    el.loader = document.getElementById('fvLoader');
    el.loaderTitle = document.getElementById('fvLoaderTitle');
    el.loaderDesc = document.getElementById('fvLoaderDesc');
    el.loaderFill = document.getElementById('fvLoaderFill');
    el.errorOverlay = document.getElementById('fvErrorOverlay');
    el.errorTitle = document.getElementById('fvErrorTitle');
    el.errorDesc = document.getElementById('fvErrorDesc');
    el.errorIcon = document.getElementById('fvErrorIcon');
    el.passwordPrompt = document.getElementById('fvPasswordPrompt') || document.getElementById('fvPasswordOverlay');
    el.passwordInput = document.getElementById('fvPasswordInput');
    el.passwordBtn = document.getElementById('fvPasswordBtn');
    el.passwordError = document.getElementById('fvPasswordError');
  }

  // --- Initialize Theme ---
  function applyTheme(dark) {
    isDarkMode = dark;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    localStorage.setItem('fv_theme', dark ? 'dark' : 'light');
    const sun = document.getElementById('fvThemeIconSun');
    const moon = document.getElementById('fvThemeIconMoon');
    if (sun && moon) {
      sun.style.display = dark ? 'none' : 'block';
      moon.style.display = dark ? 'block' : 'none';
    }
    const mobileThemeLabel = document.getElementById('fvMobileThemeLabel');
    if (mobileThemeLabel) {
      mobileThemeLabel.textContent = dark ? 'Theme: Dark' : 'Theme: Light';
    }
  }

  // --- Authentic Heyzine Real Sound System (flip-ct-sm, flip-ct-md, flip-ct-lg) ---
  const SOUND_URLS = [
    '/viewer/flip-ct-sm.mp3',
    '/viewer/flip-ct-md.mp3',
    '/viewer/flip-ct-lg.mp3'
  ];

  const audioBuffers = {};
  const html5AudioPool = {};
  let audioCtx = null;
  let audioUnlocked = false;

  // Initialize HTML5 Audio elements for each clip
  SOUND_URLS.forEach(url => {
    html5AudioPool[url] = [];
    for (let i = 0; i < 3; i++) {
      try {
        const a = new Audio(url);
        a.preload = 'auto';
        html5AudioPool[url].push(a);
      } catch (e) {}
    }
  });

  function initAudioEngine() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      // Pre-fetch and decode all 3 sound files into memory for 0ms latency
      SOUND_URLS.forEach(url => {
        if (!audioBuffers[url]) {
          fetch(url)
            .then(res => {
              if (!res.ok) throw new Error('Sound load error: ' + url);
              return res.arrayBuffer();
            })
            .then(buf => audioCtx.decodeAudioData(buf))
            .then(decoded => {
              audioBuffers[url] = decoded;
            })
            .catch(() => {});
        }
      });
    }
    audioUnlocked = true;
  }

  // Pre-unlock audio on user's first physical gesture anywhere on page
  const unlockAudio = () => {
    initAudioEngine();
    window.removeEventListener('click', unlockAudio);
    window.removeEventListener('touchstart', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
    window.removeEventListener('mousedown', unlockAudio);
    window.removeEventListener('pointerdown', unlockAudio);
  };
  window.addEventListener('click', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });
  window.addEventListener('mousedown', unlockAudio, { passive: true });
  window.addEventListener('pointerdown', unlockAudio, { passive: true });

  let soundTurnCount = 0;

  // Play Crisp Physical Paper Flip Audio (Heyzine Exact Sound)
  function playPaperSound(size = null) {
    if (!soundEnabled) return;
    const now = Date.now();
    if (now - lastPageTurnTime < 90) return; // Debounce
    lastPageTurnTime = now;

    try {
      initAudioEngine();

      // Choose sound: lg for long jumps/cover, or alternate sm and md for single page turns
      let soundUrl;
      if (size === 'lg') {
        soundUrl = '/viewer/flip-ct-lg.mp3';
      } else if (size === 'sm') {
        soundUrl = '/viewer/flip-ct-sm.mp3';
      } else {
        soundTurnCount++;
        soundUrl = soundTurnCount % 2 === 0 ? '/viewer/flip-ct-md.mp3' : '/viewer/flip-ct-sm.mp3';
      }

      // Priority 1: Web Audio Buffer (0ms instant playback, perfectly crisp)
      if (audioCtx && audioBuffers[soundUrl]) {
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffers[soundUrl];

        const gainNode = audioCtx.createGain();
        gainNode.gain.value = 0.92;

        source.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        source.start(0);
        return;
      }

      // Priority 2: HTML5 Audio Pool Fallback
      const pool = html5AudioPool[soundUrl] || html5AudioPool['/viewer/flip-ct-md.mp3'];
      if (pool && pool.length > 0) {
        const audio = pool.find(a => a.paused || a.ended) || pool[0];
        if (audio) {
          audio.currentTime = 0;
          audio.volume = 0.92;
          audio.play().catch(() => {});
        }
      }
    } catch (e) {
      // Audio autoplay restrictions
    }
  }

  function updateSoundUI() {
    const iconOn = document.getElementById('fvSoundIconOn');
    const iconOff = document.getElementById('fvSoundIconOff');
    if (iconOn && iconOff) {
      iconOn.style.display = soundEnabled ? 'block' : 'none';
      iconOff.style.display = soundEnabled ? 'none' : 'block';
    }
    const mobileSoundLabel = document.getElementById('fvMobileSoundLabel');
    if (mobileSoundLabel) {
      mobileSoundLabel.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
    }
  }

  // --- Helper: Script Loader ---
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.getAttribute('data-loaded') === 'true') return resolve();
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', (e) => reject(e));
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => { s.setAttribute('data-loaded', 'true'); resolve(); };
      s.onerror = (e) => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  // --- Helper: Extract Publication ID from URL ---
  function getPublicationIdFromUrl() {
    const pathname = window.location.pathname;
    const viewMatch = pathname.match(/\/view\/([^/?#]+)/i);
    if (viewMatch && viewMatch[1]) {
      return viewMatch[1];
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('id')) return params.get('id');
    if (params.get('doc')) return params.get('doc');

    const hash = window.location.hash;
    const hashDoc = hash.match(/#(?:doc=)?([^&]+)/);
    if (hashDoc && hashDoc[1]) {
      return hashDoc[1];
    }

    return null;
  }

  // --- Toast Notification ---
  function showToast(message) {
    const toast = document.getElementById('fvToast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toast.classList.remove('show');
    }, 2500);
  }

  // --- Analytics Dispatcher ---
  function sendAnalytics(eventType, pageNumber = null) {
    if (!publicationId) return;
    try {
      fetch('/api/analytics/view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          publicationId: publicationId,
          publication_id: publicationId,
          eventType: eventType,
          event_type: eventType,
          pageNumber: pageNumber,
          page_number: pageNumber,
          user_agent: navigator.userAgent,
          screen_res: `${window.screen.width}x${window.screen.height}`,
          referrer: document.referrer || 'direct'
        })
      }).catch(() => {});
    } catch (e) {}
  }


  // --- Growth: "Made with FlipView" funnel, end-of-book card, read depth ---
  const GET_PAGE_URL = '/get';
  let maxPageReached = 1;
  let readStartedAt = Date.now();
  let readDepthSent = false;
  let endCardShown = false;

  function creatorLandingUrl(source) {
    const params = new URLSearchParams({ ref: source });
    if (publicationId) params.set('pub', publicationId);
    return `${GET_PAGE_URL}?${params.toString()}`;
  }

  // Fire-and-forget event that survives the page being closed or navigated away
  function beaconEvent(eventType, pageNumber = null, extra = {}) {
    if (!publicationId) return;
    const payload = JSON.stringify(Object.assign({
      publicationId: publicationId,
      eventType: eventType,
      pageNumber: pageNumber,
      referrer: document.referrer || 'direct'
    }, extra));
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/analytics/event', new Blob([payload], { type: 'application/json' }))) return;
    } catch (e) {}
    try {
      fetch('/api/analytics/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
    } catch (e) {}
  }

  function setupBrandingLinks() {
    const wire = (node, source, eventType) => {
      if (!node) return;
      node.href = creatorLandingUrl(source);
      node.removeAttribute('target');
      node.addEventListener('click', () => beaconEvent(eventType, maxPageReached));
    };
    wire(el.brandBadge, 'viewer-badge', 'BADGE_CLICK');
    wire(el.madeWith, 'viewer-pill', 'BADGE_CLICK');
    wire(document.getElementById('fvEndCardCta'), 'viewer-end-card', 'END_CTA_CLICK');
  }

  function onReaderProgress(idx, numPages, singlePageMode) {
    const visibleLast = singlePageMode ? idx + 1 : Math.min(idx + 2, numPages);
    if (visibleLast > maxPageReached) maxPageReached = visibleLast;

    const atEnd = idx >= numPages - 1 || (!singlePageMode && idx >= numPages - 2);
    if (atEnd && numPages > 1) maybeShowEndCard();
  }

  function maybeShowEndCard() {
    if (endCardShown || !publicationData || !publicationData.hasBranding || isAutoplaying) return;
    const key = `fv_endcard_${publicationId}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) {}
    endCardShown = true;
    const card = document.getElementById('fvEndCard');
    if (!card) return;
    setTimeout(() => {
      card.classList.add('open');
      card.setAttribute('aria-hidden', 'false');
      const cta = document.getElementById('fvEndCardCta');
      if (cta) cta.focus({ preventScroll: true });
      beaconEvent('END_CTA_VIEW', maxPageReached);
    }, 900);
  }

  function closeEndCard() {
    const card = document.getElementById('fvEndCard');
    if (!card) return;
    card.classList.remove('open');
    card.setAttribute('aria-hidden', 'true');
  }

  function sendReadDepth() {
    if (readDepthSent || !viewEventRecorded || !cachedPages.length) return;
    readDepthSent = true;
    beaconEvent('READ_DEPTH', maxPageReached, {
      duration: Math.round((Date.now() - readStartedAt) / 1000),
      totalPages: cachedPages.length
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sendReadDepth();
  });
  window.addEventListener('pagehide', sendReadDepth);

  // --- Show/Hide Overlays ---
  function hideOverlays() {
    if (el.loader) el.loader.style.display = 'none';
    if (el.errorOverlay) el.errorOverlay.style.display = 'none';
    if (el.passwordPrompt) el.passwordPrompt.style.display = 'none';
  }

  function showError(title, desc, icon = '⚠️') {
    hideOverlays();
    if (el.errorOverlay) {
      el.errorOverlay.style.display = 'flex';
      if (el.errorTitle) el.errorTitle.textContent = title;
      if (el.errorDesc) el.errorDesc.textContent = desc;
      if (el.errorIcon) el.errorIcon.textContent = icon;
    }
  }

  function showPasswordPrompt() {
    hideOverlays();
    if (el.passwordPrompt) {
      el.passwordPrompt.style.display = 'flex';
      if (el.passwordInput) {
        el.passwordInput.value = '';
        el.passwordInput.focus();
      }
      if (el.passwordError) el.passwordError.style.display = 'none';
    }
  }

  async function submitPassword() {
    const password = el.passwordInput ? el.passwordInput.value.trim() : '';
    if (!password) {
      if (el.passwordError) {
        el.passwordError.textContent = 'Please enter the publication password.';
        el.passwordError.style.display = 'block';
      }
      return;
    }

    if (el.passwordBtn) {
      el.passwordBtn.disabled = true;
      el.passwordBtn.textContent = 'Verifying...';
    }

    try {
      const res = await fetch(`/api/public/${publicationId}/verify-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();

      if (data.success && data.data && data.data.viewerToken) {
        viewerToken = data.data.viewerToken;
        sessionStorage.setItem(`fv_token_${publicationId}`, viewerToken);
        hideOverlays();
        loadPdfDocument();
      } else {
        if (el.passwordError) {
          el.passwordError.textContent = data.error?.message || 'Incorrect password. Please try again.';
          el.passwordError.style.display = 'block';
        }
      }
    } catch (err) {
      if (el.passwordError) {
        el.passwordError.textContent = 'Network error verifying password.';
        el.passwordError.style.display = 'block';
      }
    } finally {
      if (el.passwordBtn) {
        el.passwordBtn.disabled = false;
        el.passwordBtn.textContent = 'Unlock & Read Flipbook';
      }
    }
  }

  // --- Load Publication Metadata ---
  async function loadPublication() {
    publicationId = getPublicationIdFromUrl();

    if (!publicationId) {
      showError('Flipbook Not Found', 'Please verify the publication URL or ID in your address bar.', '📖');
      return;
    }

    const savedToken = sessionStorage.getItem(`fv_token_${publicationId}`);
    if (savedToken) viewerToken = savedToken;

    if (el.loader) {
      el.loader.style.display = 'flex';
      if (el.loaderTitle) el.loaderTitle.textContent = 'Connecting to FlipView Cloud...';
      if (el.loaderFill) el.loaderFill.style.width = '20%';
    }

    try {
      const res = await fetch(`/api/public/${publicationId}`);
      const result = await res.json();

      if (!result.success) {
        if (result.error?.code === 'PUBLICATION_PRIVATE') {
          showError('Private Publication', 'This publication has been marked private by its publisher.', '🔒');
        } else {
          showError('Flipbook Not Found', result.error?.message || 'The requested publication could not be found.', '🔍');
        }
        return;
      }

      publicationData = result.data.publication;
      applyPublicationMetadata();

      if (publicationData.requiresPassword && !viewerToken) {
        showPasswordPrompt();
      } else {
        loadPdfDocument();
      }
    } catch (err) {
      showError('Connection Error', 'Unable to reach the FlipView publication servers. Please check your internet connection.', '🌐');
    }
  }

  // --- Apply Metadata to UI ---
  function applyPublicationMetadata() {
    if (!publicationData) return;

    document.title = `${publicationData.title || 'Digital Publication'} — FlipView`;

    if (el.docTitle) el.docTitle.textContent = publicationData.title || 'Digital Publication';
    if (el.categoryPill) {
      el.categoryPill.textContent = publicationData.category || 'Magazine';
      el.categoryPill.style.display = publicationData.category ? 'inline-block' : 'none';
    }

    if (el.brandBadge) {
      el.brandBadge.style.display = publicationData.hasBranding ? 'flex' : 'none';
    }
    if (el.madeWith) {
      el.madeWith.style.display = publicationData.hasBranding ? 'flex' : 'none';
    }

    const isDownloadAllowed = publicationData.downloadEnabled !== false && 
                              publicationData.download_enabled !== 0 && 
                              publicationData.download_enabled !== false;

    function handleDownload(e) {
      if (e) e.stopPropagation();
      sendAnalytics('DOWNLOAD');
      closeAllModals();
      const tokenParam = viewerToken ? `&token=${encodeURIComponent(viewerToken)}` : '';
      const downloadUrl = `/api/public/${publicationId}/pdf?download=1${tokenParam}`;
      
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${publicationData?.title || 'publication'}.pdf`;
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => link.remove(), 500);
      showToast('Downloading PDF...');
    }

    if (el.downloadBtn) {
      el.downloadBtn.style.display = isDownloadAllowed ? 'inline-flex' : 'none';
      if (isDownloadAllowed) {
        el.downloadBtn.onclick = handleDownload;
      }
    }

    const mobileDownloadBtn = document.getElementById('fvMobileDownloadBtn');
    if (mobileDownloadBtn) {
      mobileDownloadBtn.style.display = isDownloadAllowed ? 'flex' : 'none';
      if (isDownloadAllowed) {
        mobileDownloadBtn.onclick = handleDownload;
      }
    }

    const infoTitle = document.getElementById('fvInfoTitle');
    const infoCategory = document.getElementById('fvInfoCategory');
    const infoAuthor = document.getElementById('fvInfoAuthor');
    const infoDesc = document.getElementById('fvInfoDesc');
    const infoPages = document.getElementById('fvInfoPages');

    if (infoTitle) infoTitle.textContent = publicationData.title || '';
    if (infoCategory) infoCategory.textContent = publicationData.category || 'Magazine';
    if (infoAuthor) infoAuthor.textContent = publicationData.author ? `By ${publicationData.author}` : '';
    if (infoDesc) infoDesc.textContent = publicationData.description || 'No description provided.';
    if (infoPages) infoPages.textContent = `${publicationData.pageCount || 0} Pages`;
  }

  // --- Load PDF Document and Initialize Canvas Render ---
  async function loadPdfDocument() {
    if (el.loader) {
      el.loader.style.display = 'flex';
      if (el.loaderTitle) el.loaderTitle.textContent = 'Loading Document Engine...';
      if (el.loaderFill) el.loaderFill.style.width = '35%';
    }

    try {
      if (!window.pdfjsLib) {
        await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

      if (!window.St || !window.St.PageFlip) {
        await loadScript('https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.js');
      }

      if (el.loaderTitle) el.loaderTitle.textContent = 'Streaming PDF Pages...';
      if (el.loaderFill) el.loaderFill.style.width = '55%';

      const pdfUrl = `/api/public/${publicationId}/pdf` + (viewerToken ? `?token=${encodeURIComponent(viewerToken)}` : '');

      const loadingTask = pdfjsLib.getDocument({
        url: pdfUrl,
        cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
        cMapPacked: true,
        // Fetch only the byte ranges needed for the pages being drawn
        disableAutoFetch: true,
        disableStream: true,
        rangeChunkSize: 262144
      });

      const pdf = await loadingTask.promise;
      currentPdfDoc = pdf;
      const numPages = pdf.numPages;

      if (el.totalPages) el.totalPages.textContent = numPages;
      if (el.scrubber) {
        el.scrubber.max = numPages;
        el.scrubber.value = 1;
      }

      // Build lightweight page records. Pages are drawn on demand (near the
      // reader's position) instead of all up front, so page 1 shows fast and
      // long PDFs don't exhaust memory on phones.
      const firstPage = await pdf.getPage(1);
      const baseViewport = firstPage.getViewport({ scale: 1.0 });
      cachedPages = [];
      for (let i = 1; i <= numPages; i++) {
        const canvas = document.createElement('canvas');
        canvas.width = 0;
        canvas.height = 0;
        cachedPages.push({
          pageNumber: i,
          density: (i === 1 || i === numPages) ? 'hard' : 'soft',
          canvas: canvas,
          rendered: false,
          rendering: null,
          annotations: null,
          unscaledWidth: baseViewport.width,
          unscaledHeight: baseViewport.height,
          pageDiv: null
        });
      }

      if (el.loaderTitle) el.loaderTitle.textContent = 'Preparing first pages...';
      if (el.loaderFill) el.loaderFill.style.width = '80%';

      // Draw just what the reader sees first (cover + first spread)
      const firstBatch = Math.min(numPages, 3);
      for (let i = 0; i < firstBatch; i++) {
        await renderPage(i);
      }
      if (el.loaderFill) el.loaderFill.style.width = '100%';

      if (!viewEventRecorded) {
        sendAnalytics('VIEW');
        viewEventRecorded = true;
        readStartedAt = Date.now();
      }

      hideOverlays();
      buildFlipbookInstance(0);
      populateThumbnails();
      scheduleRenderAround(0);

    } catch (err) {
      console.error('[PDF Load Error]', err);
      if (err.message && err.message.includes('401')) {
        showPasswordPrompt();
      } else {
        showError('Unable to Load PDF', 'The PDF document could not be rendered. It may be corrupt or protected.', '⚠️');
      }
    }
  }


  // --- On-demand Page Rendering ---
  const IS_SMALL_SCREEN = window.innerWidth <= 768;
  const MAX_CANVAS_PIXELS = IS_SMALL_SCREEN ? 2500000 : 4500000;
  const KEEP_RADIUS = IS_SMALL_SCREEN ? 6 : 10;   // pages kept in memory around the reader
  const AHEAD = 4;                                // pages drawn ahead of the reader
  const BEHIND = 2;                               // pages drawn behind the reader
  let renderQueueToken = 0;

  function computeRenderScale(unscaledW, unscaledH) {
    let scale = window.devicePixelRatio > 1 ? 1.75 : 1.5;
    const pixels = unscaledW * scale * unscaledH * scale;
    if (pixels > MAX_CANVAS_PIXELS) scale = Math.sqrt(MAX_CANVAS_PIXELS / (unscaledW * unscaledH));
    return scale;
  }

  function renderPage(idx) {
    const rec = cachedPages[idx];
    if (!rec || !currentPdfDoc) return Promise.resolve();
    if (rec.rendered) return Promise.resolve();
    if (rec.rendering) return rec.rendering;

    rec.rendering = (async () => {
      try {
        const page = await currentPdfDoc.getPage(rec.pageNumber);
        const unscaled = page.getViewport({ scale: 1.0 });
        rec.unscaledWidth = unscaled.width;
        rec.unscaledHeight = unscaled.height;
        const viewport = page.getViewport({ scale: computeRenderScale(unscaled.width, unscaled.height) });

        // Draw off-screen, then swap in, so a half-drawn page never flashes
        const off = document.createElement('canvas');
        off.width = Math.floor(viewport.width);
        off.height = Math.floor(viewport.height);
        await page.render({ canvasContext: off.getContext('2d'), viewport: viewport }).promise;

        rec.canvas.width = off.width;
        rec.canvas.height = off.height;
        rec.canvas.getContext('2d').drawImage(off, 0, 0);
        off.width = 0; off.height = 0;

        if (rec.annotations === null) {
          try { rec.annotations = await page.getAnnotations({ intent: 'display' }) || []; }
          catch (e) { rec.annotations = []; }
        }
        rec.rendered = true;
        if (rec.pageDiv) {
          rec.pageDiv.classList.remove('fv-page-loading');
          if (!rec.pageDiv.querySelector('.fv-annotation-layer')) renderPageAnnotationLayer(rec.pageDiv, rec);
        }
        try { page.cleanup(); } catch (e) {}
      } catch (err) {
        console.warn('[Page Render]', rec.pageNumber, err && err.message);
      } finally {
        rec.rendering = null;
      }
    })();
    return rec.rendering;
  }

  function evictPage(idx) {
    const rec = cachedPages[idx];
    if (!rec || !rec.rendered || rec.rendering) return;
    rec.canvas.width = 0;   // releases the bitmap memory
    rec.canvas.height = 0;
    rec.rendered = false;
    if (rec.pageDiv) rec.pageDiv.classList.add('fv-page-loading');
  }

  // Draw pages near the reader in priority order and free far-away ones
  async function scheduleRenderAround(idx) {
    if (!cachedPages.length) return;
    const token = ++renderQueueToken;
    const n = cachedPages.length;
    // Current spread first, then one page back, then further ahead, then further back
    const order = [idx, idx + 1, idx + 2, idx - 1];
    for (let d = 3; d <= AHEAD + 1; d++) order.push(idx + d);
    for (let d = 2; d <= BEHIND; d++) order.push(idx - d);
    const seen = new Set();
    for (const i of order) {
      if (i < 0 || i >= n || seen.has(i)) continue;
      seen.add(i);
      if (token !== renderQueueToken) return; // reader moved on; a newer pass took over
      await renderPage(i);
    }
    if (token !== renderQueueToken) return;
    for (let i = 0; i < n; i++) {
      if (Math.abs(i - idx) > KEEP_RADIUS) evictPage(i);
    }
  }

  // --- Calculate Dimensions & Centering ---
  function hzCalcDimensions(docWidth, docHeight) {
    const sW = window.innerWidth;
    const isMob = sW <= 768;
    const sH = window.innerHeight - (isMob ? 100 : 130);
    const isSingle = (cachedPages.length === 1);

    let sWidth, sHeight;
    if (isSingle || isMob) {
      const availW = isMob ? Math.floor(sW * 0.94) : Math.floor(sW * 0.65);
      const availH = Math.floor(sH * 0.92);
      const docRatio = docWidth / docHeight;
      if (availW / availH > docRatio) {
        sHeight = availH;
        sWidth = Math.round(sHeight * docRatio);
      } else {
        sWidth = availW;
        sHeight = Math.round(sWidth / docRatio);
      }
    } else {
      const spreadRatio = (2 * docWidth) / docHeight;
      const availW = Math.floor(sW * 0.90);
      const availH = Math.floor(sH * 0.92);
      let spreadW, spreadH;
      if (availW / availH > spreadRatio) {
        spreadH = availH;
        spreadW = Math.round(spreadH * spreadRatio);
      } else {
        spreadW = availW;
        spreadH = Math.round(spreadW / spreadRatio);
      }
      sWidth = Math.round(spreadW / 2);
      sHeight = spreadH;
    }
    return { width: sWidth, height: sHeight, isMobile: isMob, isSinglePage: isSingle };
  }

  function updateContainerTransform(idx = null) {
    if (!el.bookContainer || !currentActivePageFlip) return;
    const curIdx = idx !== null ? idx : currentActivePageFlip.getCurrentPageIndex();
    const numPages = cachedPages.length;
    const isMobile = window.innerWidth <= 768;
    const isSinglePage = numPages === 1;

    let baseTransform = 'translateX(0)';

    if (isSinglePage || isMobile) {
      el.bookContainer.classList.remove('hz-at-cover', 'hz-at-back');
      baseTransform = 'translateX(0)';
    } else {
      if (curIdx === 0) {
        el.bookContainer.classList.add('hz-at-cover');
        el.bookContainer.classList.remove('hz-at-back');
        baseTransform = 'translateX(-25%)';
      } else if (curIdx >= numPages - 1) {
        el.bookContainer.classList.add('hz-at-back');
        el.bookContainer.classList.remove('hz-at-cover');
        baseTransform = 'translateX(25%)';
      } else {
        el.bookContainer.classList.remove('hz-at-cover', 'hz-at-back');
        baseTransform = 'translateX(0)';
      }
    }

    if (currentZoom > 1.02) {
      el.bookContainer.classList.add('is-zoomed');
      el.bookContainer.style.transform = `translate3d(${panX}px, ${panY}px, 0px) scale(${currentZoom}) ${baseTransform}`;
    } else {
      el.bookContainer.classList.remove('is-zoomed');
      el.bookContainer.classList.remove('is-panning');
      el.bookContainer.style.transform = baseTransform;
    }
  }

  // --- Render Page Annotations & Hyperlinks ---
  function renderPageAnnotationLayer(pDiv, pageData) {
    if (!pageData || !pageData.annotations || pageData.annotations.length === 0) return;

    const layer = document.createElement('div');
    layer.className = 'fv-annotation-layer';

    const pageWidth = pageData.unscaledWidth || 600;
    const pageHeight = pageData.unscaledHeight || 800;

    pageData.annotations.forEach(annot => {
      if (annot.subtype !== 'Link' || !annot.rect) return;

      const rect = annot.rect; // [x1, y1, x2, y2]
      const minX = Math.min(rect[0], rect[2]);
      const maxX = Math.max(rect[0], rect[2]);
      const minY = Math.min(rect[1], rect[3]);
      const maxY = Math.max(rect[1], rect[3]);

      const rectWidth = maxX - minX;
      const rectHeight = maxY - minY;
      if (rectWidth <= 0 || rectHeight <= 0) return;

      const leftPct = (minX / pageWidth) * 100;
      const topPct = ((pageHeight - maxY) / pageHeight) * 100;
      const widthPct = (rectWidth / pageWidth) * 100;
      const heightPct = (rectHeight / pageHeight) * 100;

      const linkEl = document.createElement('a');
      linkEl.className = 'fv-link-annotation';
      linkEl.style.left = `${leftPct.toFixed(3)}%`;
      linkEl.style.top = `${topPct.toFixed(3)}%`;
      linkEl.style.width = `${widthPct.toFixed(3)}%`;
      linkEl.style.height = `${heightPct.toFixed(3)}%`;

      const stopFlip = (e) => { e.stopPropagation(); };
      linkEl.addEventListener('mousedown', stopFlip);
      linkEl.addEventListener('touchstart', stopFlip);

      let targetUrl = annot.url || '';
      let targetDest = annot.dest;
      let actionName = annot.action;

      if (targetUrl) {
        let href = targetUrl.trim();
        if (/^mailto:/i.test(href)) {
          linkEl.href = href;
          linkEl.title = `Send Email: ${href.replace(/^mailto:/i, '')}`;
          linkEl.target = '_self';
        } else if (/^tel:/i.test(href)) {
          linkEl.href = href;
          linkEl.title = `Call Phone: ${href.replace(/^tel:/i, '')}`;
          linkEl.target = '_self';
        } else if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(href)) {
          linkEl.href = `mailto:${href}`;
          linkEl.title = `Send Email: ${href}`;
          linkEl.target = '_self';
        } else if (/^\+?[0-9\s\-\(\)]{7,}$/.test(href) && !href.includes('.')) {
          linkEl.href = `tel:${href.replace(/\s+/g, '')}`;
          linkEl.title = `Call: ${href}`;
          linkEl.target = '_self';
        } else {
          if (!/^https?:\/\//i.test(href)) href = `https://${href}`;
          linkEl.href = href;
          linkEl.target = '_blank';
          linkEl.rel = 'noopener noreferrer';
          linkEl.title = `Open link: ${href}`;
        }
      } else if (targetDest || actionName === 'GoTo') {
        linkEl.href = '#';
        linkEl.title = 'Jump to internal page';
        linkEl.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          try {
            let dest = targetDest;
            if (!currentPdfDoc || !currentActivePageFlip) return;
            if (typeof dest === 'string') {
              dest = await currentPdfDoc.getDestination(dest);
            }
            if (Array.isArray(dest) && dest.length > 0) {
              const pageRef = dest[0];
              let pageIdx;
              if (typeof pageRef === 'object' && pageRef !== null) {
                pageIdx = await currentPdfDoc.getPageIndex(pageRef);
              } else if (typeof pageRef === 'number') {
                pageIdx = pageRef;
              }
              if (pageIdx !== undefined && pageIdx >= 0) {
                currentActivePageFlip.flip(pageIdx);
              }
            }
          } catch (err) {}
        };
      } else if (actionName === 'Named') {
        linkEl.href = '#';
        const action = annot.namedAction || '';
        linkEl.title = action || 'Page Action';
        linkEl.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!currentActivePageFlip) return;
          if (action === 'NextPage') currentActivePageFlip.flipNext();
          else if (action === 'PrevPage') currentActivePageFlip.flipPrev();
          else if (action === 'FirstPage') currentActivePageFlip.flip(0);
          else if (action === 'LastPage') currentActivePageFlip.flip(cachedPages.length - 1);
        };
      }

      layer.appendChild(linkEl);
    });

    pDiv.appendChild(layer);
  }

  // --- Build StPageFlip Book Instance with Heyzine-Grade Physics ---
  function buildFlipbookInstance(startPageIndex = 0) {
    if (!cachedPages || cachedPages.length === 0) return;
    const numPages = cachedPages.length;

    // Preserve current page within bounds
    const safeStartPage = Math.max(0, Math.min(numPages - 1, startPageIndex));

    if (currentActivePageFlip) {
      try { currentActivePageFlip.destroy(); } catch (e) {}
      currentActivePageFlip = null;
    }

    const viewport = el.viewport || document.getElementById('fvViewport');
    if (!viewport) return;

    let container = document.getElementById('fvBookContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'fvBookContainer';
      container.className = 'fv-book-container';
      viewport.appendChild(container);
    }
    el.bookContainer = container;
    container.innerHTML = '';

    // Create DOM elements for pages
    cachedPages.forEach((p, idx) => {
      const pDiv = document.createElement('div');
      pDiv.className = 'st-page';
      pDiv.setAttribute('data-density', p.density);
      pDiv.setAttribute('data-page-num', p.pageNumber);

      if (!p.rendered) pDiv.classList.add('fv-page-loading');
      pDiv.appendChild(p.canvas);
      p.pageDiv = pDiv;
      if (p.rendered) renderPageAnnotationLayer(pDiv, p);
      container.appendChild(pDiv);
    });

    // Add back cover pad if odd page count in spread mode
    if (numPages > 1 && numPages % 2 !== 0) {
      const backCoverDiv = document.createElement('div');
      backCoverDiv.className = 'st-page';
      backCoverDiv.setAttribute('data-density', 'hard');
      backCoverDiv.style.background = '#f8fafc';
      container.appendChild(backCoverDiv);
    }

    const canvasW = cachedPages[0].unscaledWidth || 600;
    const canvasH = cachedPages[0].unscaledHeight || 850;

    const dims = hzCalcDimensions(canvasW, canvasH);
    const isMobile = dims.isMobile;
    const isSinglePage = dims.isSinglePage;

    const pageFlip = new St.PageFlip(container, {
      width: dims.width,
      height: dims.height,
      size: 'fixed',
      minWidth: Math.round(dims.width * 0.5),
      maxWidth: Math.round(dims.width * 1.5),
      minHeight: Math.round(dims.height * 0.5),
      maxHeight: Math.round(dims.height * 1.5),
      maxShadowOpacity: 0.35,
      showCover: !isSinglePage && !isMobile,
      mobileScrollSupport: false,
      usePortrait: isMobile || isSinglePage,
      startPage: safeStartPage,
      drawShadow: true,
      flippingTime: 600,
      useMouseEvents: true,
      swipeDistance: 25,
      showPageCorners: false
    });

    pageFlip.loadFromHTML(container.querySelectorAll('.st-page'));
    currentActivePageFlip = pageFlip;

    // Smooth Centering Transition and Page Display Update
    function updatePageDisplay(idx) {
      const pageIdx = idx + 1;
      if (el.scrubber) el.scrubber.value = pageIdx;

      if (!isMobile && !isSinglePage) {
        if (idx === 0) {
          if (el.currentPage) el.currentPage.textContent = '1';
        } else if (idx >= numPages - 1) {
          if (el.currentPage) el.currentPage.textContent = `${numPages}`;
        } else {
          const leftP = idx + 1;
          const rightP = Math.min(idx + 2, numPages);
          if (el.currentPage) el.currentPage.textContent = `${leftP} - ${rightP}`;
        }
      } else {
        if (el.currentPage) el.currentPage.textContent = `${pageIdx}`;
      }

      updateContainerTransform(idx);

      // Update control disabled states
      const isStart = idx <= 0;
      const isEnd = idx >= numPages - 1;
      if (el.prevArrow) {
        el.prevArrow.disabled = isStart;
        el.prevArrow.style.opacity = isStart ? '0' : '1';
        el.prevArrow.style.pointerEvents = isStart ? 'none' : 'auto';
      }
      if (el.nextArrow) {
        el.nextArrow.disabled = isEnd;
        el.nextArrow.style.opacity = isEnd ? '0' : '1';
        el.nextArrow.style.pointerEvents = isEnd ? 'none' : 'auto';
      }
      if (el.prevBtn) el.prevBtn.disabled = isStart;
      if (el.firstBtn) el.firstBtn.disabled = isStart;
      if (el.nextBtn) el.nextBtn.disabled = isEnd;
      if (el.lastBtn) el.lastBtn.disabled = isEnd;

      // Update active thumbnail
      document.querySelectorAll('.fv-thumb-item').forEach((item, i) => {
        if (idx === 0) {
          item.classList.toggle('active', i === 0);
        } else if (idx >= numPages - 1) {
          item.classList.toggle('active', i === numPages - 1);
        } else {
          item.classList.toggle('active', i === idx || (!isMobile && i === idx + 1));
        }
      });
    }

    // PageFlip Events
    pageFlip.on('flip', (e) => {
      playPaperSound();
      updatePageDisplay(e.data);
      scheduleRenderAround(e.data);
      sendAnalytics('PAGE_TURN', e.data + 1);
      onReaderProgress(e.data, numPages, isMobile || isSinglePage);
    });

    pageFlip.on('changeState', (e) => {
      if (e.data === 'flipping' || e.data === 'user_fold') {
        playPaperSound();
        if (el.bookContainer) {
          el.bookContainer.classList.remove('hz-at-cover', 'hz-at-back');
          el.bookContainer.style.transform = currentZoom > 1.02 ? `translate3d(${panX}px, ${panY}px, 0px) scale(${currentZoom})` : 'translateX(0)';
        }
      } else if (e.data === 'read') {
        updatePageDisplay(pageFlip.getCurrentPageIndex());
      }
    });

    pageFlip.on('init', () => {
      updatePageDisplay(safeStartPage);
    });

    updatePageDisplay(safeStartPage);

    // Dock Navigation Buttons
    if (el.prevBtn) el.prevBtn.onclick = () => { playPaperSound('sm'); pageFlip.flipPrev(); };
    if (el.nextBtn) el.nextBtn.onclick = () => { playPaperSound('sm'); pageFlip.flipNext(); };
    if (el.firstBtn) el.firstBtn.onclick = () => { playPaperSound('lg'); scheduleRenderAround(0); pageFlip.flip(0); };
    if (el.lastBtn) el.lastBtn.onclick = () => { playPaperSound('lg'); scheduleRenderAround(Math.max(0, numPages - 3)); pageFlip.flip(numPages - 1); };
    if (el.prevArrow) el.prevArrow.onclick = () => { playPaperSound('sm'); pageFlip.flipPrev(); };
    if (el.nextArrow) el.nextArrow.onclick = () => { playPaperSound('sm'); pageFlip.flipNext(); };

    // Scrubber Navigation
    if (el.scrubber) {
      el.scrubber.oninput = (e) => {
        const val = parseInt(e.target.value, 10);
        if (el.scrubberTooltip) {
          el.scrubberTooltip.textContent = `Page ${val}`;
          el.scrubberTooltip.style.opacity = '1';
        }
      };
      el.scrubber.onchange = (e) => {
        const val = parseInt(e.target.value, 10) - 1;
        scheduleRenderAround(val);
        pageFlip.flip(val);
        if (el.scrubberTooltip) el.scrubberTooltip.style.opacity = '0';
      };
    }
  }

  // --- Populate Thumbnails Tray (drawn lazily as they scroll into view) ---
  let thumbObserver = null;

  async function renderThumbnail(idx, thumbCanvas) {
    if (!currentPdfDoc || thumbCanvas.dataset.done) return;
    thumbCanvas.dataset.done = '1';
    try {
      const page = await currentPdfDoc.getPage(idx + 1);
      const vp1 = page.getViewport({ scale: 1.0 });
      const scale = (thumbCanvas.width) / vp1.width;
      const vp = page.getViewport({ scale });
      thumbCanvas.height = Math.round(vp.height);
      await page.render({ canvasContext: thumbCanvas.getContext('2d'), viewport: vp }).promise;
    } catch (e) {
      delete thumbCanvas.dataset.done;
    }
  }

  function populateThumbnails() {
    if (!el.thumbScroll || !cachedPages) return;
    el.thumbScroll.innerHTML = '';
    if (thumbObserver) thumbObserver.disconnect();
    thumbObserver = ('IntersectionObserver' in window) ? new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const c = entry.target;
          thumbObserver.unobserve(c);
          renderThumbnail(parseInt(c.dataset.idx, 10), c);
        }
      });
    }, { root: el.thumbScroll, rootMargin: '0px 400px' }) : null;

    cachedPages.forEach((p, idx) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'fv-thumb-item';
      item.setAttribute('aria-label', `Go to page ${p.pageNumber}`);
      if (idx === 0) item.classList.add('active');

      const wrap = document.createElement('div');
      wrap.className = 'thumb-canvas-wrap';

      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 140;
      thumbCanvas.height = Math.round(140 * ((p.unscaledHeight || 190) / (p.unscaledWidth || 140)));
      thumbCanvas.dataset.idx = String(idx);
      wrap.appendChild(thumbCanvas);
      if (thumbObserver) thumbObserver.observe(thumbCanvas);
      else renderThumbnail(idx, thumbCanvas);

      const lbl = document.createElement('span');
      lbl.textContent = `Page ${p.pageNumber}`;

      item.appendChild(wrap);
      item.appendChild(lbl);

      item.onclick = () => {
        if (currentActivePageFlip) {
          scheduleRenderAround(idx);
          currentActivePageFlip.flip(idx);
          if (el.thumbnailsTray) el.thumbnailsTray.classList.remove('open');
          if (el.thumbnailsBtn) el.thumbnailsBtn.classList.remove('active');
        }
      };

      el.thumbScroll.appendChild(item);
    });
  }

  // --- Zoom Engine & Interactive Pan ---
  function applyZoom(newZoom, originX = null, originY = null) {
    const prevZoom = currentZoom;
    currentZoom = Math.max(1.0, Math.min(3.5, newZoom));

    if (currentZoom <= 1.02) {
      currentZoom = 1.0;
      panX = 0;
      panY = 0;
    } else if (originX !== null && originY !== null && prevZoom !== currentZoom) {
      // Zoom towards cursor location
      const zoomRatio = currentZoom / prevZoom;
      const viewportRect = el.viewport ? el.viewport.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
      const mouseX = originX - (viewportRect.left + viewportRect.width / 2);
      const mouseY = originY - (viewportRect.top + viewportRect.height / 2);

      panX = (panX - mouseX) * zoomRatio + mouseX;
      panY = (panY - mouseY) * zoomRatio + mouseY;
    }

    // Clamp pan bounds
    clampPanBounds();

    if (el.zoomLevel) el.zoomLevel.textContent = `${Math.round(currentZoom * 100)}%`;
    updateContainerTransform();
  }

  function clampPanBounds() {
    if (currentZoom <= 1.02) {
      panX = 0;
      panY = 0;
      return;
    }
    const maxPanX = (window.innerWidth * (currentZoom - 1)) / 2 + 100;
    const maxPanY = (window.innerHeight * (currentZoom - 1)) / 2 + 100;
    panX = Math.max(-maxPanX, Math.min(maxPanX, panX));
    panY = Math.max(-maxPanY, Math.min(maxPanY, panY));
  }

  // --- Autoplay Slideshow Controller ---
  function toggleAutoplay() {
    isAutoplaying = !isAutoplaying;
    if (isAutoplaying) {
      if (el.autoplayBtn) {
        el.autoplayBtn.classList.add('playing');
        el.autoplayBtn.querySelector('span').textContent = 'Pause';
      }
      showToast('Autoplay presentation mode started');
      autoplayTimer = setInterval(() => {
        if (currentActivePageFlip) {
          const cur = currentActivePageFlip.getCurrentPageIndex();
          if (cur >= cachedPages.length - 1) {
            currentActivePageFlip.flip(0);
          } else {
            currentActivePageFlip.flipNext();
          }
        }
      }, 4500);
    } else {
      if (el.autoplayBtn) {
        el.autoplayBtn.classList.remove('playing');
        el.autoplayBtn.querySelector('span').textContent = 'Auto';
      }
      clearInterval(autoplayTimer);
      autoplayTimer = null;
      showToast('Autoplay paused');
    }
  }

  // --- Fullscreen Toggle ---
  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        const docEl = document.documentElement;
        if (docEl.requestFullscreen) {
          docEl.requestFullscreen().catch(() => {});
        } else if (docEl.webkitRequestFullscreen) {
          docEl.webkitRequestFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      }
    } catch (e) {}
  }

  // --- Search in Document (Text Extraction via PDF.js) ---
  async function performSearch(query) {
    const resultsContainer = document.getElementById('fvSearchResults');
    if (!resultsContainer || !currentPdfDoc) return;
    resultsContainer.innerHTML = '';

    query = query.trim().toLowerCase();
    if (!query) {
      resultsContainer.innerHTML = '<p style="color:var(--fv-text-muted); font-size:0.86rem;">Type a keyword to search.</p>';
      return;
    }

    resultsContainer.innerHTML = '<p style="color:var(--fv-text-muted); font-size:0.86rem;">Searching pages...</p>';

    let matches = [];
    const numPages = currentPdfDoc.numPages;

    for (let i = 1; i <= numPages; i++) {
      const page = await currentPdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');

      if (pageText.toLowerCase().includes(query)) {
        matches.push({ pageNum: i, text: pageText });
      }
    }

    resultsContainer.innerHTML = '';
    if (matches.length === 0) {
      resultsContainer.innerHTML = `<p style="color:var(--fv-text-muted); font-size:0.86rem;">No matches found for "${query}".</p>`;
      return;
    }

    matches.forEach(m => {
      const div = document.createElement('div');
      div.style.cssText = 'padding:10px; margin-bottom:8px; border:1px solid var(--fv-border); border-radius:8px; cursor:pointer; background:var(--fv-bg); font-size:0.86rem; transition:background 0.15s;';
      div.innerHTML = `<strong style="color:var(--fv-primary);">Page ${m.pageNum}</strong><p style="margin-top:4px; color:var(--fv-text-muted); font-size:0.8rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${m.text}</p>`;
      div.onclick = () => {
        if (currentActivePageFlip) {
          currentActivePageFlip.flip(m.pageNum - 1);
          closeAllModals();
        }
      };
      resultsContainer.appendChild(div);
    });
  }

  // --- Force WebKit & Canvas Layer Repaint ---
  function forceCanvasRepaint() {
    if (!el.bookContainer) return;
    const canvases = el.bookContainer.querySelectorAll('canvas');
    canvases.forEach(canvas => {
      canvas.style.opacity = '0.999';
    });
    requestAnimationFrame(() => {
      canvases.forEach(canvas => {
        canvas.style.opacity = '1';
        canvas.style.visibility = 'visible';
      });
      if (currentActivePageFlip && typeof currentActivePageFlip.update === 'function') {
        try { currentActivePageFlip.update(); } catch (e) {}
      }
    });
  }

  // --- Close All Modals ---
  function closeAllModals() {
    if (el.shareModal) el.shareModal.classList.remove('open');
    if (el.qrModal) el.qrModal.classList.remove('open');
    if (el.searchModal) el.searchModal.classList.remove('open');
    if (el.mobileSheetModal) el.mobileSheetModal.classList.remove('open');
    if (el.infoDrawer) el.infoDrawer.classList.remove('open');
    if (el.thumbnailsTray) el.thumbnailsTray.classList.remove('open');
    if (el.thumbnailsBtn) el.thumbnailsBtn.classList.remove('active');
    if (el.infoBtn) el.infoBtn.classList.remove('active');

    // Force GPU canvas re-composite and transform refresh to prevent mobile blanking
    updateContainerTransform();
    forceCanvasRepaint();
  }

  // --- Setup Mouse Wheel & Touch Interaction ---
  function setupInteractiveListeners() {
    const viewport = el.viewport || window;

    // Ctrl + Mouse Wheel (or Trackpad Pinch) Zoom & Natural Wheel Page Turning
    viewport.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const zoomDelta = -e.deltaY * 0.0035;
        const targetZoom = Math.max(1.0, Math.min(3.5, currentZoom + zoomDelta));
        applyZoom(targetZoom, e.clientX, e.clientY);
      } else if (currentZoom <= 1.05 && currentActivePageFlip) {
        // Natural wheel navigation with debounce
        const now = Date.now();
        if (now - lastPageTurnTime > 500) {
          if (e.deltaY > 35 || e.deltaX > 35) {
            e.preventDefault();
            lastPageTurnTime = now;
            currentActivePageFlip.flipNext();
          } else if (e.deltaY < -35 || e.deltaX < -35) {
            e.preventDefault();
            lastPageTurnTime = now;
            currentActivePageFlip.flipPrev();
          }
        }
      }
    }, { passive: false });

    // Drag & Pan when Zoomed In
    window.addEventListener('mousedown', (e) => {
      if (currentZoom > 1.02 && e.button === 0) {
        isDragging = true;
        dragStartX = e.clientX - panX;
        dragStartY = e.clientY - panY;
        if (el.bookContainer) el.bookContainer.classList.add('is-panning');
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (isDragging && currentZoom > 1.02) {
        panX = e.clientX - dragStartX;
        panY = e.clientY - dragStartY;
        clampPanBounds();
        updateContainerTransform();
      }
    });

    window.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        if (el.bookContainer) el.bookContainer.classList.remove('is-panning');
      }
    });

    // Double-Click to Zoom In/Out
    if (el.viewport) {
      el.viewport.addEventListener('dblclick', (e) => {
        if (currentZoom > 1.05) {
          applyZoom(1.0);
          showToast('Zoom reset (100%)');
        } else {
          applyZoom(2.0, e.clientX, e.clientY);
          showToast('Zoomed 200%');
        }
      });
    }

    // Touch Support (Pinch to Zoom, Drag to Pan, Double Tap)
    if (el.viewport) {
      el.viewport.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          // Pinch Zoom Start
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          initialPinchDistance = Math.hypot(dx, dy);
          initialPinchZoom = currentZoom;
        } else if (e.touches.length === 1) {
          const t = e.touches[0];
          touchStartX = t.clientX;
          touchStartY = t.clientY;
          touchStartTime = Date.now();

          // Check for Double-Tap
          const now = Date.now();
          if (now - lastTapTime < 300) {
            if (currentZoom > 1.05) {
              applyZoom(1.0);
            } else {
              applyZoom(2.0, t.clientX, t.clientY);
            }
            lastTapTime = 0;
            return;
          }
          lastTapTime = now;

          if (currentZoom > 1.02) {
            isDragging = true;
            dragStartX = t.clientX - panX;
            dragStartY = t.clientY - panY;
          }
        }
      }, { passive: true });

      el.viewport.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && initialPinchDistance) {
          // Pinch Zooming
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          const factor = dist / initialPinchDistance;
          applyZoom(initialPinchZoom * factor);
        } else if (e.touches.length === 1 && isDragging && currentZoom > 1.02) {
          // Panning when Zoomed
          const t = e.touches[0];
          panX = t.clientX - dragStartX;
          panY = t.clientY - dragStartY;
          clampPanBounds();
          updateContainerTransform();
        }
      }, { passive: true });

      el.viewport.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) {
          initialPinchDistance = null;
        }
        if (e.touches.length === 0) {
          isDragging = false;

          // Single finger swipe page turn when NOT zoomed
          if (currentZoom <= 1.02 && currentActivePageFlip) {
            const touchEndX = e.changedTouches[0].clientX;
            const touchEndY = e.changedTouches[0].clientY;
            const deltaX = touchEndX - touchStartX;
            const deltaY = touchEndY - touchStartY;
            const elapsed = Date.now() - touchStartTime;

            if (elapsed < 400 && Math.abs(deltaX) > 40 && Math.abs(deltaY) < 60) {
              if (deltaX < 0) {
                currentActivePageFlip.flipNext();
              } else {
                currentActivePageFlip.flipPrev();
              }
            }
          }
        }
      }, { passive: true });
    }
  }

  // --- Initialize UI Event Listeners ---
  function initEventListeners() {
    // Sound Toggle
    if (el.soundBtn) {
      el.soundBtn.onclick = () => {
        soundEnabled = !soundEnabled;
        localStorage.setItem('fv_sound_enabled', soundEnabled ? 'true' : 'false');
        updateSoundUI();
        showToast(soundEnabled ? 'Page flip sound enabled' : 'Page flip sound muted');
        if (soundEnabled) playPaperSound();
      };
      updateSoundUI();
    }

    // Theme Toggle
    if (el.themeToggleBtn) {
      el.themeToggleBtn.onclick = () => {
        applyTheme(!isDarkMode);
        showToast(isDarkMode ? 'Dark theme enabled' : 'Light theme enabled');
      };
    }

    // Zoom Buttons
    if (el.zoomInBtn) el.zoomInBtn.onclick = () => applyZoom(currentZoom + 0.25);
    if (el.zoomOutBtn) el.zoomOutBtn.onclick = () => applyZoom(currentZoom - 0.25);
    if (el.zoomLevel) el.zoomLevel.onclick = () => applyZoom(1.0);

    // Fullscreen Button
    if (el.fullscreenBtn) el.fullscreenBtn.onclick = toggleFullscreen;

    // Autoplay Button
    if (el.autoplayBtn) el.autoplayBtn.onclick = toggleAutoplay;

    // Mobile Menu Button
    if (el.mobileMenuBtn) {
      el.mobileMenuBtn.onclick = () => {
        if (el.mobileSheetModal) el.mobileSheetModal.classList.add('open');
      };
    }

    // Mobile Sheet Grid Actions
    const mSearch = document.getElementById('fvMobileSearchBtn');
    if (mSearch) {
      mSearch.onclick = (e) => {
        if (e) e.stopPropagation();
        closeAllModals();
        setTimeout(() => {
          if (el.searchBtn) el.searchBtn.click();
        }, 50);
      };
    }
    const mThumbnails = document.getElementById('fvMobileThumbnailsBtn');
    if (mThumbnails) {
      mThumbnails.onclick = (e) => {
        if (e) e.stopPropagation();
        closeAllModals();
        setTimeout(() => {
          if (el.thumbnailsBtn) el.thumbnailsBtn.click();
        }, 50);
      };
    }
    const mSound = document.getElementById('fvMobileSoundBtn');
    if (mSound) {
      mSound.onclick = (e) => {
        if (e) e.stopPropagation();
        if (el.soundBtn) el.soundBtn.click();
      };
    }
    const mTheme = document.getElementById('fvMobileThemeBtn');
    if (mTheme) {
      mTheme.onclick = (e) => {
        if (e) e.stopPropagation();
        if (el.themeToggleBtn) el.themeToggleBtn.click();
      };
    }
    const mShare = document.getElementById('fvMobileShareBtn');
    if (mShare) {
      mShare.onclick = (e) => {
        if (e) e.stopPropagation();
        closeAllModals();
        setTimeout(() => {
          if (el.shareBtn) el.shareBtn.click();
        }, 50);
      };
    }
    const mQr = document.getElementById('fvMobileQrBtn');
    if (mQr) {
      mQr.onclick = (e) => {
        if (e) e.stopPropagation();
        closeAllModals();
        setTimeout(() => {
          if (el.qrBtn) el.qrBtn.click();
        }, 50);
      };
    }
    const mInfo = document.getElementById('fvMobileInfoBtn');
    if (mInfo) {
      mInfo.onclick = (e) => {
        if (e) e.stopPropagation();
        closeAllModals();
        setTimeout(() => {
          if (el.infoBtn) el.infoBtn.click();
        }, 50);
      };
    }

    // Thumbnails Tray Toggle
    if (el.thumbnailsBtn) {
      el.thumbnailsBtn.onclick = () => {
        const isOpen = el.thumbnailsTray.classList.toggle('open');
        el.thumbnailsBtn.classList.toggle('active', isOpen);
        if (isOpen && el.infoDrawer) el.infoDrawer.classList.remove('open');
      };
    }
    if (el.closeTrayBtn) {
      el.closeTrayBtn.onclick = () => {
        if (el.thumbnailsTray) el.thumbnailsTray.classList.remove('open');
        if (el.thumbnailsBtn) el.thumbnailsBtn.classList.remove('active');
      };
    }

    // Info Drawer Toggle
    if (el.infoBtn) {
      el.infoBtn.onclick = () => {
        const isOpen = el.infoDrawer.classList.toggle('open');
        el.infoBtn.classList.toggle('active', isOpen);
        if (isOpen && el.thumbnailsTray) el.thumbnailsTray.classList.remove('open');
      };
    }
    if (el.closeDrawerBtn) {
      el.closeDrawerBtn.onclick = () => {
        if (el.infoDrawer) el.infoDrawer.classList.remove('open');
        if (el.infoBtn) el.infoBtn.classList.remove('active');
      };
    }

    // Share Modal
    if (el.shareBtn) {
      el.shareBtn.onclick = () => {
        const shareUrlInput = document.getElementById('fvShareUrlInput');
        if (shareUrlInput) shareUrlInput.value = window.location.href;
        if (el.shareModal) el.shareModal.classList.add('open');
      };
    }
    const copyShareBtn = document.getElementById('fvCopyShareBtn');
    if (copyShareBtn) {
      copyShareBtn.onclick = () => {
        const shareUrlInput = document.getElementById('fvShareUrlInput');
        if (shareUrlInput) {
          navigator.clipboard.writeText(shareUrlInput.value).then(() => {
            copyShareBtn.textContent = 'Copied!';
            showToast('Link copied to clipboard!');
            setTimeout(() => { copyShareBtn.textContent = 'Copy'; }, 2000);
          });
        }
      };
    }

    // QR Code Modal
    function renderViewerQrCode() {
      const qrContainer = document.getElementById('fvQrContainer') || document.getElementById('fvQrCanvas');
      if (!qrContainer) return;
      const currentUrl = window.location.href;

      qrContainer.innerHTML = '';

      // Tier 1: Client-Side Vector Rendering if QRCode.js is loaded
      if (window.QRCode) {
        try {
          new window.QRCode(qrContainer, {
            text: currentUrl,
            width: 180,
            height: 180,
            colorDark: '#0f172a',
            colorLight: '#ffffff',
            correctLevel: window.QRCode.CorrectLevel.M
          });
          return;
        } catch (e) {}
      }

      // Tier 2: Instant High-Definition SVG/PNG QR Code Fallback Image
      const qrImg = document.createElement('img');
      qrImg.alt = 'Flipbook Mobile QR Code';
      qrImg.width = 180;
      qrImg.height = 180;
      qrImg.style.width = '180px';
      qrImg.style.height = '180px';
      qrImg.style.display = 'block';
      qrImg.style.borderRadius = '8px';
      qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(currentUrl)}&color=0f172a&bgcolor=ffffff`;
      qrContainer.appendChild(qrImg);
    }

    if (el.qrBtn) {
      el.qrBtn.onclick = async () => {
        if (el.qrModal) el.qrModal.classList.add('open');
        renderViewerQrCode();

        if (!window.QRCode) {
          try {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js');
            if (window.QRCode) {
              renderViewerQrCode();
            }
          } catch (e) {}
        }
      };
    }

    // Search Modal
    if (el.searchBtn) {
      el.searchBtn.onclick = () => {
        if (el.searchModal) el.searchModal.classList.add('open');
        const searchInput = document.getElementById('fvSearchInput');
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
      };
    }
    const searchInput = document.getElementById('fvSearchInput');
    if (searchInput) {
      searchInput.onkeydown = (e) => {
        if (e.key === 'Enter') {
          performSearch(searchInput.value);
        }
      };
    }

    // Modal Close Buttons
    document.querySelectorAll('.fv-modal-close').forEach(btn => {
      btn.onclick = closeAllModals;
    });

    // Backdrop Click Outside to Close Modals
    document.querySelectorAll('.fv-modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          closeAllModals();
        }
      });
    });

    // Password Prompt Submit
    if (el.passwordBtn) el.passwordBtn.onclick = submitPassword;
    if (el.passwordInput) {
      el.passwordInput.onkeydown = (e) => {
        if (e.key === 'Enter') submitPassword();
      };
    }

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

      if (e.key === 'ArrowLeft') {
        if (currentActivePageFlip) currentActivePageFlip.flipPrev();
      } else if (e.key === 'ArrowRight') {
        if (currentActivePageFlip) currentActivePageFlip.flipNext();
      } else if (e.key === 'Home') {
        if (currentActivePageFlip) currentActivePageFlip.flip(0);
      } else if (e.key === 'End') {
        if (currentActivePageFlip) currentActivePageFlip.flip(cachedPages.length - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        toggleAutoplay();
      } else if (e.key === '+' || e.key === '=') {
        applyZoom(currentZoom + 0.25);
      } else if (e.key === '-' || e.key === '_') {
        applyZoom(currentZoom - 0.25);
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        if (el.soundBtn) el.soundBtn.click();
      } else if (e.key === 'Escape') {
        closeEndCard();
        closeAllModals();
        if (currentZoom > 1.05) applyZoom(1.0);
      }
    });

    // Setup Touch & Pointer Wheel Controls
    setupInteractiveListeners();

    // Window Resize & Fullscreen Change Handler with Debouncing
    let resizeTimer = null;
    const onViewportResizeOrFullscreen = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (currentActivePageFlip && cachedPages && cachedPages.length > 0) {
          const curPage = currentActivePageFlip.getCurrentPageIndex();
          buildFlipbookInstance(curPage);
        }
      }, 150);
    };

    window.addEventListener('resize', onViewportResizeOrFullscreen);
    window.addEventListener('orientationchange', onViewportResizeOrFullscreen);
    document.addEventListener('fullscreenchange', onViewportResizeOrFullscreen);
    document.addEventListener('webkitfullscreenchange', onViewportResizeOrFullscreen);
    document.addEventListener('mozfullscreenchange', onViewportResizeOrFullscreen);
    document.addEventListener('MSFullscreenChange', onViewportResizeOrFullscreen);
  }

  // --- Bootstrap on Page Load ---
  window.addEventListener('DOMContentLoaded', () => {
    cacheElements();
    applyTheme(isDarkMode);
    initEventListeners();
    setupBrandingLinks();
    const endClose = document.getElementById('fvEndCardClose');
    if (endClose) endClose.onclick = closeEndCard;
    const endAgain = document.getElementById('fvEndCardAgain');
    if (endAgain) endAgain.onclick = () => {
      closeEndCard();
      if (currentActivePageFlip) { scheduleRenderAround(0); currentActivePageFlip.flip(0); }
    };
    loadPublication();
  });

})();
