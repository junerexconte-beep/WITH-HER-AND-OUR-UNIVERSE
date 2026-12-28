import QRCode from 'qrcode';
import { registerSW } from 'virtual:pwa-register';
import {
  addAudioTrack,
  clearAllAudioTracks,
  clearAppLockPasscode,
  DAILY_PROMPTS_BANK,
  DEFAULT_ALBUMS,
  DEFAULT_GALAXY,
  DEFAULT_HERO_BG,
  DEFAULT_LETTER,
  DEFAULT_REASONS,
  DEFAULT_SECRET,
  DEFAULT_SETTINGS,
  deleteAudioTrack,
  deleteAudioTrackByKey,
  deleteMedia,
  deletePhotoById,
  deleteReplyFromCloud,
  deleteSharedPhotoFromCloud,
  deriveRoomIdFromCode,
  estimateStorageUsage,
  exportFullBackup,
  fetchCloudRoom,
  fetchSharedPhotos,
  getAlbums,
  getAllAudioTracks,
  getAllPhotos,
  getAppLockHint,
  getAudioTrack,
  getDailyPrompts,
  getDeletedPhotoIds,
  getGalaxyStars,
  getLetter,
  getLikedReactions,
  getMedia,
  getMyMood,
  getPartnerMoods,
  getPartnerName,
  getReactions,
  getReasons,
  getReplies,
  getSavedSyncRoom,
  getSecret,
  getSettings,
  getSfxEnabled,
  getStickers,
  getStickersVisible,
  getStoryEntries,
  getVoiceNotes,
  hasAppLockPasscode,
  importFullBackup,
  isAppLockEnabled,
  isCustomPasscodeSet,
  isFourDigitPinMode,
  normalizeRoomCode,
  resetAllStorage,
  saveAlbums,
  saveAudioTrack,
  saveDailyPrompts,
  saveDeletedPhotoIds,
  saveGalaxyStars,
  saveLetter,
  saveLikedReactions,
  saveMedia,
  saveMyMood,
  savePartnerMoods,
  savePartnerName,
  savePhoto,
  savePhotoOrder,
  saveReactions,
  saveReasons,
  saveReplies,
  saveReplyToCloud,
  saveSecret,
  saveSettings,
  saveStickers,
  saveStoryEntries,
  saveSyncRoom,
  saveVoiceNotes,
  sendLovePingToCloud,
  setAppLockEnabled,
  setAppLockPasscode,
  setOwnerPasscode,
  setSfxEnabled,
  setStickersVisible,
  validateAudioFile,
  validateImageFile,
  validateVideoFile,
  verifyAppLockPasscode,
  verifyOwnerPasscode,
  testFirestoreConnection,
  syncStateToCloud,
  subscribeToCloudSync,
  subscribeToReplies,
  subscribeToSharedPhotos,
  uploadSharedPhotoToCloud,
} from './storage.js';

// ============================================================================
// Application State
// ============================================================================

const state = {
  settings: getSettings(),
  albums: getAlbums(),
  activeAlbumId: 'all',
  story: getStoryEntries(),
  reasons: getReasons(),
  galaxy: getGalaxyStars(),
  letter: getLetter(),
  secret: getSecret(),
  dailyPrompts: getDailyPrompts(),
  reactions: getReactions(),
  likedReactions: getLikedReactions(),
  voiceNotes: getVoiceNotes(),
  voiceNoteUrls: new Map(),
  activeVoiceNoteId: '',
  keepsakeMode: 'poster',
  promptDayOffset: 0,
  spotlightMemoryKey: '',
  deletedPhotoIds: getDeletedPhotoIds(),
  replies: getReplies(),
  partnerName: getPartnerName(),
  photos: [], // { id, url, caption, date, description, sticker, album, ... }
  storyUrls: new Map(), // mediaKey -> objectURL
  galaxyUrls: new Map(), // mediaKey -> objectURL
  activeStarId: null,
  galaxyConnectMode: false,
  galaxyLinkSourceId: null,
  galaxyPointerX: null,
  galaxyPointerY: null,
  heroBgUrl: null,
  pageBgUrl: null,

  // Real-time cloud sync state
  clientId: `c_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`,
  moodDeviceId: (() => {
    try {
      let existing = localStorage.getItem('olu_mood_device_v1');
      if (!existing) {
        existing = `d_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
        localStorage.setItem('olu_mood_device_v1', existing);
      }
      return existing;
    } catch {
      return `d_${Date.now().toString(36)}`;
    }
  })(),
  syncRoom: getSavedSyncRoom(), // { roomId, code, connectedAt } | null
  syncUnsubscribe: null,
  photosUnsubscribe: null,
  repliesUnsubscribe: null,
  lastSeenPingAt: '',
  lastSeenPartnerMoodAt: '',
  hasLoadedInitialRoomState: false,
  isSyncingCloudPhotos: false,
  isApplyingRemoteUpdate: false,
  milestoneToastShownKey: '',

  // Live mood state
  partnerMoods: getPartnerMoods(),
  myMood: getMyMood(),
  stickers: getStickers(),
  stickersVisible: getStickersVisible(),
  selectedStickerId: null,
  sfxEnabled: getSfxEnabled(),

  // Owner & Edit Mode state
  isOwnerUnlocked: false,
  isEditing: false,
  isUserPov: false,
  wasEditingBeforePov: false,
  pendingAuthAction: null,
  lightboxIndex: -1,
  slideshowTimer: null,
  isSlideshowPlaying: false,
  dragSourceId: null,

  // Intro typewriter state
  introTimer: null,

  // Letter typewriter state
  letterOpen: false,
  typewriterTimer: null,
  isTyping: false,

  // Music player & Music Room playlist state
  audioEl: new Audio(),
  playlist: [],
  currentTrackIndex: 0,
  hasCustomAudio: false,
  customAudioUrl: null,
  hasRoomVideo: false,
  roomVideoUrl: null,
  isRoomVideoMuted: true,
  currentSongTitle: 'Midnight Nocturne (Ambient)',
  isPlaying: false,
  volume: 0.7,
  isMuted: false,
  ambientEngine: null,

  // Heart QR state
  qrBlob: null,
  qrUrl: null,

  // PWA Install state
  deferredInstallPrompt: null,
  isStandaloneApp: false,
  isIOSDevice: false,

  // Page-by-page view state
  currentPageId: 'hero',
};

const PAGES = [
  { id: 'hero', label: 'Our Universe' },
  { id: 'gallery', label: 'Memory Scrapbook' },
  { id: 'reasons', label: 'Reasons' },
  { id: 'galaxy', label: 'Memory Galaxy' },
  { id: 'music-room', label: 'Music Room' },
  { id: 'letter', label: 'Love Letter' },
  { id: 'secret', label: 'Secret Note' },
  { id: 'ending', label: 'Final Scene' },
];

const POLAROID_TILTS = [-2.8, 2.2, -1.5, 2.6, -2.1, 1.4];

// ============================================================================
// Page-by-Page Navigation Controller
// ============================================================================

function closeChapterMenu() {
  const menu = $('chapter-menu-popover');
  const btn = $('pager-chapters-btn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function renderChapterMenu() {
  const menu = $('chapter-menu-popover');
  if (!menu) return;
  menu.innerHTML = '';

  PAGES.forEach((page, idx) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `chapter-menu-item${page.id === state.currentPageId ? ' is-active' : ''}`;
    item.setAttribute('role', 'menuitem');
    item.dataset.pageId = page.id;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = page.label;

    const numSpan = document.createElement('span');
    numSpan.className = 'chapter-menu-num';
    numSpan.textContent = `${String(idx + 1).padStart(2, '0')}`;

    item.append(labelSpan, numSpan);
    item.addEventListener('click', () => {
      closeChapterMenu();
      navigateToPage(page.id);
    });
    menu.appendChild(item);
  });

  // Render chapter progress dots rail
  const dotsWrap = $('chapter-progress-dots');
  if (dotsWrap) {
    dotsWrap.innerHTML = '';
    PAGES.forEach((page, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `chapter-dot-btn${page.id === state.currentPageId ? ' is-active' : ''}`;
      dot.dataset.pageId = page.id;
      dot.title = `${idx + 1}. ${page.label}`;
      dot.setAttribute('aria-label', `Go to ${page.label}`);
      dot.addEventListener('click', () => navigateToPage(page.id));
      dotsWrap.appendChild(dot);
    });
  }
}

let pageEnterTimer = null;

function navigateToPage(pageId, { updateHash = true } = {}) {
  const prevIdx = PAGES.findIndex((p) => p.id === state.currentPageId);
  const foundIdx = PAGES.findIndex((p) => p.id === pageId);
  const targetIdx = foundIdx === -1 ? 0 : foundIdx;
  const targetPage = PAGES[targetIdx];
  const pageChanged = state.currentPageId !== targetPage.id;
  const direction = prevIdx !== -1 && targetIdx < prevIdx ? 'backward' : 'forward';
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  state.currentPageId = targetPage.id;

  if (pageChanged && prevIdx !== -1) {
    if (typeof playSfx === 'function') playSfx('page');
    if (typeof selectSticker === 'function') selectSticker(null);
  }

  if (pageEnterTimer) {
    window.clearTimeout(pageEnterTimer);
    pageEnterTimer = null;
  }

  let activeSection = null;
  document.querySelectorAll('main > section').forEach((section) => {
    const isActive = section.id === targetPage.id;
    section.hidden = !isActive;
    section.classList.remove('is-page-entering');
    section.classList.toggle('is-page-active', isActive);
    section.classList.toggle('is-page-hidden', !isActive);
    if (isActive) {
      activeSection = section;
    }
  });

  if (activeSection && !prefersReduced) {
    activeSection.dataset.pageDir = direction;
    void activeSection.offsetWidth;
    activeSection.classList.add('is-page-entering');

    const veil = $('page-transition-veil');
    if (veil) {
      veil.classList.remove('is-sweeping');
      void veil.offsetWidth;
      veil.classList.add('is-sweeping');
    }

    const sectionToClean = activeSection;
    pageEnterTimer = window.setTimeout(() => {
      sectionToClean.classList.remove('is-page-entering');
      if (veil) veil.classList.remove('is-sweeping');
      pageEnterTimer = null;
    }, 1150);
  }

  const footer = $('site-footer');
  if (footer) {
    footer.hidden = targetPage.id !== 'ending';
  }

  const counterEl = $('pager-counter');
  const titleEl = $('pager-title');
  const prevBtn = $('edge-prev-btn');
  const nextBtn = $('edge-next-btn');

  if (counterEl) counterEl.textContent = `${targetIdx + 1} / ${PAGES.length}`;
  if (titleEl) titleEl.textContent = targetPage.label;
  if (prevBtn) {
    prevBtn.disabled = targetIdx === 0;
    prevBtn.hidden = targetIdx === 0;
  }
  if (nextBtn) {
    nextBtn.disabled = targetIdx === PAGES.length - 1;
    nextBtn.hidden = targetIdx === PAGES.length - 1;
  }

  document.querySelectorAll('.main-nav .nav-link').forEach((link) => {
    const hrefId = (link.getAttribute('href') || '').replace(/^#/, '');
    link.classList.toggle('is-active', hrefId === targetPage.id);
  });

  const menu = $('chapter-menu-popover');
  if (menu) {
    menu.querySelectorAll('.chapter-menu-item').forEach((item) => {
      item.classList.toggle('is-active', item.dataset.pageId === targetPage.id);
    });
  }

  const dotsWrap = $('chapter-progress-dots');
  if (dotsWrap) {
    dotsWrap.querySelectorAll('.chapter-dot-btn').forEach((dot) => {
      dot.classList.toggle('is-active', dot.dataset.pageId === targetPage.id);
    });
  }

  closeChapterMenu();
  window.scrollTo({ top: 0, behavior: 'auto' });

  if (updateHash && window.location.hash !== `#${targetPage.id}`) {
    window.history.replaceState(null, '', `#${targetPage.id}`);
  }

  if (targetPage.id === 'galaxy' || targetPage.id === 'ending') {
    window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }
}

// ============================================================================
// DOM Helpers & Feedback UI
// ============================================================================

const $ = (id) => document.getElementById(id);

function showToast(message) {
  const container = $('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast-item';
  toast.textContent = message;
  container.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3400);
}

function askConfirmation(title, message, confirmLabel = 'Confirm') {
  return new Promise((resolve) => {
    const modal = $('confirm-modal');
    const titleEl = $('confirm-modal-title');
    const msgEl = $('confirm-modal-message');
    const okBtn = $('confirm-ok-btn');
    const cancelBtn = $('confirm-cancel-btn');

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmLabel;
    modal.hidden = false;

    const cleanup = (result) => {
      modal.hidden = true;
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      resolve(result);
    };

    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === modal) cleanup(false);
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
  });
}

function openEditorModal(title, renderContentFn) {
  const modal = $('editor-modal');
  const titleEl = $('editor-modal-title');
  const bodyEl = $('editor-modal-body');

  titleEl.textContent = title;
  bodyEl.innerHTML = '';
  renderContentFn(bodyEl, () => {
    modal.hidden = true;
  });
  modal.hidden = false;
}

function closeEditorModal() {
  $('editor-modal').hidden = true;
}

function uid(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return `rgba(163, 21, 48, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(163, 21, 48, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustHexColor(hex, delta) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return hex;
  const clamp = (n) => Math.max(0, Math.min(255, n));
  const r = clamp(parseInt(clean.slice(0, 2), 16) + delta);
  const g = clamp(parseInt(clean.slice(2, 4), 16) + delta);
  const b = clamp(parseInt(clean.slice(4, 6), 16) + delta);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// ============================================================================
// Theme Presets, Colors, Fonts & Ambient Canvas (Stars, Hearts, Rose Petals)
// ============================================================================

const LIGHTING_MODES = ['auto', 'dawn', 'golden', 'sunset', 'starry', 'obsidian'];
const LIGHTING_LABELS = {
  auto: 'Auto (Follow Local Time)',
  dawn: 'Dawn & Soft Rose',
  golden: 'Golden Afternoon',
  sunset: 'Sunset Warmth',
  starry: 'Starry Midnight',
  obsidian: 'Obsidian Deep Noir',
};

function resolveEffectiveLighting(mode) {
  const chosen = mode || 'auto';
  if (chosen !== 'auto') return chosen;
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'dawn';
  if (hour >= 11 && hour < 17) return 'golden';
  if (hour >= 17 && hour < 20) return 'sunset';
  return 'starry';
}

function updateLightingQuickButton() {
  const btn = $('music-lighting-btn');
  if (!btn) return;
  const mode = state.settings.timeOfDayLighting || 'auto';
  const effective = resolveEffectiveLighting(mode);
  const label = LIGHTING_LABELS[mode] || LIGHTING_LABELS.auto;
  btn.title = mode === 'auto' ? `Lighting: Auto (${LIGHTING_LABELS[effective]})` : `Lighting: ${label}`;
  btn.setAttribute('aria-label', btn.title);
  btn.classList.toggle('is-active', mode !== 'auto');
}

function applyThemeAndFonts() {
  const s = state.settings;
  const rootStyle = document.documentElement.style;
  const displayFont = s.displayFont || DEFAULT_SETTINGS.displayFont;
  const bodyFont = s.bodyFont || DEFAULT_SETTINGS.bodyFont;
  const accent = s.accentColor || DEFAULT_SETTINGS.accentColor;
  const roseGold = s.roseGoldColor || DEFAULT_SETTINGS.roseGoldColor;
  const lightingMode = s.timeOfDayLighting || 'auto';

  document.body.dataset.theme = s.themePreset || 'crimson-noir';
  document.body.dataset.lighting = resolveEffectiveLighting(lightingMode);

  rootStyle.setProperty('--font-display', `'${displayFont}', Georgia, serif`);
  rootStyle.setProperty('--font-body', `'${bodyFont}', -apple-system, BlinkMacSystemFont, sans-serif`);
  rootStyle.setProperty('--crimson', accent);
  rootStyle.setProperty('--crimson-bright', adjustHexColor(accent, 28));
  rootStyle.setProperty('--crimson-deep', adjustHexColor(accent, -36));
  rootStyle.setProperty('--crimson-glow', hexToRgba(accent, 0.42));
  rootStyle.setProperty('--rose-gold', roseGold);
  rootStyle.setProperty('--rose-gold-bright', adjustHexColor(roseGold, 22));
  rootStyle.setProperty('--rose-gold-dim', adjustHexColor(roseGold, -34));
  rootStyle.setProperty('--border-rose', hexToRgba(roseGold, 0.22));
  rootStyle.setProperty('--border-rose-strong', hexToRgba(roseGold, 0.44));
  updateLightingQuickButton();
}

const ROSE_PETAL_PALETTES = [
  { hi: [244, 78, 108], mid: [176, 18, 48], lo: [82, 8, 26], rim: [255, 206, 200] },
  { hi: [232, 54, 86], mid: [152, 14, 42], lo: [68, 6, 22], rim: [255, 192, 196] },
  { hi: [248, 118, 142], mid: [192, 32, 62], lo: [96, 12, 32], rim: [255, 226, 218] },
  { hi: [212, 36, 68], mid: [128, 10, 34], lo: [52, 4, 18], rim: [246, 178, 186] },
  { hi: [245, 172, 162], mid: [188, 56, 78], lo: [98, 18, 36], rim: [255, 238, 224] },
];

function createRosePetalEntity(w, h, { alphaBoost = 1, speedBoost = 1 } = {}) {
  const depthRoll = Math.random();
  // 0 = distant bokeh, 1 = midground velvet, 2 = foreground luminous
  const depth = depthRoll < 0.34 ? 0 : depthRoll < 0.78 ? 1 : 2;
  const palette = ROSE_PETAL_PALETTES[Math.floor(Math.random() * ROSE_PETAL_PALETTES.length)];
  const baseScale = depth === 0 ? 0.38 + Math.random() * 0.24 : depth === 1 ? 0.62 + Math.random() * 0.32 : 0.92 + Math.random() * 0.42;
  const baseAlpha = depth === 0 ? 0.2 + Math.random() * 0.16 : depth === 1 ? 0.34 + Math.random() * 0.22 : 0.48 + Math.random() * 0.26;
  const baseVy = depth === 0 ? 0.24 + Math.random() * 0.22 : depth === 1 ? 0.46 + Math.random() * 0.38 : 0.74 + Math.random() * 0.48;

  return {
    x: Math.random() * w,
    y: Math.random() * h,
    depth,
    scale: baseScale,
    vy: baseVy * speedBoost,
    vx: (Math.random() - 0.34) * (0.2 + depth * 0.14),
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * (0.012 + depth * 0.01),
    swayAmp: 0.28 + depth * 0.26 + Math.random() * 0.2,
    swaySpeed: 0.0008 + Math.random() * 0.0007,
    phase: Math.random() * Math.PI * 2,
    flipPhase: Math.random() * Math.PI * 2,
    flipSpeed: 0.001 + Math.random() * 0.0012,
    aspect: 0.68 + Math.random() * 0.16,
    alpha: Math.min(0.86, baseAlpha * alphaBoost),
    palette,
  };
}

function getLubDubPulse(time, phase = 0, period = 2400) {
  const u = (((time + phase) % period) + period) % period / period;
  // Crisp primary "lub", quick valley, softer "dub", calm rest
  const lub = Math.exp(-Math.pow((u - 0.12) / 0.048, 2));
  const dub = 0.62 * Math.exp(-Math.pow((u - 0.26) / 0.052, 2));
  return Math.min(1, lub + dub);
}

function drawRosePetal(ctx, petal, time = 0) {
  const tilt = Math.cos(time * (petal.flipSpeed || 0.0012) + (petal.flipPhase || 0));
  const tiltAbs = Math.max(0.24, Math.abs(tilt));
  const sheen = 0.5 + 0.5 * tilt;
  const pal = petal.palette || {
    hi: [petal.r || 195, petal.g || 30, petal.b || 60],
    mid: [petal.r || 165, petal.g || 18, petal.b || 42],
    lo: [82, 8, 26],
    rim: [255, 206, 200],
  };

  ctx.save();
  ctx.translate(petal.x, petal.y);
  ctx.rotate(petal.rot);
  ctx.scale(petal.scale, petal.scale * (petal.aspect || 0.76) * (0.42 + 0.58 * tiltAbs));

  // Feathered luminous rim glow for foreground petals (zero shadowBlur cost)
  if (petal.depth === 2) {
    const glowGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 17);
    glowGrad.addColorStop(0, `rgba(${pal.hi[0]}, ${pal.hi[1]}, ${pal.hi[2]}, ${(petal.alpha * 0.22).toFixed(3)})`);
    glowGrad.addColorStop(1, `rgba(${pal.hi[0]}, ${pal.hi[1]}, ${pal.hi[2]}, 0)`);
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fillStyle = glowGrad;
    ctx.fill();
  }

  // Organic scalloped velvet rose petal silhouette with gentle top heart notch
  ctx.beginPath();
  ctx.moveTo(0, -10.5);
  ctx.bezierCurveTo(3.5, -14.5, 11.5, -11.5, 12.2, -2.5);
  ctx.bezierCurveTo(12.8, 5.2, 6.2, 11.5, 0, 14);
  ctx.bezierCurveTo(-6.2, 11.5, -12.8, 5.2, -12.2, -2.5);
  ctx.bezierCurveTo(-11.5, -11.5, -3.5, -14.5, 0, -10.5);
  ctx.closePath();

  const grad = ctx.createRadialGradient(-2.5, -3.5, 1.2, 0, 2, 16);
  grad.addColorStop(0, `rgba(${pal.hi[0]}, ${pal.hi[1]}, ${pal.hi[2]}, ${Math.min(0.95, petal.alpha * (0.85 + 0.25 * sheen)).toFixed(3)})`);
  grad.addColorStop(0.56, `rgba(${pal.mid[0]}, ${pal.mid[1]}, ${pal.mid[2]}, ${petal.alpha.toFixed(3)})`);
  grad.addColorStop(1, `rgba(${pal.lo[0]}, ${pal.lo[1]}, ${pal.lo[2]}, ${(petal.alpha * 0.92).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fill();

  // Translucent backlit rim & delicate central crease when angled toward the light
  if (petal.depth >= 1 && sheen > 0.35) {
    ctx.strokeStyle = `rgba(${pal.rim[0]}, ${pal.rim[1]}, ${pal.rim[2]}, ${(petal.alpha * 0.28 * sheen).toFixed(3)})`;
    ctx.lineWidth = 0.7;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 10.5);
    ctx.quadraticCurveTo(1.1, 1, 0, -8.5);
    ctx.strokeStyle = `rgba(${pal.rim[0]}, ${pal.rim[1]}, ${pal.rim[2]}, ${(petal.alpha * 0.2 * sheen).toFixed(3)})`;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  ctx.restore();
}

function initUniverseCanvas() {
  const canvas = $('universe-canvas');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0;
  let height = 0;
  let particles = [];
  let hearts = [];
  let petals = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  let shootingStars = [];
  let swirlMotes = [];
  const starTrail = [];
  const pointer = {
    x: -9999,
    y: -9999,
    lastX: -9999,
    lastY: -9999,
    vx: 0,
    vy: 0,
    active: false,
    energy: 0,
    lastMoveAt: 0,
  };

  if (!prefersReduced) {
    let lastTrailTs = 0;

    const handlePointerMove = (e) => {
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      const now = performance.now();
      if (!pointer.active) {
        pointer.lastX = e.clientX;
        pointer.lastY = e.clientY;
      } else {
        const dx = e.clientX - pointer.lastX;
        const dy = e.clientY - pointer.lastY;
        pointer.vx = Math.max(-24, Math.min(24, pointer.vx * 0.5 + dx * 0.5));
        pointer.vy = Math.max(-24, Math.min(24, pointer.vy * 0.5 + dy * 0.5));
        pointer.lastX = e.clientX;
        pointer.lastY = e.clientY;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      pointer.lastMoveAt = now;
      pointer.energy = Math.min(1, pointer.energy + 0.22);

      if (now - lastTrailTs < 20) return;
      lastTrailTs = now;
      const speed = Math.hypot(pointer.vx, pointer.vy);
      const count = speed > 10 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spread = 2 + Math.random() * 6;
        starTrail.push({
          x: e.clientX + Math.cos(angle) * spread,
          y: e.clientY + Math.sin(angle) * spread,
          vx: Math.cos(angle) * 0.55 - pointer.vy * 0.06,
          vy: Math.sin(angle) * 0.55 + pointer.vx * 0.06 - 0.18,
          r: 1 + Math.random() * 2.1,
          life: 0,
          maxLife: 34 + Math.random() * 22,
          isRose: Math.random() > 0.32,
          swirlDir: 1,
        });
      }
      if (starTrail.length > 64) starTrail.splice(0, starTrail.length - 64);
    };

    const handlePointerDown = (e) => {
      if (e.target && e.target.closest?.('button, input, textarea, select, a, .app-lock-overlay')) return;
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.active = true;
      pointer.lastMoveAt = performance.now();
      pointer.energy = 1;

      const burstCount = 10;
      for (let i = 0; i < burstCount; i++) {
        const ang = (Math.PI * 2 * i) / burstCount + (Math.random() - 0.5) * 0.3;
        const spd = 1.4 + Math.random() * 1.9;
        starTrail.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 1.4 + Math.random() * 2.1,
          life: 0,
          maxLife: 40 + Math.random() * 18,
          isRose: i % 2 === 0,
          swirlDir: 1,
        });
      }
      if (starTrail.length > 72) starTrail.splice(0, starTrail.length - 72);
    };

    const clearPointer = () => {
      pointer.active = false;
      pointer.vx = 0;
      pointer.vy = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerleave', clearPointer, { passive: true });
    window.addEventListener('pointercancel', clearPointer, { passive: true });
    window.addEventListener('blur', clearPointer);
  }

  function createEntities() {
    const starCount = Math.min(76, Math.max(34, Math.floor((width * height) / 22000)));
    const heartCount = Math.min(18, Math.max(8, Math.floor(width / 88)));
    const petalCount = Math.min(32, Math.max(14, Math.floor(width / 48)));
    const moteCount = Math.min(64, Math.max(34, Math.floor((width * height) / 26000)));

    particles = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      swirlVx: 0,
      swirlVy: 0,
      r: 0.8 + Math.random() * 2.2,
      alpha: 0.2 + Math.random() * 0.6,
      vy: 0.05 + Math.random() * 0.18,
      vx: (Math.random() - 0.5) * 0.1,
      phase: Math.random() * Math.PI * 2,
      pulseSpeed: 0.0012 + Math.random() * 0.0028,
      isRose: Math.random() > 0.3,
      isMajor: Math.random() > 0.82,
    }));

    swirlMotes = Array.from({ length: moteCount }, () => {
      const x = Math.random() * width;
      const y = Math.random() * height;
      return {
        x,
        y,
        px: x,
        py: y,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -(0.08 + Math.random() * 0.24),
        r: 0.9 + Math.random() * 1.9,
        alpha: 0.22 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
        hueType: Math.random(), // <0.45 rose-gold, <0.8 crimson-blush, else warm ivory
        orbitSign: 1,
        orbitSpeed: 0.8 + Math.random() * 0.45,
        swirlGlow: 0,
      };
    });

    shootingStars = Array.from({ length: 3 }, () => ({
      active: false,
      x: 0,
      y: 0,
      len: 80 + Math.random() * 120,
      speed: 10 + Math.random() * 12,
      angle: Math.PI / 4 + (Math.random() - 0.5) * 0.15,
      alpha: 0,
      timer: Math.random() * 400 + 120,
    }));

    hearts = Array.from({ length: heartCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 7.5 + Math.random() * 11,
      vy: 0.2 + Math.random() * 0.34,
      swayAmp: 0.28 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      beatOffset: Math.random() * 2400,
      alpha: 0.16 + Math.random() * 0.28,
    }));

    petals = Array.from({ length: petalCount }, () => ({
      ...createRosePetalEntity(width, height),
      swirlVx: 0,
      swirlVy: 0,
    }));
    petals.sort((a, b) => a.depth - b.depth);
  }

  function drawHeart(x, y, size, alpha, pulse = 0) {
    const scaleBoost = 1 + pulse * 0.22;
    const glowAlpha = Math.min(0.92, alpha + pulse * 0.3);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale((size / 20) * scaleBoost, (size / 20) * scaleBoost);

    // Soft heartbeat aura ring (zero shadowBlur cost for smooth 60fps)
    const auraRad = 18 + pulse * 10;
    const auraGrad = ctx.createRadialGradient(0, -6, 2, 0, -6, auraRad);
    auraGrad.addColorStop(0, `rgba(244, 64, 98, ${(0.22 + pulse * 0.28).toFixed(3)})`);
    auraGrad.addColorStop(1, 'rgba(244, 64, 98, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, -6, auraRad, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.bezierCurveTo(-10, -4, -14, -13, -7, -17);
    ctx.bezierCurveTo(-2, -20, 0, -14, 0, -12);
    ctx.bezierCurveTo(0, -14, 2, -20, 7, -17);
    ctx.bezierCurveTo(14, -13, 10, -4, 0, 6);
    ctx.closePath();
    const grad = ctx.createRadialGradient(-2.5, -9, 1, 0, -5, 16);
    grad.addColorStop(0, `rgba(255, 168, 178, ${Math.min(0.95, glowAlpha * 0.96).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(226, 36, 72, ${glowAlpha.toFixed(3)})`);
    grad.addColorStop(1, `rgba(128, 12, 36, ${(glowAlpha * 0.9).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  function renderFrame(time = 0) {
    ctx.clearRect(0, 0, width, height);

    // Smoothly decay cursor momentum & swirl energy
    if (!prefersReduced) {
      const idleMs = performance.now() - pointer.lastMoveAt;
      pointer.vx *= 0.9;
      pointer.vy *= 0.9;
      const targetEnergy = pointer.active ? (idleMs < 140 ? 1 : 0.48) : 0;
      pointer.energy += (targetEnergy - pointer.energy) * 0.06;
    }

    const hasPointer =
      !prefersReduced &&
      pointer.active &&
      Number.isFinite(pointer.x) &&
      Number.isFinite(pointer.y);

    // Subtle cursor starlight aura halo when pointer is active
    if (hasPointer && pointer.energy > 0.04) {
      const auraR = 115 + pointer.energy * 55;
      const halo = ctx.createRadialGradient(pointer.x, pointer.y, 4, pointer.x, pointer.y, auraR);
      halo.addColorStop(0, `rgba(244, 152, 168, ${(0.085 * pointer.energy).toFixed(3)})`);
      halo.addColorStop(0.45, `rgba(214, 34, 68, ${(0.042 * pointer.energy).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(163, 21, 48, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.settings.animStars !== false) {
      // 1. Shimmering & pulsing background stars (gently swirled by cursor)
      const starLinks = [];
      for (const p of particles) {
        if (!prefersReduced) {
          if (hasPointer && pointer.energy > 0.05) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 190 * 190 && distSq > 16) {
              const dist = Math.sqrt(distSq);
              const falloff = (1 - dist / 190) * pointer.energy;
              const nx = dx / dist;
              const ny = dy / dist;
              // Tangential swirl around cursor
              p.swirlVx += (-ny * 0.14 + pointer.vx * 0.008) * falloff;
              p.swirlVy += (nx * 0.14 + pointer.vy * 0.008) * falloff;
              if (dist < 145) {
                starLinks.push({ x: p.x, y: p.y, strength: 1 - dist / 145 });
              }
            }
          }
          p.swirlVx *= 0.92;
          p.swirlVy *= 0.92;
          p.y -= p.vy - p.swirlVy;
          p.x += p.vx + p.swirlVx;
          if (p.y < -15) p.y = height + 15;
          if (p.y > height + 15) p.y = -15;
          if (p.x < -15) p.x = width + 15;
          if (p.x > width + 15) p.x = -15;
        }
        const pulse = prefersReduced ? 1 : 0.45 + 0.55 * Math.sin(time * p.pulseSpeed + p.phase);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (p.isMajor ? 1.25 : 1), 0, Math.PI * 2);
        ctx.fillStyle = p.isRose
          ? `rgba(242, 204, 192, ${p.alpha * pulse})`
          : `rgba(230, 68, 98, ${p.alpha * pulse})`;
        ctx.fill();

        // Extra twinkle flare for major constellation stars
        if (p.isMajor && pulse > 0.78) {
          ctx.save();
          ctx.strokeStyle = `rgba(255, 235, 225, ${(pulse - 0.78) * 0.8})`;
          ctx.lineWidth = 0.8;
          const flareLen = p.r * 3.5 * pulse;
          ctx.beginPath();
          ctx.moveTo(p.x - flareLen, p.y);
          ctx.lineTo(p.x + flareLen, p.y);
          ctx.moveTo(p.x, p.y - flareLen);
          ctx.lineTo(p.x, p.y + flareLen);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Delicate ephemeral constellation filaments near the cursor
      if (hasPointer && starLinks.length && pointer.energy > 0.08) {
        ctx.lineWidth = 0.65;
        for (let i = 0; i < Math.min(starLinks.length, 6); i++) {
          const sl = starLinks[i];
          ctx.strokeStyle = `rgba(248, 204, 192, ${(sl.strength * 0.22 * pointer.energy).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(sl.x, sl.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }

      // 1b. Interactive swirling stardust motes orbiting around cursor
      if (!prefersReduced) {
        const vortexR = 230;
        const vortexRSq = vortexR * vortexR;
        ctx.lineCap = 'round';
        for (const m of swirlMotes) {
          m.px = m.x;
          m.py = m.y;

          let caught = 0;
          if (hasPointer && pointer.energy > 0.04) {
            const dx = pointer.x - m.x;
            const dy = pointer.y - m.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < vortexRSq && distSq > 9) {
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const ny = dy / dist;
              const falloff = Math.pow(1 - dist / vortexR, 1.35) * pointer.energy;
              caught = falloff;

              // Orbital swirl force + gentle ring equilibrium around ~62px
              const tangential =
                (0.34 + 0.24 * Math.min(1, Math.hypot(pointer.vx, pointer.vy) / 14)) *
                m.orbitSign *
                (m.orbitSpeed || 1);
              const radial = dist > 68 ? 0.12 : dist < 44 ? -0.18 : 0;
              m.vx += (-ny * tangential + nx * radial + pointer.vx * 0.018) * falloff;
              m.vy += (nx * tangential + ny * radial + pointer.vy * 0.018) * falloff;
            }
          }

          // Subtle ambient drift and smooth damping
          m.vx += Math.sin(time * 0.0005 + m.phase) * 0.006;
          m.vy += Math.cos(time * 0.00042 + m.phase) * 0.004;
          const speed = Math.hypot(m.vx, m.vy);
          const maxSpd = 0.6 + caught * 3.8;
          if (speed > maxSpd) {
            const s = maxSpd / speed;
            m.vx *= s;
            m.vy *= s;
          }
          m.vx *= caught > 0.05 ? 0.96 : 0.985;
          m.vy *= caught > 0.05 ? 0.96 : 0.985;

          m.x += m.vx;
          m.y += m.vy;
          m.swirlGlow += (caught - m.swirlGlow) * 0.12;

          if (m.y < -20) {
            m.y = height + 20;
            m.py = m.y;
            m.x = Math.random() * width;
            m.px = m.x;
          } else if (m.y > height + 20) {
            m.y = -20;
            m.py = m.y;
          }
          if (m.x < -20) {
            m.x = width + 20;
            m.px = m.x;
          } else if (m.x > width + 20) {
            m.x = -20;
            m.px = m.x;
          }

          const twinkle = 0.65 + 0.35 * Math.sin(time * 0.002 + m.phase);
          const a = Math.min(0.92, (m.alpha + m.swirlGlow * 0.52) * twinkle);
          const rgb =
            m.hueType < 0.46
              ? '248, 206, 188'
              : m.hueType < 0.8
                ? '244, 108, 138'
                : '255, 242, 232';

          // Silky orbital ribbon streak while actively swirling
          if (m.swirlGlow > 0.1) {
            ctx.strokeStyle = `rgba(${rgb}, ${(a * m.swirlGlow * 0.72).toFixed(3)})`;
            ctx.lineWidth = m.r * (0.85 + m.swirlGlow * 0.5);
            ctx.beginPath();
            ctx.moveTo(m.px, m.py);
            ctx.lineTo(m.x, m.y);
            ctx.stroke();
          }

          ctx.fillStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r * (1 + m.swirlGlow * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. Shimmering shooting stars / meteors
      if (!prefersReduced) {
        for (const s of shootingStars) {
          if (!s.active) {
            s.timer -= 1;
            if (s.timer <= 0) {
              s.active = true;
              s.x = Math.random() * (width * 0.75) + width * 0.1;
              s.y = Math.random() * (height * 0.4);
              s.len = 100 + Math.random() * 140;
              s.speed = 12 + Math.random() * 10;
              s.alpha = 0.85 + Math.random() * 0.15;
              s.timer = Math.random() * 320 + 200;
            }
          } else {
            s.x += Math.cos(s.angle) * s.speed;
            s.y += Math.sin(s.angle) * s.speed;
            s.alpha -= 0.014;

            const tailX = s.x - Math.cos(s.angle) * s.len;
            const tailY = s.y - Math.sin(s.angle) * s.len;

            const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
            grad.addColorStop(0, `rgba(255, 242, 235, ${Math.max(0, s.alpha)})`);
            grad.addColorStop(0.35, `rgba(240, 120, 150, ${Math.max(0, s.alpha * 0.7)})`);
            grad.addColorStop(1, 'rgba(163, 21, 48, 0)');

            ctx.save();
            ctx.strokeStyle = grad;
            ctx.lineWidth = 2.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(tailX, tailY);
            ctx.stroke();

            // Bright sparkling head
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, s.alpha)})`;
            ctx.beginPath();
            ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            if (s.alpha <= 0 || s.x > width + 100 || s.y > height + 100) {
              s.active = false;
            }
          }
        }
      }
    }

    if (state.settings.animHearts !== false) {
      for (const h of hearts) {
        if (!prefersReduced) {
          h.y -= h.vy;
          h.x += Math.sin(time * 0.001 + h.phase) * h.swayAmp;
          if (h.y < -30) {
            h.y = height + 30;
            h.x = Math.random() * width;
          }
        }
        const pulse = prefersReduced ? 0 : getLubDubPulse(time, h.beatOffset, 2500);
        drawHeart(h.x, h.y, h.size, h.alpha, pulse);
      }
    }

    if (state.settings.animPetals !== false) {
      const breeze = prefersReduced ? 0 : Math.sin(time * 0.00042) * 0.36 + Math.cos(time * 0.00018) * 0.16;
      for (const pt of petals) {
        if (!prefersReduced) {
          if (hasPointer && pointer.energy > 0.05) {
            const dx = pointer.x - pt.x;
            const dy = pointer.y - pt.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 185 * 185 && distSq > 16) {
              const dist = Math.sqrt(distSq);
              const falloff = (1 - dist / 185) * pointer.energy * (0.45 + pt.depth * 0.32);
              const nx = dx / dist;
              const ny = dy / dist;
              pt.swirlVx += (-ny * 0.16 + pointer.vx * 0.018) * falloff;
              pt.swirlVy += (nx * 0.14 + pointer.vy * 0.018) * falloff;
              pt.rot += 0.032 * falloff;
            }
          }
          pt.swirlVx *= 0.94;
          pt.swirlVy *= 0.94;
          pt.y += pt.vy + pt.swirlVy;
          pt.x += pt.vx + pt.swirlVx + breeze * (0.45 + pt.depth * 0.3) + Math.sin(time * pt.swaySpeed + pt.phase) * pt.swayAmp;
          pt.rot += pt.vRot + Math.sin(time * 0.0009 + pt.phase) * 0.004;
          if (pt.y > height + 34) {
            pt.y = -34;
            pt.x = Math.random() * width;
          }
          if (pt.x > width + 34) pt.x = -34;
          if (pt.x < -34) pt.x = width + 34;
        }
        drawRosePetal(ctx, pt, time);
      }
    }

    // Gentle swirling cursor starlight trail & tap sparks (lightweight concentric circles)
    if (!prefersReduced && starTrail.length) {
      for (let i = starTrail.length - 1; i >= 0; i--) {
        const sp = starTrail[i];
        sp.life += 1;
        if (sp.life >= sp.maxLife) {
          starTrail.splice(i, 1);
          continue;
        }
        // Subtle curl so trail sparks gently arc into the vortex direction
        const curl = 0.045 * (sp.swirlDir || 1);
        const nvx = sp.vx * Math.cos(curl) - sp.vy * Math.sin(curl);
        const nvy = sp.vx * Math.sin(curl) + sp.vy * Math.cos(curl);
        sp.vx = nvx * 0.97;
        sp.vy = nvy * 0.97;
        sp.x += sp.vx;
        sp.y += sp.vy;
        const t = 1 - sp.life / sp.maxLife;
        const alpha = Math.pow(t, 1.45) * 0.8;
        const rad = sp.r * (0.55 + 0.75 * t);
        if (sp.isRose) {
          ctx.fillStyle = `rgba(244, 152, 168, ${(alpha * 0.22).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rad * 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 226, 208, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rad * 0.85, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(232, 178, 157, ${(alpha * 0.2).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rad * 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 246, 232, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rad * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (!prefersReduced) {
      requestAnimationFrame(renderFrame);
    }
  }

  resize();
  createEntities();
  renderFrame(0);

  window.addEventListener('resize', () => {
    resize();
    createEntities();
    if (prefersReduced) renderFrame(0);
  });
}

// ============================================================================
// 1. Cinematic Introduction Curtain
// ============================================================================

function initIntroPetalsCanvas() {
  const canvas = $('intro-petals-canvas');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const petals = Array.from({ length: 34 }, () =>
    createRosePetalEntity(w, h, { alphaBoost: 1.2, speedBoost: 1.22 })
  );
  petals.sort((a, b) => a.depth - b.depth);

  let rafId = null;
  const draw = (t = 0) => {
    if ($('cinema-intro-overlay').hidden) {
      rafId = null;
      return;
    }
    ctx.clearRect(0, 0, w, h);
    const breeze = prefersReduced ? 0 : Math.sin(t * 0.00048) * 0.44 + Math.cos(t * 0.00022) * 0.18;
    for (const p of petals) {
      if (!prefersReduced) {
        p.y += p.vy;
        p.x += p.vx + breeze * (0.45 + p.depth * 0.32) + Math.sin(t * p.swaySpeed + p.phase) * p.swayAmp;
        p.rot += p.vRot + Math.sin(t * 0.001 + p.phase) * 0.004;
        if (p.y > h + 30) {
          p.y = -30;
          p.x = Math.random() * w;
        }
        if (p.x > w + 30) p.x = -30;
        if (p.x < -30) p.x = w + 30;
      }
      drawRosePetal(ctx, p, t);
    }
    if (!prefersReduced) rafId = requestAnimationFrame(draw);
  };

  draw(0);
  window.addEventListener('resize', () => {
    if (!$('cinema-intro-overlay').hidden) {
      resize();
      if (prefersReduced) draw(0);
    }
  });
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
  };
}

function runCinemaIntro(force = false) {
  const overlay = $('cinema-intro-overlay');
  if (!overlay) return;

  if (!force && state.settings.showCinemaIntro === false) {
    overlay.hidden = true;
    return;
  }

  if (state.introTimer) {
    window.clearTimeout(state.introTimer);
    state.introTimer = null;
  }

  $('cinema-intro-title').textContent = state.settings.heroTitle || DEFAULT_SETTINGS.heroTitle;
  $('cinema-enter-label').textContent = state.settings.introBtnLabel || DEFAULT_SETTINGS.introBtnLabel;

  overlay.classList.remove('is-exiting');
  overlay.hidden = false;
  initIntroPetalsCanvas();

  const targetEl = $('cinema-intro-typewriter');
  const text = state.settings.introTypewriterText || DEFAULT_SETTINGS.introTypewriterText;
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced) {
    targetEl.textContent = text;
    targetEl.classList.remove('is-typing');
    return;
  }

  targetEl.textContent = '';
  targetEl.classList.add('is-typing');
  let i = 0;

  const tick = () => {
    if (overlay.hidden || i >= text.length) {
      targetEl.classList.remove('is-typing');
      return;
    }
    targetEl.textContent += text[i];
    i += 1;
    state.introTimer = window.setTimeout(tick, 32);
  };

  state.introTimer = window.setTimeout(tick, 450);
}

function closeCinemaIntro() {
  const overlay = $('cinema-intro-overlay');
  if (!overlay || overlay.hidden) return;
  if (state.introTimer) {
    window.clearTimeout(state.introTimer);
    state.introTimer = null;
  }
  overlay.classList.add('is-exiting');
  window.setTimeout(() => {
    overlay.hidden = true;
    overlay.classList.remove('is-exiting');
  }, 750);
}

// ============================================================================
// Settings & Live Relationship Timer
// ============================================================================

function applySettingsToDOM() {
  const s = state.settings;
  applyThemeAndFonts();

  document.title = s.websiteTitle || DEFAULT_SETTINGS.websiteTitle;
  const navBrand = $('nav-brand');
  if (navBrand) navBrand.textContent = s.websiteTitle;
  const footerBrand = $('footer-brand');
  if (footerBrand) footerBrand.textContent = s.websiteTitle;
  const heroKicker = $('hero-kicker');
  if (heroKicker) heroKicker.textContent = s.heroKicker;
  const heroTitle = $('hero-title');
  if (heroTitle) heroTitle.textContent = s.heroTitle;
  const heroSubtitle = $('hero-subtitle');
  if (heroSubtitle) heroSubtitle.textContent = s.heroSubtitle;
  const timerLabel = $('timer-label');
  if (timerLabel) timerLabel.textContent = s.timerLabel;

  const cinemaTitle = $('cinema-intro-title');
  if (cinemaTitle) cinemaTitle.textContent = s.heroTitle || DEFAULT_SETTINGS.heroTitle;
  const cinemaEnterLabel = $('cinema-enter-label');
  if (cinemaEnterLabel) cinemaEnterLabel.textContent = s.introBtnLabel || DEFAULT_SETTINGS.introBtnLabel;

  const galleryHeading = $('gallery-heading');
  if (galleryHeading) galleryHeading.textContent = s.galleryHeading;
  const gallerySub = $('gallery-subheading');
  if (gallerySub) gallerySub.textContent = s.gallerySubheading;
  const storyHeading = $('story-heading');
  if (storyHeading) storyHeading.textContent = s.storyHeading;
  const storySub = $('story-subheading');
  if (storySub) storySub.textContent = s.storySubheading;
  const reasonsHeading = $('reasons-heading');
  if (reasonsHeading) reasonsHeading.textContent = s.reasonsHeading || DEFAULT_SETTINGS.reasonsHeading;
  const reasonsSub = $('reasons-subheading');
  if (reasonsSub) reasonsSub.textContent = s.reasonsSubheading || DEFAULT_SETTINGS.reasonsSubheading;
  const galaxyHeading = $('galaxy-heading');
  if (galaxyHeading) galaxyHeading.textContent = s.galaxyHeading || DEFAULT_SETTINGS.galaxyHeading;
  const galaxySub = $('galaxy-subheading');
  if (galaxySub) galaxySub.textContent = s.galaxySubheading || DEFAULT_SETTINGS.galaxySubheading;
  const musicHeading = $('music-room-heading');
  if (musicHeading) musicHeading.textContent = s.musicRoomHeading || DEFAULT_SETTINGS.musicRoomHeading;
  const musicSub = $('music-room-subheading');
  if (musicSub) musicSub.textContent = s.musicRoomSubheading || DEFAULT_SETTINGS.musicRoomSubheading;
  const roomDedication = $('room-song-dedication');
  if (roomDedication) roomDedication.textContent = s.musicDedication || DEFAULT_SETTINGS.musicDedication;

  const letterHeading = $('letter-heading');
  if (letterHeading) letterHeading.textContent = s.letterHeading;
  const letterSub = $('letter-subheading');
  if (letterSub) letterSub.textContent = s.letterSubheading;

  const endingTitle = $('ending-title');
  if (endingTitle) endingTitle.textContent = s.endingTitle || DEFAULT_SETTINGS.endingTitle;
  const endingMsg = $('ending-message');
  if (endingMsg) endingMsg.textContent = s.endingMessage || DEFAULT_SETTINGS.endingMessage;

  updateRelationshipTimer();
  renderHeroFloatingPolaroids();
}

function formatDateReadable(dateObj) {
  return dateObj.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function updateRelationshipTimer() {
  const raw = state.settings.anniversaryDate || DEFAULT_SETTINGS.anniversaryDate;
  const target = new Date(raw);
  if (Number.isNaN(target.getTime())) return;

  const now = new Date();
  const isFuture = target > now;
  const start = isFuture ? now : target;
  const end = isFuture ? target : now;

  let years = end.getFullYear() - start.getFullYear();
  const anniversaryCheck = new Date(start);
  anniversaryCheck.setFullYear(start.getFullYear() + years);
  if (anniversaryCheck > end) {
    years -= 1;
    anniversaryCheck.setFullYear(start.getFullYear() + years);
  }

  let remainderMs = Math.max(0, end.getTime() - anniversaryCheck.getTime());
  const dayMs = 86400000;
  const hourMs = 3600000;
  const minMs = 60000;

  const days = Math.floor(remainderMs / dayMs);
  remainderMs -= days * dayMs;
  const hours = Math.floor(remainderMs / hourMs);
  remainderMs -= hours * hourMs;
  const minutes = Math.floor(remainderMs / minMs);
  remainderMs -= minutes * minMs;
  const seconds = Math.floor(remainderMs / 1000);

  const setTimerDigit = (id, nextText) => {
    const el = $(id);
    if (!el) return;
    const prevText = el.dataset.prevValue;
    el.textContent = nextText;
    el.dataset.prevValue = nextText;
    if (prevText === undefined || prevText === nextText) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.classList.remove('is-pulsing');
    void el.offsetWidth;
    el.classList.add('is-pulsing');
  };

  const pad = (n) => String(Math.max(0, n)).padStart(2, '0');
  setTimerDigit('t-years', pad(years));
  setTimerDigit('t-days', String(days).padStart(2, '0'));
  setTimerDigit('t-hours', pad(hours));
  setTimerDigit('t-minutes', pad(minutes));
  setTimerDigit('t-seconds', pad(seconds));

  $('timer-since-date').textContent = isFuture
    ? `Until ${formatDateReadable(target)}`
    : `Since ${formatDateReadable(target)}`;

  const noteEl = $('timer-anniversary-note');
  const alertEl = $('milestone-alert-banner');
  const gridEl = $('milestone-countdown-grid');

  if (isFuture) {
    if (noteEl) noteEl.textContent = 'Counting every heartbeat until our moment arrives.';
    if (alertEl) alertEl.hidden = true;
    if (gridEl) gridEl.innerHTML = '';
    return;
  }

  const startDay = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const totalDays = Math.max(0, Math.round((today.getTime() - startDay.getTime()) / dayMs));

  const getClampedMonthDate = (year, month, desiredDay) => {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(desiredDay, lastDay));
  };

  // 1. Yearly Anniversary (Nov 29 by default)
  let nextAnniv = getClampedMonthDate(now.getFullYear(), target.getMonth(), target.getDate());
  let annivYears = nextAnniv.getFullYear() - target.getFullYear();
  if (nextAnniv < today) {
    nextAnniv = getClampedMonthDate(now.getFullYear() + 1, target.getMonth(), target.getDate());
    annivYears += 1;
  }
  const daysToAnniv = Math.round((nextAnniv.getTime() - today.getTime()) / dayMs);

  // 2. Monthly Monthsary (29th of each month by default)
  const targetDay = target.getDate();
  let nextMonth = getClampedMonthDate(now.getFullYear(), now.getMonth(), targetDay);
  if (nextMonth < today) {
    nextMonth = getClampedMonthDate(now.getFullYear(), now.getMonth() + 1, targetDay);
  }
  const monthsCount =
    (nextMonth.getFullYear() - target.getFullYear()) * 12 +
    (nextMonth.getMonth() - target.getMonth());
  const daysToMonth = Math.round((nextMonth.getTime() - today.getTime()) / dayMs);

  // 3. 100-Day Milestone
  const isHundredToday = totalDays > 0 && totalDays % 100 === 0;
  const nextHundredNum = isHundredToday
    ? totalDays
    : (Math.floor(totalDays / 100) + 1) * 100;
  const nextHundredDate = new Date(startDay);
  nextHundredDate.setDate(startDay.getDate() + nextHundredNum);
  const daysToHundred = isHundredToday
    ? 0
    : Math.max(0, Math.round((nextHundredDate.getTime() - today.getTime()) / dayMs));

  const ordinal = (n) => {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    const mod10 = n % 10;
    if (mod10 === 1) return `${n}st`;
    if (mod10 === 2) return `${n}nd`;
    if (mod10 === 3) return `${n}rd`;
    return `${n}th`;
  };

  if (noteEl) {
    if (daysToAnniv === 0) {
      noteEl.textContent = `Happy ${ordinal(Math.max(1, annivYears))} Anniversary Today`;
    } else {
      noteEl.textContent = `Day ${totalDays.toLocaleString()} together · ${daysToAnniv} ${daysToAnniv === 1 ? 'day' : 'days'} until our ${ordinal(Math.max(1, annivYears))} anniversary`;
    }
  }

  // Celebration / upcoming alert banner (within 3 days or today)
  let alertText = '';
  let celebrateToday = false;
  if (daysToAnniv === 0) {
    alertText = `Happy ${ordinal(Math.max(1, annivYears))} Anniversary, Baobei! Celebrating every moment since ${formatDateReadable(target)}.`;
    celebrateToday = true;
  } else if (isHundredToday) {
    alertText = `Happy ${nextHundredNum} Days Together! A milestone glowing bright in our universe.`;
    celebrateToday = true;
  } else if (daysToMonth === 0 && monthsCount > 0) {
    alertText = `Happy ${ordinal(monthsCount)} Monthsary! Another month of choosing you.`;
    celebrateToday = true;
  } else if (daysToAnniv <= 3) {
    alertText = `Reminder: Our ${ordinal(Math.max(1, annivYears))} Anniversary is in ${daysToAnniv} ${daysToAnniv === 1 ? 'day' : 'days'} (${formatDateReadable(nextAnniv)}).`;
  } else if (daysToHundred <= 3) {
    alertText = `Reminder: Day ${nextHundredNum} milestone is in ${daysToHundred} ${daysToHundred === 1 ? 'day' : 'days'} (${formatDateReadable(nextHundredDate)}).`;
  } else if (daysToMonth <= 3 && monthsCount > 0) {
    alertText = `Reminder: Our ${ordinal(monthsCount)} Monthsary is in ${daysToMonth} ${daysToMonth === 1 ? 'day' : 'days'} (${formatDateReadable(nextMonth)}).`;
  }

  if (alertEl) {
    if (alertText) {
      alertEl.textContent = alertText;
      alertEl.hidden = false;
    } else {
      alertEl.hidden = true;
    }
  }

  if (celebrateToday && alertText) {
    const todayKey = `${today.toISOString().slice(0, 10)}:${alertText}`;
    if (state.milestoneToastShownKey !== todayKey) {
      state.milestoneToastShownKey = todayKey;
      showToast(alertText);
      const showcase = $('timer-showcase');
      if (showcase) spawnHeartBurst(showcase);
    }
  }

  if (gridEl) {
    const items = [
      {
        label: `${ordinal(Math.max(1, monthsCount))} Monthsary`,
        days: daysToMonth,
        date: nextMonth,
      },
      {
        label: `${nextHundredNum}-Day Mark`,
        days: daysToHundred,
        date: nextHundredDate,
      },
      {
        label: `${ordinal(Math.max(1, annivYears))} Anniversary`,
        days: daysToAnniv,
        date: nextAnniv,
      },
    ];
    gridEl.innerHTML = '';
    items.forEach((m) => {
      const card = document.createElement('div');
      card.className = 'milestone-item';
      if (m.days === 0) card.classList.add('is-today');
      else if (m.days <= 3) card.classList.add('is-soon');

      const lbl = document.createElement('span');
      lbl.className = 'milestone-item-label';
      lbl.textContent = m.label;

      const val = document.createElement('span');
      val.className = 'milestone-item-value tabular-nums';
      val.textContent = m.days === 0 ? 'Today!' : `${m.days} ${m.days === 1 ? 'day' : 'days'}`;

      const dt = document.createElement('span');
      dt.className = 'milestone-item-date';
      dt.textContent = m.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

      card.append(lbl, val, dt);
      gridEl.appendChild(card);
    });
  }
}

async function loadBackgroundMedia() {
  try {
    const heroBg = await getMedia('hero-bg');
    if (state.heroBgUrl) {
      URL.revokeObjectURL(state.heroBgUrl);
      state.heroBgUrl = null;
    }
    if (heroBg && heroBg.blob) {
      state.heroBgUrl = URL.createObjectURL(heroBg.blob);
      $('hero-bg-img').src = state.heroBgUrl;
    } else {
      $('hero-bg-img').src = DEFAULT_HERO_BG;
    }

    const pageBg = await getMedia('page-bg');
    if (state.pageBgUrl) {
      URL.revokeObjectURL(state.pageBgUrl);
      state.pageBgUrl = null;
    }
    const layer = $('page-bg-layer');
    if (pageBg && pageBg.blob) {
      state.pageBgUrl = URL.createObjectURL(pageBg.blob);
      layer.style.backgroundImage = `url("${state.pageBgUrl}")`;
      layer.classList.add('has-bg');
    } else {
      layer.style.backgroundImage = '';
      layer.classList.remove('has-bg');
    }
  } catch (err) {
    showToast(err.message || 'Could not load background images.');
  }
}

// ============================================================================
// 2. Interactive Polaroid Photo Scrapbook & Stickers
// ============================================================================

function createStickerBadge(type) {
  if (!type || type === 'none') return null;

  const badge = document.createElement('span');
  badge.className = 'polaroid-sticker';
  badge.setAttribute('aria-hidden', 'true');

  const svgs = {
    heart: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#8b0e24" stroke="#f5d6c8" stroke-width="1.5"/><path d="M20 29 C20 29 10 22 10 15.5 C10 12.2 12.6 10 15.5 10 C17.5 10 19.2 11.1 20 12.6 C20.8 11.1 22.5 10 24.5 10 C27.4 10 30 12.2 30 15.5 C30 22 20 29 20 29 Z" fill="#f5d6c8"/></svg>`,
    star: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#1b070e" stroke="#e4b6a4" stroke-width="1.5"/><path d="M20 7 L23.5 15.5 L32.5 16.2 L25.6 22.2 L27.8 31 L20 26.2 L12.2 31 L14.4 22.2 L7.5 16.2 L16.5 15.5 Z" fill="#f5d6c8"/></svg>`,
    rose: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#5e081a" stroke="#e4b6a4" stroke-width="1.5"/><path d="M20 11 C24 11 27 14 27 18 C27 22 23.5 25 20 25 C16.5 25 13 22 13 18 C13 14 16 11 20 11 Z" fill="#cf2343"/><path d="M16 17 C18 14 22 14 24 17 C22 20 18 20 16 17 Z" fill="#f5d6c8"/><path d="M20 25 L20 31" stroke="#9fc4a2" stroke-width="2" stroke-linecap="round"/></svg>`,
    infinity: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#250a14" stroke="#f5d6c8" stroke-width="1.5"/><path d="M13 24 C9.5 24 8 20 11 17 C14 14 18 18.5 20 20 C22 21.5 26 26 29 23 C32 20 30.5 16 27 16 C23.5 16 21.5 18.5 20 20 C18.5 21.5 16.5 24 13 24 Z" fill="none" stroke="#f5d6c8" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    kiss: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#f6ede8" stroke="#a31530" stroke-width="1.5"/><path d="M10 20 C13 16 17 16 20 18.5 C23 16 27 16 30 20 C26 24.5 14 24.5 10 20 Z" fill="#a31530"/></svg>`,
    music: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#17040a" stroke="#e4b6a4" stroke-width="1.5"/><path d="M17 26 L17 13 L28 11 L28 24" fill="none" stroke="#f5d6c8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="14.5" cy="26" r="3" fill="#cf2343"/><circle cx="25.5" cy="24" r="3" fill="#cf2343"/></svg>`,
  };

  badge.innerHTML = svgs[type] || '';
  return badge.innerHTML ? badge : null;
}

async function loadAndRenderPhotos() {
  for (const p of state.photos) {
    if (p.url) URL.revokeObjectURL(p.url);
  }
  const records = await getAllPhotos();
  state.photos = records.map((rec) => ({
    ...rec,
    sticker: rec.sticker || 'none',
    url: rec.blob ? URL.createObjectURL(rec.blob) : '',
  }));
  renderPolaroidGrid();
  renderMemorySpotlight();
  renderHeroFloatingPolaroids();
}

const HERO_FLOAT_SLOTS = [
  { x: '4%', y: '14%', w: 158, rotA: -9, rotB: -4, rotC: -11, dxMid: 22, dyMid: -28, dxEnd: -10, dyEnd: -52, dur: 21, delay: -3, op: 0.42, mobileHide: false },
  { x: '80%', y: '13%', w: 162, rotA: 8, rotB: 3, rotC: 11, dxMid: -24, dyMid: -24, dxEnd: 12, dyEnd: -48, dur: 24, delay: -8, op: 0.4, mobileHide: false },
  { x: '7%', y: '62%', w: 148, rotA: 6, rotB: 11, rotC: 3, dxMid: 26, dyMid: -34, dxEnd: -8, dyEnd: -60, dur: 26, delay: -12, op: 0.36, mobileHide: false },
  { x: '82%', y: '64%', w: 152, rotA: -7, rotB: -12, rotC: -4, dxMid: -20, dyMid: -30, dxEnd: 14, dyEnd: -54, dur: 23, delay: -5, op: 0.38, mobileHide: false },
  { x: '17%', y: '37%', w: 122, rotA: -13, rotB: -8, rotC: -15, dxMid: 16, dyMid: -20, dxEnd: -12, dyEnd: -38, dur: 29, delay: -15, op: 0.24, mobileHide: true },
  { x: '73%', y: '38%', w: 126, rotA: 12, rotB: 7, rotC: 14, dxMid: -16, dyMid: -22, dxEnd: 10, dyEnd: -40, dur: 28, delay: -10, op: 0.25, mobileHide: true },
  { x: '26%', y: '76%', w: 130, rotA: 5, rotB: 9, rotC: 1, dxMid: 18, dyMid: -24, dxEnd: -14, dyEnd: -44, dur: 25, delay: -18, op: 0.26, mobileHide: true },
  { x: '64%', y: '74%', w: 132, rotA: -5, rotB: -9, rotC: -2, dxMid: -18, dyMid: -24, dxEnd: 12, dyEnd: -44, dur: 27, delay: -6, op: 0.26, mobileHide: true },
];

function renderHeroFloatingPolaroids() {
  const container = $('hero-floating-polaroids');
  if (!container) return;
  container.innerHTML = '';

  if (state.settings.floatHeroPolaroids === false || !state.photos.length) {
    return;
  }

  const slotCount = Math.min(HERO_FLOAT_SLOTS.length, Math.max(state.photos.length, Math.min(4, state.photos.length * 2)));

  for (let i = 0; i < slotCount; i++) {
    const photoIndex = i % state.photos.length;
    const photo = state.photos[photoIndex];
    if (!photo || !photo.url) continue;

    const slot = HERO_FLOAT_SLOTS[i];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'hero-floating-polaroid';
    card.setAttribute('aria-label', `View floating memory: ${photo.caption || 'Memory'}`);
    if (slot.mobileHide) {
      card.dataset.mobileHide = 'true';
    }

    card.style.setProperty('--x', slot.x);
    card.style.setProperty('--y', slot.y);
    card.style.setProperty('--card-w', `${slot.w}px`);
    card.style.setProperty('--rot-a', `${slot.rotA}deg`);
    card.style.setProperty('--rot-b', `${slot.rotB}deg`);
    card.style.setProperty('--rot-c', `${slot.rotC}deg`);
    card.style.setProperty('--dx-mid', `${slot.dxMid}px`);
    card.style.setProperty('--dy-mid', `${slot.dyMid}px`);
    card.style.setProperty('--dx-end', `${slot.dxEnd}px`);
    card.style.setProperty('--dy-end', `${slot.dyEnd}px`);
    card.style.setProperty('--duration', `${slot.dur}s`);
    card.style.setProperty('--delay', `${slot.delay}s`);
    card.style.setProperty('--base-opacity', String(slot.op));

    const img = document.createElement('img');
    img.className = 'hero-floating-polaroid-img';
    img.src = photo.url;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';

    const cap = document.createElement('span');
    cap.className = 'hero-floating-polaroid-cap';
    cap.textContent = photo.caption || 'Memory';

    card.append(img, cap);
    card.addEventListener('click', () => openLightbox(photoIndex));
    container.appendChild(card);
  }
}

function persistPhotoOrder() {
  const order = state.photos.map((p) => p.id);
  savePhotoOrder(order);
  queueCloudSync({ photoOrder: order });
}

function getAlbumNameById(albumId) {
  if (!albumId) return '';
  const found = state.albums.find((a) => a.id === albumId);
  return found ? found.name : '';
}

function renderAlbumFilterBar() {
  const row = $('gallery-category-filter-row');
  if (!row) return;
  row.innerHTML = '';

  const makeTab = (id, label, count) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    const isActive = state.activeAlbumId === id;
    btn.className = `btn-subtle btn-sm gallery-cat-btn${isActive ? ' is-active' : ''}`;
    btn.setAttribute('aria-selected', String(isActive));
    btn.dataset.cat = id;
    btn.textContent = count > 0 ? `${label} (${count})` : label;
    btn.addEventListener('click', () => {
      state.activeAlbumId = id;
      renderAlbumFilterBar();
      renderPolaroidGrid();
    });
    return btn;
  };

  row.appendChild(makeTab('all', 'All Memories', state.photos.length));

  state.albums.forEach((album) => {
    const count = state.photos.filter((p) => p.album === album.id).length;
    row.appendChild(makeTab(album.id, album.name, count));
  });

  const manageBtn = document.createElement('button');
  manageBtn.type = 'button';
  manageBtn.className = 'btn-outline-rose btn-sm gallery-album-manage-btn';
  manageBtn.textContent = '+ Albums';
  manageBtn.title = 'Add, rename, or remove custom albums';
  manageBtn.addEventListener('click', openManageAlbumsModal);
  row.appendChild(manageBtn);
}

function openManageAlbumsModal() {
  openEditorModal('Manage Photo Albums', (body, close) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-form';

    const listEl = document.createElement('div');
    listEl.className = 'album-manage-list';

    const draftAlbums = state.albums.map((a) => ({ ...a }));

    const renderList = () => {
      listEl.innerHTML = '';
      if (!draftAlbums.length) {
        const empty = document.createElement('p');
        empty.className = 'field-helper';
        empty.textContent = 'No custom albums yet. Add one below.';
        listEl.appendChild(empty);
        return;
      }
      draftAlbums.forEach((album, idx) => {
        const row = document.createElement('div');
        row.className = 'album-manage-row';

        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 32;
        input.value = album.name;
        input.setAttribute('aria-label', `Album name ${album.name}`);
        input.addEventListener('input', () => {
          draftAlbums[idx].name = input.value;
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-subtle btn-sm';
        delBtn.textContent = 'Remove';
        delBtn.disabled = draftAlbums.length <= 1;
        delBtn.addEventListener('click', () => {
          draftAlbums.splice(idx, 1);
          renderList();
        });

        row.append(input, delBtn);
        listEl.appendChild(row);
      });
    };
    renderList();

    const addRow = document.createElement('div');
    addRow.className = 'album-manage-row';

    const newInput = document.createElement('input');
    newInput.type = 'text';
    newInput.maxLength = 32;
    newInput.placeholder = 'New album name (e.g. Church Dates)';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn-outline-rose btn-sm';
    addBtn.textContent = 'Add Album';
    const handleAdd = () => {
      const name = newInput.value.trim();
      if (!name) return;
      if (draftAlbums.length >= 20) {
        showToast('Maximum of 20 albums reached.');
        return;
      }
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'album';
      const uniqueId = `${slug}-${Date.now().toString(36).slice(-4)}`;
      draftAlbums.push({ id: uniqueId, name });
      newInput.value = '';
      renderList();
    };
    addBtn.addEventListener('click', handleAdd);
    newInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAdd();
      }
    });

    addRow.append(newInput, addBtn);

    const actions = document.createElement('div');
    actions.className = 'modal-actions-end';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn-subtle';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', close);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn-crimson';
    saveBtn.textContent = 'Save Albums';
    saveBtn.addEventListener('click', async () => {
      const cleaned = draftAlbums
        .map((a) => ({ id: a.id, name: a.name.trim() }))
        .filter((a) => a.name.length > 0);
      if (!cleaned.length) {
        showToast('Keep at least one album.');
        return;
      }

      const validIds = new Set(cleaned.map((a) => a.id));
      const removedIds = state.albums
        .map((a) => a.id)
        .filter((id) => !validIds.has(id));

      // Clear deleted album assignment from any local photos
      if (removedIds.length) {
        for (const p of state.photos) {
          if (p.album && removedIds.includes(p.album)) {
            p.album = '';
            await savePhoto({
              id: p.id,
              blob: p.blob,
              mimeType: p.mimeType,
              fileName: p.fileName,
              caption: p.caption,
              date: p.date,
              description: p.description,
              sticker: p.sticker || 'none',
              album: '',
              createdAt: p.createdAt,
            });
          }
        }
        if (state.activeAlbumId !== 'all' && !validIds.has(state.activeAlbumId)) {
          state.activeAlbumId = 'all';
        }
      }

      state.albums = cleaned;
      saveAlbums(state.albums);
      queueCloudSync({ albums: state.albums });
      renderAlbumFilterBar();
      renderPolaroidGrid();
      close();
      showToast('Photo albums updated.');
    });

    actions.append(cancelBtn, saveBtn);

    const helper = document.createElement('p');
    helper.className = 'field-helper';
    helper.textContent = 'Rename or add custom albums. Deleting an album keeps its photos inside All Memories.';

    wrap.append(helper, listEl, addRow, actions);
    body.appendChild(wrap);
  });
}

function renderPolaroidGrid() {
  const grid = $('polaroid-grid');
  const dropzone = $('photo-dropzone');
  const countEl = $('gallery-count-text');

  if (
    state.activeAlbumId !== 'all' &&
    !state.albums.some((a) => a.id === state.activeAlbumId)
  ) {
    state.activeAlbumId = 'all';
  }

  renderAlbumFilterBar();

  const totalCount = state.photos.length;
  const visibleEntries = state.photos
    .map((photo, fullIndex) => ({ photo, fullIndex }))
    .filter(({ photo }) =>
      state.activeAlbumId === 'all' ? true : photo.album === state.activeAlbumId
    );

  if (state.activeAlbumId === 'all') {
    countEl.textContent = `${totalCount} ${totalCount === 1 ? 'memory' : 'memories'} saved`;
  } else {
    const albumName = getAlbumNameById(state.activeAlbumId) || 'Album';
    countEl.textContent = `${visibleEntries.length} of ${totalCount} ${totalCount === 1 ? 'memory' : 'memories'} in ${albumName}`;
  }
  dropzone.classList.toggle('compact', totalCount > 0);

  grid.innerHTML = '';

  if (totalCount > 0 && visibleEntries.length === 0) {
    const emptyMsg = document.createElement('p');
    emptyMsg.className = 'field-helper';
    emptyMsg.style.gridColumn = '1 / -1';
    emptyMsg.style.textAlign = 'center';
    emptyMsg.style.padding = '1.75rem 0';
    emptyMsg.textContent = `No photos in "${getAlbumNameById(state.activeAlbumId)}" yet. Upload photos while this album is selected, or click Edit on any photo to move it here.`;
    grid.appendChild(emptyMsg);
    return;
  }

  visibleEntries.forEach(({ photo, fullIndex: index }, visIdx) => {
    const card = document.createElement('article');
    card.className = 'polaroid-card';
    card.style.setProperty('--tilt', `${POLAROID_TILTS[visIdx % POLAROID_TILTS.length]}deg`);
    card.draggable = true;
    card.dataset.id = photo.id;

    const stickerEl = createStickerBadge(photo.sticker);
    if (stickerEl) {
      card.appendChild(stickerEl);
    }

    card.addEventListener('dragstart', (e) => {
      state.dragSourceId = photo.id;
      card.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', photo.id);
      }
    });

    card.addEventListener('dragend', () => {
      state.dragSourceId = null;
      card.classList.remove('is-dragging');
      grid.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
    });

    card.addEventListener('dragover', (e) => {
      if (!state.dragSourceId || state.dragSourceId === photo.id) return;
      e.preventDefault();
      card.classList.add('is-drop-target');
    });

    card.addEventListener('dragleave', () => {
      card.classList.remove('is-drop-target');
    });

    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-drop-target');
      const sourceId = state.dragSourceId || e.dataTransfer?.getData('text/plain');
      if (!sourceId || sourceId === photo.id) return;
      reorderPhotosById(sourceId, photo.id);
    });

    const photoBtn = document.createElement('button');
    photoBtn.type = 'button';
    photoBtn.className = 'polaroid-photo-btn';
    photoBtn.setAttribute('aria-label', `View larger photo: ${photo.caption || 'Memory'}`);
    photoBtn.addEventListener('click', () => openLightbox(index));

    const img = document.createElement('img');
    img.className = 'polaroid-img';
    img.src = photo.url;
    img.alt = photo.caption || 'Uploaded memory photo';
    img.referrerPolicy = 'no-referrer';
    photoBtn.appendChild(img);

    const captionBlock = document.createElement('div');
    captionBlock.className = 'polaroid-caption-block';

    const capEl = document.createElement('h3');
    capEl.className = 'polaroid-caption';
    capEl.textContent = photo.caption || 'Untitled Moment';

    const dateEl = document.createElement('p');
    dateEl.className = 'polaroid-date';
    dateEl.textContent = photo.date || 'Captured in our universe';

    captionBlock.append(capEl, dateEl);

    const albumLabel = getAlbumNameById(photo.album);
    if (albumLabel) {
      const albEl = document.createElement('p');
      albEl.className = 'polaroid-album-label';
      albEl.textContent = albumLabel;
      captionBlock.appendChild(albEl);
    }

    if (photo.description) {
      const descEl = document.createElement('p');
      descEl.className = 'polaroid-desc-preview';
      descEl.textContent = photo.description;
      captionBlock.appendChild(descEl);
    }

    const metaFooter = document.createElement('div');
    metaFooter.className = 'polaroid-meta-footer';
    const metaSpacer = document.createElement('span');
    metaFooter.append(metaSpacer, createMemoryHeartButton(`photo:${photo.id}`, photo.caption || 'photo'));
    captionBlock.appendChild(metaFooter);

    const toolbar = document.createElement('div');
    toolbar.className = 'polaroid-toolbar';

    const moveGroup = document.createElement('div');
    moveGroup.style.display = 'flex';
    moveGroup.style.gap = '0.3rem';

    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'polaroid-action-btn';
    leftBtn.textContent = '←';
    leftBtn.title = 'Move earlier';
    leftBtn.disabled = index === 0;
    leftBtn.addEventListener('click', () => movePhotoByOffset(index, -1));

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'polaroid-action-btn';
    rightBtn.textContent = '→';
    rightBtn.title = 'Move later';
    rightBtn.disabled = index === state.photos.length - 1;
    rightBtn.addEventListener('click', () => movePhotoByOffset(index, 1));

    moveGroup.append(leftBtn, rightBtn);

    const actionGroup = document.createElement('div');
    actionGroup.style.display = 'flex';
    actionGroup.style.gap = '0.3rem';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'polaroid-action-btn';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => openPhotoEditModal(photo));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'polaroid-action-btn is-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const ok = await askConfirmation(
        'Remove Polaroid?',
        `Delete "${photo.caption || 'this photo'}" from your scrapbook?`,
        'Delete Photo'
      );
      if (!ok) return;
      await deletePhotoById(photo.id);
      if (!state.deletedPhotoIds.includes(photo.id)) {
        state.deletedPhotoIds = [...state.deletedPhotoIds, photo.id].slice(-300);
        saveDeletedPhotoIds(state.deletedPhotoIds);
      }
      if (state.syncRoom?.roomId) {
        deleteSharedPhotoFromCloud(state.syncRoom.roomId, photo.id).catch(() => {});
        queueCloudSync({
          photoOrder: state.photos.filter((p) => p.id !== photo.id).map((p) => p.id),
          deletedPhotoIds: state.deletedPhotoIds,
        });
      }
      await loadAndRenderPhotos();
      updateStorageUsageDisplay();
      showToast('Photo removed from scrapbook.');
    });

    actionGroup.append(editBtn, delBtn);
    toolbar.append(moveGroup, actionGroup);

    card.append(photoBtn, captionBlock, toolbar);
    grid.appendChild(card);
  });
}

function reorderPhotosById(sourceId, targetId) {
  const fromIdx = state.photos.findIndex((p) => p.id === sourceId);
  const toIdx = state.photos.findIndex((p) => p.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return;
  const [moved] = state.photos.splice(fromIdx, 1);
  state.photos.splice(toIdx, 0, moved);
  persistPhotoOrder();
  renderPolaroidGrid();
  showToast('Photo order saved.');
}

function movePhotoByOffset(index, offset) {
  const next = index + offset;
  if (next < 0 || next >= state.photos.length) return;
  const [moved] = state.photos.splice(index, 1);
  state.photos.splice(next, 0, moved);
  persistPhotoOrder();
  renderPolaroidGrid();
}

async function handlePhotoFilesUpload(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const todayStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const order = state.photos.map((p) => p.id);
  let added = 0;

  for (const file of files) {
    try {
      validateImageFile(file);
      const id = uid('photo');
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const photoRecord = {
        id,
        blob: file,
        mimeType: file.type,
        fileName: file.name,
        caption: baseName || 'A Favorite Moment',
        date: todayStr,
        description: '',
        sticker: 'heart',
        album: state.activeAlbumId !== 'all' ? state.activeAlbumId : '',
        createdAt: Date.now(),
      };
      await savePhoto(photoRecord);
      if (state.syncRoom?.roomId) {
        syncSinglePhotoToCloud(photoRecord).catch(() => {});
      }
      order.push(id);
      added += 1;
    } catch (err) {
      showToast(err.message || `Could not add ${file.name}.`);
    }
  }

  if (added > 0) {
    savePhotoOrder(order);
    queueCloudSync({ photoOrder: order });
    await loadAndRenderPhotos();
    updateStorageUsageDisplay();
    showToast(`${added} ${added === 1 ? 'photo' : 'photos'} added & saved.`);
  }
}

function openPhotoEditModal(photo) {
  openEditorModal('Edit Polaroid Memory', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';

    form.innerHTML = `
      <label class="field-label">
        <span>Caption</span>
        <input type="text" name="caption" maxlength="90" required />
      </label>
      <label class="field-label">
        <span>Date</span>
        <input type="text" name="date" maxlength="50" placeholder="e.g. October 14, 2024" />
      </label>
      <label class="field-label">
        <span>Album Category</span>
        <select name="album"></select>
      </label>
      <label class="field-label">
        <span>Decorative Sticker</span>
        <select name="sticker">
          <option value="none">No Sticker</option>
          <option value="heart">Crimson Wax Heart</option>
          <option value="star">Rose-Gold Star</option>
          <option value="rose">Velvet Rose</option>
          <option value="infinity">Infinity Mark</option>
          <option value="kiss">Lipstick Stamp</option>
          <option value="music">Melody Note</option>
        </select>
      </label>
      <label class="field-label">
        <span>Personal Description</span>
        <textarea name="description" rows="4" maxlength="600" placeholder="Write the story behind this moment..."></textarea>
      </label>
      <label class="field-label">
        <span>Replace Photograph (Optional)</span>
        <input type="file" name="replacement" accept="image/*" />
      </label>
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">Save Memory</button>
      </div>
    `;

    const albumSelect = form.elements.album;
    const uncatOpt = document.createElement('option');
    uncatOpt.value = '';
    uncatOpt.textContent = 'Uncategorized (All Memories)';
    albumSelect.appendChild(uncatOpt);
    state.albums.forEach((a) => {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      albumSelect.appendChild(opt);
    });

    form.elements.caption.value = photo.caption || '';
    form.elements.date.value = photo.date || '';
    form.elements.album.value = photo.album || '';
    form.elements.sticker.value = photo.sticker || 'none';
    form.elements.description.value = photo.description || '';

    form.querySelector('[data-cancel]').addEventListener('click', close);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const newFile = form.elements.replacement.files?.[0];
        if (newFile) validateImageFile(newFile);

        const updatedRecord = {
          id: photo.id,
          blob: newFile || photo.blob,
          mimeType: newFile ? newFile.type : photo.mimeType,
          fileName: newFile ? newFile.name : photo.fileName,
          caption: form.elements.caption.value.trim(),
          date: form.elements.date.value.trim(),
          album: form.elements.album.value,
          sticker: form.elements.sticker.value,
          description: form.elements.description.value.trim(),
          createdAt: photo.createdAt,
        };
        await savePhoto(updatedRecord);
        if (state.syncRoom?.roomId) {
          syncSinglePhotoToCloud(updatedRecord).catch(() => {});
        }
        await loadAndRenderPhotos();
        updateStorageUsageDisplay();
        close();
        showToast('Polaroid updated.');
      } catch (err) {
        showToast(err.message || 'Could not save photo.');
      }
    });

    body.appendChild(form);
  });
}

function restartLightboxProgressBar() {
  const track = $('lightbox-progress-track');
  const fill = $('lightbox-progress-fill');
  if (!track || !fill) return;
  if (!state.isSlideshowPlaying) {
    track.hidden = true;
    fill.classList.remove('is-running');
    return;
  }
  track.hidden = false;
  fill.classList.remove('is-running');
  void fill.offsetWidth;
  fill.classList.add('is-running');
}

function stopLightboxSlideshow() {
  if (state.slideshowTimer) {
    window.clearInterval(state.slideshowTimer);
    state.slideshowTimer = null;
  }
  state.isSlideshowPlaying = false;
  const btn = $('lightbox-slideshow-btn');
  if (btn) {
    btn.textContent = 'Play Slideshow';
    btn.setAttribute('aria-pressed', 'false');
  }
  restartLightboxProgressBar();
}

function startLightboxSlideshow() {
  if (state.photos.length < 2) {
    showToast('Add at least 2 photos to start a slideshow.');
    return;
  }
  stopLightboxSlideshow();
  state.isSlideshowPlaying = true;
  const btn = $('lightbox-slideshow-btn');
  if (btn) {
    btn.textContent = 'Pause Slideshow';
    btn.setAttribute('aria-pressed', 'true');
  }
  restartLightboxProgressBar();
  state.slideshowTimer = window.setInterval(() => {
    if ($('lightbox-modal').hidden || !state.photos.length) {
      stopLightboxSlideshow();
      return;
    }
    openLightbox(state.lightboxIndex + 1, { keepSlideshow: true });
  }, 4000);
}

function toggleLightboxSlideshow() {
  if (state.isSlideshowPlaying) {
    stopLightboxSlideshow();
  } else {
    startLightboxSlideshow();
  }
}

function openLightbox(index, { keepSlideshow = false } = {}) {
  if (!state.photos.length) return;
  state.lightboxIndex = (index + state.photos.length) % state.photos.length;
  const photo = state.photos[state.lightboxIndex];
  const imgEl = $('lightbox-img');

  imgEl.src = photo.url;
  imgEl.alt = photo.caption || 'Memory photo';
  $('lightbox-date').textContent = photo.date || '';
  $('lightbox-caption').textContent = photo.caption || 'Untitled Moment';
  $('lightbox-description').textContent = photo.description || '';
  const counterEl = $('lightbox-counter');
  if (counterEl) {
    counterEl.textContent = `${state.lightboxIndex + 1} / ${state.photos.length}`;
  }
  syncLightboxHeartButton();
  $('lightbox-modal').hidden = false;
  if (state.isSlideshowPlaying) {
    if (keepSlideshow) {
      restartLightboxProgressBar();
    } else {
      startLightboxSlideshow();
    }
  }
}

function closeLightbox() {
  stopLightboxSlideshow();
  $('lightbox-modal').hidden = true;
  state.lightboxIndex = -1;
}

// ============================================================================
// 3. Our Story (Romantic Timeline)
// ============================================================================

async function renderTimeline() {
  for (const url of state.storyUrls.values()) {
    URL.revokeObjectURL(url);
  }
  state.storyUrls.clear();

  const list = $('timeline-list');
  if (!list) return;
  list.innerHTML = '';

  for (const entry of state.story) {
    let mediaUrl = '';
    if (entry.mediaKey) {
      const media = await getMedia(entry.mediaKey);
      if (media && media.blob) {
        mediaUrl = URL.createObjectURL(media.blob);
        state.storyUrls.set(entry.mediaKey, mediaUrl);
      }
    }

    const item = document.createElement('article');
    item.className = `timeline-item${mediaUrl ? ' has-photo' : ''}`;

    const node = document.createElement('div');
    node.className = 'timeline-node';
    node.setAttribute('aria-hidden', 'true');

    const content = document.createElement('div');
    content.className = 'timeline-content';

    const dateEl = document.createElement('p');
    dateEl.className = 'timeline-date';
    dateEl.textContent = entry.date || '';

    const titleEl = document.createElement('h3');
    titleEl.className = 'timeline-title';
    titleEl.textContent = entry.title || 'Untitled Chapter';

    const descEl = document.createElement('p');
    descEl.className = 'timeline-desc';
    descEl.textContent = entry.description || '';

    const actions = document.createElement('div');
    actions.className = 'timeline-actions edit-only';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-outline-rose btn-sm';
    editBtn.textContent = 'Edit Chapter';
    editBtn.addEventListener('click', () => openStoryModal(entry));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-subtle btn-sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const ok = await askConfirmation(
        'Delete Story Memory?',
        `Remove "${entry.title}" from Our Story?`,
        'Delete Memory'
      );
      if (!ok) return;
      if (entry.mediaKey) await deleteMedia(entry.mediaKey);
      state.story = state.story.filter((s) => s.id !== entry.id);
      saveStoryEntries(state.story);
      queueCloudSync({ story: state.story });
      await renderTimeline();
      updateStorageUsageDisplay();
      showToast('Timeline memory deleted.');
    });

    actions.append(editBtn, delBtn);
    const metaRow = document.createElement('div');
    metaRow.className = 'timeline-meta-row';
    metaRow.append(createMemoryHeartButton(`story:${entry.id}`, entry.title || 'story milestone'), actions);
    content.append(dateEl, titleEl, descEl, metaRow);
    item.append(node, content);

    if (mediaUrl) {
      const mediaBox = document.createElement('div');
      mediaBox.className = 'timeline-media';
      const img = document.createElement('img');
      img.className = 'timeline-photo';
      img.src = mediaUrl;
      img.alt = entry.title || 'Timeline memory';
      img.referrerPolicy = 'no-referrer';
      mediaBox.appendChild(img);
      item.appendChild(mediaBox);
    }

    list.appendChild(item);
  }
}

function openStoryModal(existingEntry = null) {
  const isNew = !existingEntry;
  openEditorModal(isNew ? 'Add Story Memory' : 'Edit Story Memory', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';

    form.innerHTML = `
      <label class="field-label">
        <span>Memory Title</span>
        <input type="text" name="title" maxlength="90" required placeholder="e.g. Our First Rainy Walk" />
      </label>
      <label class="field-label">
        <span>Date</span>
        <input type="text" name="date" maxlength="60" required placeholder="e.g. June 18, 2024" />
      </label>
      <label class="field-label">
        <span>Story Description</span>
        <textarea name="description" rows="4" maxlength="900" required placeholder="Describe what happened and how it felt..."></textarea>
      </label>
      <label class="field-label">
        <span>Associated Photo (Optional)</span>
        <input type="file" name="photo" accept="image/*" />
      </label>
      ${existingEntry?.mediaKey ? `<label class="field-checkbox"><input type="checkbox" name="removePhoto" /> <span>Remove current attached photo</span></label>` : ''}
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">${isNew ? 'Add Chapter' : 'Save Chapter'}</button>
      </div>
    `;

    if (existingEntry) {
      form.elements.title.value = existingEntry.title || '';
      form.elements.date.value = existingEntry.date || '';
      form.elements.description.value = existingEntry.description || '';
    }

    form.querySelector('[data-cancel]').addEventListener('click', close);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = existingEntry ? existingEntry.id : uid('story');
        let mediaKey = existingEntry?.mediaKey || '';

        const removePhoto = form.elements.removePhoto?.checked;
        if (removePhoto && mediaKey) {
          await deleteMedia(mediaKey);
          mediaKey = '';
        }

        const file = form.elements.photo.files?.[0];
        if (file) {
          validateImageFile(file);
          mediaKey = `story-${id}`;
          await saveMedia(mediaKey, file, file.type, file.name);
        }

        const updated = {
          id,
          title: form.elements.title.value.trim(),
          date: form.elements.date.value.trim(),
          description: form.elements.description.value.trim(),
          mediaKey,
        };

        if (isNew) {
          state.story.push(updated);
        } else {
          state.story = state.story.map((item) => (item.id === id ? updated : item));
        }

        saveStoryEntries(state.story);
        queueCloudSync({ story: state.story });
        await renderTimeline();
        updateStorageUsageDisplay();
        close();
        showToast(isNew ? 'New story chapter added.' : 'Story chapter updated.');
      } catch (err) {
        showToast(err.message || 'Could not save story memory.');
      }
    });

    body.appendChild(form);
  });
}

// ============================================================================
// 4. Reasons Why I Choose You (Animated Envelopes)
// ============================================================================

function renderReasons() {
  const grid = $('reasons-grid');
  if (!grid) return;
  grid.innerHTML = '';

  state.reasons.forEach((reason, index) => {
    const card = document.createElement('article');
    card.className = 'reason-envelope';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'reason-trigger';
    trigger.setAttribute('aria-expanded', 'false');

    const flap = document.createElement('div');
    flap.className = 'reason-flap';
    flap.setAttribute('aria-hidden', 'true');

    const sealDot = document.createElement('span');
    sealDot.className = 'reason-seal-dot';
    sealDot.setAttribute('aria-hidden', 'true');
    sealDot.textContent = '♥';

    const idxEl = document.createElement('span');
    idxEl.className = 'reason-index';
    idxEl.textContent = `Reason #${index + 1}`;

    const titleEl = document.createElement('h3');
    titleEl.className = 'reason-title';
    titleEl.textContent = reason.title || 'One Reason';

    const hintEl = document.createElement('span');
    hintEl.className = 'reason-tap-hint';
    hintEl.textContent = 'Click envelope to reveal';

    const letterShell = document.createElement('div');
    letterShell.className = 'reason-letter-shell';

    const letterInner = document.createElement('div');
    letterInner.className = 'reason-letter-inner';

    const letterEl = document.createElement('div');
    letterEl.className = 'reason-letter-reveal';
    letterEl.textContent = reason.message || '';

    letterInner.appendChild(letterEl);
    letterShell.appendChild(letterInner);

    trigger.append(flap, sealDot, idxEl, titleEl, hintEl, letterShell);
    trigger.addEventListener('click', () => {
      const opening = !card.classList.contains('is-open');
      card.classList.toggle('is-open', opening);
      trigger.setAttribute('aria-expanded', String(opening));

      if (opening) {
        card.classList.remove('is-popping');
        void card.offsetWidth;
        card.classList.add('is-popping');
        window.setTimeout(() => card.classList.remove('is-popping'), 540);
        emitReasonDustBurst(sealDot);
      }
    });

    const actions = document.createElement('div');
    actions.className = 'reason-actions edit-only';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-outline-rose btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => openReasonModal(reason));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-subtle btn-sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const ok = await askConfirmation(
        'Remove Reason Envelope?',
        `Delete "${reason.title}" from Reasons Why I Choose You?`,
        'Delete Reason'
      );
      if (!ok) return;
      state.reasons = state.reasons.filter((r) => r.id !== reason.id);
      saveReasons(state.reasons);
      queueCloudSync({ reasons: state.reasons });
      renderReasons();
      showToast('Reason envelope deleted.');
    });

    actions.append(editBtn, delBtn);
    card.append(trigger, actions);
    grid.appendChild(card);
  });
}

let reasonsDustController = null;

function emitReasonDustBurst(originEl) {
  if (reasonsDustController && typeof reasonsDustController.burst === 'function') {
    reasonsDustController.burst(originEl);
  }
}

let letterDustController = null;
let secretDustController = null;

function createSectionDustCanvas(canvasId, sectionId, moteCount = 48) {
  const canvas = $(canvasId);
  const section = $(sectionId);
  if (!canvas || !section) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLORS = [
    [252, 224, 206],
    [232, 178, 157],
    [255, 214, 178],
    [244, 118, 146],
    [255, 240, 226],
  ];

  let width = 0;
  let height = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const makeAmbientMote = (randomY = true) => {
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    return {
      x: Math.random() * Math.max(width, 320),
      y: randomY ? Math.random() * Math.max(height, 480) : height + 10 + Math.random() * 40,
      r: 0.9 + Math.random() * 2.4,
      vy: -(0.14 + Math.random() * 0.34),
      vx: (Math.random() - 0.5) * 0.14,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.006 + Math.random() * 0.012,
      baseAlpha: 0.16 + Math.random() * 0.42,
      color,
    };
  };

  const ambient = Array.from({ length: moteCount }, () => makeAmbientMote(true));
  const bursts = [];

  const resize = () => {
    const rect = section.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const burst = (originEl, count = 34) => {
    if (prefersReduced || !originEl) return;
    resize();
    if (!width || !height) return;
    const secRect = section.getBoundingClientRect();
    const elRect = originEl.getBoundingClientRect();
    const cx = elRect.left + elRect.width / 2 - secRect.left;
    const cy = elRect.top + elRect.height / 2 - secRect.top;

    for (let i = 0; i < count; i++) {
      const angle = -Math.PI + Math.random() * Math.PI * 2;
      const upwardBias = -0.8 - Math.random() * 1.4;
      const speed = 0.7 + Math.random() * 2.9;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      bursts.push({
        x: cx + (Math.random() - 0.5) * 26,
        y: cy + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed * 1.15,
        vy: Math.sin(angle) * speed * 0.65 + upwardBias,
        r: 1.1 + Math.random() * 2.9,
        life: 0,
        maxLife: 68 + Math.random() * 52,
        wobble: Math.random() * Math.PI * 2,
        color,
      });
    }
  };

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(section);
  window.addEventListener('resize', resize);

  let rafId = null;
  const tick = () => {
    rafId = window.requestAnimationFrame(tick);
    if (section.hidden || prefersReduced) return;
    if (!width || !height) resize();
    if (!width || !height) return;

    ctx.clearRect(0, 0, width, height);

    // Gentle floating ambient dust motes
    for (let i = 0; i < ambient.length; i++) {
      const m = ambient[i];
      m.phase += m.phaseSpeed;
      m.x += m.vx + Math.sin(m.phase) * 0.16;
      m.y += m.vy;
      if (m.y < -12 || m.x < -20 || m.x > width + 20) {
        ambient[i] = makeAmbientMote(false);
        continue;
      }
      const alpha = m.baseAlpha * (0.55 + 0.45 * Math.sin(m.phase * 1.4));
      const [r, g, b] = m.color;
      const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 3.1);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 3.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Burst dust particles released on envelope open
    for (let i = bursts.length - 1; i >= 0; i--) {
      const p = bursts[i];
      p.life += 1;
      if (p.life >= p.maxLife) {
        bursts.splice(i, 1);
        continue;
      }
      p.wobble += 0.08;
      p.vx *= 0.968;
      p.vy = p.vy * 0.972 - 0.014; // soft upward buoyancy
      p.x += p.vx + Math.sin(p.wobble) * 0.25;
      p.y += p.vy;

      const t = 1 - p.life / p.maxLife;
      const alpha = Math.pow(t, 1.35) * 0.88;
      const radius = p.r * (0.65 + 0.55 * t);
      const [r, g, b] = p.color;
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius * 3.2);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.36).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  if (!prefersReduced) {
    resize();
    rafId = window.requestAnimationFrame(tick);
  }
  return { burst, resize, rafId };
}

function initReasonsDustCanvas() {
  reasonsDustController = createSectionDustCanvas('reasons-dust-canvas', 'reasons', 48);
  letterDustController = createSectionDustCanvas('letter-dust-canvas', 'letter', 42);
  secretDustController = createSectionDustCanvas('secret-dust-canvas', 'secret', 38);
}

function openReasonModal(existing = null) {
  const isNew = !existing;
  openEditorModal(isNew ? 'Add Reason Envelope' : 'Edit Reason Envelope', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';
    form.innerHTML = `
      <label class="field-label">
        <span>Envelope Title</span>
        <input type="text" name="title" maxlength="80" required placeholder="e.g. Your Gentle Patience" />
      </label>
      <label class="field-label">
        <span>Personal Message Inside</span>
        <textarea name="message" rows="4" maxlength="500" required placeholder="Write why you choose them..."></textarea>
      </label>
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">${isNew ? 'Add Envelope' : 'Save Reason'}</button>
      </div>
    `;

    if (existing) {
      form.elements.title.value = existing.title || '';
      form.elements.message.value = existing.message || '';
    }

    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const updated = {
        id: existing ? existing.id : uid('reason'),
        title: form.elements.title.value.trim(),
        message: form.elements.message.value.trim(),
      };
      if (isNew) {
        state.reasons.push(updated);
      } else {
        state.reasons = state.reasons.map((r) => (r.id === updated.id ? updated : r));
      }
      saveReasons(state.reasons);
      queueCloudSync({ reasons: state.reasons });
      renderReasons();
      close();
      showToast(isNew ? 'New reason envelope added.' : 'Reason envelope saved.');
    });

    body.appendChild(form);
  });
}

// ============================================================================
// 5. Interactive Memory Galaxy
// ============================================================================

function hasExplicitConstellations(stars) {
  return Array.isArray(stars) && stars.some((s) => s && Array.isArray(s.connectedTo));
}

function getGalaxyEdgePairs(stars) {
  if (!Array.isArray(stars) || stars.length < 2) return [];
  if (!hasExplicitConstellations(stars)) {
    const sorted = [...stars].sort((a, b) => a.x - b.x);
    const pairs = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      pairs.push([sorted[i], sorted[i + 1]]);
    }
    return pairs;
  }

  const byId = new Map(stars.map((s) => [s.id, s]));
  const seen = new Set();
  const pairs = [];
  for (const star of stars) {
    if (!star || !Array.isArray(star.connectedTo)) continue;
    for (const targetId of star.connectedTo) {
      if (!targetId || targetId === star.id) continue;
      const target = byId.get(targetId);
      if (!target) continue;
      const key = star.id < target.id ? `${star.id}::${target.id}` : `${target.id}::${star.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([star, target]);
    }
  }
  return pairs;
}

function getConnectedNeighborIds(stars, starId) {
  const neighbors = new Set();
  if (!starId) return neighbors;
  for (const [a, b] of getGalaxyEdgePairs(stars)) {
    if (a.id === starId) neighbors.add(b.id);
    else if (b.id === starId) neighbors.add(a.id);
  }
  return neighbors;
}

function ensureExplicitConstellations(stars) {
  if (hasExplicitConstellations(stars)) return stars;
  const pairs = getGalaxyEdgePairs(stars);
  const next = stars.map((s) => ({ ...s, connectedTo: [] }));
  const byId = new Map(next.map((s) => [s.id, s]));
  for (const [a, b] of pairs) {
    const na = byId.get(a.id);
    if (na && !na.connectedTo.includes(b.id)) na.connectedTo.push(b.id);
  }
  return next;
}

function updateGalaxyConnectStatus() {
  const statusEl = $('galaxy-connect-status');
  if (!statusEl) return;
  if (!state.galaxyLinkSourceId) {
    statusEl.textContent = 'Click any star to start a glowing constellation line.';
    return;
  }
  const source = state.galaxy.find((s) => s.id === state.galaxyLinkSourceId);
  const name = source?.title || 'this star';
  statusEl.textContent = `Linking from “${name}” — click another star to connect/disconnect, or click it again to stop.`;
}

function syncGalaxyStarClasses() {
  const layer = $('galaxy-stars-layer');
  if (!layer) return;
  const focusId = state.galaxyConnectMode ? state.galaxyLinkSourceId : state.activeStarId;
  const neighbors = getConnectedNeighborIds(state.galaxy, focusId);
  layer.querySelectorAll('.galaxy-star-btn').forEach((btn, idx) => {
    const star = state.galaxy[idx];
    if (!star) return;
    btn.classList.toggle('is-active', star.id === state.activeStarId);
    btn.classList.toggle('is-link-source', state.galaxyConnectMode && star.id === state.galaxyLinkSourceId);
    btn.classList.toggle('is-linked-neighbor', Boolean(focusId && neighbors.has(star.id)));
  });
}

function setGalaxyConnectMode(enabled) {
  state.galaxyConnectMode = Boolean(enabled);
  if (!state.galaxyConnectMode) {
    state.galaxyLinkSourceId = null;
    state.galaxyPointerX = null;
    state.galaxyPointerY = null;
  }
  const btn = $('galaxy-connect-btn');
  const bar = $('galaxy-connect-bar');
  const viewport = $('galaxy-viewport');
  if (btn) {
    btn.setAttribute('aria-pressed', String(state.galaxyConnectMode));
    btn.classList.toggle('is-active', state.galaxyConnectMode);
    const labelSpan = btn.querySelector('span');
    if (labelSpan) labelSpan.textContent = state.galaxyConnectMode ? 'Drawing Lines…' : 'Draw Constellation';
  }
  if (bar) bar.hidden = !state.galaxyConnectMode;
  if (viewport) viewport.classList.toggle('is-connecting', state.galaxyConnectMode);
  updateGalaxyConnectStatus();
  syncGalaxyStarClasses();
}

function toggleGalaxyConnection(idA, idB) {
  if (!idA || !idB || idA === idB) return null;
  state.galaxy = ensureExplicitConstellations(state.galaxy).map((s) => ({
    ...s,
    connectedTo: Array.isArray(s.connectedTo) ? [...s.connectedTo] : [],
  }));
  const starA = state.galaxy.find((s) => s.id === idA);
  const starB = state.galaxy.find((s) => s.id === idB);
  if (!starA || !starB) return null;

  const exists = starA.connectedTo.includes(idB) || starB.connectedTo.includes(idA);
  if (exists) {
    starA.connectedTo = starA.connectedTo.filter((id) => id !== idB);
    starB.connectedTo = starB.connectedTo.filter((id) => id !== idA);
  } else {
    starA.connectedTo.push(idB);
  }

  saveGalaxyStars(state.galaxy);
  queueCloudSync({ galaxy: state.galaxy });
  return exists ? 'removed' : 'added';
}

function initGalaxyCanvas() {
  const viewport = $('galaxy-viewport');
  const canvas = $('galaxy-canvas');
  const ctx = canvas?.getContext('2d');
  if (!viewport || !canvas || !ctx) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let bgStars = [];

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = viewport.clientWidth || 800;
    h = viewport.clientHeight || 420;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bgStars = Array.from({ length: 120 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.5 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.65,
    }));
  };

  viewport.addEventListener(
    'pointermove',
    (e) => {
      if (!state.galaxyConnectMode || !state.galaxyLinkSourceId) return;
      const rect = viewport.getBoundingClientRect();
      state.galaxyPointerX = e.clientX - rect.left;
      state.galaxyPointerY = e.clientY - rect.top;
    },
    { passive: true }
  );

  viewport.addEventListener('pointerleave', () => {
    state.galaxyPointerX = null;
    state.galaxyPointerY = null;
  });

  const drawGlowingBeam = (x1, y1, x2, y2, colorA, colorB, t, idx, isHighlighted) => {
    const pulse = prefersReduced ? 1 : 0.8 + 0.2 * Math.sin(t * 0.0022 + idx * 1.15);
    const boost = isHighlighted ? 1.32 : 1;

    // 1. Soft outer nebula bloom stroke
    const outerGrad = ctx.createLinearGradient(x1, y1, x2, y2);
    outerGrad.addColorStop(0, hexToRgba(colorA, Math.min(0.42, 0.16 * pulse * boost)));
    outerGrad.addColorStop(0.5, hexToRgba('#f472b6', Math.min(0.36, 0.13 * pulse * boost)));
    outerGrad.addColorStop(1, hexToRgba(colorB, Math.min(0.42, 0.16 * pulse * boost)));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = outerGrad;
    ctx.lineWidth = isHighlighted ? 9.5 : 7;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 2. Mid luminous rose-gold halo stroke
    const midGrad = ctx.createLinearGradient(x1, y1, x2, y2);
    midGrad.addColorStop(0, hexToRgba(colorA, Math.min(0.75, 0.42 * pulse * boost)));
    midGrad.addColorStop(0.5, hexToRgba('#f8d6cc', Math.min(0.78, 0.46 * pulse * boost)));
    midGrad.addColorStop(1, hexToRgba(colorB, Math.min(0.75, 0.42 * pulse * boost)));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = midGrad;
    ctx.lineWidth = isHighlighted ? 3.4 : 2.5;
    ctx.stroke();

    // 3. Crisp starlight core filament
    const coreGrad = ctx.createLinearGradient(x1, y1, x2, y2);
    coreGrad.addColorStop(0, hexToRgba('#fff7f2', Math.min(0.95, 0.68 * pulse * boost)));
    coreGrad.addColorStop(0.5, hexToRgba('#ffe9df', Math.min(1, 0.78 * pulse * boost)));
    coreGrad.addColorStop(1, hexToRgba('#fff7f2', Math.min(0.95, 0.68 * pulse * boost)));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = coreGrad;
    ctx.lineWidth = isHighlighted ? 1.45 : 1.05;
    ctx.stroke();

    // 4. Traveling stardust glint along the constellation thread
    if (!prefersReduced) {
      const speed = isHighlighted ? 0.00048 : 0.00028;
      const progress = (t * speed + idx * 0.27) % 1;
      const gx = x1 + (x2 - x1) * progress;
      const gy = y1 + (y2 - y1) * progress;
      const fade = Math.sin(progress * Math.PI);
      const r = isHighlighted ? 9 : 6.5;
      const glint = ctx.createRadialGradient(gx, gy, 0.3, gx, gy, r);
      glint.addColorStop(0, `rgba(255, 250, 245, ${(0.9 * fade).toFixed(3)})`);
      glint.addColorStop(0.4, `rgba(248, 196, 184, ${(0.48 * fade).toFixed(3)})`);
      glint.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const render = (t = 0) => {
    ctx.clearRect(0, 0, w, h);

    // Subtle twinkling deep-space stars
    for (const s of bgStars) {
      const tw = prefersReduced ? 1 : 0.6 + 0.4 * Math.sin(t * 0.002 + s.phase);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(245, 214, 200, ${s.alpha * tw})`;
      ctx.fill();
    }

    // Glowing custom constellation threads connecting memory stars
    const pairs = getGalaxyEdgePairs(state.galaxy);
    const focusId = state.galaxyConnectMode ? state.galaxyLinkSourceId : state.activeStarId;
    const connectedEndpoints = new Set();

    pairs.forEach(([a, b], idx) => {
      const ax = (a.x / 100) * w;
      const ay = (a.y / 100) * h;
      const bx = (b.x / 100) * w;
      const by = (b.y / 100) * h;
      const isHighlighted = Boolean(focusId && (a.id === focusId || b.id === focusId));
      drawGlowingBeam(ax, ay, bx, by, a.color || '#f5d6c8', b.color || '#f472b6', t, idx, isHighlighted);
      connectedEndpoints.add(a);
      connectedEndpoints.add(b);
    });

    // Soft junction halos under linked stars so beams fuse seamlessly into orbs
    connectedEndpoints.forEach((star) => {
      const sx = (star.x / 100) * w;
      const sy = (star.y / 100) * h;
      const haloR = star.id === focusId ? 24 : 16;
      const halo = ctx.createRadialGradient(sx, sy, 1, sx, sy, haloR);
      halo.addColorStop(0, hexToRgba(star.color || '#f5d6c8', star.id === focusId ? 0.42 : 0.22));
      halo.addColorStop(1, 'rgba(245, 214, 200, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
      ctx.fill();
    });

    // Live elastic preview beam while drawing a new constellation line
    if (
      state.galaxyConnectMode &&
      state.galaxyLinkSourceId &&
      Number.isFinite(state.galaxyPointerX) &&
      Number.isFinite(state.galaxyPointerY)
    ) {
      const src = state.galaxy.find((s) => s.id === state.galaxyLinkSourceId);
      if (src) {
        const sx = (src.x / 100) * w;
        const sy = (src.y / 100) * h;
        const px = state.galaxyPointerX;
        const py = state.galaxyPointerY;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(px, py);
        ctx.strokeStyle = hexToRgba('#ffd8c4', 0.28);
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(px, py);
        ctx.strokeStyle = 'rgba(255, 244, 236, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -(t * 0.03);
        ctx.stroke();
        ctx.setLineDash([]);

        const tip = ctx.createRadialGradient(px, py, 0.5, px, py, 9);
        tip.addColorStop(0, 'rgba(255, 250, 245, 0.95)');
        tip.addColorStop(0.45, 'rgba(244, 114, 182, 0.45)');
        tip.addColorStop(1, 'rgba(244, 114, 182, 0)');
        ctx.fillStyle = tip;
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (!prefersReduced) {
      requestAnimationFrame(render);
    }
  };

  resize();
  render(0);
  window.addEventListener('resize', () => {
    resize();
    if (prefersReduced) render(0);
  });
}

async function renderGalaxy() {
  const layer = $('galaxy-stars-layer');
  if (!layer) return;
  layer.innerHTML = '';

  for (const url of state.galaxyUrls.values()) {
    URL.revokeObjectURL(url);
  }
  state.galaxyUrls.clear();

  if (!state.activeStarId && state.galaxy.length) {
    state.activeStarId = state.galaxy[0].id;
  }

  state.galaxy.forEach((star, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `galaxy-star-btn${star.id === state.activeStarId ? ' is-active' : ''}`;
    btn.style.setProperty('--sx', `${star.x}%`);
    btn.style.setProperty('--sy', `${star.y}%`);
    btn.style.setProperty('--s-delay', `${idx * 0.45}s`);
    btn.style.setProperty('--star-color', star.color || '#f5d6c8');
    btn.setAttribute('aria-label', `Open star memory: ${star.title}`);

    const orb = document.createElement('span');
    orb.className = 'galaxy-star-orb';
    orb.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'galaxy-star-label';
    label.textContent = star.title;

    btn.append(orb, label);
    btn.addEventListener('click', () => selectGalaxyStar(star.id));
    layer.appendChild(btn);
  });

  syncGalaxyStarClasses();

  if (state.activeStarId) {
    await renderSelectedGalaxyDetail(state.activeStarId);
  } else {
    $('galaxy-detail-panel').innerHTML =
      '<p class="galaxy-detail-placeholder">Select a glowing star above to open its memory.</p>';
  }
}

async function selectGalaxyStar(starId) {
  if (state.galaxyConnectMode) {
    if (!state.galaxyLinkSourceId) {
      state.galaxyLinkSourceId = starId;
      state.activeStarId = starId;
      updateGalaxyConnectStatus();
      syncGalaxyStarClasses();
      await renderSelectedGalaxyDetail(starId);
      if (typeof playSfx === 'function') playSfx('chime');
      return;
    }
    if (state.galaxyLinkSourceId === starId) {
      state.galaxyLinkSourceId = null;
      updateGalaxyConnectStatus();
      syncGalaxyStarClasses();
      return;
    }
    const result = toggleGalaxyConnection(state.galaxyLinkSourceId, starId);
    if (result === 'added') {
      state.galaxyLinkSourceId = starId;
      state.activeStarId = starId;
      if (typeof playSfx === 'function') playSfx('chime');
      showToast('Constellation line connected.');
    } else if (result === 'removed') {
      showToast('Constellation line removed.');
    }
    updateGalaxyConnectStatus();
    syncGalaxyStarClasses();
    await renderSelectedGalaxyDetail(state.activeStarId || starId);
    return;
  }

  state.activeStarId = starId;
  syncGalaxyStarClasses();
  await renderSelectedGalaxyDetail(starId);
}

async function renderSelectedGalaxyDetail(starId) {
  const panel = $('galaxy-detail-panel');
  const star = state.galaxy.find((s) => s.id === starId);
  if (!panel || !star) {
    if (panel) {
      panel.innerHTML =
        '<p class="galaxy-detail-placeholder">Select a glowing star above to open its memory.</p>';
    }
    return;
  }

  let photoUrl = '';
  if (star.mediaKey) {
    if (state.galaxyUrls.has(star.mediaKey)) {
      photoUrl = state.galaxyUrls.get(star.mediaKey);
    } else {
      const rec = await getMedia(star.mediaKey);
      if (rec && rec.blob) {
        photoUrl = URL.createObjectURL(rec.blob);
        state.galaxyUrls.set(star.mediaKey, photoUrl);
      }
    }
  }

  panel.innerHTML = '';
  const card = document.createElement('div');
  card.className = `galaxy-detail-card${photoUrl ? ' has-photo' : ''}`;

  const textCol = document.createElement('div');

  const dateEl = document.createElement('p');
  dateEl.className = 'timeline-date';
  dateEl.textContent = star.date || 'Star Memory';

  const titleEl = document.createElement('h3');
  titleEl.className = 'timeline-title';
  titleEl.textContent = star.title;

  const msgEl = document.createElement('p');
  msgEl.className = 'timeline-desc';
  msgEl.textContent = star.message;

  const linkedCount = getConnectedNeighborIds(state.galaxy, star.id).size;
  const metaEl = document.createElement('p');
  metaEl.className = 'galaxy-constellation-meta';
  metaEl.textContent =
    linkedCount > 0
      ? `✦ Connected by ${linkedCount} glowing constellation ${linkedCount === 1 ? 'line' : 'lines'}`
      : '✦ Not linked yet — tap “Draw Constellation” above to connect';

  const actions = document.createElement('div');
  actions.className = 'timeline-actions edit-only';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'btn-outline-rose btn-sm';
  editBtn.textContent = 'Edit Star Memory';
  editBtn.addEventListener('click', () => openGalaxyStarModal(star));

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn-subtle btn-sm';
  delBtn.textContent = 'Delete Star';
  delBtn.addEventListener('click', async () => {
    const ok = await askConfirmation(
      'Remove Star Memory?',
      `Delete "${star.title}" from Our Memory Galaxy?`,
      'Delete Star'
    );
    if (!ok) return;
    if (star.mediaKey) await deleteMedia(star.mediaKey);
    state.galaxy = state.galaxy
      .filter((s) => s.id !== star.id)
      .map((s) =>
        Array.isArray(s.connectedTo)
          ? { ...s, connectedTo: s.connectedTo.filter((id) => id !== star.id) }
          : s
      );
    if (state.galaxyLinkSourceId === star.id) {
      state.galaxyLinkSourceId = null;
      updateGalaxyConnectStatus();
    }
    saveGalaxyStars(state.galaxy);
    queueCloudSync({ galaxy: state.galaxy });
    state.activeStarId = state.galaxy[0]?.id || null;
    await renderGalaxy();
    updateStorageUsageDisplay();
    showToast('Star memory deleted.');
  });

  actions.append(editBtn, delBtn);
  textCol.append(dateEl, titleEl, msgEl, metaEl, actions);
  card.appendChild(textCol);

  if (photoUrl) {
    const img = document.createElement('img');
    img.className = 'galaxy-detail-photo';
    img.src = photoUrl;
    img.alt = star.title || 'Star memory photograph';
    img.referrerPolicy = 'no-referrer';
    card.appendChild(img);
  }

  panel.appendChild(card);
}

function openGalaxyStarModal(existing = null) {
  const isNew = !existing;
  const starPresets = [
    { name: 'Rose Gold', hex: '#f5d6c8' },
    { name: 'Crimson Ember', hex: '#e11d48' },
    { name: 'Warm Amber', hex: '#f59e0b' },
    { name: 'Blush Pink', hex: '#f472b6' },
    { name: 'Starlight Violet', hex: '#c084fc' },
    { name: 'Celestial Ice', hex: '#93c5fd' },
  ];

  openEditorModal(isNew ? 'Add Star Memory' : 'Edit Star Memory', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';

    const swatchesHtml = starPresets
      .map(
        (preset) =>
          `<button type="button" class="star-color-swatch" data-star-swatch="${preset.hex}" style="--swatch-color: ${preset.hex}" title="${preset.name}" aria-label="${preset.name}"></button>`
      )
      .join('');

    form.innerHTML = `
      <label class="field-label">
        <span>Star Name</span>
        <input type="text" name="title" maxlength="70" required placeholder="e.g. Rooftop Midnight" />
      </label>
      <label class="field-label">
        <span>Date or Moment Tag</span>
        <input type="text" name="date" maxlength="50" placeholder="e.g. August 19, 2024" />
      </label>
      <div class="color-picker-row">
        <label class="field-label">
          <span>Sky X Position (10% - 90%)</span>
          <input type="number" name="x" min="10" max="90" required />
        </label>
        <label class="field-label">
          <span>Sky Y Position (14% - 86%)</span>
          <input type="number" name="y" min="14" max="86" required />
        </label>
      </div>
      <div class="field-label">
        <span>Glowing Star Color</span>
        <div class="star-color-picker-wrap">
          <div class="star-color-presets">${swatchesHtml}</div>
          <input type="color" name="color" class="color-swatch-input" aria-label="Custom star glow color" />
        </div>
      </div>
      <label class="field-label">
        <span>Memory Message</span>
        <textarea name="message" rows="4" maxlength="600" required placeholder="Write the memory held inside this star..."></textarea>
      </label>
      <label class="field-label">
        <span>Associated Photograph (Optional)</span>
        <input type="file" name="photo" accept="image/*" />
      </label>
      ${existing?.mediaKey ? `<label class="field-checkbox"><input type="checkbox" name="removePhoto" /> <span>Remove current photo</span></label>` : ''}
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">${isNew ? 'Place Star' : 'Save Star'}</button>
      </div>
    `;

    const initialColor = existing?.color || '#f5d6c8';
    form.elements.title.value = existing?.title || '';
    form.elements.date.value = existing?.date || '';
    form.elements.x.value = String(existing ? existing.x : Math.round(18 + Math.random() * 64));
    form.elements.y.value = String(existing ? existing.y : Math.round(20 + Math.random() * 58));
    form.elements.color.value = initialColor;
    form.elements.message.value = existing?.message || '';

    const syncSwatchHighlight = (hex) => {
      const normalized = String(hex || '').toLowerCase();
      form.querySelectorAll('[data-star-swatch]').forEach((btn) => {
        btn.classList.toggle('is-selected', btn.dataset.starSwatch.toLowerCase() === normalized);
      });
    };

    syncSwatchHighlight(initialColor);

    form.querySelectorAll('[data-star-swatch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.elements.color.value = btn.dataset.starSwatch;
        syncSwatchHighlight(btn.dataset.starSwatch);
      });
    });

    form.elements.color.addEventListener('input', (e) => {
      syncSwatchHighlight(e.target.value);
    });

    form.querySelector('[data-cancel]').addEventListener('click', close);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = existing ? existing.id : uid('star');
        let mediaKey = existing?.mediaKey || '';

        const removePhoto = form.elements.removePhoto?.checked;
        if (removePhoto && mediaKey) {
          await deleteMedia(mediaKey);
          mediaKey = '';
        }

        const file = form.elements.photo.files?.[0];
        if (file) {
          validateImageFile(file);
          mediaKey = `galaxy-${id}`;
          await saveMedia(mediaKey, file, file.type, file.name);
        }

        const updated = {
          id,
          title: form.elements.title.value.trim(),
          date: form.elements.date.value.trim(),
          x: Math.max(10, Math.min(90, Number(form.elements.x.value) || 50)),
          y: Math.max(14, Math.min(86, Number(form.elements.y.value) || 50)),
          color: form.elements.color.value || '#f5d6c8',
          message: form.elements.message.value.trim(),
          mediaKey,
          connectedTo: Array.isArray(existing?.connectedTo) ? [...existing.connectedTo] : [],
        };

        if (isNew) {
          state.galaxy.push(updated);
        } else {
          state.galaxy = state.galaxy.map((s) => (s.id === id ? updated : s));
        }

        saveGalaxyStars(state.galaxy);
        queueCloudSync({ galaxy: state.galaxy });
        state.activeStarId = id;
        await renderGalaxy();
        updateStorageUsageDisplay();
        close();
        showToast(isNew ? 'New star placed in your galaxy.' : 'Star memory updated.');
      } catch (err) {
        showToast(err.message || 'Could not save star memory.');
      }
    });

    body.appendChild(form);
  });
}

// ============================================================================
// 6. Love Letter (Breaking Wax Seal + Envelope + Typewriter)
// ============================================================================

function stopTypewriter() {
  if (state.typewriterTimer) {
    window.clearTimeout(state.typewriterTimer);
    state.typewriterTimer = null;
  }
  state.isTyping = false;
  $('letter-typed-body').classList.remove('is-typing');
}

function renderLetterContentInstant() {
  stopTypewriter();
  $('letter-salutation').textContent = state.letter.salutation;
  $('letter-typed-body').textContent = state.letter.body;
  $('letter-signature').textContent = state.letter.signature;
  $('skip-typewriter-btn').hidden = true;
}

function runLetterTypewriter() {
  stopTypewriter();
  const bodyEl = $('letter-typed-body');
  const fullText = state.letter.body || '';
  $('letter-salutation').textContent = state.letter.salutation;
  $('letter-signature').textContent = '';
  bodyEl.textContent = '';

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    renderLetterContentInstant();
    return;
  }

  state.isTyping = true;
  bodyEl.classList.add('is-typing');
  $('skip-typewriter-btn').hidden = false;

  const isLongLetter = fullText.length > 600;
  let i = 0;
  const step = () => {
    if (i >= fullText.length) {
      stopTypewriter();
      $('letter-signature').textContent = state.letter.signature;
      $('skip-typewriter-btn').hidden = true;
      return;
    }
    bodyEl.textContent += fullText[i];
    const ch = fullText[i];
    i += 1;
    const delay = isLongLetter
      ? ch === '\n'
        ? 90
        : ch === '.' || ch === ',' || ch === '!' || ch === '?'
          ? 30
          : 12
      : ch === '\n'
        ? 160
        : ch === '.' || ch === ','
          ? 55
          : 22;
    state.typewriterTimer = window.setTimeout(step, delay);
  };

  state.typewriterTimer = window.setTimeout(step, 420);
}

function spawnSealConfettiBurst(originEl) {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !originEl) return;

  const rect = originEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  const petalPalettes = [
    ['#f04a68', '#7a0b22'],
    ['#d42042', '#520616'],
    ['#f5b5c2', '#a82240'],
    ['#ebbfa9', '#993d33'],
    ['#c91c3c', '#4a0412'],
  ];
  const heartPalettes = [
    ['#f23c5c', 'rgba(242, 60, 92, 0.72)'],
    ['#f5d6c8', 'rgba(245, 214, 200, 0.65)'],
    ['#e62e4d', 'rgba(230, 46, 77, 0.68)'],
    ['#f48fb1', 'rgba(244, 143, 177, 0.62)'],
  ];

  // Rose petals arcing outward and drifting softly downward
  for (let i = 0; i < 22; i++) {
    const petal = document.createElement('span');
    petal.className = 'seal-petal-confetti';
    const [hi, lo] = petalPalettes[i % petalPalettes.length];
    const angle = -Math.PI + (i / 21) * Math.PI + (Math.random() - 0.5) * 0.35;
    const spread = 85 + Math.random() * 195;
    const midX = Math.cos(angle) * spread;
    const peakY = -Math.abs(Math.sin(angle) * (110 + Math.random() * 140)) - 40;
    const endX = midX + (Math.random() - 0.5) * 90;
    const endY = peakY + 180 + Math.random() * 210;
    const size = 10 + Math.random() * 11;
    const dur = 1900 + Math.random() * 900;
    const delay = Math.round(Math.random() * 110);

    petal.style.left = `${cx}px`;
    petal.style.top = `${cy}px`;
    petal.style.width = `${size}px`;
    petal.style.height = `${size * 0.72}px`;
    petal.style.setProperty('--petal-hi', hi);
    petal.style.setProperty('--petal-lo', lo);
    petal.style.setProperty('--cx-mid', `${midX.toFixed(1)}px`);
    petal.style.setProperty('--cy-peak', `${peakY.toFixed(1)}px`);
    petal.style.setProperty('--cx-end', `${endX.toFixed(1)}px`);
    petal.style.setProperty('--cy-end', `${endY.toFixed(1)}px`);
    petal.style.setProperty('--rot', `${(Math.random() > 0.5 ? 1 : -1) * (220 + Math.random() * 340)}deg`);
    petal.style.setProperty('--dur', `${dur.toFixed(0)}ms`);
    petal.style.setProperty('--delay', `${delay}ms`);

    document.body.appendChild(petal);
    window.setTimeout(() => petal.remove(), dur + delay + 80);
  }

  // Glowing heart confetti pieces
  for (let i = 0; i < 16; i++) {
    const heart = document.createElement('span');
    heart.className = 'seal-heart-confetti';
    heart.textContent = i % 3 === 0 ? '♡' : '♥';
    const [col, glow] = heartPalettes[i % heartPalettes.length];
    const angle = -Math.PI + Math.random() * Math.PI;
    const spread = 65 + Math.random() * 210;
    const midX = Math.cos(angle) * spread;
    const peakY = -Math.abs(Math.sin(angle) * (100 + Math.random() * 170)) - 45;
    const endX = midX + (Math.random() - 0.5) * 70;
    const endY = peakY + 130 + Math.random() * 180;
    const dur = 1650 + Math.random() * 850;
    const delay = Math.round(Math.random() * 140);

    heart.style.left = `${cx}px`;
    heart.style.top = `${cy}px`;
    heart.style.fontSize = `${13 + Math.random() * 15}px`;
    heart.style.setProperty('--heart-col', col);
    heart.style.setProperty('--heart-glow', glow);
    heart.style.setProperty('--cx-mid', `${midX.toFixed(1)}px`);
    heart.style.setProperty('--cy-peak', `${peakY.toFixed(1)}px`);
    heart.style.setProperty('--cx-end', `${endX.toFixed(1)}px`);
    heart.style.setProperty('--cy-end', `${endY.toFixed(1)}px`);
    heart.style.setProperty('--rot', `${(Math.random() - 0.5) * 180}deg`);
    heart.style.setProperty('--dur', `${dur.toFixed(0)}ms`);
    heart.style.setProperty('--delay', `${delay}ms`);

    document.body.appendChild(heart);
    window.setTimeout(() => heart.remove(), dur + delay + 80);
  }
}

function openEnvelope() {
  const wrapper = $('envelope-wrapper');
  if (state.letterOpen || wrapper.classList.contains('is-breaking')) return;
  playSfx('seal');
  const sealBtn = $('wax-seal-btn');
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const finishOpen = () => {
    state.letterOpen = true;
    wrapper.classList.remove('is-breaking');
    wrapper.classList.add('is-open');
    sealBtn.setAttribute('aria-expanded', 'true');
    $('replay-letter-btn').hidden = false;
    $('close-envelope-btn').hidden = false;
    runLetterTypewriter();
  };

  if (prefersReduced) {
    finishOpen();
    return;
  }

  // Trigger breaking wax crack + golden dust burst first, then burst rose petals & hearts as the letter unfolds
  wrapper.classList.add('is-breaking');
  if (letterDustController && typeof letterDustController.burst === 'function') {
    letterDustController.burst(sealBtn, 46);
  }
  window.setTimeout(() => {
    spawnSealConfettiBurst(sealBtn);
    if (letterDustController && typeof letterDustController.burst === 'function') {
      letterDustController.burst(sealBtn, 26);
    }
    finishOpen();
  }, 310);
}

function closeEnvelope() {
  stopTypewriter();
  state.letterOpen = false;
  $('envelope-wrapper').classList.remove('is-open', 'is-breaking');
  $('wax-seal-btn').setAttribute('aria-expanded', 'false');
  $('replay-letter-btn').hidden = true;
  $('skip-typewriter-btn').hidden = true;
  $('close-envelope-btn').hidden = true;
}

function openLetterEditModal() {
  openEditorModal('Edit Love Letter', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';
    form.innerHTML = `
      <label class="field-label">
        <span>Salutation</span>
        <input type="text" name="salutation" maxlength="80" required />
      </label>
      <label class="field-label">
        <span>Letter Message</span>
        <textarea name="body" rows="10" maxlength="5000" required></textarea>
      </label>
      <label class="field-label">
        <span>Closing Signature</span>
        <input type="text" name="signature" maxlength="100" required />
      </label>
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">Save Love Letter</button>
      </div>
    `;

    form.elements.salutation.value = state.letter.salutation;
    form.elements.body.value = state.letter.body;
    form.elements.signature.value = state.letter.signature;

    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.letter = {
        salutation: form.elements.salutation.value.trim(),
        body: form.elements.body.value.trim(),
        signature: form.elements.signature.value.trim(),
      };
      saveLetter(state.letter);
      queueCloudSync({ letter: state.letter });
      if (state.letterOpen) {
        renderLetterContentInstant();
      }
      close();
      showToast('Love letter saved.');
    });

    body.appendChild(form);
  });
}

// ============================================================================
// Heart QR Code Generator
// ============================================================================

async function generateHeartQR(targetUrl) {
  const cleanUrl = (targetUrl || window.location.href).trim();
  const qrData = QRCode.create(cleanUrl, { errorCorrectionLevel: 'H' });
  const modules = qrData.modules;
  const count = modules.size;

  const size = 720;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#fae8ec';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  const b = 56;
  const l = 74;
  ctx.beginPath();
  ctx.moveTo(b, b + l);
  ctx.lineTo(b, b);
  ctx.lineTo(b + l, b);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size - b - l, b);
  ctx.lineTo(size - b, b);
  ctx.lineTo(size - b, b + l);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(b, size - b - l);
  ctx.lineTo(b, size - b);
  ctx.lineTo(b + l, size - b);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size - b - l, size - b);
  ctx.lineTo(size - b, size - b);
  ctx.lineTo(size - b, size - b - l);
  ctx.stroke();

  const qrPixelSize = 328;
  const cell = qrPixelSize / count;
  const cx = size / 2;
  const cy = size * 0.54;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);

  const quiet = cell * 1.5;
  ctx.fillStyle = '#fae8ec';
  ctx.fillRect(
    -qrPixelSize / 2 - quiet,
    -qrPixelSize / 2 - quiet,
    qrPixelSize + quiet * 2,
    qrPixelSize + quiet * 2
  );

  const lobeHalf = qrPixelSize / 2;
  const lobeRadius = lobeHalf;
  const drawDecorativeLobe = (lx, ly) => {
    for (let dx = -lobeRadius; dx <= lobeRadius; dx += cell) {
      for (let dy = -lobeRadius; dy <= lobeRadius; dy += cell) {
        const dist = Math.hypot(dx, dy);
        if (dist <= lobeRadius * 0.94) {
          const px = lx + dx;
          const py = ly + dy;
          if (
            px >= -lobeHalf - cell * 0.8 &&
            px <= lobeHalf + cell * 0.8 &&
            py >= -lobeHalf - cell * 0.8 &&
            py <= lobeHalf + cell * 0.8
          ) {
            continue;
          }
          const hash = Math.abs(Math.sin((dx * 12.9898 + dy * 78.233) * 0.3)) * 43758.5453;
          if (hash - Math.floor(hash) > 0.44) {
            ctx.fillStyle = '#9e132c';
            ctx.fillRect(px, py, cell * 0.92, cell * 0.92);
          }
        }
      }
    }
  };

  drawDecorativeLobe(0, -lobeHalf);
  drawDecorativeLobe(lobeHalf, 0);

  ctx.fillStyle = '#9e132c';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (modules.get(r, c)) {
        ctx.fillRect(
          -qrPixelSize / 2 + c * cell,
          -qrPixelSize / 2 + r * cell,
          cell + 0.35,
          cell + 0.35
        );
      }
    }
  }
  ctx.restore();

  canvas.toBlob((blob) => {
    if (!blob) return;
    if (state.qrUrl) URL.revokeObjectURL(state.qrUrl);
    state.qrBlob = blob;
    state.qrUrl = URL.createObjectURL(blob);
    $('heart-qr-img').src = state.qrUrl;
  }, 'image/png');
}

function getInviteRoomUrl() {
  const url = new URL(window.location.href);
  if (state.syncRoom?.code) {
    url.searchParams.set('room', state.syncRoom.code);
  }
  return url.toString();
}

function openHeartQRModal() {
  const input = $('qr-target-url');
  if (state.syncRoom?.code || !input.value) {
    input.value = getInviteRoomUrl();
  }
  $('qr-modal').hidden = false;
  generateHeartQR(input.value);
}

// ============================================================================
// Secret Message + Heart Burst Animation
// ============================================================================

function renderSecret() {
  $('secret-title').textContent = state.secret.title;
  $('secret-body').textContent = state.secret.body;
}

function spawnHeartBurst(originEl) {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !originEl) return;

  const rect = originEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  for (let i = 0; i < 18; i++) {
    const heart = document.createElement('span');
    heart.className = 'burst-heart';
    heart.textContent = '♥';
    heart.style.left = `${cx + (Math.random() - 0.5) * 40}px`;
    heart.style.top = `${cy + (Math.random() - 0.5) * 20}px`;
    heart.style.fontSize = `${14 + Math.random() * 16}px`;
    heart.style.setProperty('--bx', `${(Math.random() - 0.5) * 240}px`);
    heart.style.setProperty('--by', `${-90 - Math.random() * 180}px`);
    document.body.appendChild(heart);
    window.setTimeout(() => heart.remove(), 1650);
  }
}

function openSecretEditModal() {
  openEditorModal('Edit Secret Message', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';
    form.innerHTML = `
      <label class="field-label">
        <span>Secret Headline</span>
        <input type="text" name="title" maxlength="90" required />
      </label>
      <label class="field-label">
        <span>Hidden Romantic Message</span>
        <textarea name="body" rows="5" maxlength="1000" required></textarea>
      </label>
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">Save Secret</button>
      </div>
    `;
    form.elements.title.value = state.secret.title;
    form.elements.body.value = state.secret.body;
    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.secret = {
        title: form.elements.title.value.trim(),
        body: form.elements.body.value.trim(),
      };
      saveSecret(state.secret);
      queueCloudSync({ secret: state.secret });
      renderSecret();
      close();
      showToast('Secret message saved.');
    });
    body.appendChild(form);
  });
}

// ============================================================================
// 7. Special Surprise Ending + Falling Rose Petals
// ============================================================================

function initEndingPetals() {
  const section = $('ending');
  const canvas = $('ending-petals-canvas');
  const ctx = canvas?.getContext('2d');
  if (!section || !canvas || !ctx) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let petals = [];

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = section.clientWidth || window.innerWidth;
    h = section.clientHeight || 520;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    petals = Array.from({ length: 32 }, () =>
      createRosePetalEntity(w, h, { alphaBoost: 1.15, speedBoost: 1.05 })
    );
    petals.sort((a, b) => a.depth - b.depth);
  };

  const render = (t = 0) => {
    if (!section.hidden) {
      ctx.clearRect(0, 0, w, h);
      if (state.settings.animPetals !== false) {
        const breeze = prefersReduced ? 0 : Math.sin(t * 0.00042) * 0.36;
        for (const p of petals) {
          if (!prefersReduced) {
            p.y += p.vy;
            p.x += p.vx + breeze * (0.4 + p.depth * 0.28) + Math.sin(t * p.swaySpeed + p.phase) * p.swayAmp;
            p.rot += p.vRot;
            if (p.y > h + 30) {
              p.y = -30;
              p.x = Math.random() * w;
            }
            if (p.x > w + 30) p.x = -30;
            if (p.x < -30) p.x = w + 30;
          }
          drawRosePetal(ctx, p, t);
        }
      }
    }
    if (!prefersReduced) requestAnimationFrame(render);
  };

  resize();
  render(0);
  window.addEventListener('resize', () => {
    resize();
    if (prefersReduced) render(0);
  });
}

function openEndingEditModal() {
  openEditorModal('Edit Special Surprise Ending', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';
    form.innerHTML = `
      <label class="field-label">
        <span>Finale Headline</span>
        <input type="text" name="title" maxlength="90" required />
      </label>
      <label class="field-label">
        <span>Final Romantic Message</span>
        <textarea name="message" rows="4" maxlength="400" required></textarea>
      </label>
      <label class="field-label">
        <span>"CHOOSE YOU AGAIN" Promise Reveal</span>
        <input type="text" name="promise" maxlength="140" required />
      </label>
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">Save Finale</button>
      </div>
    `;
    form.elements.title.value = state.settings.endingTitle || DEFAULT_SETTINGS.endingTitle;
    form.elements.message.value = state.settings.endingMessage || DEFAULT_SETTINGS.endingMessage;
    form.elements.promise.value = state.settings.endingPromise || DEFAULT_SETTINGS.endingPromise;

    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.endingTitle = form.elements.title.value.trim();
      state.settings.endingMessage = form.elements.message.value.trim();
      state.settings.endingPromise = form.elements.promise.value.trim();
      saveSettings(state.settings);
      queueCloudSync({ settings: state.settings });
      applySettingsToDOM();
      if (!$('ending-promise-banner').hidden) {
        $('ending-promise-banner').textContent = state.settings.endingPromise;
      }
      close();
      showToast('Final scene updated.');
    });
    body.appendChild(form);
  });
}

// ============================================================================
// 8. Music Room + Floating Music Player
// ============================================================================

function createAmbientRomanceEngine() {
  let audioCtx = null;
  let masterGain = null;
  let timer = null;
  let chordIndex = 0;
  let effectType = 'none';
  let noiseNode = null;
  let noiseFilter = null;
  let noiseGain = null;
  let crackleTimer = null;

  const chords = [
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [130.81, 196.0, 246.94, 329.63],
    [196.0, 246.94, 293.66, 349.23],
  ];

  function playChord() {
    if (!audioCtx || !masterGain || !state.isPlaying || state.hasCustomAudio) return;
    const now = audioCtx.currentTime;
    const notes = chords[chordIndex % chords.length];
    chordIndex += 1;

    notes.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const noteGain = audioCtx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      noteGain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      noteGain.gain.exponentialRampToValueAtTime(0.065, now + idx * 0.14 + 0.55);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 3.4);

      osc.connect(noteGain);
      noteGain.connect(masterGain);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 3.6);
    });
  }

  function stopEffectNodes() {
    if (crackleTimer) {
      window.clearInterval(crackleTimer);
      crackleTimer = null;
    }
    if (noiseNode) {
      try { noiseNode.stop(); } catch (e) {}
      try { noiseNode.disconnect(); } catch (e) {}
      noiseNode = null;
    }
    if (noiseFilter) {
      try { noiseFilter.disconnect(); } catch (e) {}
      noiseFilter = null;
    }
    if (noiseGain) {
      try { noiseGain.disconnect(); } catch (e) {}
      noiseGain = null;
    }
  }

  function startEffect(type, volume) {
    stopEffectNodes();
    effectType = type;
    if (type === 'none' || !audioCtx || !masterGain) return;

    const bufferSize = audioCtx.sampleRate * 3;
    const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }

    noiseNode = audioCtx.createBufferSource();
    noiseNode.buffer = noiseBuffer;
    noiseNode.loop = true;

    noiseFilter = audioCtx.createBiquadFilter();
    noiseGain = audioCtx.createGain();

    if (type === 'rain') {
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 850;
      noiseGain.gain.setValueAtTime(volume * 0.2, audioCtx.currentTime);
      noiseNode.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);
      noiseNode.start();
    } else if (type === 'fireplace') {
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 420;
      noiseGain.gain.setValueAtTime(volume * 0.25, audioCtx.currentTime);
      noiseNode.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);
      noiseNode.start();

      crackleTimer = window.setInterval(() => {
        if (!audioCtx || !masterGain || effectType !== 'fireplace') return;
        const now = audioCtx.currentTime;
        const crackle = audioCtx.createBufferSource();
        const crackleBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.07, audioCtx.sampleRate);
        const cData = crackleBuffer.getChannelData(0);
        for (let i = 0; i < cData.length; i++) {
          cData[i] = (Math.random() * 2 - 1) * (1 - i / cData.length);
        }
        crackle.buffer = crackleBuffer;

        const cFilter = audioCtx.createBiquadFilter();
        cFilter.type = 'bandpass';
        cFilter.frequency.value = 2800;

        const cGain = audioCtx.createGain();
        cGain.gain.setValueAtTime(volume * 0.18, now);

        crackle.connect(cFilter);
        cFilter.connect(cGain);
        cGain.connect(masterGain);
        crackle.start(now);
        crackle.stop(now + 0.07);
      }, 300 + Math.random() * 500);
    }
  }

  return {
    start(volume) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
        masterGain = audioCtx.createGain();
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      masterGain.gain.setValueAtTime(volume * 0.55, audioCtx.currentTime);
      if (!state.hasCustomAudio) {
        playChord();
        if (!timer) {
          timer = window.setInterval(playChord, 3400);
        }
      }
      if (effectType !== 'none') {
        startEffect(effectType, volume);
      }
    },
    setEffect(type, volume) {
      const effectiveVol = volume !== undefined ? volume : 0.7;
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
        masterGain = audioCtx.createGain();
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      masterGain.gain.setValueAtTime(effectiveVol * 0.55, audioCtx.currentTime);
      startEffect(type, effectiveVol);
    },
    setVolume(volume) {
      if (audioCtx && masterGain) {
        masterGain.gain.setTargetAtTime(volume * 0.55, audioCtx.currentTime, 0.08);
        if (noiseGain && effectType !== 'none') {
          noiseGain.gain.setTargetAtTime(volume * (effectType === 'rain' ? 0.2 : 0.25), audioCtx.currentTime, 0.08);
        }
      }
    },
    stop() {
      stopEffectNodes();
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
      if (audioCtx && audioCtx.state === 'running') {
        audioCtx.suspend();
      }
    },
  };
}

function formatAudioTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderPlaylistQueue() {
  const listEl = $('room-playlist-list');
  const countEl = $('room-playlist-count');
  const prevBtns = [$('room-prev-track-btn'), $('music-prev-btn')];
  const nextBtns = [$('room-next-track-btn'), $('music-next-btn')];

  const hasMulti = state.playlist.length > 1;
  prevBtns.forEach((b) => {
    if (b) b.disabled = !hasMulti;
  });
  nextBtns.forEach((b) => {
    if (b) b.disabled = !hasMulti;
  });

  if (countEl) {
    countEl.textContent = state.playlist.length
      ? `${state.currentTrackIndex + 1} of ${state.playlist.length} ${state.playlist.length === 1 ? 'song' : 'songs'}`
      : 'Ambient Default';
  }
  if (!listEl) return;
  listEl.innerHTML = '';

  state.playlist.forEach((track, idx) => {
    const li = document.createElement('li');
    li.className = `room-playlist-item${idx === state.currentTrackIndex ? ' is-active' : ''}`;

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'room-playlist-select';
    selectBtn.textContent = `${idx + 1}. ${track.title || track.fileName || 'Untitled Track'}`;
    selectBtn.addEventListener('click', () => {
      playTrackAtIndex(idx, { autoPlay: true });
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'room-playlist-remove';
    removeBtn.textContent = 'Remove';
    removeBtn.setAttribute('aria-label', `Remove ${track.title || 'song'}`);
    removeBtn.addEventListener('click', async () => {
      const wasPlaying = state.isPlaying;
      const removingCurrent = idx === state.currentTrackIndex;
      if (removingCurrent && state.isPlaying) toggleMusicPlayback();
      await deleteAudioTrackByKey(track.key);
      await loadMusicTrack();
      updateStorageUsageDisplay();
      if (wasPlaying && removingCurrent && state.playlist.length) {
        toggleMusicPlayback();
      }
      showToast('Removed song from playlist.');
    });

    li.append(selectBtn, removeBtn);
    listEl.appendChild(li);
  });
}

function applyCurrentTrackToAudio(track) {
  if (state.customAudioUrl) {
    URL.revokeObjectURL(state.customAudioUrl);
    state.customAudioUrl = null;
  }

  if (track && track.blob) {
    state.hasCustomAudio = true;
    state.customAudioUrl = URL.createObjectURL(track.blob);
    state.audioEl.src = state.customAudioUrl;
    state.audioEl.loop = state.playlist.length <= 1;
    state.currentSongTitle = track.title || track.fileName || 'Our Song';
    const miniTitle = $('music-song-title');
    if (miniTitle) miniTitle.textContent = state.currentSongTitle;
    $('room-song-title').textContent = state.currentSongTitle;
    const miniTime = $('music-time-display');
    if (miniTime) miniTime.textContent = 'Ready to play';
    $('room-current-time').textContent = '0:00';
    $('room-duration-time').textContent = '0:00';
    $('room-seek-slider').disabled = false;
    $('room-seek-slider').value = '0';
    $('studio-song-status').textContent = `Playlist: ${state.playlist.length} ${state.playlist.length === 1 ? 'song' : 'songs'} · ${state.currentSongTitle}`;
  } else {
    state.hasCustomAudio = false;
    state.audioEl.removeAttribute('src');
    state.currentSongTitle = 'Midnight Nocturne (Ambient)';
    const miniTitle = $('music-song-title');
    if (miniTitle) miniTitle.textContent = state.currentSongTitle;
    $('room-song-title').textContent = state.currentSongTitle;
    const miniTime = $('music-time-display');
    if (miniTime) miniTime.textContent = 'Tap play or add songs';
    $('room-current-time').textContent = '0:00';
    $('room-duration-time').textContent = 'Ambient';
    $('room-seek-slider').disabled = true;
    $('room-seek-slider').value = '0';
    $('studio-song-status').textContent = 'Current: Ambient Nocturne';
  }
  renderPlaylistQueue();
}

function playTrackAtIndex(idx, { autoPlay = false } = {}) {
  if (!state.playlist.length) return;
  const targetIdx = (idx + state.playlist.length) % state.playlist.length;
  state.currentTrackIndex = targetIdx;
  const shouldPlay = autoPlay || state.isPlaying;
  applyCurrentTrackToAudio(state.playlist[targetIdx]);
  if (shouldPlay) {
    state.isPlaying = true;
    state.audioEl.volume = state.isMuted ? 0 : state.volume;
    state.audioEl.play().catch(() => {
      state.isPlaying = false;
      updateMusicPlayIcons();
      syncRoomVideoPlayback();
    });
    updateMusicPlayIcons();
    syncRoomVideoPlayback();
  }
}

async function loadMusicTrack(preferredKey = '') {
  const tracks = await getAllAudioTracks();
  state.playlist = tracks;

  if (!tracks.length) {
    state.currentTrackIndex = 0;
    applyCurrentTrackToAudio(null);
    return;
  }

  let idx = 0;
  if (preferredKey) {
    const found = tracks.findIndex((t) => t.key === preferredKey);
    if (found !== -1) idx = found;
  } else if (state.currentTrackIndex >= 0 && state.currentTrackIndex < tracks.length) {
    idx = state.currentTrackIndex;
  }
  state.currentTrackIndex = idx;
  applyCurrentTrackToAudio(tracks[idx]);
}

function updateMusicPlayIcons() {
  const playIcon = $('music-play-icon');
  if (playIcon) playIcon.hidden = state.isPlaying;
  const pauseIcon = $('music-pause-icon');
  if (pauseIcon) pauseIcon.hidden = !state.isPlaying;
  $('music-play-btn')?.setAttribute('aria-label', state.isPlaying ? 'Pause music' : 'Play music');
  $('room-play-btn').textContent = state.isPlaying ? 'Pause Song' : 'Play Song';
  $('music-room').classList.toggle('is-playing', state.isPlaying);
}

function syncRoomVideoPlayback() {
  const videoEl = $('room-video-el');
  if (!videoEl || !state.hasRoomVideo) return;
  videoEl.muted = state.isRoomVideoMuted;
  if (state.isPlaying) {
    videoEl.play().catch(() => {
      // Ignore autoplay rejection; browser may require user gesture if muted toggled off
    });
  } else {
    videoEl.pause();
  }
}

async function loadMusicRoomVideo() {
  const rec = await getMedia('music-room-video');
  const videoEl = $('room-video-el');
  const frameEl = $('music-video-frame');
  const emptyEl = $('room-video-empty');
  const barEl = $('room-video-bar');
  const labelEl = $('room-video-label');
  const statusEl = $('studio-video-status');
  const muteBtn = $('room-video-mute-btn');

  if (state.roomVideoUrl) {
    URL.revokeObjectURL(state.roomVideoUrl);
    state.roomVideoUrl = null;
  }

  if (rec && rec.blob) {
    state.hasRoomVideo = true;
    state.roomVideoUrl = URL.createObjectURL(rec.blob);
    videoEl.src = state.roomVideoUrl;
    videoEl.loop = true;
    videoEl.muted = state.isRoomVideoMuted;
    videoEl.hidden = false;
    frameEl.classList.add('has-video');
    emptyEl.hidden = true;
    barEl.hidden = false;
    const cleanName = (rec.fileName || 'Companion Video').replace(/\.[^/.]+$/, '').trim() || 'Companion Video';
    labelEl.textContent = cleanName;
    if (statusEl) statusEl.textContent = `Current: ${cleanName}`;
    if (muteBtn) {
      muteBtn.textContent = state.isRoomVideoMuted ? 'Video Sound: Off' : 'Video Sound: On';
      muteBtn.setAttribute('aria-pressed', String(state.isRoomVideoMuted));
    }
    syncRoomVideoPlayback();
  } else {
    state.hasRoomVideo = false;
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
    videoEl.hidden = true;
    frameEl.classList.remove('has-video');
    emptyEl.hidden = false;
    barEl.hidden = true;
    if (statusEl) statusEl.textContent = 'Current: No video uploaded';
  }
}

async function handleRoomVideoUpload(file) {
  if (!file) return;
  try {
    validateVideoFile(file);
    await saveMedia('music-room-video', file, file.type, file.name);
    await loadMusicRoomVideo();
    updateStorageUsageDisplay();
    showToast('Video saved to your Music Room.');
  } catch (err) {
    showToast(err.message || 'Could not load video file.');
  }
}

async function removeRoomVideo() {
  if (!state.hasRoomVideo) return;
  const ok = await askConfirmation(
    'Remove Music Room Video?',
    'Remove this video clip from your Music Room?',
    'Remove Video'
  );
  if (!ok) return;
  await deleteMedia('music-room-video');
  await loadMusicRoomVideo();
  updateStorageUsageDisplay();
  showToast('Music Room video removed.');
}

function applyVolumeChange(val) {
  state.volume = Math.max(0, Math.min(1, Number(val)));
  state.isMuted = state.volume === 0;
  const effective = state.isMuted ? 0 : state.volume;
  state.audioEl.volume = effective;
  if (state.ambientEngine) state.ambientEngine.setVolume(effective);
  const miniVol = $('music-volume-slider');
  if (miniVol) miniVol.value = String(state.volume);
  $('room-volume-slider').value = String(state.volume);
  $('room-mute-btn').textContent = state.isMuted ? 'Unmute' : 'Mute';
}

function toggleMusicPlayback() {
  const effectiveVol = state.isMuted ? 0 : state.volume;

  if (state.isPlaying) {
    state.isPlaying = false;
    if (state.hasCustomAudio) {
      state.audioEl.pause();
    } else if (state.ambientEngine) {
      state.ambientEngine.stop();
    }
    updateMusicPlayIcons();
    syncRoomVideoPlayback();
    return;
  }

  state.isPlaying = true;
  if (state.hasCustomAudio) {
    state.audioEl.volume = effectiveVol;
    state.audioEl.play().catch(() => {
      state.isPlaying = false;
      updateMusicPlayIcons();
      syncRoomVideoPlayback();
      showToast('Click play again to start audio.');
    });
  } else {
    if (!state.ambientEngine) {
      state.ambientEngine = createAmbientRomanceEngine();
    }
    state.ambientEngine.start(effectiveVol);
    const miniTime = $('music-time-display');
    if (miniTime) miniTime.textContent = 'Ambient playing';
  }
  updateMusicPlayIcons();
  syncRoomVideoPlayback();
}

async function handleMusicFileUpload(fileOrList) {
  const files = fileOrList instanceof FileList || Array.isArray(fileOrList)
    ? Array.from(fileOrList)
    : fileOrList
      ? [fileOrList]
      : [];
  if (!files.length) return;

  let addedCount = 0;
  let lastAddedKey = '';
  const hadTracksBefore = state.playlist.length > 0;
  for (const file of files) {
    try {
      validateAudioFile(file);
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim() || 'Our Song';
      const rec = await addAudioTrack(file, cleanTitle, file.name);
      lastAddedKey = rec.key;
      addedCount += 1;
    } catch (err) {
      showToast(err.message || `Could not load ${file.name}.`);
    }
  }

  if (addedCount > 0) {
    const wasPlaying = state.isPlaying;
    await loadMusicTrack(hadTracksBefore ? '' : lastAddedKey);
    updateStorageUsageDisplay();
    showToast(
      addedCount === 1
        ? 'Added 1 song to your playlist.'
        : `Added ${addedCount} songs to your playlist.`
    );
    if (!hadTracksBefore && wasPlaying && state.playlist.length) {
      state.isPlaying = false;
      toggleMusicPlayback();
    }
  }
}

function openMusicDedicationModal() {
  openEditorModal('Edit Music Room Dedication', (body, close) => {
    const form = document.createElement('form');
    form.className = 'modal-form';
    form.innerHTML = `
      <label class="field-label">
        <span>Music Room Heading</span>
        <input type="text" name="heading" maxlength="80" required />
      </label>
      <label class="field-label">
        <span>Music Room Subtitle</span>
        <textarea name="subheading" rows="2" maxlength="200"></textarea>
      </label>
      <label class="field-label">
        <span>Personal Song Dedication</span>
        <textarea name="dedication" rows="3" maxlength="300" required></textarea>
      </label>
      <div class="modal-actions-end">
        <button type="button" class="btn-subtle" data-cancel>Cancel</button>
        <button type="submit" class="btn-crimson">Save Dedication</button>
      </div>
    `;
    form.elements.heading.value = state.settings.musicRoomHeading || DEFAULT_SETTINGS.musicRoomHeading;
    form.elements.subheading.value = state.settings.musicRoomSubheading || DEFAULT_SETTINGS.musicRoomSubheading;
    form.elements.dedication.value = state.settings.musicDedication || DEFAULT_SETTINGS.musicDedication;

    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.musicRoomHeading = form.elements.heading.value.trim();
      state.settings.musicRoomSubheading = form.elements.subheading.value.trim();
      state.settings.musicDedication = form.elements.dedication.value.trim();
      saveSettings(state.settings);
      queueCloudSync({ settings: state.settings });
      applySettingsToDOM();
      close();
      showToast('Music dedication saved.');
    });
    body.appendChild(form);
  });
}

// ============================================================================
// 9. Password-Protected Owner Dashboard & Tabs
// ============================================================================

function setEditMode(enabled) {
  state.isEditing = Boolean(enabled);
  document.body.classList.toggle('is-editing', state.isEditing);
  const editBtn = $('toggle-edit-btn');
  if (editBtn) {
    editBtn.setAttribute('aria-pressed', String(state.isEditing));
    editBtn.textContent = state.isEditing ? 'Owner Mode On' : 'Edit';
  }
  $('edit-mode-bar').hidden = !state.isEditing;
}

function lockOwnerMode() {
  state.isOwnerUnlocked = false;
  setEditMode(false);
  closeStudioDrawer();
  showToast('Owner dashboard locked.');
}

function requestOwnerAccess(onSuccess) {
  if (state.isOwnerUnlocked) {
    onSuccess();
    return;
  }

  state.pendingAuthAction = onSuccess;
  $('auth-passcode-input').value = '';
  $('auth-error-msg').hidden = true;
  $('auth-passcode-hint').hidden = isCustomPasscodeSet();
  $('auth-modal').hidden = false;
  window.setTimeout(() => $('auth-passcode-input').focus(), 40);
}

function switchStudioTab(tabName) {
  document.querySelectorAll('[data-studio-tab]').forEach((btn) => {
    const active = btn.dataset.studioTab === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  document.querySelectorAll('[data-studio-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.studioPanel !== tabName;
  });

  // Hide shared Settings submit button on the separate Security/Backup tab
  $('studio-save-btn').hidden = tabName === 'data';

  if (tabName === 'data') {
    updateStorageUsageDisplay();
  }
}

async function updateStorageUsageDisplay() {
  const el = $('storage-usage-text');
  if (!el) return;
  const est = await estimateStorageUsage();
  if (!est || typeof est.usage !== 'number') {
    el.textContent = `${state.photos.length} Polaroid photos · ${state.story.length} story chapters · ${state.galaxy.length} galaxy stars saved locally.`;
    return;
  }
  const usedMb = (est.usage / (1024 * 1024)).toFixed(2);
  const quotaMb = est.quota ? Math.round(est.quota / (1024 * 1024)) : null;
  el.textContent = quotaMb
    ? `Private device storage: ${usedMb} MB used of ~${quotaMb} MB available.`
    : `Private device storage: ${usedMb} MB used locally.`;
}

function populateStudioDrawer() {
  const s = state.settings;
  $('set-site-title').value = s.websiteTitle;
  $('set-hero-kicker').value = s.heroKicker;
  $('set-hero-title').value = s.heroTitle;
  $('set-hero-subtitle').value = s.heroSubtitle;

  $('set-show-cinema-intro').checked = s.showCinemaIntro !== false;
  $('set-intro-typewriter').value = s.introTypewriterText || DEFAULT_SETTINGS.introTypewriterText;
  $('set-intro-btn-label').value = s.introBtnLabel || DEFAULT_SETTINGS.introBtnLabel;

  $('set-anniversary-date').value = s.anniversaryDate;
  $('set-timer-label').value = s.timerLabel;

  $('set-ending-title').value = s.endingTitle || DEFAULT_SETTINGS.endingTitle;
  $('set-ending-message').value = s.endingMessage || DEFAULT_SETTINGS.endingMessage;
  $('set-ending-promise').value = s.endingPromise || DEFAULT_SETTINGS.endingPromise;

  $('set-gallery-heading').value = s.galleryHeading;
  $('set-gallery-subheading').value = s.gallerySubheading;
  if ($('set-story-heading')) $('set-story-heading').value = s.storyHeading;
  if ($('set-story-subheading')) $('set-story-subheading').value = s.storySubheading;
  $('set-reasons-heading').value = s.reasonsHeading || DEFAULT_SETTINGS.reasonsHeading;
  $('set-reasons-subheading').value = s.reasonsSubheading || DEFAULT_SETTINGS.reasonsSubheading;
  $('set-galaxy-heading').value = s.galaxyHeading || DEFAULT_SETTINGS.galaxyHeading;
  $('set-galaxy-subheading').value = s.galaxySubheading || DEFAULT_SETTINGS.galaxySubheading;
  $('set-music-room-heading').value = s.musicRoomHeading || DEFAULT_SETTINGS.musicRoomHeading;
  $('set-letter-heading').value = s.letterHeading;
  $('set-letter-subheading').value = s.letterSubheading;

  $('set-theme-preset').value = s.themePreset || DEFAULT_SETTINGS.themePreset;
  const lightingSelect = $('set-lighting-preset');
  if (lightingSelect) lightingSelect.value = s.timeOfDayLighting || DEFAULT_SETTINGS.timeOfDayLighting || 'auto';
  $('set-accent-color').value = s.accentColor || DEFAULT_SETTINGS.accentColor;
  $('set-rose-gold-color').value = s.roseGoldColor || DEFAULT_SETTINGS.roseGoldColor;
  $('set-display-font').value = s.displayFont || DEFAULT_SETTINGS.displayFont;
  $('set-body-font').value = s.bodyFont || DEFAULT_SETTINGS.bodyFont;

  $('set-anim-petals').checked = s.animPetals !== false;
  $('set-anim-stars').checked = s.animStars !== false;
  $('set-anim-hearts').checked = s.animHearts !== false;
  $('set-float-hero-polaroids').checked = s.floatHeroPolaroids !== false;
  updateCloudSyncUI();
}

function openStudioDrawer() {
  requestOwnerAccess(() => {
    setEditMode(true);
    populateStudioDrawer();
    switchStudioTab('identity');
    $('studio-drawer').hidden = false;
  });
}

function closeStudioDrawer() {
  $('studio-drawer').hidden = true;
}

// ============================================================================
// Event Wiring & Initialization
// ============================================================================

function wireEvents() {
  // 1. Cinematic Intro Curtain
  $('cinema-enter-btn').addEventListener('click', closeCinemaIntro);

  // Top Header & Page-by-Page Pager Navigation
  const navBrand = $('nav-brand');
  if (navBrand) {
    navBrand.addEventListener('click', (e) => {
      e.preventDefault();
      navigateToPage('hero');
    });
  }

  document.querySelectorAll('.main-nav .nav-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      const targetId = (link.getAttribute('href') || '').replace(/^#/, '');
      if (!targetId) return;
      e.preventDefault();
      navigateToPage(targetId);
    });
  });

  const goPrevPage = () => {
    const idx = PAGES.findIndex((p) => p.id === state.currentPageId);
    if (idx > 0) navigateToPage(PAGES[idx - 1].id);
  };
  const goNextPage = () => {
    const idx = PAGES.findIndex((p) => p.id === state.currentPageId);
    if (idx >= 0 && idx < PAGES.length - 1) navigateToPage(PAGES[idx + 1].id);
  };

  $('edge-prev-btn')?.addEventListener('click', goPrevPage);
  $('edge-next-btn')?.addEventListener('click', goNextPage);

  // Story-style tap left/right empty margin to go back or next page
  document.querySelector('main')?.addEventListener('click', (e) => {
    if (e.defaultPrevented || window.getSelection()?.toString().trim()) return;
    const target = e.target;
    if (
      !target ||
      typeof target.closest !== 'function' ||
      target.closest(
        'a, button, input, textarea, select, label, video, audio, summary, [role="button"], [contenteditable="true"], .polaroid-card, .reason-envelope, .placed-sticker, .voice-note-card, .fingerprint-vault-btn, #galaxy-viewport, #photo-dropzone, #app-lock-overlay:not([hidden]), #cinema-intro-overlay:not([hidden]), .modal-backdrop:not([hidden]), #studio-drawer, #sticker-drawer, #sticker-toolbar, .music-player, .page-pager, .edge-nav-btn'
      )
    ) {
      return;
    }
    const vw = window.innerWidth || 1;
    const edgeZone = Math.min(Math.max(vw * 0.14, 48), 160);
    if (e.clientX <= edgeZone) {
      goPrevPage();
    } else if (e.clientX >= vw - edgeZone) {
      goNextPage();
    }
  });

  $('pager-chapters-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = $('chapter-menu-popover');
    if (!menu) return;
    const opening = menu.hidden;
    menu.hidden = !opening;
    $('pager-chapters-btn')?.setAttribute('aria-expanded', String(opening));
  });

  document.addEventListener('click', (e) => {
    const wrap = $('pager-chapters-btn')?.closest('.pager-center-wrap');
    if (wrap && !wrap.contains(e.target)) {
      closeChapterMenu();
    }
  });

  window.addEventListener('hashchange', () => {
    const rawHash = window.location.hash.replace(/^#/, '');
    if (PAGES.some((p) => p.id === rawHash)) {
      navigateToPage(rawHash, { updateHash: false });
    }
  });

  // Heart QR Code Modal
  $('open-qr-from-studio-btn').addEventListener('click', openHeartQRModal);
  $('close-qr-modal-btn').addEventListener('click', () => {
    $('qr-modal').hidden = true;
  });
  $('qr-modal').addEventListener('click', (e) => {
    if (e.target === $('qr-modal')) $('qr-modal').hidden = true;
  });
  $('refresh-qr-btn').addEventListener('click', () => {
    generateHeartQR($('qr-target-url').value);
    showToast('Heart QR code updated.');
  });
  $('download-qr-btn').addEventListener('click', () => {
    if (!state.qrUrl) return;
    const a = document.createElement('a');
    a.href = state.qrUrl;
    a.download = 'our-little-universe-heart-qr.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Heart QR code downloaded.');
  });

  // Owner Auth Modal
  $('close-auth-modal-btn').addEventListener('click', () => {
    $('auth-modal').hidden = true;
  });
  $('cancel-auth-btn').addEventListener('click', () => {
    $('auth-modal').hidden = true;
  });
  $('auth-modal').addEventListener('click', (e) => {
    if (e.target === $('auth-modal')) $('auth-modal').hidden = true;
  });
  $('auth-unlock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const candidate = $('auth-passcode-input').value;
    const valid = await verifyOwnerPasscode(candidate);
    if (!valid) {
      $('auth-error-msg').hidden = false;
      $('auth-passcode-input').select();
      return;
    }
    state.isOwnerUnlocked = true;
    $('auth-modal').hidden = true;
    $('auth-error-msg').hidden = true;
    const cb = state.pendingAuthAction;
    state.pendingAuthAction = null;
    if (cb) cb();
  });

  // Navigation & Edit Mode
  $('toggle-edit-btn')?.addEventListener('click', () => {
    if (state.isEditing) {
      setEditMode(false);
      closeStudioDrawer();
      return;
    }
    requestOwnerAccess(() => {
      setEditMode(true);
      showToast('Owner Mode unlocked. Edit any section or open Owner Dashboard.');
    });
  });

  $('done-editing-btn').addEventListener('click', lockOwnerMode);
  $('lock-dashboard-btn').addEventListener('click', lockOwnerMode);
  $('open-studio-btn').addEventListener('click', openStudioDrawer);
  $('close-studio-btn').addEventListener('click', closeStudioDrawer);
  $('edit-hero-btn').addEventListener('click', openStudioDrawer);
  $('footer-edit-trigger').addEventListener('click', openStudioDrawer);

  // Studio Dashboard Tabs & Quick Jump Actions
  document.querySelectorAll('[data-studio-tab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => switchStudioTab(tabBtn.dataset.studioTab));
  });

  $('dash-upload-photos-btn').addEventListener('click', () => {
    navigateToPage('gallery');
    $('photo-upload-input').click();
  });
  $('dash-add-story-btn')?.addEventListener('click', () => {
    navigateToPage('story');
    openStoryModal(null);
  });
  $('dash-add-reason-btn').addEventListener('click', () => {
    navigateToPage('reasons');
    openReasonModal(null);
  });
  $('dash-add-star-btn').addEventListener('click', () => {
    navigateToPage('galaxy');
    openGalaxyStarModal(null);
  });
  $('dash-edit-letter-btn').addEventListener('click', () => {
    navigateToPage('letter');
    openLetterEditModal();
  });
  $('dash-edit-secret-btn').addEventListener('click', () => {
    navigateToPage('secret');
    openSecretEditModal();
  });
  $('dash-edit-music-btn').addEventListener('click', () => {
    navigateToPage('music-room');
    openMusicDedicationModal();
  });

  $('update-passcode-btn').addEventListener('click', async () => {
    const val = $('new-owner-passcode').value.trim();
    if (val.length < 4) {
      showToast('Passcode must be at least 4 characters.');
      return;
    }
    await setOwnerPasscode(val);
    $('new-owner-passcode').value = '';
    showToast('Owner passcode updated.');
  });

  // Studio Settings Form
  $('studio-settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      state.settings = {
        ...state.settings,
        websiteTitle: $('set-site-title').value.trim() || DEFAULT_SETTINGS.websiteTitle,
        heroKicker: $('set-hero-kicker').value.trim(),
        heroTitle: $('set-hero-title').value.trim() || DEFAULT_SETTINGS.heroTitle,
        heroSubtitle: $('set-hero-subtitle').value.trim(),
        showCinemaIntro: $('set-show-cinema-intro').checked,
        introTypewriterText: $('set-intro-typewriter').value.trim() || DEFAULT_SETTINGS.introTypewriterText,
        introBtnLabel: $('set-intro-btn-label').value.trim() || DEFAULT_SETTINGS.introBtnLabel,
        anniversaryDate: $('set-anniversary-date').value || DEFAULT_SETTINGS.anniversaryDate,
        timerLabel: $('set-timer-label').value.trim() || DEFAULT_SETTINGS.timerLabel,
        endingTitle: $('set-ending-title').value.trim() || DEFAULT_SETTINGS.endingTitle,
        endingMessage: $('set-ending-message').value.trim() || DEFAULT_SETTINGS.endingMessage,
        endingPromise: $('set-ending-promise').value.trim() || DEFAULT_SETTINGS.endingPromise,
        galleryHeading: $('set-gallery-heading').value.trim() || DEFAULT_SETTINGS.galleryHeading,
        gallerySubheading: $('set-gallery-subheading').value.trim(),
        storyHeading: $('set-story-heading')?.value.trim() || state.settings.storyHeading || DEFAULT_SETTINGS.storyHeading,
        storySubheading: $('set-story-subheading') ? $('set-story-subheading').value.trim() : (state.settings.storySubheading || ''),
        reasonsHeading: $('set-reasons-heading').value.trim() || DEFAULT_SETTINGS.reasonsHeading,
        reasonsSubheading: $('set-reasons-subheading').value.trim(),
        galaxyHeading: $('set-galaxy-heading').value.trim() || DEFAULT_SETTINGS.galaxyHeading,
        galaxySubheading: $('set-galaxy-subheading').value.trim(),
        musicRoomHeading: $('set-music-room-heading').value.trim() || DEFAULT_SETTINGS.musicRoomHeading,
        letterHeading: $('set-letter-heading').value.trim() || DEFAULT_SETTINGS.letterHeading,
        letterSubheading: $('set-letter-subheading').value.trim(),
        themePreset: $('set-theme-preset').value,
        timeOfDayLighting: $('set-lighting-preset')?.value || 'auto',
        accentColor: $('set-accent-color').value,
        roseGoldColor: $('set-rose-gold-color').value,
        displayFont: $('set-display-font').value,
        bodyFont: $('set-body-font').value,
        animPetals: $('set-anim-petals').checked,
        animStars: $('set-anim-stars').checked,
        animHearts: $('set-anim-hearts').checked,
        floatHeroPolaroids: $('set-float-hero-polaroids').checked,
      };
      saveSettings(state.settings);
      queueCloudSync({ settings: state.settings });
      applySettingsToDOM();
      showToast('All Owner Dashboard settings saved.');
    } catch (err) {
      showToast(err.message || 'Could not save settings.');
    }
  });

  // Live theme preview in Owner Dashboard
  ['set-theme-preset', 'set-lighting-preset', 'set-accent-color', 'set-rose-gold-color', 'set-display-font', 'set-body-font'].forEach(
    (id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        state.settings.themePreset = $('set-theme-preset').value;
        state.settings.timeOfDayLighting = $('set-lighting-preset')?.value || 'auto';
        state.settings.accentColor = $('set-accent-color').value;
        state.settings.roseGoldColor = $('set-rose-gold-color').value;
        state.settings.displayFont = $('set-display-font').value;
        state.settings.bodyFont = $('set-body-font').value;
        applyThemeAndFonts();
      });
    }
  );

  // Background image uploads & resets
  $('hero-bg-upload').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      validateImageFile(file);
      await saveMedia('hero-bg', file, file.type, file.name);
      await loadBackgroundMedia();
      updateStorageUsageDisplay();
      showToast('Opening backdrop updated.');
    } catch (err) {
      showToast(err.message || 'Could not upload backdrop.');
    }
    e.target.value = '';
  });

  $('reset-hero-bg-btn').addEventListener('click', async () => {
    await deleteMedia('hero-bg');
    await loadBackgroundMedia();
    updateStorageUsageDisplay();
    showToast('Opening backdrop reset to default.');
  });

  $('page-bg-upload').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      validateImageFile(file);
      await saveMedia('page-bg', file, file.type, file.name);
      await loadBackgroundMedia();
      updateStorageUsageDisplay();
      showToast('Ambient page background updated.');
    } catch (err) {
      showToast(err.message || 'Could not upload background.');
    }
    e.target.value = '';
  });

  $('reset-page-bg-btn').addEventListener('click', async () => {
    await deleteMedia('page-bg');
    await loadBackgroundMedia();
    updateStorageUsageDisplay();
    showToast('Ambient page background cleared.');
  });

  // Gallery uploads & drag/drop

  $('photo-upload-input').addEventListener('change', async (e) => {
    await handlePhotoFilesUpload(e.target.files);
    e.target.value = '';
  });

  const dropzone = $('photo-dropzone');
  dropzone.addEventListener('click', () => $('photo-upload-input').click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $('photo-upload-input').click();
    }
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });
  dropzone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) {
      await handlePhotoFilesUpload(e.dataTransfer.files);
    }
  });

  // Lightbox controls
  $('lightbox-close').addEventListener('click', closeLightbox);
  $('lightbox-prev').addEventListener('click', () => openLightbox(state.lightboxIndex - 1));
  $('lightbox-next').addEventListener('click', () => openLightbox(state.lightboxIndex + 1));
  $('lightbox-slideshow-btn')?.addEventListener('click', toggleLightboxSlideshow);
  $('lightbox-modal').addEventListener('click', (e) => {
    if (e.target === $('lightbox-modal')) closeLightbox();
  });

  // Story Add button (guarded while Chapter II is removed)
  $('add-story-btn')?.addEventListener('click', () => openStoryModal(null));

  // Reasons & Galaxy Add / Constellation controls
  $('add-reason-btn').addEventListener('click', () => openReasonModal(null));
  $('add-galaxy-star-btn').addEventListener('click', () => openGalaxyStarModal(null));
  $('galaxy-connect-btn')?.addEventListener('click', () => {
    setGalaxyConnectMode(!state.galaxyConnectMode);
  });
  $('galaxy-connect-done-btn')?.addEventListener('click', () => {
    setGalaxyConnectMode(false);
  });
  $('galaxy-clear-lines-btn')?.addEventListener('click', async () => {
    const pairs = getGalaxyEdgePairs(state.galaxy);
    if (!pairs.length) {
      showToast('No constellation lines to clear yet.');
      return;
    }
    const ok = await askConfirmation(
      'Clear Constellation Lines?',
      'Remove all glowing lines between stars so you can redraw a fresh constellation?',
      'Clear Lines'
    );
    if (!ok) return;
    state.galaxy = state.galaxy.map((s) => ({ ...s, connectedTo: [] }));
    state.galaxyLinkSourceId = null;
    saveGalaxyStars(state.galaxy);
    queueCloudSync({ galaxy: state.galaxy });
    updateGalaxyConnectStatus();
    syncGalaxyStarClasses();
    if (state.activeStarId) await renderSelectedGalaxyDetail(state.activeStarId);
    showToast('Constellation cleared — click stars to draw a new one.');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.galaxyConnectMode) {
      if (state.galaxyLinkSourceId) {
        state.galaxyLinkSourceId = null;
        updateGalaxyConnectStatus();
        syncGalaxyStarClasses();
      } else {
        setGalaxyConnectMode(false);
      }
    }
  });

  // Love Letter & Envelope
  $('wax-seal-btn').addEventListener('click', openEnvelope);
  $('close-envelope-btn').addEventListener('click', closeEnvelope);
  $('replay-letter-btn').addEventListener('click', runLetterTypewriter);
  $('skip-typewriter-btn').addEventListener('click', renderLetterContentInstant);
  $('edit-letter-btn').addEventListener('click', openLetterEditModal);

  // Secret Message — Couple's Fingerprint Touch Scanner Vault
  (() => {
    const btn = $('secret-reveal-btn');
    const card = $('secret-card');
    const ringFill = $('vault-ring-fill');
    const statusEl = $('vault-status-text');
    const pctEl = $('vault-progress-pct');
    const hideBtn = $('secret-hide-btn');
    if (!btn || !card) return;

    const CIRC = 2 * Math.PI * 80; // ~502.65
    const SCAN_MS = 1250;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let progress = 0;
    let isHolding = false;
    let isUnlocked = false;
    let lastTs = 0;
    let rafId = null;

    const renderVaultProgress = () => {
      if (ringFill) {
        ringFill.style.strokeDashoffset = String((CIRC * (1 - progress)).toFixed(2));
      }
      if (pctEl) {
        pctEl.textContent = `${Math.round(progress * 100)}%`;
      }
      if (!isUnlocked && statusEl) {
        if (!isHolding && progress === 0) {
          statusEl.textContent = 'Press & hold to scan';
        } else if (isHolding && progress < 0.45) {
          statusEl.textContent = 'Reading touch…';
        } else if (isHolding && progress < 0.85) {
          statusEl.textContent = 'Matching heartbeat…';
        } else if (isHolding) {
          statusEl.textContent = 'Almost unlocked…';
        }
      }
    };

    const completeUnlock = () => {
      isHolding = false;
      isUnlocked = true;
      progress = 1;
      btn.classList.remove('is-scanning');
      btn.classList.add('is-unlocked');
      btn.setAttribute('aria-expanded', 'true');
      card.hidden = false;
      if (statusEl) statusEl.textContent = 'Vault unlocked — forever yours';
      renderVaultProgress();
      try {
        if (navigator.vibrate) navigator.vibrate([24, 40, 24]);
      } catch {
        // ignore vibration unsupported
      }
      spawnHeartBurst(btn);
      if (secretDustController && typeof secretDustController.burst === 'function') {
        secretDustController.burst(btn, 44);
      }
      showToast('Secret anniversary vault unlocked.');
    };

    const lockVault = () => {
      isHolding = false;
      isUnlocked = false;
      progress = 0;
      btn.classList.remove('is-scanning', 'is-unlocked');
      btn.setAttribute('aria-expanded', 'false');
      card.hidden = true;
      if (statusEl) statusEl.textContent = 'Press & hold to scan';
      renderVaultProgress();
    };

    const tick = (ts) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(64, ts - lastTs);
      lastTs = ts;

      if (isHolding && !isUnlocked) {
        progress = Math.min(1, progress + dt / SCAN_MS);
        renderVaultProgress();
        if (progress >= 1) {
          rafId = null;
          lastTs = 0;
          completeUnlock();
          return;
        }
        rafId = window.requestAnimationFrame(tick);
      } else if (!isHolding && !isUnlocked && progress > 0) {
        progress = Math.max(0, progress - dt / 420);
        renderVaultProgress();
        if (progress === 0) {
          rafId = null;
          lastTs = 0;
          return;
        }
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
        lastTs = 0;
      }
    };

    const startScan = (e) => {
      if (e && e.type === 'pointerdown' && e.button !== 0 && e.pointerType === 'mouse') return;
      if (isUnlocked) return;
      if (prefersReduced) {
        completeUnlock();
        return;
      }
      isHolding = true;
      btn.classList.add('is-scanning');
      try {
        if (navigator.vibrate) navigator.vibrate(14);
      } catch {
        // ignore
      }
      if (!rafId) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopScan = () => {
      if (!isHolding) return;
      isHolding = false;
      btn.classList.remove('is-scanning');
      if (!isUnlocked && progress < 1 && statusEl && progress > 0.08) {
        statusEl.textContent = 'Keep holding to unlock';
      }
      if (!rafId && progress > 0 && !isUnlocked) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    btn.addEventListener('pointerdown', startScan);
    btn.addEventListener('pointerup', stopScan);
    btn.addEventListener('pointerleave', stopScan);
    btn.addEventListener('pointercancel', stopScan);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());

    btn.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        if (!e.repeat) {
          e.preventDefault();
          startScan(e);
        }
      }
    });
    btn.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        stopScan();
      }
    });

    hideBtn?.addEventListener('click', lockVault);
    renderVaultProgress();
  })();
  $('edit-secret-btn').addEventListener('click', openSecretEditModal);

  // Special Surprise Ending
  $('choose-again-btn').addEventListener('click', () => {
    spawnHeartBurst($('choose-again-btn'));
    const banner = $('ending-promise-banner');
    banner.textContent = state.settings.endingPromise || DEFAULT_SETTINGS.endingPromise;
    banner.hidden = false;
    showToast('I choose you again, in every universe.');
  });
  $('edit-ending-btn').addEventListener('click', openEndingEditModal);

  // Music Player & Music Room Sync
  $('music-play-btn')?.addEventListener('click', toggleMusicPlayback);
  $('room-play-btn').addEventListener('click', toggleMusicPlayback);

  $('music-volume-slider')?.addEventListener('input', (e) => applyVolumeChange(e.target.value));
  $('room-volume-slider').addEventListener('input', (e) => applyVolumeChange(e.target.value));

  const toggleMute = () => {
    state.isMuted = !state.isMuted;
    const effective = state.isMuted ? 0 : state.volume;
    state.audioEl.volume = effective;
    if (state.ambientEngine) state.ambientEngine.setVolume(effective);
    $('room-mute-btn').textContent = state.isMuted ? 'Unmute' : 'Mute';
    showToast(state.isMuted ? 'Music muted.' : 'Music unmuted.');
  };

  $('music-mute-btn')?.addEventListener('click', toggleMute);
  $('room-mute-btn').addEventListener('click', toggleMute);

  const petalsBtn = $('music-petals-btn');
  if (petalsBtn) {
    const updatePetalsBtnState = () => {
      const enabled = state.settings.animPetals !== false;
      petalsBtn.classList.toggle('is-active', enabled);
      petalsBtn.setAttribute('aria-pressed', String(enabled));
      petalsBtn.title = enabled ? 'Falling rose petals: On' : 'Falling rose petals: Off';
    };
    updatePetalsBtnState();

    petalsBtn.addEventListener('click', () => {
      const curr = state.settings.animPetals !== false;
      state.settings.animPetals = !curr;
      saveSettings(state.settings);
      queueCloudSync({ settings: state.settings });
      updatePetalsBtnState();
      const checkbox = $('set-anim-petals');
      if (checkbox) checkbox.checked = state.settings.animPetals;
      showToast(state.settings.animPetals ? 'Falling rose petals enabled.' : 'Falling rose petals disabled.');
    });
  }

  const lightingBtn = $('music-lighting-btn');
  if (lightingBtn) {
    lightingBtn.addEventListener('click', () => {
      const curr = state.settings.timeOfDayLighting || 'auto';
      const nextIdx = (LIGHTING_MODES.indexOf(curr) + 1) % LIGHTING_MODES.length;
      const nextMode = LIGHTING_MODES[nextIdx];
      state.settings.timeOfDayLighting = nextMode;
      saveSettings(state.settings);
      queueCloudSync({ settings: state.settings });
      applyThemeAndFonts();
      const selectEl = $('set-lighting-preset');
      if (selectEl) selectEl.value = nextMode;
      const effective = resolveEffectiveLighting(nextMode);
      showToast(
        nextMode === 'auto'
          ? `Lighting: Auto (${LIGHTING_LABELS[effective]})`
          : `Lighting: ${LIGHTING_LABELS[nextMode]}`
      );
    });
  }

  // Real-Time Cloud Sync Controls (Owner Dashboard)
  $('sync-connect-btn')?.addEventListener('click', async () => {
    const input = $('sync-room-code-input');
    const code = input?.value || '';
    await connectCloudRoom(code, { isManual: true });
  });
  $('sync-push-now-btn')?.addEventListener('click', async () => {
    if (!state.syncRoom) return;
    try {
      await pushFullCloudSnapshot();
      showToast('All local changes pushed to your partner room.');
    } catch {
      showToast('Could not push updates. Check your connection.');
    }
  });
  $('sync-copy-link-btn')?.addEventListener('click', copyRoomInviteLink);
  $('sync-disconnect-btn')?.addEventListener('click', () => {
    disconnectCloudRoom();
    showToast('Disconnected from cloud sync room.');
  });

  // Glowing connected-room pill & quick-action popover
  const roomPillBtn = $('sync-room-pill');
  const roomPopover = $('sync-room-popover');
  const closeRoomPopover = () => {
    if (roomPopover) roomPopover.hidden = true;
    if (roomPillBtn) roomPillBtn.setAttribute('aria-expanded', 'false');
  };
  roomPillBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!roomPopover) return;
    const willOpen = roomPopover.hidden;
    roomPopover.hidden = !willOpen;
    roomPillBtn.setAttribute('aria-expanded', String(willOpen));
  });
  document.addEventListener('click', (e) => {
    const wrap = $('sync-room-pill-wrap');
    if (roomPopover && !roomPopover.hidden && wrap && !wrap.contains(e.target)) {
      closeRoomPopover();
    }
  });
  $('popover-thinking-btn')?.addEventListener('click', () => {
    closeRoomPopover();
    sendThinkingOfYouPing();
  });
  $('popover-copy-link-btn')?.addEventListener('click', () => {
    closeRoomPopover();
    copyRoomInviteLink();
  });
  $('popover-qr-btn')?.addEventListener('click', () => {
    closeRoomPopover();
    openHeartQRModal();
  });
  $('popover-dashboard-btn')?.addEventListener('click', () => {
    closeRoomPopover();
    openStudioDrawer();
  });

  // Love-note replies & Thinking of You button inside Love Letter chapter
  $('letter-thinking-btn')?.addEventListener('click', sendThinkingOfYouPing);
  $('letter-reply-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const authorInput = $('reply-author-input');
    const textInput = $('reply-text-input');
    const author = (authorInput?.value || '').trim().slice(0, 48);
    const text = (textInput?.value || '').trim().slice(0, 500);
    if (!author || !text) return;

    state.partnerName = author;
    savePartnerName(author);

    const newReply = {
      id: uid('reply'),
      author,
      text,
      createdAt: new Date().toISOString(),
      updatedBy: state.clientId,
    };
    state.replies = [...state.replies, newReply].slice(-40);
    saveReplies(state.replies);
    renderReplies();
    if (textInput) textInput.value = '';
    spawnHeartBurst($('letter-reply-form'));

    if (state.syncRoom?.roomId) {
      try {
        await saveReplyToCloud(state.syncRoom.roomId, newReply, state.clientId);
        showToast('Love note sent live.');
      } catch {
        showToast('Saved locally — cloud sync will retry.');
      }
    } else {
      showToast('Love note saved.');
    }
  });

  // Touch swipe navigation between chapters on mobile/touch devices with live edge preview
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let touchIgnored = false;
  let touchLockedVertical = false;
  const swipeHintEl = $('swipe-chapter-hint');
  const hideSwipeHint = () => {
    if (!swipeHintEl) return;
    swipeHintEl.classList.remove('is-visible', 'is-from-left', 'is-from-right');
  };

  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) {
        touchIgnored = true;
        hideSwipeHint();
        return;
      }
      const target = e.target;
      if (
        !target ||
        typeof target.closest !== 'function' ||
        target.closest(
          'input, textarea, select, [contenteditable="true"], [role="slider"], #galaxy-viewport, #studio-drawer, #sticker-drawer, #sticker-toolbar, #user-pov-banner, #app-lock-overlay:not([hidden]), .modal-backdrop:not([hidden]), .music-player, .page-pager, .edge-nav-btn, .sync-room-popover, .chapter-menu-popover, .polaroid-card, .placed-sticker, .fingerprint-vault-btn, .mood-chip-row'
        )
      ) {
        touchIgnored = true;
        hideSwipeHint();
        return;
      }
      const introEl = $('cinema-intro-overlay');
      if (introEl && !introEl.hidden) {
        touchIgnored = true;
        hideSwipeHint();
        return;
      }
      touchIgnored = false;
      touchLockedVertical = false;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartTime = Date.now();
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (touchIgnored || touchLockedVertical || !e.touches.length || !swipeHintEl) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (Math.abs(dy) > 18 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        touchLockedVertical = true;
        hideSwipeHint();
        return;
      }
      if (Math.abs(dx) < 34 || Math.abs(dx) <= Math.abs(dy) * 1.25) {
        hideSwipeHint();
        return;
      }
      const idx = PAGES.findIndex((p) => p.id === state.currentPageId);
      if (idx === -1) return;
      if (dx < 0 && idx < PAGES.length - 1) {
        swipeHintEl.textContent = `${PAGES[idx + 1].label} →`;
        swipeHintEl.classList.remove('is-from-left');
        swipeHintEl.classList.add('is-from-right', 'is-visible');
      } else if (dx > 0 && idx > 0) {
        swipeHintEl.textContent = `← ${PAGES[idx - 1].label}`;
        swipeHintEl.classList.remove('is-from-right');
        swipeHintEl.classList.add('is-from-left', 'is-visible');
      } else {
        hideSwipeHint();
      }
    },
    { passive: true }
  );
  document.addEventListener('touchcancel', hideSwipeHint, { passive: true });
  document.addEventListener(
    'touchend',
    (e) => {
      hideSwipeHint();
      if (touchIgnored || touchLockedVertical || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      const dt = Date.now() - touchStartTime;
      if (dt > 800 || Math.abs(dx) < 62 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;

      const idx = PAGES.findIndex((p) => p.id === state.currentPageId);
      if (idx === -1) return;
      if (dx < 0 && idx < PAGES.length - 1) {
        navigateToPage(PAGES[idx + 1].id);
      } else if (dx > 0 && idx > 0) {
        navigateToPage(PAGES[idx - 1].id);
      }
    },
    { passive: true }
  );

  document.querySelectorAll('.ambient-effect-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const effect = btn.dataset.effect || 'none';
      document.querySelectorAll('.ambient-effect-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');

      const effectiveVol = state.isMuted ? 0 : state.volume;
      if (!state.ambientEngine) {
        state.ambientEngine = createAmbientRomanceEngine();
      }
      state.ambientEngine.setEffect(effect, effectiveVol);
      showToast(effect === 'none' ? 'Ambient effect turned off.' : `Playing ${btn.textContent}.`);
    });
  });

  $('room-seek-slider').addEventListener('input', (e) => {
    if (!state.hasCustomAudio || !Number.isFinite(state.audioEl.duration)) return;
    const pct = Number(e.target.value) / 100;
    const nextAudioTime = pct * state.audioEl.duration;
    state.audioEl.currentTime = nextAudioTime;
    const videoEl = $('room-video-el');
    if (state.hasRoomVideo && videoEl && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      videoEl.currentTime = nextAudioTime % videoEl.duration;
    }
  });

  $('music-upload-input')?.addEventListener('change', async (e) => {
    await handleMusicFileUpload(e.target.files);
    e.target.value = '';
  });
  $('room-music-upload').addEventListener('change', async (e) => {
    await handleMusicFileUpload(e.target.files);
    e.target.value = '';
  });
  $('studio-music-upload').addEventListener('change', async (e) => {
    await handleMusicFileUpload(e.target.files);
    e.target.value = '';
  });
  $('room-prev-track-btn')?.addEventListener('click', () => playTrackAtIndex(state.currentTrackIndex - 1));
  $('room-next-track-btn')?.addEventListener('click', () => playTrackAtIndex(state.currentTrackIndex + 1));
  $('music-prev-btn')?.addEventListener('click', () => playTrackAtIndex(state.currentTrackIndex - 1));
  $('music-next-btn')?.addEventListener('click', () => playTrackAtIndex(state.currentTrackIndex + 1));
  $('reset-music-btn').addEventListener('click', async () => {
    if (state.isPlaying) toggleMusicPlayback();
    await clearAllAudioTracks();
    await loadMusicTrack();
    updateStorageUsageDisplay();
    showToast('Restored ambient romantic soundtrack.');
  });
  $('room-video-upload').addEventListener('change', async (e) => {
    await handleRoomVideoUpload(e.target.files?.[0]);
    e.target.value = '';
  });
  $('studio-video-upload').addEventListener('change', async (e) => {
    await handleRoomVideoUpload(e.target.files?.[0]);
    e.target.value = '';
  });
  $('room-video-remove-btn').addEventListener('click', removeRoomVideo);
  $('reset-video-btn').addEventListener('click', removeRoomVideo);
  $('room-video-mute-btn').addEventListener('click', () => {
    state.isRoomVideoMuted = !state.isRoomVideoMuted;
    const videoEl = $('room-video-el');
    if (videoEl) videoEl.muted = state.isRoomVideoMuted;
    const muteBtn = $('room-video-mute-btn');
    muteBtn.textContent = state.isRoomVideoMuted ? 'Video Sound: Off' : 'Video Sound: On';
    muteBtn.setAttribute('aria-pressed', String(state.isRoomVideoMuted));
  });
  $('edit-music-dedication-btn').addEventListener('click', openMusicDedicationModal);

  // Memory Spotlight shuffle & open
  $('memory-spotlight-shuffle-btn')?.addEventListener('click', () => {
    renderMemorySpotlight({ forceShuffle: true });
  });
  $('memory-spotlight-view-btn')?.addEventListener('click', () => {
    const key = state.spotlightMemoryKey;
    if (!key) return;
    if (key.startsWith('photo:')) {
      const id = key.slice(6);
      const idx = state.photos.findIndex((p) => p.id === id);
      if (idx >= 0) openLightbox(idx);
    } else if (key.startsWith('story:')) {
      navigateToPage('story');
    }
  });

  // Daily Couple Prompt controls
  $('prompt-prev-day-btn')?.addEventListener('click', () => {
    state.promptDayOffset -= 1;
    renderDailyPrompt();
  });
  $('prompt-next-day-btn')?.addEventListener('click', () => {
    if (state.promptDayOffset < 0) {
      state.promptDayOffset += 1;
      renderDailyPrompt();
    }
  });
  $('daily-prompt-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const authorInput = $('prompt-author-input');
    const answerInput = $('prompt-answer-input');
    const author = (authorInput?.value || '').trim().slice(0, 48);
    const answer = (answerInput?.value || '').trim().slice(0, 420);
    if (!author || !answer) return;

    state.partnerName = author;
    savePartnerName(author);
    const replyAuthorInput = $('reply-author-input');
    if (replyAuthorInput && !replyAuthorInput.value.trim()) replyAuthorInput.value = author;

    const { dateKey } = getActivePromptDateMeta();
    const entry = {
      id: uid('prompt'),
      dateKey,
      author,
      answer,
      createdAt: new Date().toISOString(),
    };
    state.dailyPrompts = [...state.dailyPrompts, entry].slice(-120);
    saveDailyPrompts(state.dailyPrompts);
    queueCloudSync({ dailyPrompts: state.dailyPrompts });
    if (answerInput) answerInput.value = '';
    renderDailyPrompt();
    showToast('Shared your answer to today’s prompt!');
  });

  // PWA Install App controls
  const triggerInstallFlow = async () => {
    if (state.deferredInstallPrompt) {
      await state.deferredInstallPrompt.prompt();
      const { outcome } = await state.deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        state.isStandaloneApp = true;
        state.deferredInstallPrompt = null;
        updateInstallButtonsUI();
        showToast('Installing Our Little Universe to your home screen!');
      }
    } else if (state.isIOSDevice) {
      const modal = $('ios-install-modal');
      if (modal) modal.hidden = false;
    }
  };
  $('footer-install-btn')?.addEventListener('click', triggerInstallFlow);
  $('popover-install-btn')?.addEventListener('click', () => {
    const pop = $('sync-room-popover');
    if (pop) pop.hidden = true;
    $('sync-room-pill')?.setAttribute('aria-expanded', 'false');
    triggerInstallFlow();
  });
  $('studio-install-app-btn')?.addEventListener('click', triggerInstallFlow);
  $('close-ios-install-btn')?.addEventListener('click', () => {
    const modal = $('ios-install-modal');
    if (modal) modal.hidden = true;
  });
  $('dismiss-ios-install-btn')?.addEventListener('click', () => {
    const modal = $('ios-install-modal');
    if (modal) modal.hidden = true;
  });

  state.audioEl.addEventListener('timeupdate', () => {
    if (!state.hasCustomAudio) return;
    const curSec = state.audioEl.currentTime;
    const durSec = state.audioEl.duration;
    const cur = formatAudioTime(curSec);
    const dur = formatAudioTime(durSec);
    const miniTime = $('music-time-display');
    if (miniTime) miniTime.textContent = `${cur} / ${dur}`;
    $('room-current-time').textContent = cur;
    $('room-duration-time').textContent = dur;
    if (Number.isFinite(durSec) && durSec > 0) {
      $('room-seek-slider').value = String(Math.round((curSec / durSec) * 100));
    }
  });
  state.audioEl.addEventListener('ended', () => {
    if (state.playlist.length > 1) {
      playTrackAtIndex(state.currentTrackIndex + 1, { autoPlay: true });
    }
  });

  // Backup Export, Import, & Reset
  $('export-backup-btn').addEventListener('click', async () => {
    try {
      showToast('Preparing backup file...');
      const data = await exportFullBackup();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `our-little-universe-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup exported successfully.');
    } catch (err) {
      showToast(err.message || 'Could not export backup.');
    }
  });

  $('import-backup-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ok = await askConfirmation(
      'Import Backup?',
      'Restoring a backup replaces current photos, music, stories, and text on this browser.',
      'Import Backup'
    );
    if (!ok) {
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await importFullBackup(parsed);
      state.settings = getSettings();
      state.story = getStoryEntries();
      state.reasons = getReasons();
      state.galaxy = getGalaxyStars();
      state.activeStarId = state.galaxy[0]?.id || null;
      state.letter = getLetter();
      state.secret = getSecret();

      applySettingsToDOM();
      await Promise.all([
        loadBackgroundMedia(),
        loadAndRenderPhotos(),
        renderTimeline(),
        renderGalaxy(),
        loadMusicTrack(),
        loadMusicRoomVideo(),
      ]);
      renderReasons();
      renderSecret();
      populateStudioDrawer();
      updateStorageUsageDisplay();
      if (state.letterOpen) renderLetterContentInstant();
      showToast('Backup restored completely.');
    } catch (err) {
      showToast(err.message || 'Invalid backup file. Could not restore.');
    }
    e.target.value = '';
  });

  $('reset-all-btn').addEventListener('click', async () => {
    const ok = await askConfirmation(
      'Reset Everything?',
      'This will erase all uploaded photos, songs, custom memories, and edits on this device.',
      'Reset All Data'
    );
    if (!ok) return;
    if (state.isPlaying) toggleMusicPlayback();
    await resetAllStorage();
    state.settings = getSettings();
    state.albums = getAlbums();
    state.activeAlbumId = 'all';
    state.story = getStoryEntries();
    state.reasons = getReasons();
    state.galaxy = getGalaxyStars();
    state.activeStarId = state.galaxy[0]?.id || null;
    state.letter = getLetter();
    state.secret = getSecret();

    applySettingsToDOM();
    await Promise.all([
      loadBackgroundMedia(),
      loadAndRenderPhotos(),
      renderTimeline(),
      renderGalaxy(),
      loadMusicTrack(),
      loadMusicRoomVideo(),
    ]);
    renderReasons();
    renderSecret();
    populateStudioDrawer();
    closeEnvelope();
    lockOwnerMode();
    showToast('All data reset to initial state.');
  });

  // Reusable editor modal close
  $('close-editor-modal-btn').addEventListener('click', closeEditorModal);
  $('editor-modal').addEventListener('click', (e) => {
    if (e.target === $('editor-modal')) closeEditorModal();
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeChapterMenu();
      if (!$('lightbox-modal').hidden) closeLightbox();
      if (!$('editor-modal').hidden) closeEditorModal();
      if (!$('studio-drawer').hidden) closeStudioDrawer();
      if (!$('qr-modal').hidden) $('qr-modal').hidden = true;
      if (!$('auth-modal').hidden) $('auth-modal').hidden = true;
      return;
    }

    if (!$('lightbox-modal').hidden) {
      if (e.key === 'ArrowLeft') openLightbox(state.lightboxIndex - 1);
      if (e.key === 'ArrowRight') openLightbox(state.lightboxIndex + 1);
      return;
    }

    const isFormTarget =
      e.target instanceof Element &&
      Boolean(e.target.closest('input, textarea, select, [contenteditable="true"]'));
    const hasOpenOverlay =
      !$('cinema-intro-overlay').hidden ||
      !$('editor-modal').hidden ||
      !$('confirm-modal').hidden ||
      !$('studio-drawer').hidden ||
      !$('qr-modal').hidden ||
      !$('auth-modal').hidden;

    if (!isFormTarget && !hasOpenOverlay && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const idx = PAGES.findIndex((p) => p.id === state.currentPageId);
      if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        navigateToPage(PAGES[idx - 1].id);
      } else if (e.key === 'ArrowRight' && idx >= 0 && idx < PAGES.length - 1) {
        e.preventDefault();
        navigateToPage(PAGES[idx + 1].id);
      }
    }
  });
}

let cloudSyncTimer = null;
let pendingCloudPatch = {};

function queueCloudSync(patch) {
  if (state.isApplyingRemoteUpdate || !state.syncRoom?.roomId) return;
  pendingCloudPatch = { ...pendingCloudPatch, ...patch };
  if (cloudSyncTimer) window.clearTimeout(cloudSyncTimer);
  cloudSyncTimer = window.setTimeout(async () => {
    const toSend = pendingCloudPatch;
    pendingCloudPatch = {};
    cloudSyncTimer = null;
    try {
      await syncStateToCloud(state.syncRoom.roomId, toSend, state.clientId);
      const statusEl = $('sync-status-text');
      if (statusEl && state.syncRoom) {
        statusEl.textContent = `Connected to "${state.syncRoom.code}" · Synced just now`;
      }
    } catch {
      const statusEl = $('sync-status-text');
      if (statusEl) {
        statusEl.textContent = 'Sync paused — changes saved locally on this device.';
      }
    }
  }, 400);
}

async function copyRoomInviteLink() {
  if (!state.syncRoom?.code) return;
  const inviteUrl = getInviteRoomUrl();
  try {
    await navigator.clipboard.writeText(inviteUrl);
    showToast('Invite link with room code copied.');
  } catch {
    showToast(`Share code: ${state.syncRoom.code}`);
  }
}

let thinkingWaveTimer = null;

function triggerThinkingOfYouWave({ fromPartner = false, sender = '' } = {}) {
  const overlay = $('thinking-pulse-overlay');
  const textEl = $('thinking-pulse-text');
  if (textEl) {
    if (fromPartner) {
      textEl.textContent = sender ? `${sender} is thinking of you` : 'Your partner is thinking of you';
    } else {
      textEl.textContent = 'Sent a heartbeat to your partner';
    }
  }
  if (overlay) {
    overlay.hidden = true;
    // Force reflow to restart CSS pulse animation reliably
    void overlay.offsetWidth;
    overlay.hidden = false;
    if (thinkingWaveTimer) window.clearTimeout(thinkingWaveTimer);
    thinkingWaveTimer = window.setTimeout(() => {
      overlay.hidden = true;
      thinkingWaveTimer = null;
    }, 2950);
  }
  spawnHeartBurst(overlay || document.body);
  showToast(
    fromPartner
      ? sender
        ? `${sender} sent a "Thinking of You" heartbeat!`
        : 'Your partner is thinking of you right now!'
      : 'Sent a "Thinking of You" heartbeat!'
  );
}

async function sendThinkingOfYouPing() {
  triggerThinkingOfYouWave({ fromPartner: false });
  if (!state.syncRoom?.roomId) {
    return;
  }
  try {
    const ping = await sendLovePingToCloud(state.syncRoom.roomId, state.clientId, state.partnerName);
    if (ping?.at) state.lastSeenPingAt = ping.at;
  } catch {
    showToast('Could not deliver ping right now — try again in a moment.');
  }
}

function formatReplyTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function renderReplies() {
  const listEl = $('letter-replies-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  const replies = Array.isArray(state.replies) ? state.replies : [];
  if (!replies.length) {
    const empty = document.createElement('p');
    empty.className = 'letter-replies-empty';
    empty.textContent = 'No replies yet — leave a little note below.';
    listEl.appendChild(empty);
    return;
  }

  replies.forEach((r) => {
    const item = document.createElement('article');
    item.className = 'letter-reply-item';

    const meta = document.createElement('div');
    meta.className = 'letter-reply-meta';

    const authorSpan = document.createElement('span');
    authorSpan.className = 'letter-reply-author-name';
    authorSpan.textContent = r.author || 'Love';

    const rightWrap = document.createElement('div');
    rightWrap.style.display = 'inline-flex';
    rightWrap.style.alignItems = 'center';
    rightWrap.style.gap = '0.35rem';

    const timeSpan = document.createElement('span');
    timeSpan.className = 'letter-reply-time';
    timeSpan.textContent = formatReplyTime(r.createdAt);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'letter-reply-del';
    delBtn.textContent = 'Remove';
    delBtn.setAttribute('aria-label', 'Delete reply');
    delBtn.addEventListener('click', async () => {
      state.replies = state.replies.filter((itemRec) => itemRec.id !== r.id);
      saveReplies(state.replies);
      renderReplies();
      if (state.syncRoom?.roomId) {
        deleteReplyFromCloud(state.syncRoom.roomId, r.id).catch(() => {});
      }
    });

    rightWrap.append(timeSpan, delBtn);
    meta.append(authorSpan, rightWrap);

    const body = document.createElement('p');
    body.className = 'letter-reply-body';
    body.textContent = r.text || '';

    item.append(meta, body);
    listEl.appendChild(item);
  });

  listEl.scrollTop = listEl.scrollHeight;
}

async function compressImageToDataUrl(fileOrBlob, maxDim = 720, quality = 0.65) {
  if (!fileOrBlob) return '';
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read image.'));
    reader.readAsDataURL(fileOrBlob);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image.'));
    el.src = dataUrl;
  });

  const attempt = (targetMax, q) => {
    const scale = Math.min(1, targetMax / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', q);
  };

  let out = attempt(maxDim, quality);
  if (out.length > 250000) out = attempt(Math.min(maxDim, 600), 0.52);
  if (out.length > 250000) out = attempt(480, 0.42);
  return out.length <= 255000 ? out : '';
}

async function syncSinglePhotoToCloud(photoRecord) {
  if (!state.syncRoom?.roomId || !photoRecord?.id || !photoRecord?.blob) return false;
  const previewDataUrl = await compressImageToDataUrl(photoRecord.blob, 720, 0.65);
  if (!previewDataUrl) return false;
  return uploadSharedPhotoToCloud(
    state.syncRoom.roomId,
    {
      id: photoRecord.id,
      caption: photoRecord.caption || '',
      date: photoRecord.date || '',
      description: photoRecord.description || '',
      sticker: photoRecord.sticker || 'none',
      album: photoRecord.album || '',
      previewDataUrl,
      createdAt: photoRecord.createdAt || Date.now(),
    },
    state.clientId
  );
}

async function pushAllLocalPhotosToCloud() {
  if (!state.syncRoom?.roomId) return;
  const localPhotos = await getAllPhotos();
  for (const p of localPhotos.slice(0, 40)) {
    try {
      await syncSinglePhotoToCloud(p);
    } catch {
      // Continue syncing remaining photos
    }
  }
}

async function applyRemoteSharedPhotos(remotePhotos) {
  if (!Array.isArray(remotePhotos) || state.isSyncingCloudPhotos) return;
  state.isSyncingCloudPhotos = true;
  try {
    const localPhotos = await getAllPhotos();
    const localMap = new Map(localPhotos.map((p) => [p.id, p]));
    let changed = false;

    for (const rp of remotePhotos) {
      if (!rp || !rp.id || !rp.previewDataUrl) continue;
      if (state.deletedPhotoIds.includes(rp.id)) continue;
      const existing = localMap.get(rp.id);
      if (existing) {
        const metaDiff =
          (existing.caption || '') !== (rp.caption || '') ||
          (existing.date || '') !== (rp.date || '') ||
          (existing.description || '') !== (rp.description || '') ||
          (existing.sticker || 'none') !== (rp.sticker || 'none') ||
          (existing.album || '') !== (rp.album || '');
        if (metaDiff) {
          await savePhoto({
            ...existing,
            caption: rp.caption || '',
            date: rp.date || '',
            description: rp.description || '',
            sticker: rp.sticker || 'none',
            album: rp.album || '',
          });
          changed = true;
        }
      } else {
        try {
          const res = await fetch(rp.previewDataUrl);
          const blob = await res.blob();
          await savePhoto({
            id: rp.id,
            blob,
            mimeType: blob.type || 'image/jpeg',
            fileName: `${rp.id}.jpg`,
            caption: rp.caption || 'Shared Memory',
            date: rp.date || '',
            description: rp.description || '',
            sticker: rp.sticker || 'none',
            album: rp.album || '',
            createdAt: Number.isFinite(rp.createdAt) ? rp.createdAt : Date.now(),
          });
          changed = true;
        } catch {
          // Ignore malformed preview
        }
      }
    }

    if (changed) {
      await loadAndRenderPhotos();
      updateStorageUsageDisplay();
    }
  } finally {
    state.isSyncingCloudPhotos = false;
  }
}

async function pushAllLocalRepliesToCloud() {
  if (!state.syncRoom?.roomId || !Array.isArray(state.replies) || !state.replies.length) return;
  for (const reply of state.replies.slice(0, 40)) {
    if (!reply || !reply.id || !reply.author || !reply.text) continue;
    try {
      await saveReplyToCloud(state.syncRoom.roomId, reply, state.clientId);
    } catch {
      // Logged via handleFirestoreError; continue syncing remaining replies
    }
  }
}

async function pushFullCloudSnapshot() {
  if (!state.syncRoom?.roomId) return;
  await syncStateToCloud(
    state.syncRoom.roomId,
    {
      settings: state.settings,
      albums: state.albums,
      dailyPrompts: state.dailyPrompts,
      reactions: state.reactions,
      partnerMoods: state.partnerMoods,
      stickers: state.stickers,
      story: state.story,
      reasons: state.reasons,
      galaxy: state.galaxy,
      letter: state.letter,
      secret: state.secret,
      photoOrder: state.photos.map((p) => p.id),
      deletedPhotoIds: state.deletedPhotoIds,
    },
    state.clientId
  );
  await Promise.all([pushAllLocalPhotosToCloud(), pushAllLocalRepliesToCloud()]);
}

function updateCloudSyncUI() {
  const input = $('sync-room-code-input');
  const statusEl = $('sync-status-text');
  const pushBtn = $('sync-push-now-btn');
  const copyBtn = $('sync-copy-link-btn');
  const discBtn = $('sync-disconnect-btn');
  const connectBtn = $('sync-connect-btn');

  // Subtle glowing pill (shown ONLY when connected)
  const pillWrap = $('sync-room-pill-wrap');
  const pillLabel = $('sync-pill-label');
  const popoverRoomName = $('sync-popover-room-name');
  const popover = $('sync-room-popover');
  const pillBtn = $('sync-room-pill');

  if (state.syncRoom) {
    const codeLabel = state.syncRoom.code || 'private';
    if (input) input.value = state.syncRoom.code || '';
    if (statusEl) statusEl.textContent = `Connected live to room "${codeLabel}"`;
    if (pushBtn) pushBtn.hidden = false;
    if (copyBtn) copyBtn.hidden = false;
    if (discBtn) discBtn.hidden = false;
    if (connectBtn) connectBtn.textContent = 'Switch Room';
    if (pillWrap) pillWrap.hidden = false;
    if (pillLabel) pillLabel.textContent = codeLabel;
    if (popoverRoomName) popoverRoomName.textContent = `Room: ${codeLabel}`;
  } else {
    if (statusEl) statusEl.textContent = 'Not connected — saving locally on this device.';
    if (pushBtn) pushBtn.hidden = true;
    if (copyBtn) copyBtn.hidden = true;
    if (discBtn) discBtn.hidden = true;
    if (connectBtn) connectBtn.textContent = 'Connect & Sync';
    if (pillWrap) pillWrap.hidden = true;
    if (popover) popover.hidden = true;
    if (pillBtn) pillBtn.setAttribute('aria-expanded', 'false');
  }
}

const FACTORY_STORY_TITLES = new Map([
  ['story-1', 'The Day Our Worlds Collided'],
  ['story-2', 'Late Night Conversations Under Starlight'],
  ['story-3', 'Still Choosing You, Every Single Day'],
]);

function isFactoryDefaultStoryEntry(entry) {
  return Boolean(entry && FACTORY_STORY_TITLES.get(entry.id) === entry.title);
}

function isFactoryDefaultStoryList(list) {
  if (!Array.isArray(list) || list.length === 0) return true;
  return list.every((entry) => isFactoryDefaultStoryEntry(entry));
}

function mergeCustomLocalStory(remoteList, localList) {
  if (!Array.isArray(localList) || localList.length === 0) {
    return { merged: remoteList, changed: false };
  }
  const merged = Array.isArray(remoteList) ? remoteList.map((e) => ({ ...e })) : [];
  let changed = false;

  for (const localEntry of localList) {
    if (!localEntry || typeof localEntry !== 'object' || !localEntry.id) continue;
    if (isFactoryDefaultStoryEntry(localEntry)) continue;
    if (localEntry.id === 'story-first-church-date') continue;

    const remoteIdx = merged.findIndex((r) => r && r.id === localEntry.id);
    if (remoteIdx === -1) {
      // Preserve local custom entry that does not exist in remote yet
      merged.push(localEntry);
      changed = true;
    } else if (isFactoryDefaultStoryEntry(merged[remoteIdx])) {
      // Replace untouched factory placeholder in remote with local edited version
      merged[remoteIdx] = localEntry;
      changed = true;
    }
  }
  return { merged, changed };
}

function isDefaultReasonsList(list) {
  if (!Array.isArray(list) || list.length === 0) return true;
  if (list.length !== DEFAULT_REASONS.length) return false;
  return list.every((r, i) => r && r.id === DEFAULT_REASONS[i].id && r.title === DEFAULT_REASONS[i].title);
}

function isDefaultGalaxyList(list) {
  if (!Array.isArray(list) || list.length === 0) return true;
  if (list.length !== DEFAULT_GALAXY.length) return false;
  return list.every((g, i) => {
    if (!g || g.id !== DEFAULT_GALAXY[i].id || g.title !== DEFAULT_GALAXY[i].title) return false;
    const defLinks = Array.isArray(DEFAULT_GALAXY[i].connectedTo) ? DEFAULT_GALAXY[i].connectedTo : [];
    const curLinks = Array.isArray(g.connectedTo) ? g.connectedTo : null;
    if (curLinks === null) return true;
    return curLinks.length === defLinks.length && curLinks.every((id) => defLinks.includes(id));
  });
}

function isDefaultAlbumsList(list) {
  if (!Array.isArray(list) || list.length === 0) return true;
  if (list.length !== DEFAULT_ALBUMS.length) return false;
  return list.every((a, i) => a && a.id === DEFAULT_ALBUMS[i].id && a.name === DEFAULT_ALBUMS[i].name);
}

function isDefaultLetterData(letter) {
  if (!letter || typeof letter !== 'object') return true;
  return (letter.body || '') === DEFAULT_LETTER.body && (letter.salutation || '') === DEFAULT_LETTER.salutation;
}

function isDefaultSecretData(secret) {
  if (!secret || typeof secret !== 'object') return true;
  return (secret.title || '') === DEFAULT_SECRET.title && (secret.body || '') === DEFAULT_SECRET.body;
}

function hasObjectEntries(obj) {
  return Boolean(obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).length > 0);
}

async function applyRemoteCloudState(remoteData, { silent = false, protectLocalCustom = false } = {}) {
  if (!remoteData || typeof remoteData !== 'object') return {};

  // Handle "Thinking of You" ping independently so it fires even on small updates
  const ping = remoteData.lovePing;
  if (ping && typeof ping === 'object' && ping.at && ping.by) {
    const isInitialCheck = !state.hasLoadedInitialRoomState;
    if (ping.by !== state.clientId && ping.at !== state.lastSeenPingAt) {
      state.lastSeenPingAt = ping.at;
      if (!isInitialCheck) {
        triggerThinkingOfYouWave({ fromPartner: true, sender: ping.sender || '' });
      }
    } else if (!state.lastSeenPingAt) {
      state.lastSeenPingAt = ping.at;
    }
  }
  state.hasLoadedInitialRoomState = true;

  if (remoteData.updatedBy === state.clientId) return {};

  const localNewerPatch = {};

  state.isApplyingRemoteUpdate = true;
  try {
    let touchedSettings = false;
    let touchedAlbums = false;
    let touchedStory = false;
    let touchedReasons = false;
    let touchedGalaxy = false;
    let touchedLetter = false;
    let touchedSecret = false;
    let touchedOrder = false;
    let touchedPrompts = false;
    let touchedReactions = false;
    let removedAnyPhoto = false;

    if (remoteData.settings && typeof remoteData.settings === 'object') {
      const mergedSettings = { ...DEFAULT_SETTINGS, ...state.settings, ...remoteData.settings };
      let healedDate = false;
      if (
        mergedSettings.anniversaryDate === '2024-02-14T19:00' ||
        mergedSettings.anniversaryDate === '2024-11-29T19:00'
      ) {
        mergedSettings.anniversaryDate = DEFAULT_SETTINGS.anniversaryDate;
        healedDate = true;
      }
      state.settings = mergedSettings;
      saveSettings(state.settings);
      touchedSettings = true;
      if (healedDate) {
        localNewerPatch.settings = state.settings;
      }
    }
    if (Array.isArray(remoteData.albums) && remoteData.albums.length) {
      if (protectLocalCustom && isDefaultAlbumsList(remoteData.albums) && !isDefaultAlbumsList(state.albums)) {
        localNewerPatch.albums = state.albums;
      } else {
        state.albums = remoteData.albums.filter((a) => a && a.id && a.name);
        saveAlbums(state.albums);
        touchedAlbums = true;
      }
    }
    if (Array.isArray(remoteData.dailyPrompts)) {
      if (protectLocalCustom && remoteData.dailyPrompts.length === 0 && state.dailyPrompts.length > 0) {
        localNewerPatch.dailyPrompts = state.dailyPrompts;
      } else {
        state.dailyPrompts = remoteData.dailyPrompts.filter((p) => p && p.id && p.dateKey && p.answer);
        saveDailyPrompts(state.dailyPrompts);
        touchedPrompts = true;
      }
    }
    if (remoteData.reactions && typeof remoteData.reactions === 'object' && !Array.isArray(remoteData.reactions)) {
      if (protectLocalCustom && !hasObjectEntries(remoteData.reactions) && hasObjectEntries(state.reactions)) {
        localNewerPatch.reactions = state.reactions;
      } else {
        state.reactions = { ...remoteData.reactions };
        saveReactions(state.reactions);
        touchedReactions = true;
      }
    }
    let touchedMoods = false;
    let touchedStickers = false;
    if (remoteData.partnerMoods && typeof remoteData.partnerMoods === 'object' && !Array.isArray(remoteData.partnerMoods)) {
      if (protectLocalCustom && !hasObjectEntries(remoteData.partnerMoods) && hasObjectEntries(state.partnerMoods)) {
        localNewerPatch.partnerMoods = state.partnerMoods;
      } else {
        state.partnerMoods = { ...state.partnerMoods, ...remoteData.partnerMoods };
        savePartnerMoods(state.partnerMoods);
        touchedMoods = true;
      }
    }
    if (Array.isArray(remoteData.stickers)) {
      if (protectLocalCustom && remoteData.stickers.length === 0 && state.stickers.length > 0) {
        localNewerPatch.stickers = state.stickers;
      } else {
        state.stickers = remoteData.stickers.filter((s) => s && s.id && s.pageId && s.kind).slice(0, 150);
        saveStickers(state.stickers);
        touchedStickers = true;
      }
    }
    if (Array.isArray(remoteData.story)) {
      if (protectLocalCustom && isFactoryDefaultStoryList(remoteData.story) && !isFactoryDefaultStoryList(state.story)) {
        localNewerPatch.story = state.story;
      } else {
        let baseStory = remoteData.story;
        let mergedChanged = false;
        if (protectLocalCustom) {
          const mergeRes = mergeCustomLocalStory(remoteData.story, state.story);
          baseStory = mergeRes.merged;
          mergedChanged = mergeRes.changed;
        }
        let fixedStoryTypo = false;
        state.story = baseStory.map((entry) => {
          if (!entry || typeof entry !== 'object' || typeof entry.title !== 'string') return entry;
          const fixedTitle = entry.title
            .replace(/\bCHR+UCH\b/g, 'CHURCH')
            .replace(/\bChr+uch\b/g, 'Church')
            .replace(/\bchr+uch\b/g, 'church');
          if (fixedTitle === entry.title) return entry;
          fixedStoryTypo = true;
          return { ...entry, title: fixedTitle };
        });
        saveStoryEntries(state.story);
        touchedStory = true;
        if (mergedChanged) {
          localNewerPatch.story = state.story;
        } else if (fixedStoryTypo) {
          window.setTimeout(() => queueCloudSync({ story: state.story }), 0);
        }
      }
    }
    if (Array.isArray(remoteData.reasons)) {
      if (protectLocalCustom && isDefaultReasonsList(remoteData.reasons) && !isDefaultReasonsList(state.reasons)) {
        localNewerPatch.reasons = state.reasons;
      } else {
        state.reasons = remoteData.reasons;
        saveReasons(state.reasons);
        touchedReasons = true;
      }
    }
    if (Array.isArray(remoteData.galaxy)) {
      if (protectLocalCustom && isDefaultGalaxyList(remoteData.galaxy) && !isDefaultGalaxyList(state.galaxy)) {
        localNewerPatch.galaxy = state.galaxy;
      } else {
        state.galaxy = remoteData.galaxy;
        saveGalaxyStars(state.galaxy);
        touchedGalaxy = true;
      }
    }
    if (remoteData.letter && typeof remoteData.letter === 'object') {
      if (protectLocalCustom && isDefaultLetterData(remoteData.letter) && !isDefaultLetterData(state.letter)) {
        localNewerPatch.letter = state.letter;
      } else {
        state.letter = { ...state.letter, ...remoteData.letter };
        saveLetter(state.letter);
        touchedLetter = true;
      }
    }
    if (remoteData.secret && typeof remoteData.secret === 'object') {
      if (protectLocalCustom && isDefaultSecretData(remoteData.secret) && !isDefaultSecretData(state.secret)) {
        localNewerPatch.secret = state.secret;
      } else {
        state.secret = { ...state.secret, ...remoteData.secret };
        saveSecret(state.secret);
        touchedSecret = true;
      }
    }
    if (Array.isArray(remoteData.photoOrder) && (!protectLocalCustom || remoteData.photoOrder.length > 0)) {
      savePhotoOrder(remoteData.photoOrder);
      touchedOrder = true;
    }
    if (Array.isArray(remoteData.deletedPhotoIds) && remoteData.deletedPhotoIds.length) {
      const mergedDeleted = Array.from(new Set([...state.deletedPhotoIds, ...remoteData.deletedPhotoIds])).slice(-300);
      state.deletedPhotoIds = mergedDeleted;
      saveDeletedPhotoIds(mergedDeleted);
      const deletedSet = new Set(mergedDeleted);
      const localNow = await getAllPhotos();
      for (const lp of localNow) {
        if (deletedSet.has(lp.id)) {
          await deletePhotoById(lp.id);
          removedAnyPhoto = true;
        }
      }
    }

    if (touchedSettings) applySettingsToDOM();
    if (touchedAlbums || touchedOrder || removedAnyPhoto) await loadAndRenderPhotos();
    if (touchedPrompts) renderDailyPrompt();
    if (touchedReactions) {
      refreshAllHeartButtons();
      syncLightboxHeartButton();
    }
    if (touchedStory) {
      await renderTimeline();
      renderMemorySpotlight();
    }
    if (touchedReasons) renderReasons();
    if (touchedGalaxy) await renderGalaxy();
    if (touchedLetter && state.letterOpen) renderLetterContentInstant();
    if (touchedSecret) renderSecret();
    if (touchedMoods) {
      const latestPartner = getLatestPartnerMoodEntry();
      renderPartnerMoodUI();
      if (latestPartner && latestPartner.updatedAt && latestPartner.updatedAt !== state.lastSeenPartnerMoodAt) {
        const wasInitial = !state.lastSeenPartnerMoodAt;
        state.lastSeenPartnerMoodAt = latestPartner.updatedAt;
        if (!wasInitial && !silent) {
          const notePreview = latestPartner.note ? ` — "${latestPartner.note}"` : '';
          showToast(`${latestPartner.emoji} ${latestPartner.name || 'Partner'}: ${latestPartner.mood}${notePreview}`);
        }
      }
    }
    if (touchedStickers) {
      renderAllPageStickers();
    }

    const statusEl = $('sync-status-text');
    if (statusEl && state.syncRoom) {
      statusEl.textContent = `Connected live to room "${state.syncRoom.code}" · Partner updated`;
    }
    if (!silent) {
      showToast('Synced latest changes from your partner.');
    }
  } finally {
    state.isApplyingRemoteUpdate = false;
  }

  return localNewerPatch;
}

function clearRoomListeners() {
  if (state.syncUnsubscribe) {
    state.syncUnsubscribe();
    state.syncUnsubscribe = null;
  }
  if (state.photosUnsubscribe) {
    state.photosUnsubscribe();
    state.photosUnsubscribe = null;
  }
  if (state.repliesUnsubscribe) {
    state.repliesUnsubscribe();
    state.repliesUnsubscribe = null;
  }
}

function attachRoomListeners(roomId) {
  clearRoomListeners();
  state.syncUnsubscribe = subscribeToCloudSync(
    roomId,
    (data) => {
      const isInitial = !state.hasLoadedInitialRoomState;
      applyRemoteCloudState(data, { protectLocalCustom: isInitial }).then((patch) => {
        if (patch && Object.keys(patch).length > 0 && state.syncRoom?.roomId) {
          syncStateToCloud(state.syncRoom.roomId, patch, state.clientId).catch(() => {});
        }
      });
    },
    () => {
      const statusEl = $('sync-status-text');
      if (statusEl) {
        statusEl.textContent = 'Connection interrupted — retrying automatically.';
      }
    }
  );
  state.photosUnsubscribe = subscribeToSharedPhotos(
    roomId,
    (remotePhotos) => {
      applyRemoteSharedPhotos(remotePhotos);
    },
    () => {
      // Keep local photos intact if offline
    }
  );
  state.repliesUnsubscribe = subscribeToReplies(
    roomId,
    (remoteReplies) => {
      state.replies = Array.isArray(remoteReplies) ? remoteReplies : [];
      saveReplies(state.replies);
      renderReplies();
    },
    () => {
      // Keep local replies intact if offline
    }
  );
}

const DEFAULT_CLOUD_ROOM_CODE = 'our-little-universe-1129';
const SYNC_AUTO_DISABLED_KEY = 'olu_sync_auto_disabled_v1';

function disconnectCloudRoom({ manual = true } = {}) {
  clearRoomListeners();
  state.syncRoom = null;
  state.hasLoadedInitialRoomState = false;
  state.lastSeenPingAt = '';
  saveSyncRoom(null);
  if (manual) {
    try {
      localStorage.setItem(SYNC_AUTO_DISABLED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }
  updateCloudSyncUI();
}

async function connectCloudRoom(rawCode, { isManual = false } = {}) {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) {
    if (isManual) showToast('Room code must be at least 4 characters.');
    return;
  }
  if (isManual) {
    try {
      localStorage.removeItem(SYNC_AUTO_DISABLED_KEY);
    } catch {
      // ignore storage errors
    }
  }
  try {
    const roomId = await deriveRoomIdFromCode(code);
    clearRoomListeners();
    state.hasLoadedInitialRoomState = false;
    state.lastSeenPingAt = '';

    state.syncRoom = {
      roomId,
      code,
      connectedAt: new Date().toISOString(),
    };
    saveSyncRoom(state.syncRoom);
    updateCloudSyncUI();

    const existing = await fetchCloudRoom(roomId);
    if (existing) {
      const localNewerPatch = await applyRemoteCloudState(existing, {
        silent: !isManual,
        protectLocalCustom: true,
      });
      if (localNewerPatch && Object.keys(localNewerPatch).length > 0) {
        syncStateToCloud(roomId, localNewerPatch, state.clientId).catch(() => {});
      }
      const remotePhotos = await fetchSharedPhotos(roomId).catch(() => []);
      if (remotePhotos.length) {
        await applyRemoteSharedPhotos(remotePhotos);
      } else {
        pushAllLocalPhotosToCloud().catch(() => {});
      }
      if (isManual) showToast(`Joined shared room "${code}"!`);
    } else {
      await pushFullCloudSnapshot();
      state.hasLoadedInitialRoomState = true;
      if (isManual) showToast(`Created shared room "${code}" and synced!`);
    }

    attachRoomListeners(roomId);
  } catch (err) {
    if (isManual) {
      showToast(err?.message || 'Could not connect to cloud room.');
    }
  }
}

async function initCloudSync() {
  const connected = await testFirestoreConnection();
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom && urlRoom.trim().length >= 4) {
    try {
      localStorage.removeItem(SYNC_AUTO_DISABLED_KEY);
    } catch {
      // ignore storage errors
    }
    await connectCloudRoom(urlRoom, { isManual: false });
    return;
  }
  if (state.syncRoom?.roomId && state.syncRoom?.code) {
    updateCloudSyncUI();
    attachRoomListeners(state.syncRoom.roomId);
    if (connected) {
      const existing = await fetchCloudRoom(state.syncRoom.roomId).catch(() => null);
      if (existing) {
        const localNewerPatch = await applyRemoteCloudState(existing, {
          silent: true,
          protectLocalCustom: true,
        });
        if (localNewerPatch && Object.keys(localNewerPatch).length > 0) {
          syncStateToCloud(state.syncRoom.roomId, localNewerPatch, state.clientId).catch(() => {});
        }
      }
    }
    return;
  }
  let autoDisabled = false;
  try {
    autoDisabled = localStorage.getItem(SYNC_AUTO_DISABLED_KEY) === '1';
  } catch {
    autoDisabled = false;
  }
  if (!autoDisabled) {
    await connectCloudRoom(DEFAULT_CLOUD_ROOM_CODE, { isManual: false });
  } else {
    updateCloudSyncUI();
  }
}

// ============================================================================
// On This Day / Random Memory Spotlight
// ============================================================================

function parseMemoryDateParts(rawDate) {
  if (!rawDate) return null;
  const str = String(rawDate).trim();
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  }
  const parsed = Date.parse(str);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  }
  return null;
}

function renderMemorySpotlight({ forceShuffle = false } = {}) {
  const card = $('memory-spotlight-card');
  const imgEl = $('memory-spotlight-img');
  const mediaEl = $('memory-spotlight-media');
  const eyebrowEl = $('memory-spotlight-eyebrow');
  const titleEl = $('memory-spotlight-title');
  const dateEl = $('memory-spotlight-date');
  const descEl = $('memory-spotlight-desc');
  if (!card || !eyebrowEl || !titleEl || !dateEl || !descEl) return;

  const candidates = [];
  state.photos.forEach((p) => {
    if (!p.url) return;
    candidates.push({
      key: `photo:${p.id}`,
      title: p.caption || 'Saved Memory',
      date: p.date || '',
      description: p.description || 'A frame saved from our story.',
      imageUrl: p.url,
      parts: parseMemoryDateParts(p.date),
    });
  });

  if (!candidates.length) {
    card.hidden = true;
    return;
  }

  const now = new Date();
  const todayMonth = now.getMonth() + 1;
  const todayDay = now.getDate();
  const onThisDayMatches = candidates.filter(
    (c) => c.parts && c.parts.month === todayMonth && c.parts.day === todayDay
  );

  let chosen = null;
  if (!forceShuffle && state.spotlightMemoryKey) {
    chosen = candidates.find((c) => c.key === state.spotlightMemoryKey) || null;
  }
  if (!chosen) {
    const pool = !forceShuffle && onThisDayMatches.length ? onThisDayMatches : candidates;
    const filteredPool = forceShuffle && pool.length > 1
      ? pool.filter((c) => c.key !== state.spotlightMemoryKey)
      : pool;
    chosen = filteredPool[Math.floor(Math.random() * filteredPool.length)];
  }

  state.spotlightMemoryKey = chosen.key;
  const isOnThisDay = onThisDayMatches.some((c) => c.key === chosen.key);
  const yearsAgo = isOnThisDay && chosen.parts ? Math.max(0, now.getFullYear() - chosen.parts.year) : 0;

  eyebrowEl.textContent = isOnThisDay
    ? yearsAgo > 0
      ? `On This Day · ${yearsAgo} ${yearsAgo === 1 ? 'Year' : 'Years'} Ago`
      : 'On This Day · Today'
    : 'Memory Spotlight · From Our Archive';
  titleEl.textContent = chosen.title;
  dateEl.textContent = chosen.date || 'Held in time';
  descEl.textContent = chosen.description;

  if (mediaEl && imgEl) {
    if (chosen.imageUrl) {
      imgEl.src = chosen.imageUrl;
      imgEl.alt = chosen.title;
      mediaEl.hidden = false;
    } else {
      mediaEl.hidden = true;
    }
  }
  card.hidden = false;
}

// ============================================================================
// Daily Couple Prompt (Synced)
// ============================================================================

function getActivePromptDateMeta() {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + (state.promptDayOffset || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const dateKey = `${y}-${m}-${day}`;
  const dayNumber = Math.floor(d.getTime() / 86400000);
  const idx = ((dayNumber % DAILY_PROMPTS_BANK.length) + DAILY_PROMPTS_BANK.length) % DAILY_PROMPTS_BANK.length;
  const label =
    state.promptDayOffset === 0
      ? 'Today'
      : state.promptDayOffset === -1
        ? 'Yesterday'
        : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return { dateKey, label, question: DAILY_PROMPTS_BANK[idx] };
}

function renderDailyPrompt() {
  const qEl = $('daily-prompt-question');
  const listEl = $('daily-prompt-answers');
  const labelEl = $('prompt-date-label');
  const nextBtn = $('prompt-next-day-btn');
  const authorInput = $('prompt-author-input');
  if (!qEl || !listEl) return;

  const { dateKey, label, question } = getActivePromptDateMeta();
  qEl.textContent = `“${question}”`;
  if (labelEl) labelEl.textContent = label;
  if (nextBtn) nextBtn.disabled = state.promptDayOffset >= 0;
  if (authorInput && !authorInput.value.trim() && state.partnerName) {
    authorInput.value = state.partnerName;
  }

  const dayAnswers = state.dailyPrompts.filter((p) => p.dateKey === dateKey);
  listEl.innerHTML = '';
  if (!dayAnswers.length) {
    const empty = document.createElement('p');
    empty.className = 'letter-replies-empty';
    empty.textContent = 'No answers yet for this day — be the first to write yours.';
    listEl.appendChild(empty);
    return;
  }

  dayAnswers.forEach((entry) => {
    const box = document.createElement('div');
    box.className = 'daily-prompt-answer-item';

    const meta = document.createElement('div');
    meta.className = 'daily-prompt-answer-meta';
    const who = document.createElement('strong');
    who.textContent = entry.author || 'Love';
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'letter-reply-del';
    delBtn.textContent = 'Remove';
    delBtn.addEventListener('click', () => {
      state.dailyPrompts = state.dailyPrompts.filter((p) => p.id !== entry.id);
      saveDailyPrompts(state.dailyPrompts);
      queueCloudSync({ dailyPrompts: state.dailyPrompts });
      renderDailyPrompt();
    });
    meta.append(who, delBtn);

    const text = document.createElement('p');
    text.className = 'daily-prompt-answer-text';
    text.textContent = entry.answer || '';

    box.append(meta, text);
    listEl.appendChild(box);
  });
}

function updateInstallButtonsUI() {
  const canShow = !state.isStandaloneApp && (Boolean(state.deferredInstallPrompt) || state.isIOSDevice);
  const footerBtn = $('footer-install-btn');
  const footerSep = $('footer-install-sep');
  const popBtn = $('popover-install-btn');
  const studioBtn = $('studio-install-app-btn');
  if (footerBtn) footerBtn.hidden = !canShow;
  if (footerSep) footerSep.hidden = !canShow;
  if (popBtn) popBtn.hidden = !canShow;
  if (studioBtn) studioBtn.hidden = !canShow;
}

function initPWASupport() {
  const standaloneMq = window.matchMedia('(display-mode: standalone)');
  state.isStandaloneApp = standaloneMq.matches || window.navigator.standalone === true;
  const ua = window.navigator.userAgent.toLowerCase();
  state.isIOSDevice =
    /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  updateInstallButtonsUI();

  standaloneMq.addEventListener?.('change', (e) => {
    state.isStandaloneApp = e.matches || window.navigator.standalone === true;
    updateInstallButtonsUI();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    updateInstallButtonsUI();
  });

  window.addEventListener('appinstalled', () => {
    state.isStandaloneApp = true;
    state.deferredInstallPrompt = null;
    updateInstallButtonsUI();
    showToast('Our Little Universe installed to your home screen!');
  });

  const updateOnlineBanner = () => {
    const banner = $('offline-banner');
    if (banner) banner.hidden = navigator.onLine !== false;
  };
  window.addEventListener('online', updateOnlineBanner);
  window.addEventListener('offline', updateOnlineBanner);
  updateOnlineBanner();

  try {
    if (import.meta.env.DEV) {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((reg) => reg.unregister());
        }).catch(() => {});
      }
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys
            .filter((k) => k.includes('workbox') || k.includes('precache') || k.includes('vite-pwa'))
            .forEach((k) => caches.delete(k));
        }).catch(() => {});
      }
    } else {
      registerSW({ immediate: true });
    }
  } catch {
    // Service worker registration optional if unsupported
  }
}

async function init() {
  initPWASupport();
  initAppLock();
  initUniverseCanvas();
  initReasonsDustCanvas();
  initGalaxyCanvas();
  initEndingPetals();
  initHeroParallax();
  initVoiceNotesStudio();
  initKeepsakePrintStudio();
  initPartnerMoodUI();
  initSfx();
  initStickerStudio();
  initUserPovMode();
  renderChapterMenu();

  const initialHash = window.location.hash.replace(/^#/, '');
  const initialPageId = PAGES.some((p) => p.id === initialHash) ? initialHash : PAGES[0].id;
  navigateToPage(initialPageId, { updateHash: false });

  applySettingsToDOM();
  renderReasons();
  renderSecret();
  renderDailyPrompt();
  const replyAuthorInput = $('reply-author-input');
  if (replyAuthorInput && state.partnerName) {
    replyAuthorInput.value = state.partnerName;
  }
  renderReplies();
  wireEvents();
  $('lightbox-heart-btn')?.addEventListener('click', () => {
    const photo = state.photos[state.lightboxIndex];
    if (!photo) return;
    toggleMemoryHeart(`photo:${photo.id}`, $('lightbox-heart-btn'));
  });
  if (!isAppLockBlocking()) {
    runCinemaIntro(false);
  }

  window.setInterval(() => {
    updateRelationshipTimer();
  }, 1000);
  // Refresh auto time-of-day lighting every minute
  window.setInterval(() => {
    if ((state.settings.timeOfDayLighting || 'auto') === 'auto') {
      applyThemeAndFonts();
    }
  }, 60000);

  await Promise.all([
    loadBackgroundMedia(),
    loadAndRenderPhotos(),
    renderTimeline(),
    renderGalaxy(),
    loadMusicTrack(),
    loadMusicRoomVideo(),
    renderVoiceNotes(),
  ]);

  initCloudSync();
}

// ============================================================================
// Synced Heart Reactions (Scrapbook, Lightbox & Timeline)
// ============================================================================

function getReactionCount(key) {
  const n = Number(state.reactions?.[key] || 0);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function isReactionLiked(key) {
  return state.likedReactions.includes(key);
}

function toggleMemoryHeart(key, originEl) {
  if (!key) return;
  const likedNow = isReactionLiked(key);
  const currentCount = getReactionCount(key);
  const nextCount = likedNow ? Math.max(0, currentCount - 1) : currentCount + 1;

  state.reactions = { ...state.reactions, [key]: nextCount };
  if (likedNow) {
    state.likedReactions = state.likedReactions.filter((id) => id !== key);
  } else {
    state.likedReactions = Array.from(new Set([...state.likedReactions, key])).slice(-300);
  }

  saveReactions(state.reactions);
  saveLikedReactions(state.likedReactions);
  queueCloudSync({ reactions: state.reactions });

  refreshAllHeartButtons();
  syncLightboxHeartButton();

  if (!likedNow && originEl) {
    playSfx('heart');
    originEl.classList.remove('is-popping');
    void originEl.offsetWidth;
    originEl.classList.add('is-popping');
    spawnHeartBurst(originEl);
  }
}

function createMemoryHeartButton(key, label = 'memory') {
  const btn = document.createElement('button');
  btn.type = 'button';
  const liked = isReactionLiked(key);
  const count = getReactionCount(key);
  btn.className = `memory-heart-btn${liked ? ' is-liked' : ''}`;
  btn.setAttribute('data-heart-key', key);
  btn.setAttribute('aria-pressed', String(liked));
  btn.setAttribute('aria-label', `Heart ${label}`);

  const glyph = document.createElement('span');
  glyph.className = 'memory-heart-glyph';
  glyph.setAttribute('aria-hidden', 'true');
  glyph.textContent = liked ? '♥' : '♡';

  const countSpan = document.createElement('span');
  countSpan.className = 'tabular-nums';
  countSpan.setAttribute('data-heart-count', 'true');
  countSpan.textContent = String(count);

  btn.append(glyph, countSpan);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMemoryHeart(key, btn);
  });
  return btn;
}

function refreshAllHeartButtons() {
  document.querySelectorAll('[data-heart-key]').forEach((btn) => {
    const key = btn.getAttribute('data-heart-key');
    if (!key) return;
    const liked = isReactionLiked(key);
    const count = getReactionCount(key);
    btn.classList.toggle('is-liked', liked);
    btn.setAttribute('aria-pressed', String(liked));
    const glyph = btn.querySelector('.memory-heart-glyph');
    if (glyph) glyph.textContent = liked ? '♥' : '♡';
    const countEl = btn.querySelector('[data-heart-count]');
    if (countEl) countEl.textContent = String(count);
  });
}

function syncLightboxHeartButton() {
  const btn = $('lightbox-heart-btn');
  const countEl = $('lightbox-heart-count');
  if (!btn || !countEl) return;
  const photo = state.photos[state.lightboxIndex];
  if (!photo) return;
  const key = `photo:${photo.id}`;
  const liked = isReactionLiked(key);
  btn.classList.toggle('is-liked', liked);
  btn.setAttribute('aria-pressed', String(liked));
  const glyph = btn.querySelector('.memory-heart-glyph');
  if (glyph) glyph.textContent = liked ? '♥' : '♡';
  countEl.textContent = String(getReactionCount(key));
}

// ============================================================================
// Subtle Hero Parallax Depth (Compositor-Only)
// ============================================================================

function initHeroParallax() {
  const hero = $('hero');
  const bgImg = $('hero-bg-img');
  const polaroids = $('hero-floating-polaroids');
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const supportsFine = window.matchMedia('(pointer: fine)').matches;
  if (!hero || prefersReduced || !supportsFine) return;

  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let rafId = null;

  const animate = () => {
    cx += (tx - cx) * 0.08;
    cy += (ty - cy) * 0.08;
    if (!hero.hidden) {
      if (bgImg) {
        bgImg.style.transform = `scale(1.06) translate3d(${(-cx * 14).toFixed(2)}px, ${(-cy * 10).toFixed(2)}px, 0)`;
      }
      if (polaroids) {
        polaroids.style.transform = `translate3d(${(cx * 22).toFixed(2)}px, ${(cy * 14).toFixed(2)}px, 0)`;
      }
    }
    if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) {
      rafId = window.requestAnimationFrame(animate);
    } else {
      rafId = null;
    }
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      if (hero.hidden) return;
      tx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      ty = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      if (!rafId) rafId = window.requestAnimationFrame(animate);
    },
    { passive: true }
  );
}

// ============================================================================
// Voice Notes & Spoken Love Letters Studio
// ============================================================================

const voicePlayerAudio = new Audio();

function formatVoiceSeconds(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, '0');
  return `${m}:${rem}`;
}

async function renderVoiceNotes() {
  const listEl = $('voice-notes-list');
  if (!listEl) return;
  const speakerInput = $('voice-speaker-input');
  if (speakerInput && !speakerInput.value.trim() && state.partnerName) {
    speakerInput.value = state.partnerName;
  }

  for (const url of state.voiceNoteUrls.values()) {
    URL.revokeObjectURL(url);
  }
  state.voiceNoteUrls.clear();

  const notes = Array.isArray(state.voiceNotes) ? state.voiceNotes : [];
  listEl.innerHTML = '';

  if (!notes.length) {
    const empty = document.createElement('p');
    empty.className = 'bucket-empty';
    empty.textContent = 'No voice notes saved yet — press Record above or upload a spoken love note.';
    listEl.appendChild(empty);
    return;
  }

  for (const note of notes) {
    const media = await getMedia(note.mediaKey);
    if (!media || !media.blob) continue;
    const url = URL.createObjectURL(media.blob);
    state.voiceNoteUrls.set(note.id, url);

    const card = document.createElement('article');
    card.className = `voice-note-card${state.activeVoiceNoteId === note.id && !voicePlayerAudio.paused ? ' is-playing' : ''}`;
    card.dataset.voiceId = note.id;

    const head = document.createElement('div');
    head.className = 'voice-note-head';
    const info = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'voice-note-title';
    title.textContent = note.title || 'Spoken Love Note';
    const meta = document.createElement('p');
    meta.className = 'voice-note-meta';
    meta.textContent = `${note.speaker || 'Always Yours'} · ${note.date || 'Today'} · ${formatVoiceSeconds(note.duration)}`;
    info.append(title, meta);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'letter-reply-del';
    delBtn.textContent = 'Remove';
    delBtn.addEventListener('click', async () => {
      if (state.activeVoiceNoteId === note.id) {
        voicePlayerAudio.pause();
        state.activeVoiceNoteId = '';
      }
      await deleteMedia(note.mediaKey);
      state.voiceNotes = state.voiceNotes.filter((n) => n.id !== note.id);
      saveVoiceNotes(state.voiceNotes);
      renderVoiceNotes();
      updateStorageUsageDisplay();
      showToast('Voice note removed.');
    });
    head.append(info, delBtn);

    const controls = document.createElement('div');
    controls.className = 'voice-note-controls';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-crimson btn-sm';
    playBtn.textContent =
      state.activeVoiceNoteId === note.id && !voicePlayerAudio.paused ? 'Pause' : 'Play';

    const scrub = document.createElement('input');
    scrub.type = 'range';
    scrub.className = 'voice-note-scrub';
    scrub.min = '0';
    scrub.max = String(Math.max(1, Math.round(note.duration || 100)));
    scrub.value = '0';
    scrub.setAttribute('aria-label', `Seek ${note.title || 'voice note'}`);

    const timeSpan = document.createElement('span');
    timeSpan.className = 'meta-text tabular-nums';
    timeSpan.textContent = `0:00 / ${formatVoiceSeconds(note.duration)}`;

    playBtn.addEventListener('click', () => {
      if (state.activeVoiceNoteId === note.id && !voicePlayerAudio.paused) {
        voicePlayerAudio.pause();
        playBtn.textContent = 'Play';
        card.classList.remove('is-playing');
        return;
      }
      // Pause background Music Room playback so spoken notes stay crystal clear
      if (state.isPlaying) {
        toggleMusicPlayback();
      }
      state.activeVoiceNoteId = note.id;
      voicePlayerAudio.src = url;
      voicePlayerAudio.play().catch(() => {
        showToast('Could not play this audio clip on this device.');
      });
      listEl.querySelectorAll('.voice-note-card').forEach((c) => {
        c.classList.remove('is-playing');
        const b = c.querySelector('.btn-crimson');
        if (b) b.textContent = 'Play';
      });
      card.classList.add('is-playing');
      playBtn.textContent = 'Pause';
    });

    scrub.addEventListener('input', () => {
      if (state.activeVoiceNoteId === note.id && Number.isFinite(voicePlayerAudio.duration)) {
        voicePlayerAudio.currentTime = Number(scrub.value);
      }
    });

    controls.append(playBtn, scrub, timeSpan);
    card.append(head, controls);
    listEl.appendChild(card);
  }
}

function initVoiceNotesStudio() {
  const card = document.querySelector('.voice-studio-card');
  const recordBtn = $('voice-record-btn');
  const stopBtn = $('voice-stop-btn');
  const uploadInput = $('voice-upload-input');
  const titleInput = $('voice-title-input');
  const speakerInput = $('voice-speaker-input');
  const timerEl = $('voice-timer-display');
  const statusEl = $('voice-studio-status');
  const waveCanvas = $('voice-waveform-canvas');
  if (!recordBtn || !stopBtn || !waveCanvas) return;

  const waveCtx = waveCanvas.getContext('2d');
  let recorder = null;
  let stream = null;
  let audioCtx = null;
  let analyser = null;
  let chunks = [];
  let startedAt = 0;
  let timerInt = null;
  let waveRaf = null;

  const drawIdleWave = () => {
    if (!waveCtx) return;
    const rect = waveCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    waveCanvas.width = rect.width;
    waveCanvas.height = rect.height;
    waveCtx.clearRect(0, 0, rect.width, rect.height);
    waveCtx.strokeStyle = 'rgba(228, 182, 164, 0.35)';
    waveCtx.lineWidth = 2;
    waveCtx.beginPath();
    waveCtx.moveTo(0, rect.height / 2);
    waveCtx.lineTo(rect.width, rect.height / 2);
    waveCtx.stroke();
  };

  const drawLiveWave = () => {
    if (!waveCtx || !analyser) return;
    const rect = waveCanvas.getBoundingClientRect();
    waveCanvas.width = Math.max(1, rect.width);
    waveCanvas.height = Math.max(1, rect.height);
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);

    waveCtx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
    const barCount = 44;
    const step = Math.floor(data.length / barCount);
    const gap = 3;
    const barW = Math.max(2, (waveCanvas.width - gap * barCount) / barCount);

    for (let i = 0; i < barCount; i++) {
      const val = data[i * step] / 255;
      const barH = Math.max(4, val * (waveCanvas.height - 16));
      const x = i * (barW + gap);
      const y = (waveCanvas.height - barH) / 2;
      waveCtx.fillStyle = `rgba(244, 152, 168, ${(0.35 + val * 0.65).toFixed(2)})`;
      waveCtx.fillRect(x, y, barW, barH);
    }
    waveRaf = window.requestAnimationFrame(drawLiveWave);
  };

  const cleanupRecording = () => {
    if (timerInt) {
      window.clearInterval(timerInt);
      timerInt = null;
    }
    if (waveRaf) {
      window.cancelAnimationFrame(waveRaf);
      waveRaf = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    analyser = null;
    card?.classList.remove('is-recording');
    recordBtn.hidden = false;
    stopBtn.hidden = true;
    drawIdleWave();
  };

  const persistVoiceBlob = async (blob, durationSec, fileName = 'voice-note.webm') => {
    const id = uid('voice');
    const mediaKey = `voice:${id}`;
    await saveMedia(mediaKey, blob, blob.type || 'audio/webm', fileName);
    const speaker = (speakerInput?.value || '').trim().slice(0, 48) || state.partnerName || 'Always Yours';
    if (speaker) {
      state.partnerName = speaker;
      savePartnerName(speaker);
    }
    const title = (titleInput?.value || '').trim().slice(0, 90) || 'Spoken Love Note';
    const note = {
      id,
      mediaKey,
      title,
      speaker,
      date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
      duration: Math.max(1, Math.round(durationSec)),
      createdAt: Date.now(),
    };
    state.voiceNotes = [note, ...state.voiceNotes].slice(0, 60);
    saveVoiceNotes(state.voiceNotes);
    if (titleInput) titleInput.value = '';
    if (timerEl) timerEl.textContent = '0:00';
    await renderVoiceNotes();
    updateStorageUsageDisplay();
    showToast('Voice note saved to our keepsake vault!');
  };

  recordBtn.addEventListener('click', async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (statusEl) statusEl.textContent = 'Live recording is unavailable in this browser — use Upload Audio Clip instead.';
      showToast('Use Upload Audio Clip to add a voice note.');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        drawLiveWave();
      }
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        const dur = (Date.now() - startedAt) / 1000;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        cleanupRecording();
        if (blob.size > 0) {
          await persistVoiceBlob(blob, dur, 'voice-note.webm');
          if (statusEl) statusEl.textContent = 'Saved privately inside this browser & included in JSON backups.';
        }
      };
      startedAt = Date.now();
      recorder.start();
      card?.classList.add('is-recording');
      recordBtn.hidden = true;
      stopBtn.hidden = false;
      if (statusEl) statusEl.textContent = 'Recording live… speak from the heart and tap Stop & Save.';
      timerInt = window.setInterval(() => {
        if (timerEl) timerEl.textContent = formatVoiceSeconds((Date.now() - startedAt) / 1000);
      }, 250);
    } catch {
      cleanupRecording();
      if (statusEl) statusEl.textContent = 'Microphone access denied — tap Upload Audio Clip to add any saved recording.';
      showToast('Microphone permission declined.');
    }
  });

  stopBtn.addEventListener('click', () => {
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecording();
    }
  });

  uploadInput?.addEventListener('change', async () => {
    const file = uploadInput.files?.[0];
    uploadInput.value = '';
    if (!file) return;
    try {
      validateAudioFile(file);
      const probe = new Audio();
      const tempUrl = URL.createObjectURL(file);
      probe.src = tempUrl;
      await new Promise((res) => {
        probe.onloadedmetadata = res;
        probe.onerror = res;
        window.setTimeout(res, 1500);
      });
      const dur = Number.isFinite(probe.duration) ? probe.duration : 1;
      URL.revokeObjectURL(tempUrl);
      await persistVoiceBlob(file, dur, file.name);
    } catch (err) {
      showToast(err?.message || 'Could not import audio clip.');
    }
  });

  voicePlayerAudio.addEventListener('timeupdate', () => {
    if (!state.activeVoiceNoteId) return;
    const cardEl = document.querySelector(`[data-voice-id="${state.activeVoiceNoteId}"]`);
    if (!cardEl) return;
    const scrub = cardEl.querySelector('.voice-note-scrub');
    const timeSpan = cardEl.querySelector('.meta-text');
    const cur = voicePlayerAudio.currentTime || 0;
    const dur = Number.isFinite(voicePlayerAudio.duration) ? voicePlayerAudio.duration : 0;
    if (scrub && dur > 0) {
      scrub.max = String(Math.round(dur));
      scrub.value = String(Math.round(cur));
    }
    if (timeSpan) {
      timeSpan.textContent = `${formatVoiceSeconds(cur)} / ${formatVoiceSeconds(dur || cur)}`;
    }
  });

  voicePlayerAudio.addEventListener('ended', () => {
    const cardEl = state.activeVoiceNoteId
      ? document.querySelector(`[data-voice-id="${state.activeVoiceNoteId}"]`)
      : null;
    if (cardEl) {
      cardEl.classList.remove('is-playing');
      const b = cardEl.querySelector('.btn-crimson');
      if (b) b.textContent = 'Play';
    }
    state.activeVoiceNoteId = '';
  });

  drawIdleWave();
  window.addEventListener('resize', () => {
    if (!recorder || recorder.state === 'inactive') drawIdleWave();
  });
}

// ============================================================================
// Printable Keepsake Poster & Memory Book Export
// ============================================================================

function renderKeepsakeSheet() {
  const sheet = $('keepsake-print-sheet');
  if (!sheet) return;
  sheet.innerHTML = '';

  const startStr =
    state.settings.startDate ||
    (state.settings.anniversaryDate ? String(state.settings.anniversaryDate).slice(0, 10) : '') ||
    '2026-11-29';
  const startDate = new Date(`${startStr}T00:00:00`);
  const daysTogether = Number.isNaN(startDate.getTime())
    ? 0
    : Math.max(0, Math.floor((Date.now() - startDate.getTime()) / 86400000));
  const prettyStart = Number.isNaN(startDate.getTime())
    ? startStr
    : startDate.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  const titleText = state.settings.heroTitle || 'Our Little Universe';
  const subtitleText = state.settings.heroSubtitle || 'In a universe full of stars, somehow I found you.';

  if (state.keepsakeMode === 'poster') {
    const page = document.createElement('section');
    page.className = 'keepsake-page';
    const border = document.createElement('div');
    border.className = 'keepsake-page-border';

    const kicker = document.createElement('p');
    kicker.className = 'keepsake-kicker';
    kicker.textContent = 'Private Anniversary Edition';

    const h1 = document.createElement('h1');
    h1.className = 'keepsake-main-title';
    h1.textContent = titleText;

    const quote = document.createElement('p');
    quote.className = 'keepsake-quote';
    quote.textContent = subtitleText;

    border.append(kicker, h1, quote);

    if (state.photos.length) {
      const heroImg = document.createElement('img');
      heroImg.className = 'keepsake-poster-hero-photo';
      heroImg.src = state.photos[0].url;
      heroImg.alt = state.photos[0].caption || 'Featured memory';
      border.appendChild(heroImg);

      if (state.photos.length > 1) {
        const grid = document.createElement('div');
        grid.className = 'keepsake-photo-grid';
        state.photos.slice(1, 7).forEach((p) => {
          const fig = document.createElement('figure');
          fig.className = 'keepsake-photo-tile';
          const img = document.createElement('img');
          img.src = p.url;
          img.alt = p.caption || 'Memory';
          const cap = document.createElement('figcaption');
          cap.textContent = p.caption || p.date || '';
          fig.append(img, cap);
          grid.appendChild(fig);
        });
        border.appendChild(grid);
      }
    }

    const meta = document.createElement('p');
    meta.className = 'keepsake-poster-meta';
    meta.textContent = `Since ${prettyStart} · ${daysTogether.toLocaleString()} Days Together · ${state.photos.length} Photos · ${state.story.length} Chapters`;
    border.appendChild(meta);

    page.appendChild(border);
    sheet.appendChild(page);
    return;
  }

  // Multi-page Memory Book layout
  const cover = document.createElement('section');
  cover.className = 'keepsake-page';
  const coverBorder = document.createElement('div');
  coverBorder.className = 'keepsake-page-border';
  coverBorder.innerHTML = '';
  const ck = document.createElement('p');
  ck.className = 'keepsake-kicker';
  ck.textContent = 'Keepsake Memory Book';
  const ch = document.createElement('h1');
  ch.className = 'keepsake-main-title';
  ch.textContent = titleText;
  const cq = document.createElement('p');
  cq.className = 'keepsake-quote';
  cq.textContent = subtitleText;
  const cm = document.createElement('p');
  cm.className = 'keepsake-poster-meta';
  cm.textContent = `Began ${prettyStart} · ${daysTogether.toLocaleString()} Days & Counting`;
  coverBorder.append(ck, ch, cq);
  if (state.photos[0]) {
    const ci = document.createElement('img');
    ci.className = 'keepsake-poster-hero-photo';
    ci.src = state.photos[0].url;
    ci.alt = state.photos[0].caption || 'Cover photo';
    coverBorder.appendChild(ci);
  }
  coverBorder.appendChild(cm);
  cover.appendChild(coverBorder);
  sheet.appendChild(cover);

  // Page 2: Story Timeline
  const storyPage = document.createElement('section');
  storyPage.className = 'keepsake-page';
  const sHeading = document.createElement('h2');
  sHeading.className = 'keepsake-section-heading';
  sHeading.textContent = 'Our Story';
  const sList = document.createElement('ul');
  sList.className = 'keepsake-list';
  state.story.forEach((s) => {
    const li = document.createElement('li');
    const st = document.createElement('strong');
    st.textContent = s.title || 'Milestone';
    const dt = document.createElement('span');
    dt.textContent = `${s.date || ''} · ${s.description || ''}`;
    li.append(st, dt);
    sList.appendChild(li);
  });
  storyPage.append(sHeading, sList);
  sheet.appendChild(storyPage);

  // Page 3: Photo Scrapbook Spread
  if (state.photos.length) {
    const galleryPage = document.createElement('section');
    galleryPage.className = 'keepsake-page';
    const gHeading = document.createElement('h2');
    gHeading.className = 'keepsake-section-heading';
    gHeading.textContent = 'Frames Held in Time';
    const grid = document.createElement('div');
    grid.className = 'keepsake-photo-grid';
    state.photos.slice(0, 12).forEach((p) => {
      const fig = document.createElement('figure');
      fig.className = 'keepsake-photo-tile';
      const img = document.createElement('img');
      img.src = p.url;
      img.alt = p.caption || 'Memory';
      const cap = document.createElement('figcaption');
      cap.textContent = `${p.caption || 'Untitled'}${p.date ? ` · ${p.date}` : ''}`;
      fig.append(img, cap);
      grid.appendChild(fig);
    });
    galleryPage.append(gHeading, grid);
    sheet.appendChild(galleryPage);
  }

  // Page 4: Love Letter
  const letterPage = document.createElement('section');
  letterPage.className = 'keepsake-page';
  const lHeading = document.createElement('h2');
  lHeading.className = 'keepsake-section-heading';
  lHeading.textContent = state.letter.salutation || 'My Love,';
  const lBody = document.createElement('p');
  lBody.className = 'keepsake-letter-text';
  lBody.textContent = state.letter.body || '';
  const lSig = document.createElement('p');
  lSig.className = 'keepsake-poster-meta';
  lSig.textContent = state.letter.signature || 'Forever yours.';
  letterPage.append(lHeading, lBody, lSig);
  sheet.appendChild(letterPage);

  // Page 5: Reasons
  const closingPage = document.createElement('section');
  closingPage.className = 'keepsake-page';
  const rHeading = document.createElement('h2');
  rHeading.className = 'keepsake-section-heading';
  rHeading.textContent = 'Reasons I Love You';
  const rList = document.createElement('ul');
  rList.className = 'keepsake-list';
  state.reasons.slice(0, 12).forEach((r) => {
    const li = document.createElement('li');
    const st = document.createElement('strong');
    st.textContent = r.title || 'Reason';
    const dt = document.createElement('span');
    dt.textContent = r.message || '';
    li.append(st, dt);
    rList.appendChild(li);
  });
  closingPage.append(rHeading, rList);
  sheet.appendChild(closingPage);
}

function openKeepsakePrintModal() {
  const modal = $('keepsake-print-modal');
  if (!modal) return;
  renderKeepsakeSheet();
  modal.hidden = false;
}

function initKeepsakePrintStudio() {
  const modal = $('keepsake-print-modal');
  if (!modal) return;
  $('open-keepsake-print-btn')?.addEventListener('click', openKeepsakePrintModal);
  $('studio-keepsake-print-btn')?.addEventListener('click', openKeepsakePrintModal);
  $('close-keepsake-modal-btn')?.addEventListener('click', () => {
    modal.hidden = true;
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.hidden = true;
  });
  $('keepsake-print-action-btn')?.addEventListener('click', () => {
    window.print();
  });
  modal.querySelectorAll('[data-keepsake-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.keepsakeMode = btn.dataset.keepsakeMode === 'book' ? 'book' : 'poster';
      modal.querySelectorAll('[data-keepsake-mode]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderKeepsakeSheet();
    });
  });
}

// ============================================================================
// Live Mood & Short Status Note (Shared Room Pill)
// ============================================================================

function formatMoodRelativeTime(iso) {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function getLatestPartnerMoodEntry() {
  const map = state.partnerMoods || {};
  const entries = Object.entries(map)
    .filter(([key, val]) => key !== state.moodDeviceId && val && typeof val === 'object')
    .map(([, val]) => val);
  if (!entries.length) return null;
  entries.sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''));
  return entries[0];
}

function renderPartnerMoodUI() {
  const pillMood = $('sync-pill-mood');
  const displayCard = $('partner-mood-display');
  const emojiEl = $('partner-mood-emoji');
  const headingEl = $('partner-mood-heading');
  const noteEl = $('partner-mood-note');
  const timeEl = $('partner-mood-time');
  const latest = getLatestPartnerMoodEntry();

  if (latest) {
    if (pillMood) {
      pillMood.textContent = latest.emoji || '🥰';
      pillMood.hidden = false;
    }
    if (displayCard) displayCard.hidden = false;
    if (emojiEl) emojiEl.textContent = latest.emoji || '🥰';
    if (headingEl) headingEl.textContent = `${latest.name || 'Partner'} · ${latest.mood || 'Loving'}`;
    if (noteEl) {
      noteEl.textContent = latest.note || 'Thinking of you right now';
    }
    if (timeEl) timeEl.textContent = formatMoodRelativeTime(latest.updatedAt);
  } else {
    if (pillMood) {
      if (state.myMood?.emoji && state.myMood?.note) {
        pillMood.textContent = state.myMood.emoji;
        pillMood.hidden = false;
      } else {
        pillMood.hidden = true;
      }
    }
    if (displayCard) displayCard.hidden = true;
  }

  document.querySelectorAll('.mood-chip').forEach((chip) => {
    const selected = chip.dataset.moodEmoji === (state.myMood?.emoji || '🥰');
    chip.classList.toggle('is-selected', selected);
  });
  const noteInput = $('my-mood-note-input');
  if (noteInput && document.activeElement !== noteInput && state.myMood) {
    noteInput.value = state.myMood.note || '';
  }
}

function initPartnerMoodUI() {
  let selectedEmoji = state.myMood?.emoji || '🥰';
  let selectedLabel = state.myMood?.mood || 'Loving';

  document.querySelectorAll('.mood-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedEmoji = chip.dataset.moodEmoji || '🥰';
      selectedLabel = chip.dataset.moodLabel || 'Loving';
      document.querySelectorAll('.mood-chip').forEach((c) => c.classList.toggle('is-selected', c === chip));
    });
  });

  $('my-mood-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = ($('my-mood-note-input')?.value || '').trim().slice(0, 80);
    const updatedAt = new Date().toISOString();
    const entry = {
      name: (state.partnerName || 'Me').slice(0, 48),
      emoji: selectedEmoji,
      mood: selectedLabel,
      note,
      updatedAt,
    };
    state.myMood = { emoji: selectedEmoji, mood: selectedLabel, note, updatedAt };
    saveMyMood(state.myMood);
    state.partnerMoods = { ...state.partnerMoods, [state.moodDeviceId]: entry };
    savePartnerMoods(state.partnerMoods);
    renderPartnerMoodUI();

    if (state.syncRoom?.roomId) {
      try {
        await syncStateToCloud(state.syncRoom.roomId, { partnerMoods: state.partnerMoods }, state.clientId);
        showToast(`Mood shared: ${selectedEmoji} ${selectedLabel}`);
      } catch {
        showToast('Mood saved locally — sync will retry.');
      }
    } else {
      showToast(`Mood updated: ${selectedEmoji} ${selectedLabel}`);
    }
  });

  const initialLatest = getLatestPartnerMoodEntry();
  if (initialLatest?.updatedAt) state.lastSeenPartnerMoodAt = initialLatest.updatedAt;
  renderPartnerMoodUI();
}

// ============================================================================
// Optional Local App Privacy Lock Screen
// ============================================================================

let appLockUnlocked = false;

function isAppLockBlocking() {
  if (!isAppLockEnabled()) return false;
  return !appLockUnlocked;
}

function updateAppLockStudioUI() {
  const statusEl = $('app-lock-studio-status');
  const saveBtn = $('app-lock-save-btn');
  const toggleBtn = $('app-lock-toggle-btn');
  const nowBtn = $('app-lock-now-btn');
  const removeBtn = $('app-lock-remove-btn');
  const hintInput = $('app-lock-new-hint');
  const hasPass = hasAppLockPasscode();
  const enabled = isAppLockEnabled();

  if (statusEl) {
    if (enabled && !hasPass) {
      statusEl.textContent = 'First-screen 4-digit lock is ON (default passcode: 1129). Set a custom code below or turn it off anytime.';
    } else if (enabled) {
      statusEl.textContent = 'First-screen lock is ON with your custom passcode on this device.';
    } else {
      statusEl.textContent = 'First-screen lock is currently turned OFF. Tap Turn On Lock to re-enable anytime.';
    }
  }
  if (saveBtn) saveBtn.textContent = hasPass ? 'Update Passcode & Enable' : 'Set Custom Passcode';
  if (toggleBtn) {
    toggleBtn.hidden = false;
    toggleBtn.textContent = enabled ? 'Turn Off Lock' : 'Turn On Lock';
  }
  if (nowBtn) nowBtn.hidden = !enabled;
  if (removeBtn) {
    removeBtn.hidden = !hasPass;
    removeBtn.textContent = 'Reset to 1129';
  }
  if (hintInput && !hintInput.value) {
    hintInput.value = getAppLockHint();
  }
}

function renderAppLockDots(length, stateClass = '') {
  const dots = document.querySelectorAll('#app-lock-dots .pin-dot');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('is-filled', idx < length);
    dot.classList.toggle('is-error', stateClass === 'error' && idx < length);
    dot.classList.toggle('is-success', stateClass === 'success');
  });
}

function syncAppLockModeUI() {
  const overlay = $('app-lock-overlay');
  const titleEl = $('app-lock-title');
  const dotsWrap = $('app-lock-dots');
  const submitBtn = $('app-lock-submit-btn');
  const forgotBtn = $('app-lock-owner-reset-btn');
  const isPin4 = isFourDigitPinMode();
  const hasCustom = hasAppLockPasscode();

  if (overlay) overlay.classList.toggle('is-pin4', isPin4);
  if (titleEl) titleEl.textContent = isPin4 ? 'Enter 4-Digit Passcode' : 'Enter Your Passphrase';
  if (dotsWrap) dotsWrap.hidden = !isPin4;
  if (submitBtn) submitBtn.hidden = isPin4;
  if (forgotBtn) forgotBtn.hidden = !hasCustom;
}

function showAppLockOverlay() {
  const overlay = $('app-lock-overlay');
  if (!overlay) return;
  const hintEl = $('app-lock-hint');
  const errEl = $('app-lock-error');
  const input = $('app-lock-input');
  const hint = getAppLockHint();

  syncAppLockModeUI();
  overlay.classList.remove('is-unlocking');

  if (hintEl) {
    hintEl.textContent = hint ? `Hint: ${hint}` : '';
    hintEl.hidden = !hint;
  }
  if (errEl) errEl.hidden = true;
  if (input) {
    input.value = '';
    if (!isFourDigitPinMode()) {
      setTimeout(() => input.focus(), 60);
    }
  }
  renderAppLockDots(0);
  overlay.hidden = false;
}

function hideAppLockOverlay({ playIntro = false, animate = true } = {}) {
  const overlay = $('app-lock-overlay');
  appLockUnlocked = true;

  const finish = () => {
    if (overlay) {
      overlay.hidden = true;
      overlay.classList.remove('is-unlocking');
    }
    if (playIntro) {
      runCinemaIntro(false);
    }
  };

  if (overlay && animate && !overlay.hidden) {
    overlay.classList.add('is-unlocking');
    window.setTimeout(finish, 420);
  } else {
    finish();
  }
}

function initAppLock() {
  const overlay = $('app-lock-overlay');
  const card = overlay?.querySelector('.app-lock-card');
  const input = $('app-lock-input');
  const errEl = $('app-lock-error');
  let lockedOnStartup = false;
  let isChecking = false;

  if (isAppLockBlocking()) {
    lockedOnStartup = true;
    showAppLockOverlay();
  }

  const attemptUnlock = async (rawCandidate) => {
    if (isChecking) return;
    const candidate = String(rawCandidate || '').trim();
    if (!candidate) return;
    isChecking = true;

    const ok = await verifyAppLockPasscode(candidate);
    if (ok) {
      renderAppLockDots(4, 'success');
      if (typeof playSfx === 'function') playSfx('chime');
      if (errEl) errEl.hidden = true;
      const shouldIntro = lockedOnStartup;
      lockedOnStartup = false;
      window.setTimeout(() => {
        hideAppLockOverlay({ playIntro: shouldIntro, animate: true });
        isChecking = false;
      }, 220);
      showToast('Welcome to Our Little Universe.');
    } else {
      renderAppLockDots(Math.min(4, candidate.length || 4), 'error');
      if (errEl) {
        errEl.textContent = isFourDigitPinMode()
          ? 'Incorrect 4-digit passcode. Try again.'
          : 'Incorrect passphrase. Please try again.';
        errEl.hidden = false;
      }
      if (card) {
        card.classList.remove('is-shaking');
        void card.offsetWidth;
        card.classList.add('is-shaking');
      }
      window.setTimeout(() => {
        if (input) input.value = '';
        renderAppLockDots(0);
        isChecking = false;
      }, 460);
    }
  };

  const handlePinKey = (key) => {
    if (!input || isChecking) return;
    const pin4 = isFourDigitPinMode();
    if (key === 'clear') {
      input.value = '';
    } else if (key === 'back') {
      input.value = input.value.slice(0, -1);
    } else if (/^\d$/.test(key)) {
      const limit = pin4 ? 4 : 40;
      if (input.value.length < limit) {
        input.value += key;
      }
    }
    if (errEl) errEl.hidden = true;
    renderAppLockDots(input.value.length);

    if (pin4 && input.value.length === 4) {
      window.setTimeout(() => attemptUnlock(input.value), 120);
    }
  };

  overlay?.querySelectorAll('.lock-key').forEach((btn) => {
    btn.addEventListener('click', () => {
      handlePinKey(btn.dataset.lockKey || '');
    });
  });

  window.addEventListener('keydown', (e) => {
    if (!overlay || overlay.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!isFourDigitPinMode()) return;
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      handlePinKey(e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handlePinKey('back');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handlePinKey('clear');
    } else if (e.key === 'Enter' && input?.value) {
      e.preventDefault();
      attemptUnlock(input.value);
    }
  });

  $('app-lock-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    attemptUnlock(input?.value || '');
  });

  $('app-lock-owner-reset-btn')?.addEventListener('click', async () => {
    const candidate = (input?.value || '').trim();
    if (!candidate) {
      if (errEl) {
        errEl.textContent = 'Type your Owner Passcode first, then tap Forgot.';
        errEl.hidden = false;
      }
      return;
    }
    const isOwner = await verifyOwnerPasscode(candidate);
    if (isOwner) {
      const shouldIntro = lockedOnStartup;
      lockedOnStartup = false;
      hideAppLockOverlay({ playIntro: shouldIntro, animate: true });
      showToast('Unlocked using Owner Passcode.');
    } else if (errEl) {
      errEl.textContent = 'Owner Passcode did not match.';
      errEl.hidden = false;
    }
  });

  // Studio controls
  $('app-lock-save-btn')?.addEventListener('click', async () => {
    const passInput = $('app-lock-new-passcode');
    const hintInput = $('app-lock-new-hint');
    const pass = (passInput?.value || '').trim();
    const hint = (hintInput?.value || '').trim();
    if (pass.length < 4) {
      showToast('Please enter at least 4 digits or characters for your lock code.');
      return;
    }
    await setAppLockPasscode(pass, hint);
    if (passInput) passInput.value = '';
    updateAppLockStudioUI();
    showToast('Custom lock passcode saved and enabled.');
  });

  $('app-lock-toggle-btn')?.addEventListener('click', () => {
    const nextEnabled = !isAppLockEnabled();
    setAppLockEnabled(nextEnabled);
    updateAppLockStudioUI();
    showToast(nextEnabled ? 'First-screen lock turned ON.' : 'First-screen lock turned OFF.');
  });

  $('app-lock-now-btn')?.addEventListener('click', () => {
    appLockUnlocked = false;
    const studio = $('studio-drawer');
    if (studio) studio.hidden = true;
    showAppLockOverlay();
  });

  $('app-lock-remove-btn')?.addEventListener('click', () => {
    clearAppLockPasscode();
    appLockUnlocked = false;
    const hintInput = $('app-lock-new-hint');
    if (hintInput) hintInput.value = '';
    updateAppLockStudioUI();
    showToast('Reset first-screen lock back to 1129.');
  });

  updateAppLockStudioUI();
}

// ============================================================================
// Subtle Web Audio Sound Effects Engine (Offline-Ready, Zero External Files)
// ============================================================================

let sfxCtx = null;

function ensureSfxCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!sfxCtx) sfxCtx = new AC();
  if (sfxCtx.state === 'suspended') {
    sfxCtx.resume().catch(() => {});
  }
  return sfxCtx;
}

function playSfx(kind) {
  if (!state.sfxEnabled || state.isMuted) return;
  try {
    const ctx = ensureSfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'heart') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.085);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
      return;
    }

    if (kind === 'chime') {
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.045;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0008, t);
        gain.gain.linearRampToValueAtTime(0.045, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.44);
      });
      return;
    }

    if (kind === 'seal') {
      // Soft wax crack burst + warm low chime
      const bufSize = Math.floor(ctx.sampleRate * 0.09);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 2.2);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850;
      filter.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.08, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);

      [392, 493.88, 587.33].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const t = now + 0.05 + i * 0.05;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.04, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.5);
      });
      return;
    }

    if (kind === 'page') {
      const bufSize = Math.floor(ctx.sampleRate * 0.11);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        const env = Math.sin((i / bufSize) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.09);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.028, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    }
  } catch {
    // Audio optional if browser blocks context
  }
}

function updateSfxButtonUI() {
  const btn = $('music-sfx-btn');
  if (!btn) return;
  btn.classList.toggle('is-active', state.sfxEnabled);
  btn.setAttribute('aria-pressed', String(state.sfxEnabled));
  btn.title = state.sfxEnabled ? 'Sound effects: On' : 'Sound effects: Off';
}

function initSfx() {
  updateSfxButtonUI();
  $('music-sfx-btn')?.addEventListener('click', () => {
    state.sfxEnabled = !state.sfxEnabled;
    setSfxEnabled(state.sfxEnabled);
    updateSfxButtonUI();
    if (state.sfxEnabled) playSfx('chime');
    showToast(state.sfxEnabled ? 'Subtle sound effects turned ON.' : 'Subtle sound effects turned OFF.');
  });
}

// ============================================================================
// Drag & Drop Glowing Sticker Drawer (Synced Across Both Devices)
// ============================================================================

const STICKER_CATALOG = [
  {
    kind: 'crimson-heart',
    label: 'Ruby Heart',
    svg: `<svg viewBox="0 0 64 64" fill="none"><defs><radialGradient id="sg_rh" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#ff6b86"/><stop offset="55%" stop-color="#d92646"/><stop offset="100%" stop-color="#6b071b"/></radialGradient></defs><path d="M32 54C32 54 9 39.5 9 23.2C9 15.8 14.9 10 22 10C26.7 10 30.2 12.6 32 16.1C33.8 12.6 37.3 10 42 10C49.1 10 55 15.8 55 23.2C55 39.5 32 54 32 54Z" fill="url(#sg_rh)" stroke="#f6d2c3" stroke-width="2"/><path d="M18 19c1.5-2.8 4.4-4.2 7-3.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/></svg>`,
  },
  {
    kind: 'twin-hearts',
    label: 'Twin Hearts',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M24 44C24 44 10 35 10 25C10 20.5 13.4 17 17.6 17C20.4 17 22.7 18.5 24 20.8C25.3 18.5 27.6 17 30.4 17C34.6 17 38 20.5 38 25C38 35 24 44 24 44Z" fill="#e8b8a8" stroke="#fff0ea" stroke-width="1.4"/><path d="M41 51C41 51 28 42.6 28 33.4C28 29.2 31.2 26 35.1 26C37.7 26 39.8 27.4 41 29.5C42.2 27.4 44.3 26 46.9 26C50.8 26 54 29.2 54 33.4C54 42.6 41 51 41 51Z" fill="#e62e4d" stroke="#fde8df" stroke-width="1.5"/></svg>`,
  },
  {
    kind: 'velvet-rose',
    label: 'Velvet Rose',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M32 37v20" stroke="#4d8b55" stroke-width="3" stroke-linecap="round"/><path d="M32 48c-7 0-11-5-11-5s5-4 11-1" fill="#4d8b55"/><path d="M32 45c7 0 11-5 11-5s-5-4-11-1" fill="#5aa163"/><circle cx="32" cy="25" r="14" fill="#8f0f28"/><path d="M22 23c0-6 5-10 10-10s10 4 10 10c0 7-5 12-10 12s-10-5-10-12Z" fill="#c91f3e"/><path d="M27 23c0-3.2 2.2-5.5 5-5.5s5 2.3 5 5.5-2.2 5.5-5 5.5-5-2.3-5-5.5Z" fill="#f4637d"/><path d="M30.2 23.2c0-1.1.8-2 1.8-2s1.8.9 1.8 2" stroke="#ffd8e0" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  },
  {
    kind: 'blush-rose',
    label: 'Blush Rose',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M32 38v18" stroke="#5b9e6e" stroke-width="2.6" stroke-linecap="round"/><circle cx="32" cy="26" r="14" fill="#d4849a"/><circle cx="32" cy="25" r="10.5" fill="#ebb0bf"/><circle cx="32" cy="24" r="6" fill="#fae1e7"/><path d="M29.5 23.5c0-1.5 1.2-2.6 2.5-2.6s2.5 1.1 2.5 2.6-1.1 2.5-2.5 2.5" stroke="#c96b85" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  },
  {
    kind: 'starlight',
    label: 'Starlight',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M30 8l3.6 14.4L48 26l-14.4 3.6L30 44l-3.6-14.4L12 26l14.4-3.6L30 8z" fill="#fde68a" stroke="#fff7d6" stroke-width="1.2"/><path d="M48 34l1.9 6.1L56 42l-6.1 1.9L48 50l-1.9-6.1L40 42l6.1-1.9L48 34z" fill="#f5c6c0"/><path d="M16 40l1.5 4.5L22 46l-4.5 1.5L16 52l-1.5-4.5L10 46l4.5-1.5L16 40z" fill="#fff0e5"/></svg>`,
  },
  {
    kind: 'moon-star',
    label: 'Moon & Star',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M39 14a18 18 0 1 0 11 32 14.5 14.5 0 1 1-11-32Z" fill="#f4d8c1" stroke="#fff3e6" stroke-width="1.3"/><path d="M46 18l1.6 4.8L52.4 24l-4.8 1.6L46 30.4l-1.6-4.8L39.6 24l4.8-1.6L46 18z" fill="#fde68a"/></svg>`,
  },
  {
    kind: 'wax-seal',
    label: 'Wax Seal',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M32 10c7 0 12 3 16 7s7 9 6 16-4 13-11 17-15 5-21 1-11-10-12-17 2-14 8-19 7-5 14-5Z" fill="#9a132c" stroke="#e2a596" stroke-width="1.8"/><circle cx="32" cy="32" r="15" fill="#b91c3a" stroke="#f0c9b8" stroke-width="1.4"/><path d="M32 39.5c0 0-7.5-4.6-7.5-9.2 0-2.6 2-4.6 4.4-4.6 1.4 0 2.5.7 3.1 1.9.6-1.2 1.7-1.9 3.1-1.9 2.4 0 4.4 2 4.4 4.6 0 4.6-7.5 9.2-7.5 9.2Z" fill="#f6d8cc"/></svg>`,
  },
  {
    kind: 'shooting-star',
    label: 'Wish Star',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M10 48Q26 36 44 20" stroke="#f6c7b6" stroke-width="2.6" stroke-linecap="round" opacity="0.8"/><path d="M16 52Q30 42 44 24" stroke="#fde68a" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/><path d="M46 10l2.8 8.2L57 21l-8.2 2.8L46 32l-2.8-8.2L35 21l8.2-2.8L46 10z" fill="#fde68a" stroke="#fff9db" stroke-width="1"/></svg>`,
  },
  {
    kind: 'rose-petal',
    label: 'Rose Petal',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M34 10c12 8 18 24 10 38-6 10-20 8-26-2-6-10-2-26 16-36Z" fill="#cf1f41" stroke="#f5b8c2" stroke-width="1.4"/><path d="M33 16c6 8 7 20 1 30" stroke="#ff96a8" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/></svg>`,
  },
  {
    kind: 'golden-bow',
    label: 'Ribbon Bow',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M32 28C22 14 10 18 11 27c1 8 14 9 21 3Z" fill="#e8b8a8" stroke="#fff2eb" stroke-width="1.4"/><path d="M32 28C42 14 54 18 53 27c-1 8-14 9-21 3Z" fill="#e8b8a8" stroke="#fff2eb" stroke-width="1.4"/><path d="M29 31L20 51M35 31l9 20" stroke="#d89d8b" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="29" r="5" fill="#f7dfd4" stroke="#b97868" stroke-width="1.2"/></svg>`,
  },
  {
    kind: 'infinity-heart',
    label: 'Always',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M18 40c-6 0-10-4.2-10-9.5S12 21 18 21c6 0 11 5.5 14 9.5C35 34.5 40 40 46 40c6 0 10-4.2 10-9.5S52 21 46 21c-6 0-11 5.5-14 9.5C29 34.5 24 40 18 40Z" stroke="#f0c9b8" stroke-width="3.4" stroke-linecap="round"/><path d="M32 26c0 0-3.2-2-3.2-4 0-1.2.9-2 2-2 .6 0 1 .3 1.2.8.2-.5.6-.8 1.2-.8 1.1 0 2 .8 2 2 0 2-3.2 4-3.2 4Z" fill="#f23c5c"/></svg>`,
  },
  {
    kind: 'north-star',
    label: 'North Star',
    svg: `<svg viewBox="0 0 64 64" fill="none"><path d="M32 6l4 20 20 6-20 4-4 22-4-22-20-4 20-6 4-20z" fill="#ffe6a8" stroke="#fff9e6" stroke-width="1.2"/><circle cx="32" cy="32" r="4.5" fill="#fff"/></svg>`,
  },
];

function getStickerDef(kind) {
  return STICKER_CATALOG.find((s) => s.kind === kind) || STICKER_CATALOG[0];
}

function ensurePageStickerLayer(pageId) {
  const section = $(pageId);
  if (!section) return null;
  let layer = section.querySelector(':scope > .page-stickers-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'page-stickers-layer';
    layer.dataset.stickerPage = pageId;
    section.appendChild(layer);
  }
  layer.classList.toggle('is-hidden', !state.stickersVisible);
  return layer;
}

function syncStickersToCloud() {
  if (!state.syncRoom?.roomId || state.isApplyingRemoteUpdate) return;
  syncStateToCloud(state.syncRoom.roomId, { stickers: state.stickers }, state.clientId).catch(() => {});
}

let stickerSyncDebounce = null;
function queueStickerCloudSync() {
  if (stickerSyncDebounce) window.clearTimeout(stickerSyncDebounce);
  stickerSyncDebounce = window.setTimeout(syncStickersToCloud, 350);
}

function selectSticker(stickerId) {
  state.selectedStickerId = stickerId || null;
  document.querySelectorAll('.placed-sticker').forEach((el) => {
    el.classList.toggle('is-selected', el.dataset.stickerId === state.selectedStickerId);
  });
  const toolbar = $('sticker-toolbar');
  if (toolbar) {
    toolbar.hidden = !state.selectedStickerId;
  }
}

function applyStickerTransform(el, s) {
  el.style.left = `${s.x}%`;
  el.style.top = `${s.y}%`;
  el.style.transform = `scale(${s.scale}) rotate(${s.rotate}deg)`;
}

function createPlacedStickerEl(sticker) {
  const def = getStickerDef(sticker.kind);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `placed-sticker${state.selectedStickerId === sticker.id ? ' is-selected' : ''}`;
  el.dataset.stickerId = sticker.id;
  el.title = `${def.label} — drag to move, tap to edit`;
  el.setAttribute('aria-label', `${def.label} sticker`);
  el.innerHTML = def.svg;
  applyStickerTransform(el, sticker);

  // Drag to reposition
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origX = 0;
  let origY = 0;
  let pinchStartDist = 0;
  let pinchStartAngle = 0;
  let pinchStartScale = 1;
  let pinchStartRotate = 0;

  el.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    e.stopPropagation();
    selectSticker(sticker.id);
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    origX = sticker.x;
    origY = sticker.y;
    el.classList.add('is-dragging');
    el.setPointerCapture?.(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const layer = el.parentElement;
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    sticker.x = Math.max(3, Math.min(97, origX + (dx / rect.width) * 100));
    sticker.y = Math.max(5, Math.min(95, origY + (dy / rect.height) * 100));
    applyStickerTransform(el, sticker);
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('is-dragging');
    if (moved) {
      saveStickers(state.stickers);
      queueStickerCloudSync();
    }
  };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);

  // Two-finger pinch resize & twist rotate
  el.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        dragging = false;
        selectSticker(sticker.id);
        const [a, b] = e.touches;
        pinchStartDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        pinchStartAngle = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) * (180 / Math.PI);
        pinchStartScale = sticker.scale;
        pinchStartRotate = sticker.rotate;
      }
    },
    { passive: true }
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const [a, b] = e.touches;
        const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        const angle = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) * (180 / Math.PI);
        sticker.scale = Math.max(0.5, Math.min(2.6, pinchStartScale * (dist / pinchStartDist)));
        sticker.rotate = Math.max(-180, Math.min(180, pinchStartRotate + (angle - pinchStartAngle)));
        applyStickerTransform(el, sticker);
      }
    },
    { passive: false }
  );
  el.addEventListener('touchend', () => {
    if (pinchStartDist > 0) {
      pinchStartDist = 0;
      saveStickers(state.stickers);
      queueStickerCloudSync();
    }
  });

  // Mouse wheel resize on selected sticker
  el.addEventListener(
    'wheel',
    (e) => {
      if (state.selectedStickerId !== sticker.id) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      sticker.scale = Math.max(0.5, Math.min(2.6, sticker.scale + delta));
      applyStickerTransform(el, sticker);
      saveStickers(state.stickers);
      queueStickerCloudSync();
    },
    { passive: false }
  );

  return el;
}

function renderAllPageStickers() {
  PAGES.forEach((p) => {
    const layer = ensurePageStickerLayer(p.id);
    if (!layer) return;
    layer.innerHTML = '';
    layer.classList.toggle('is-hidden', !state.stickersVisible);
  });
  state.stickers.forEach((s) => {
    const layer = ensurePageStickerLayer(s.pageId);
    if (!layer) return;
    layer.appendChild(createPlacedStickerEl(s));
  });
}

function addStickerAt(kind, clientX, clientY) {
  const pageId = state.currentPageId || 'hero';
  const section = $(pageId);
  if (!section) return;
  if (!state.stickersVisible) {
    state.stickersVisible = true;
    setStickersVisible(true);
    const visBtn = $('sticker-visibility-btn');
    if (visBtn) visBtn.textContent = 'Hide';
  }
  const rect = section.getBoundingClientRect();
  let x = 50 + (Math.random() - 0.5) * 18;
  let y = 38 + (Math.random() - 0.5) * 18;
  if (Number.isFinite(clientX) && Number.isFinite(clientY) && rect.width && rect.height) {
    x = ((clientX - rect.left) / rect.width) * 100;
    y = ((clientY - rect.top) / rect.height) * 100;
  }
  const newSticker = {
    id: uid('stk'),
    pageId,
    kind,
    x: Math.max(5, Math.min(95, x)),
    y: Math.max(8, Math.min(92, y)),
    scale: 1,
    rotate: Math.round((Math.random() - 0.5) * 18),
    by: state.partnerName || 'Us',
    placedAt: new Date().toISOString(),
  };
  state.stickers = [...state.stickers, newSticker].slice(-150);
  saveStickers(state.stickers);
  renderAllPageStickers();
  selectSticker(newSticker.id);
  playSfx('chime');
  syncStickersToCloud();
}

function initStickerStudio() {
  const drawer = $('sticker-drawer');
  const toggleBtn = $('sticker-drawer-toggle-btn');
  const closeBtn = $('sticker-drawer-close-btn');
  const visBtn = $('sticker-visibility-btn');
  const clearBtn = $('sticker-clear-page-btn');
  const palette = $('sticker-palette-grid');
  const toolbar = $('sticker-toolbar');
  if (!drawer || !palette) return;

  const setDrawerOpen = (open) => {
    drawer.hidden = !open;
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(open));
  };

  toggleBtn?.addEventListener('click', () => {
    setDrawerOpen(drawer.hidden);
  });
  closeBtn?.addEventListener('click', () => setDrawerOpen(false));

  if (visBtn) {
    visBtn.textContent = state.stickersVisible ? 'Hide' : 'Show';
    visBtn.addEventListener('click', () => {
      state.stickersVisible = !state.stickersVisible;
      setStickersVisible(state.stickersVisible);
      visBtn.textContent = state.stickersVisible ? 'Hide' : 'Show';
      if (!state.stickersVisible) selectSticker(null);
      renderAllPageStickers();
    });
  }

  clearBtn?.addEventListener('click', () => {
    const countOnPage = state.stickers.filter((s) => s.pageId === state.currentPageId).length;
    if (!countOnPage) {
      showToast('No stickers on this chapter yet.');
      return;
    }
    state.stickers = state.stickers.filter((s) => s.pageId !== state.currentPageId);
    saveStickers(state.stickers);
    selectSticker(null);
    renderAllPageStickers();
    syncStickersToCloud();
    showToast(`Cleared ${countOnPage} sticker${countOnPage === 1 ? '' : 's'} from this page.`);
  });

  // Render glowing sticker palette with pointer drag-and-drop AND tap-to-place
  palette.innerHTML = '';
  STICKER_CATALOG.forEach((def) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sticker-palette-item';
    btn.setAttribute('role', 'listitem');
    btn.innerHTML = `${def.svg}<span>${def.label}</span>`;

    let ghost = null;
    let startX = 0;
    let startY = 0;
    let draggingOut = false;

    btn.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      draggingOut = false;
      const moveHandler = (ev) => {
        if (!draggingOut && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
          draggingOut = true;
          ghost = document.createElement('div');
          ghost.className = 'sticker-drag-ghost';
          ghost.innerHTML = def.svg;
          document.body.appendChild(ghost);
          drawer.style.opacity = '0.35';
        }
        if (ghost) {
          ghost.style.left = `${ev.clientX}px`;
          ghost.style.top = `${ev.clientY}px`;
        }
      };
      const upHandler = (ev) => {
        window.removeEventListener('pointermove', moveHandler);
        window.removeEventListener('pointerup', upHandler);
        window.removeEventListener('pointercancel', upHandler);
        drawer.style.opacity = '';
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
        if (draggingOut) {
          const drawerRect = drawer.getBoundingClientRect();
          const droppedInsideDrawer =
            ev.clientX >= drawerRect.left &&
            ev.clientX <= drawerRect.right &&
            ev.clientY >= drawerRect.top &&
            ev.clientY <= drawerRect.bottom;
          if (!droppedInsideDrawer) {
            addStickerAt(def.kind, ev.clientX, ev.clientY);
          }
        } else {
          // Simple tap places sticker cleanly in the current chapter view
          addStickerAt(def.kind, NaN, NaN);
        }
      };
      window.addEventListener('pointermove', moveHandler);
      window.addEventListener('pointerup', upHandler);
      window.addEventListener('pointercancel', upHandler);
    });

    palette.appendChild(btn);
  });

  // Transform toolbar buttons
  toolbar?.querySelectorAll('[data-sticker-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.stickerAction;
      if (action === 'done') {
        selectSticker(null);
        return;
      }
      const target = state.stickers.find((s) => s.id === state.selectedStickerId);
      if (!target) return;
      if (action === 'shrink') target.scale = Math.max(0.5, Number((target.scale - 0.18).toFixed(2)));
      if (action === 'grow') target.scale = Math.min(2.6, Number((target.scale + 0.18).toFixed(2)));
      if (action === 'rot-left') target.rotate = Math.max(-180, target.rotate - 15);
      if (action === 'rot-right') target.rotate = Math.min(180, target.rotate + 15);
      if (action === 'delete') {
        state.stickers = state.stickers.filter((s) => s.id !== target.id);
        saveStickers(state.stickers);
        selectSticker(null);
        renderAllPageStickers();
        syncStickersToCloud();
        return;
      }
      saveStickers(state.stickers);
      const el = document.querySelector(`.placed-sticker[data-sticker-id="${target.id}"]`);
      if (el) applyStickerTransform(el, target);
      queueStickerCloudSync();
    });
  });

  // Deselect when clicking empty area
  document.addEventListener('click', (e) => {
    if (!state.selectedStickerId) return;
    if (e.target.closest?.('.placed-sticker, #sticker-toolbar, #sticker-drawer, #sticker-drawer-toggle-btn')) return;
    selectSticker(null);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.selectedStickerId) selectSticker(null);
      else if (!drawer.hidden) setDrawerOpen(false);
    }
  });

  renderAllPageStickers();
}

// ============================================================================
// User POV Preview Mode (see the exact partner/recipient view)
// ============================================================================

function setUserPovMode(enabled, { replayIntro = false, silent = false } = {}) {
  const next = Boolean(enabled);
  const banner = $('user-pov-banner');
  const pagerBtn = $('pager-pov-btn');

  if (next) {
    if (!state.isUserPov) {
      state.wasEditingBeforePov = state.isEditing && state.isOwnerUnlocked;
    }
    state.isUserPov = true;
    setEditMode(false);
    closeStudioDrawer();
    closeChapterMenu();

    const roomPopover = $('sync-room-popover');
    const roomPillBtn = $('sync-room-pill');
    if (roomPopover) roomPopover.hidden = true;
    if (roomPillBtn) roomPillBtn.setAttribute('aria-expanded', 'false');

    const stickerDrawer = $('sticker-drawer');
    const stickerToggle = $('sticker-drawer-toggle-btn');
    if (stickerDrawer) stickerDrawer.hidden = true;
    if (stickerToggle) stickerToggle.setAttribute('aria-expanded', 'false');
    if (typeof selectSticker === 'function') selectSticker(null);

    document.body.classList.add('is-user-pov');
    if (banner) banner.hidden = false;
    if (pagerBtn) pagerBtn.setAttribute('aria-pressed', 'true');

    if (replayIntro) {
      navigateToPage('hero', { updateHash: false });
      runCinemaIntro(true);
    }

    if (!silent) {
      showToast('Viewing User POV — tap Exit anytime to return.');
    }
    return;
  }

  state.isUserPov = false;
  document.body.classList.remove('is-user-pov');
  if (banner) banner.hidden = true;
  if (pagerBtn) pagerBtn.setAttribute('aria-pressed', 'false');

  if (state.wasEditingBeforePov && state.isOwnerUnlocked) {
    setEditMode(true);
  }
  state.wasEditingBeforePov = false;

  if (!silent) {
    showToast('Exited User POV.');
  }
}

function initUserPovMode() {
  $('pager-pov-btn')?.addEventListener('click', () => {
    setUserPovMode(true);
  });
  $('edit-bar-pov-btn')?.addEventListener('click', () => {
    setUserPovMode(true);
  });
  $('popover-user-pov-btn')?.addEventListener('click', () => {
    setUserPovMode(true);
  });
  $('user-pov-lock-btn')?.addEventListener('click', () => {
    appLockUnlocked = false;
    if (typeof playSfx === 'function') playSfx('seal');
    showAppLockOverlay();
  });
  $('user-pov-replay-btn')?.addEventListener('click', () => {
    if (typeof playSfx === 'function') playSfx('chime');
    navigateToPage('hero', { updateHash: false });
    runCinemaIntro(true);
  });
  $('user-pov-exit-btn')?.addEventListener('click', () => {
    setUserPovMode(false);
  });

  try {
    const params = new URLSearchParams(window.location.search);
    const povParam = (params.get('pov') || params.get('preview') || '').toLowerCase();
    if (povParam === 'user' || povParam === 'partner') {
      setUserPovMode(true, { silent: true });
    }
  } catch {
    // Ignore malformed query string
  }
}

init();
