import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  limit,
  orderBy,
  query,
  setDoc,
  onSnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const ROOM_STORAGE_KEY = 'olu_sync_room_v1';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: null,
      email: null,
      emailVerified: null,
      isAnonymous: null,
      tenantId: null,
      providerInfo: [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

export function normalizeRoomCode(raw) {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, '-');
}

export async function deriveRoomIdFromCode(rawCode) {
  const normalized = normalizeRoomCode(rawCode);
  if (normalized.length < 4) {
    throw new Error('Couple room code must be at least 4 characters.');
  }
  if (window.crypto && window.crypto.subtle) {
    const encoded = new TextEncoder().encode(`olu-room-v1:${normalized}`);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `room_${hex.slice(0, 48)}`;
  }
  // Fallback deterministic hex string if SubtleCrypto unavailable
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 2246822519);
  }
  const part = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return `room_${part(h1)}${part(h2)}${part(h1 ^ h2)}${part(h1 + h2)}`;
}

export function getSavedSyncRoom() {
  try {
    const raw = localStorage.getItem(ROOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.roomId !== 'string' || !/^room_[a-f0-9]+$/.test(parsed.roomId)) {
      return null;
    }
    return {
      roomId: parsed.roomId,
      code: typeof parsed.code === 'string' ? parsed.code : '',
      connectedAt: parsed.connectedAt || '',
    };
  } catch {
    return null;
  }
}

export function saveSyncRoom(roomInfo) {
  if (!roomInfo) {
    localStorage.removeItem(ROOM_STORAGE_KEY);
    return;
  }
  localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(roomInfo));
}

export async function fetchCloudRoom(roomId) {
  const path = `universes/${roomId}`;
  try {
    const snap = await getDoc(doc(db, 'universes', roomId));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function sanitizeArray(arr, maxLen) {
  return Array.isArray(arr) ? arr.slice(0, maxLen) : undefined;
}

export async function syncStateToCloud(roomId, payload, clientId) {
  if (!roomId || !/^room_[a-f0-9]+$/.test(roomId)) return;
  const path = `universes/${roomId}`;
  const cleanPayload = {
    updatedAt: new Date().toISOString(),
    updatedBy: String(clientId || 'web').slice(0, 64),
  };

  if (payload.settings && typeof payload.settings === 'object') {
    cleanPayload.settings = payload.settings;
  }
  if (Array.isArray(payload.albums)) {
    cleanPayload.albums = sanitizeArray(payload.albums, 40);
  }
  if (Array.isArray(payload.story)) {
    cleanPayload.story = sanitizeArray(payload.story, 120);
  }
  if (Array.isArray(payload.reasons)) {
    cleanPayload.reasons = sanitizeArray(payload.reasons, 120);
  }
  if (Array.isArray(payload.galaxy)) {
    cleanPayload.galaxy = sanitizeArray(payload.galaxy, 120);
  }
  if (payload.letter && typeof payload.letter === 'object') {
    cleanPayload.letter = payload.letter;
  }
  if (payload.secret && typeof payload.secret === 'object') {
    cleanPayload.secret = payload.secret;
  }
  if (Array.isArray(payload.photoOrder)) {
    cleanPayload.photoOrder = sanitizeArray(payload.photoOrder, 300);
  }
  if (Array.isArray(payload.deletedPhotoIds)) {
    cleanPayload.deletedPhotoIds = sanitizeArray(payload.deletedPhotoIds, 300);
  }
  if (Array.isArray(payload.dailyPrompts)) {
    cleanPayload.dailyPrompts = sanitizeArray(payload.dailyPrompts, 120);
  }
  if (payload.reactions && typeof payload.reactions === 'object' && !Array.isArray(payload.reactions)) {
    const cleanReactions = {};
    Object.entries(payload.reactions)
      .slice(0, 300)
      .forEach(([k, v]) => {
        const key = String(k).slice(0, 96);
        const count = Number(v);
        if (key && Number.isFinite(count) && count >= 0) {
          cleanReactions[key] = Math.floor(count);
        }
      });
    cleanPayload.reactions = cleanReactions;
  }
  if (payload.partnerMoods && typeof payload.partnerMoods === 'object' && !Array.isArray(payload.partnerMoods)) {
    const cleanMoods = {};
    Object.entries(payload.partnerMoods)
      .slice(0, 12)
      .forEach(([k, v]) => {
        const key = String(k).slice(0, 64);
        if (!key || !v || typeof v !== 'object') return;
        cleanMoods[key] = {
          name: String(v.name || '').trim().slice(0, 48),
          emoji: String(v.emoji || '🥰').slice(0, 8),
          mood: String(v.mood || 'Loving').trim().slice(0, 28),
          note: String(v.note || '').trim().slice(0, 80),
          updatedAt: String(v.updatedAt || new Date().toISOString()).slice(0, 64),
        };
      });
    cleanPayload.partnerMoods = cleanMoods;
  }
  if (Array.isArray(payload.stickers)) {
    cleanPayload.stickers = payload.stickers
      .filter((s) => s && typeof s.id === 'string' && typeof s.pageId === 'string' && typeof s.kind === 'string')
      .slice(0, 150)
      .map((s) => ({
        id: String(s.id).slice(0, 64),
        pageId: String(s.pageId).slice(0, 40),
        kind: String(s.kind).slice(0, 40),
        x: Math.max(2, Math.min(98, Number(s.x) || 50)),
        y: Math.max(4, Math.min(96, Number(s.y) || 40)),
        scale: Math.max(0.5, Math.min(2.6, Number(s.scale) || 1)),
        rotate: Math.max(-180, Math.min(180, Number(s.rotate) || 0)),
        by: String(s.by || '').slice(0, 48),
        placedAt: String(s.placedAt || new Date().toISOString()).slice(0, 64),
      }));
  }
  if (payload.lovePing && typeof payload.lovePing === 'object' && payload.lovePing.at && payload.lovePing.by) {
    const ping = {
      at: String(payload.lovePing.at).slice(0, 64),
      by: String(payload.lovePing.by).slice(0, 64),
    };
    if (payload.lovePing.sender) {
      ping.sender = String(payload.lovePing.sender).trim().slice(0, 48);
    }
    cleanPayload.lovePing = ping;
  }

  try {
    await setDoc(doc(db, 'universes', roomId), cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToCloudSync(roomId, onRemoteUpdate, onError) {
  if (!roomId || !/^room_[a-f0-9]+$/.test(roomId)) return () => {};
  const path = `universes/${roomId}`;
  try {
    return onSnapshot(
      doc(db, 'universes', roomId),
      (snap) => {
        if (snap.exists()) {
          onRemoteUpdate(snap.data());
        }
      },
      (error) => {
        if (typeof onError === 'function') {
          onError(error);
        }
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch {
          // Already logged structured error info
        }
      }
    );
  } catch (error) {
    if (typeof onError === 'function') onError(error);
    return () => {};
  }
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const VALID_ROOM_ID_RE = /^room_[a-f0-9]+$/;

export async function sendLovePingToCloud(roomId, clientId, senderName = '') {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return;
  const now = new Date().toISOString();
  const safeClient = String(clientId || 'web').slice(0, 64);
  const lovePing = {
    at: now,
    by: safeClient,
  };
  const cleanSender = String(senderName || '').trim().slice(0, 48);
  if (cleanSender) {
    lovePing.sender = cleanSender;
  }
  await syncStateToCloud(roomId, { lovePing }, safeClient);
  return lovePing;
}

export async function uploadSharedPhotoToCloud(roomId, photoMeta, clientId) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return false;
  if (!photoMeta || !VALID_DOC_ID_RE.test(String(photoMeta.id || ''))) return false;
  const preview = String(photoMeta.previewDataUrl || '');
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,.+$/.test(preview) || preview.length > 260000) {
    return false;
  }

  const photoId = String(photoMeta.id);
  const path = `universes/${roomId}/photos/${photoId}`;
  const docPayload = {
    id: photoId,
    caption: String(photoMeta.caption || '').slice(0, 120),
    date: String(photoMeta.date || '').slice(0, 60),
    description: String(photoMeta.description || '').slice(0, 650),
    sticker: String(photoMeta.sticker || 'none').slice(0, 32),
    album: String(photoMeta.album || '').slice(0, 80),
    previewDataUrl: preview,
    createdAt: Number.isFinite(photoMeta.createdAt) ? photoMeta.createdAt : Date.now(),
    updatedAt: new Date().toISOString(),
    updatedBy: String(clientId || 'web').slice(0, 64),
  };

  try {
    await setDoc(doc(db, 'universes', roomId, 'photos', photoId), docPayload);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSharedPhotoFromCloud(roomId, photoId) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return;
  if (!photoId || !VALID_DOC_ID_RE.test(String(photoId))) return;
  const path = `universes/${roomId}/photos/${photoId}`;
  try {
    await deleteDoc(doc(db, 'universes', roomId, 'photos', String(photoId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSharedPhotos(roomId) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return [];
  const path = `universes/${roomId}/photos`;
  try {
    const q = query(collection(db, 'universes', roomId, 'photos'), orderBy('createdAt', 'asc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToSharedPhotos(roomId, onPhotos, onError) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return () => {};
  const path = `universes/${roomId}/photos`;
  try {
    const q = query(collection(db, 'universes', roomId, 'photos'), orderBy('createdAt', 'asc'), limit(40));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data());
        onPhotos(items);
      },
      (error) => {
        if (typeof onError === 'function') onError(error);
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch {
          // Already logged
        }
      }
    );
  } catch (error) {
    if (typeof onError === 'function') onError(error);
    return () => {};
  }
}

export async function saveReplyToCloud(roomId, reply, clientId) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return false;
  if (!reply || !VALID_DOC_ID_RE.test(String(reply.id || ''))) return false;
  const author = String(reply.author || '').trim().slice(0, 48);
  const text = String(reply.text || '').trim().slice(0, 500);
  if (!author || !text) return false;

  const replyId = String(reply.id);
  const path = `universes/${roomId}/replies/${replyId}`;
  const docPayload = {
    id: replyId,
    author,
    text,
    createdAt: String(reply.createdAt || new Date().toISOString()).slice(0, 64),
    updatedBy: String(clientId || 'web').slice(0, 64),
  };

  try {
    await setDoc(doc(db, 'universes', roomId, 'replies', replyId), docPayload);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteReplyFromCloud(roomId, replyId) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return;
  if (!replyId || !VALID_DOC_ID_RE.test(String(replyId))) return;
  const path = `universes/${roomId}/replies/${replyId}`;
  try {
    await deleteDoc(doc(db, 'universes', roomId, 'replies', String(replyId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToReplies(roomId, onReplies, onError) {
  if (!roomId || !VALID_ROOM_ID_RE.test(roomId)) return () => {};
  const path = `universes/${roomId}/replies`;
  try {
    const q = query(collection(db, 'universes', roomId, 'replies'), orderBy('createdAt', 'asc'), limit(40));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data());
        onReplies(items);
      },
      (error) => {
        if (typeof onError === 'function') onError(error);
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch {
          // Already logged
        }
      }
    );
  } catch (error) {
    if (typeof onError === 'function') onError(error);
    return () => {};
  }
}

// Storage Layer: IndexedDB for binary media (photos, backgrounds, audio) + LocalStorage for text, themes & auth

const DB_NAME = 'OurLittleUniverseDB';
const DB_VERSION = 1;

const STORES = {
  PHOTOS: 'photos',
  MEDIA: 'media',
  AUDIO: 'audio',
};

const LS_KEYS = {
  SETTINGS: 'olu_settings_v1',
  STORY: 'olu_story_v1',
  LETTER: 'olu_letter_v1',
  SECRET: 'olu_secret_v1',
  REASONS: 'olu_reasons_v1',
  GALAXY: 'olu_galaxy_v1',
  ALBUMS: 'olu_albums_v1',
  DAILY_PROMPTS: 'olu_daily_prompts_v1',
  REACTIONS: 'olu_reactions_v1',
  LIKED_REACTIONS: 'olu_liked_reactions_v1',
  VOICE_NOTES: 'olu_voice_notes_v1',
  DELETED_PHOTO_IDS: 'olu_deleted_photo_ids_v1',
  REPLIES: 'olu_replies_v1',
  PARTNER_NAME: 'olu_partner_name_v1',
  PHOTO_ORDER: 'olu_photo_order_v1',
  OWNER_PASS_HASH: 'olu_owner_pass_v1',
  PARTNER_MOODS: 'olu_partner_moods_v1',
  MY_MOOD: 'olu_my_mood_v1',
  APP_LOCK_ENABLED: 'olu_app_lock_enabled_v1',
  APP_LOCK_HASH: 'olu_app_lock_hash_v1',
  APP_LOCK_HINT: 'olu_app_lock_hint_v1',
  STICKERS: 'olu_stickers_v1',
  STICKERS_VISIBLE: 'olu_stickers_visible_v1',
  SFX_ENABLED: 'olu_sfx_enabled_v1',
};

export const MOOD_PRESETS = [
  { id: 'loving', emoji: '🥰', label: 'Loving' },
  { id: 'happy', emoji: '😊', label: 'Happy' },
  { id: 'missing', emoji: '🥺', label: 'Missing you' },
  { id: 'cozy', emoji: '☕', label: 'Cozy' },
  { id: 'sleepy', emoji: '😴', label: 'Sleepy' },
  { id: 'excited', emoji: '✨', label: 'Excited' },
];

export const DAILY_PROMPTS_BANK = [
  'What tiny moment with me made you smile unexpectedly this week?',
  'If we could teleport anywhere together for just one hour tonight, where would we go?',
  'What song instantly reminds you of us the second it starts playing?',
  'What is one quiet habit of mine that you secretly love the most?',
  'Which memory from our story would you relive in slow motion if you could?',
  'What comfort food or late-night treat feels the most like a date night with me?',
  'What is one dream you want us to chase together in the next 12 months?',
  'When did you first realize you felt truly safe and at home with me?',
  'Describe our ideal rainy Sunday together in three words.',
  'What is a compliment you have been meaning to give me lately?',
  'If our relationship were a movie scene, what lighting and soundtrack would it have?',
  'What small adventure near home should we add to our bucket list next?',
  'What photo of us makes your heart melt every time you stumble across it?',
  'What is something new you would love for us to cook, build, or learn together?',
  'What three words would you write on a postcard to our future selves?',
  'What makes you feel most loved on a long, exhausting day?',
  'Which inside joke between us still makes you laugh out loud?',
  'What is your favorite thing about the way we talk late at night?',
  'If we planned a surprise weekend getaway, mountains, beach, or cozy city lights?',
  'What promise do you hope we always keep to each other?',
  'What scent, sound, or season feels most like our love?',
  'What is one thing I did recently that you want me to know you noticed?',
  'If we wrote a letter to ourselves five years from now, what would the first line be?',
  'What simple weekday ritual would make every week together even sweeter?',
  'What is your favorite laugh we have shared so far?',
  'Which moment together still feels like a scene straight out of a film?',
  'What is one little thing you are looking forward to doing together soon?',
  'How has our love changed or grown softer since November 29?',
  'What is a place we have never visited that feels like it belongs to us?',
  'Finish this sentence: Today I am especially grateful for you because...',
];

export const DEFAULT_ALBUMS = [
  { id: 'milestones', name: 'Milestones' },
  { id: 'dates', name: 'Date Nights' },
  { id: 'trips', name: 'Adventures' },
  { id: 'candid', name: 'Candid' },
];

const MAX_IMAGE_BYTES = 18 * 1024 * 1024;
const MAX_AUDIO_BYTES = 45 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

export const DEFAULT_HERO_BG = '/src/assets/images/hero_cinematic_romance_1797587838866.jpg';

const PREVIOUS_DEFAULT_ANNIVERSARY_DATES = new Set([
  '2024-02-14T19:00',
  '2024-11-29T19:00',
]);

export const DEFAULT_SETTINGS = {
  websiteTitle: 'Our Little Universe',
  heroKicker: 'A Private Film of Us',
  heroTitle: 'OUR LITTLE UNIVERSE',
  heroSubtitle: '"In a universe full of stars, somehow I found you."',
  anniversaryDate: '2026-11-29T19:00',
  timerLabel: 'Every Second Since We Began',
  floatHeroPolaroids: true,

  // Cinematic Introduction Curtain
  showCinemaIntro: true,
  introTypewriterText:
    'In a universe of endless dark and drifting stars, two paths quietly found each other.',
  introBtnLabel: 'Enter Our Universe',

  // Section Headings
  galleryHeading: 'Frames Held in Time',
  gallerySubheading:
    'Upload your favorite photographs together, write down the stories behind them, add stickers, and drag to arrange your keepsake board.',
  storyHeading: 'The Scenes That Made Us',
  storySubheading:
    'Every chapter, turning point, and quiet milestone along the road that brought us here.',
  reasonsHeading: 'Reasons Why I Choose You',
  reasonsSubheading:
    'Open any crimson envelope to reveal one of the quiet reasons you mean everything to me.',
  galaxyHeading: 'Our Memory Galaxy',
  galaxySubheading:
    'Click any glowing star in our night sky to revisit a moment written in light.',
  musicRoomHeading: 'Our Midnight Music Room',
  musicRoomSubheading:
    'Drop the needle on our song, adjust the sound, or upload a soundtrack that belongs solely to us.',
  musicDedication: 'For every quiet evening when a single song says everything my heart cannot.',
  letterHeading: 'A Letter Sealed in Crimson',
  letterSubheading: 'Break the wax seal to unfold the words kept closest to my heart.',

  // Special Surprise Ending
  endingTitle: 'In Every Lifetime, Still You',
  endingMessage:
    'Out of every timeline, every city, and every quiet night—my heart would still search the dark and find its way straight back to yours.',
  endingPromise: 'Chosen again, today and in every tomorrow.',

  // Theme, Colors, Fonts & Animation Toggles
  themePreset: 'crimson-noir',
  timeOfDayLighting: 'auto',
  accentColor: '#a31530',
  roseGoldColor: '#e4b6a4',
  displayFont: 'Cormorant Garamond',
  bodyFont: 'Plus Jakarta Sans',
  animPetals: true,
  animStars: true,
  animHearts: true,
};

export const DEFAULT_STORY = [
  {
    id: 'story-first-church-date',
    title: 'Our First Church Date',
    date: 'Nov 29',
    description:
      "The day you said yes, I was so happy and speechless at the same time. I'm so grateful that I get to experience being loved by you. I never thought I'd be this lucky to have you in my life. And now, we also get to share our first church date together. It's a simple moment, but it means so much to me. I hope this is just the beginning of many beautiful memories together.",
    mediaKey: '',
  },
  {
    id: 'story-1',
    title: 'The Day Our Worlds Collided',
    date: 'February 14, 2024',
    description:
      'Edit this chapter in the Owner Dashboard to tell the story of how you first met, what the air felt like, and the moment you knew something unforgettable had begun.',
    mediaKey: '',
  },
  {
    id: 'story-2',
    title: 'Late Night Conversations Under Starlight',
    date: 'May 22, 2024',
    description:
      'Hours vanished like minutes when we talked about everything and nothing at all. Add your own date, story, and favorite photo from this memory.',
    mediaKey: '',
  },
  {
    id: 'story-3',
    title: 'Still Choosing You, Every Single Day',
    date: 'Today & Always',
    description:
      'Through quiet mornings, spontaneous adventures, and every small laugh in between—our favorite chapter is still the one we are writing now.',
    mediaKey: '',
  },
];

export const DEFAULT_REASONS = [
  {
    id: 'reason-1',
    title: 'Your Soft Laugh',
    message: 'Because the sound of your laugh turns even the heaviest, slowest day into warmth I never want to leave.',
  },
  {
    id: 'reason-2',
    title: 'How You Notice Small Things',
    message: 'Because you remember tiny details I barely noticed myself, and make me feel genuinely seen.',
  },
  {
    id: 'reason-3',
    title: 'Peace Beside You',
    message: 'Because silence with you never feels empty—it feels like finally arriving home.',
  },
  {
    id: 'reason-4',
    title: 'Your Kindness',
    message: 'Because of how gently you care for the people around you, and how effortlessly you bring out my best.',
  },
  {
    id: 'reason-5',
    title: 'Every Inside Joke',
    message: 'Because one look across a crowded room is enough for both of us to know exactly what the other is thinking.',
  },
  {
    id: 'reason-6',
    title: 'The Future We Imagine',
    message: 'Because every plan I picture—big or ordinary—only feels complete when you are standing right next to me.',
  },
];

export const DEFAULT_GALAXY = [
  {
    id: 'star-1',
    title: 'First Spark',
    date: 'Chapter One',
    x: 18,
    y: 34,
    color: '#f5d6c8',
    message: 'The quiet evening when a simple conversation lasted until midnight and changed everything after.',
    mediaKey: '',
    connectedTo: ['star-2', 'star-3'],
  },
  {
    id: 'star-2',
    title: 'Golden Rain',
    date: 'Unforgettable Night',
    x: 38,
    y: 62,
    color: '#f59e0b',
    message: 'Laughing under shared cover while streetlights blurred across the wet pavement.',
    mediaKey: '',
    connectedTo: ['star-3', 'star-4'],
  },
  {
    id: 'star-3',
    title: 'Midnight Drive',
    date: 'Our Playlist',
    x: 54,
    y: 26,
    color: '#e11d48',
    message: 'Windows cracked open, favorite song playing low, nowhere we needed to hurry to.',
    mediaKey: '',
    connectedTo: ['star-5'],
  },
  {
    id: 'star-4',
    title: 'A Quiet Promise',
    date: 'Always',
    x: 72,
    y: 58,
    color: '#f472b6',
    message: 'No matter how far apart or how busy the world gets, we always come back to each other.',
    mediaKey: '',
    connectedTo: ['star-5'],
  },
  {
    id: 'star-5',
    title: 'North Star',
    date: 'Right Now',
    x: 84,
    y: 30,
    color: '#fde68a',
    message: 'You remain the brightest point in my sky—click Edit in Owner Mode to attach your favorite photo here.',
    mediaKey: '',
    connectedTo: [],
  },
];

const PREVIOUS_DEFAULT_LETTER_BODY = `Out of all the constellations and all the passing hours in this endless sky, finding you remains the quietest miracle of my life.

Thank you for turning ordinary afternoons into cinema, for softening the hardest days with a single glance, and for building a world with me that feels entirely ours.

No matter how many seasons turn, every path I walk leads straight back to your hand.`;

export const DEFAULT_LETTER = {
  salutation: 'My Baobei,',
  body: `From the first time I met you, there was this feeling nga honestly, dili nako ma-explain. I just felt so comfortable around you, like I've known you for a long time even though that was our first meeting. I didn't even expect nga makig-meet jud ka nako ato nga time HAHAHA. I was honestly surprised, but at the same time, happy kaayo ko nga nahitabo to.

Then came our second night, and that was also the night I experienced my first rejection from you. HAHAHA. I won't lie, it made me think twice, but something in me still wanted to get to know you more. I didn't want to stop just because things didn't go the way I expected. I knew I couldn't force anything, so I chose to take things slowly and respect whatever you felt.

And then came November 29. The day you finally said yes. BAOBEI, I swear, speechless kaayo ko ato nga time HAHAHA. I honestly didn't know what to say or how to react because I was just so happy. It was a moment I'll always treasure, especially because it also became our first church date. Who would've thought nga ang person nga akong nakaila unexpectedly would become someone so special to me?

Looking back, I'm just so grateful for every little moment, every laugh, every conversation, and even the unexpected turns that brought us here. I don't know what the future holds, but I want to keep making beautiful memories with you, one day at a time. I want to be there for you, celebrate your little victories, comfort you on difficult days, and remind you how loved and appreciated you are.

I may not always find the perfect words to express what I feel, but I hope my actions will always remind you how genuine my love is.

I LOVE YOU SOOOOO MUCH, BAOBEI! More than words could ever explain, more than I could ever put into a message. If I could go back to the first day we met, I'd still choose to approach you, get to know you, and take that chance all over again. Because meeting you is one of the most beautiful unexpected things that ever happened to me. ❤️`,
  signature: 'Forever yours, always.',
};

export const DEFAULT_SECRET = {
  title: 'Just Between You & Me',
  body: 'Even on the quietest days when words fall short, you are still my favorite thought before I fall asleep and the very first warmth I look for every morning.',
};

// ---------------- Owner Password Security (SHA-256) ----------------

const DEFAULT_PASSCODE_PLAIN = '1129';

export async function hashPasscode(passcode) {
  const input = String(passcode || '');
  if (window.crypto && window.crypto.subtle) {
    const encoded = new TextEncoder().encode(`olu-salt:${input}`);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash if SubtleCrypto is unavailable on non-HTTPS origin
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb-${h >>> 0}`;
}

export function isCustomPasscodeSet() {
  return Boolean(localStorage.getItem(LS_KEYS.OWNER_PASS_HASH));
}

export async function verifyOwnerPasscode(candidate) {
  const storedHash = localStorage.getItem(LS_KEYS.OWNER_PASS_HASH);
  const candidateHash = await hashPasscode(candidate);
  if (storedHash) {
    return candidateHash === storedHash;
  }
  const defaultHash = await hashPasscode(DEFAULT_PASSCODE_PLAIN);
  return candidateHash === defaultHash;
}

export async function setOwnerPasscode(newPasscode) {
  const hash = await hashPasscode(newPasscode);
  localStorage.setItem(LS_KEYS.OWNER_PASS_HASH, hash);
}

// ---------------- IndexedDB Helpers & Error Safety ----------------

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORES.PHOTOS)) {
        db.createObjectStore(STORES.PHOTOS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.MEDIA)) {
        db.createObjectStore(STORES.MEDIA, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORES.AUDIO)) {
        db.createObjectStore(STORES.AUDIO, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open storage.'));
  });
  return dbPromise;
}

function normalizeStorageError(err) {
  if (!err) return new Error('Storage operation failed.');
  if (err.name === 'QuotaExceededError') {
    return new Error('Browser storage is full. Please remove unused files or export a backup.');
  }
  return err instanceof Error ? err : new Error(String(err));
}

async function runTx(storeName, mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = operation(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(normalizeStorageError(req.error));
    tx.onerror = () => reject(normalizeStorageError(tx.error));
  });
}

export function validateImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, WEBP).');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image is larger than 18 MB. Please pick a smaller image.');
  }
}

export function validateAudioFile(file) {
  if (!file || !file.type.startsWith('audio/')) {
    throw new Error('Please choose a valid audio file (MP3, WAV, M4A, OGG).');
  }
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error('Audio file exceeds 45 MB limit for offline browser storage.');
  }
}

export function validateVideoFile(file) {
  if (!file || !file.type.startsWith('video/')) {
    throw new Error('Please choose a valid video file (MP4, WebM, MOV).');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video file exceeds 80 MB limit for offline browser storage.');
  }
}

export async function estimateStorageUsage() {
  if (!navigator.storage || !navigator.storage.estimate) {
    return null;
  }
  try {
    return await navigator.storage.estimate();
  } catch {
    return null;
  }
}

// Photos Store
export async function getAllPhotos() {
  const items = await runTx(STORES.PHOTOS, 'readonly', (s) => s.getAll());
  const order = getPhotoOrder();
  if (!order.length) {
    return items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  const indexMap = new Map(order.map((id, idx) => [id, idx]));
  return items.sort((a, b) => {
    const ia = indexMap.has(a.id) ? indexMap.get(a.id) : Number.MAX_SAFE_INTEGER;
    const ib = indexMap.has(b.id) ? indexMap.get(b.id) : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

export async function savePhoto(photoRecord) {
  return runTx(STORES.PHOTOS, 'readwrite', (s) => s.put(photoRecord));
}

export async function deletePhotoById(id) {
  await runTx(STORES.PHOTOS, 'readwrite', (s) => s.delete(id));
  const order = getPhotoOrder().filter((item) => item !== id);
  savePhotoOrder(order);
}

// Media Store (Hero BG, Page BG, Story Photos, Galaxy Photos)
export async function getMedia(key) {
  return runTx(STORES.MEDIA, 'readonly', (s) => s.get(key));
}

export async function saveMedia(key, blob, mimeType, fileName = '') {
  return runTx(STORES.MEDIA, 'readwrite', (s) =>
    s.put({ key, blob, mimeType: mimeType || blob.type, fileName })
  );
}

export async function deleteMedia(key) {
  return runTx(STORES.MEDIA, 'readwrite', (s) => s.delete(key));
}

// Audio Store (Multi-song Playlist)
export async function getAudioTrack() {
  const all = await getAllAudioTracks();
  return all[0] || null;
}

export async function getAllAudioTracks() {
  const items = await runTx(STORES.AUDIO, 'readonly', (s) => s.getAll());
  return (Array.isArray(items) ? items : [])
    .filter((t) => t && t.blob)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function addAudioTrack(blob, title, fileName = '') {
  const key = `track-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const rec = {
    key,
    blob,
    mimeType: blob.type || 'audio/mpeg',
    title,
    fileName,
    createdAt: Date.now(),
  };
  await runTx(STORES.AUDIO, 'readwrite', (s) => s.put(rec));
  return rec;
}

export async function saveAudioTrack(blob, title, fileName = '') {
  return addAudioTrack(blob, title, fileName);
}

export async function deleteAudioTrackByKey(key) {
  return runTx(STORES.AUDIO, 'readwrite', (s) => s.delete(key));
}

export async function clearAllAudioTracks() {
  return runTx(STORES.AUDIO, 'readwrite', (s) => s.clear());
}

export async function deleteAudioTrack() {
  return clearAllAudioTracks();
}

// ---------------- LocalStorage Helpers ----------------

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(fallback);
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      return Array.isArray(parsed) ? parsed : structuredClone(fallback);
    }
    return { ...structuredClone(fallback), ...parsed };
  } catch {
    return structuredClone(fallback);
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    throw normalizeStorageError(err);
  }
}

export function getSettings() {
  const settings = readJSON(LS_KEYS.SETTINGS, DEFAULT_SETTINGS);
  if (settings && PREVIOUS_DEFAULT_ANNIVERSARY_DATES.has(settings.anniversaryDate)) {
    settings.anniversaryDate = DEFAULT_SETTINGS.anniversaryDate;
    writeJSON(LS_KEYS.SETTINGS, settings);
  }
  return settings;
}

export function saveSettings(settings) {
  writeJSON(LS_KEYS.SETTINGS, settings);
}

export function getAlbums() {
  const raw = readJSON(LS_KEYS.ALBUMS, DEFAULT_ALBUMS);
  const valid = Array.isArray(raw)
    ? raw.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string' && a.name.trim())
    : [];
  return valid.length ? valid : structuredClone(DEFAULT_ALBUMS);
}

export function saveAlbums(albums) {
  writeJSON(LS_KEYS.ALBUMS, albums);
}

function fixStoryTitleTypo(title) {
  if (typeof title !== 'string') return title;
  return title
    .replace(/\bCHR+UCH\b/g, 'CHURCH')
    .replace(/\bChr+uch\b/g, 'Church')
    .replace(/\bchr+uch\b/g, 'church');
}

function normalizeStoryEntries(entries) {
  if (!Array.isArray(entries)) return { entries, changed: false };
  let changed = false;
  const next = entries.map((entry) => {
    if (!entry || typeof entry !== 'object' || typeof entry.title !== 'string') return entry;
    const fixedTitle = fixStoryTitleTypo(entry.title);
    if (fixedTitle === entry.title) return entry;
    changed = true;
    return { ...entry, title: fixedTitle };
  });
  return { entries: next, changed };
}

export function getStoryEntries() {
  const raw = readJSON(LS_KEYS.STORY, DEFAULT_STORY);
  const { entries, changed } = normalizeStoryEntries(raw);
  if (changed) writeJSON(LS_KEYS.STORY, entries);
  return entries;
}

export function saveStoryEntries(entries) {
  const { entries: normalized } = normalizeStoryEntries(entries);
  writeJSON(LS_KEYS.STORY, normalized);
}

export function getReasons() {
  return readJSON(LS_KEYS.REASONS, DEFAULT_REASONS);
}

export function saveReasons(reasons) {
  writeJSON(LS_KEYS.REASONS, reasons);
}

export function getGalaxyStars() {
  return readJSON(LS_KEYS.GALAXY, DEFAULT_GALAXY);
}

export function saveGalaxyStars(stars) {
  writeJSON(LS_KEYS.GALAXY, stars);
}

export function getLetter() {
  const letter = readJSON(LS_KEYS.LETTER, DEFAULT_LETTER);
  if (letter && letter.body === PREVIOUS_DEFAULT_LETTER_BODY) {
    const updated = structuredClone(DEFAULT_LETTER);
    writeJSON(LS_KEYS.LETTER, updated);
    return updated;
  }
  return letter;
}

export function saveLetter(letter) {
  writeJSON(LS_KEYS.LETTER, letter);
}

export function getSecret() {
  return readJSON(LS_KEYS.SECRET, DEFAULT_SECRET);
}

export function saveSecret(secret) {
  writeJSON(LS_KEYS.SECRET, secret);
}

export function getPhotoOrder() {
  return readJSON(LS_KEYS.PHOTO_ORDER, []);
}

export function savePhotoOrder(orderIds) {
  writeJSON(LS_KEYS.PHOTO_ORDER, orderIds);
}

export function getDeletedPhotoIds() {
  const list = readJSON(LS_KEYS.DELETED_PHOTO_IDS, []);
  return Array.isArray(list) ? list.filter((id) => typeof id === 'string').slice(-300) : [];
}

export function saveDeletedPhotoIds(ids) {
  const unique = Array.from(new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string')));
  writeJSON(LS_KEYS.DELETED_PHOTO_IDS, unique.slice(-300));
}

export function getDailyPrompts() {
  const list = readJSON(LS_KEYS.DAILY_PROMPTS, []);
  return Array.isArray(list)
    ? list.filter((p) => p && typeof p.id === 'string' && typeof p.dateKey === 'string' && typeof p.answer === 'string')
    : [];
}

export function saveDailyPrompts(items) {
  writeJSON(LS_KEYS.DAILY_PROMPTS, Array.isArray(items) ? items.slice(-120) : []);
}

export function getReactions() {
  const raw = readJSON(LS_KEYS.REACTIONS, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  Object.entries(raw)
    .slice(0, 300)
    .forEach(([k, v]) => {
      const n = Number(v);
      if (k && Number.isFinite(n) && n >= 0) clean[k] = Math.floor(n);
    });
  return clean;
}

export function saveReactions(map) {
  const clean = {};
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    Object.entries(map)
      .slice(0, 300)
      .forEach(([k, v]) => {
        const n = Number(v);
        if (k && Number.isFinite(n) && n >= 0) clean[k] = Math.floor(n);
      });
  }
  writeJSON(LS_KEYS.REACTIONS, clean);
}

export function getLikedReactions() {
  const list = readJSON(LS_KEYS.LIKED_REACTIONS, []);
  return Array.isArray(list) ? list.filter((id) => typeof id === 'string').slice(-300) : [];
}

export function saveLikedReactions(ids) {
  const unique = Array.from(new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string')));
  writeJSON(LS_KEYS.LIKED_REACTIONS, unique.slice(-300));
}

export function getVoiceNotes() {
  const list = readJSON(LS_KEYS.VOICE_NOTES, []);
  return Array.isArray(list)
    ? list.filter((n) => n && typeof n.id === 'string' && typeof n.mediaKey === 'string')
    : [];
}

export function saveVoiceNotes(items) {
  writeJSON(LS_KEYS.VOICE_NOTES, Array.isArray(items) ? items.slice(0, 60) : []);
}

export function getReplies() {
  const list = readJSON(LS_KEYS.REPLIES, []);
  return Array.isArray(list)
    ? list.filter((r) => r && typeof r.id === 'string' && typeof r.text === 'string')
    : [];
}

export function saveReplies(replies) {
  writeJSON(LS_KEYS.REPLIES, Array.isArray(replies) ? replies.slice(-40) : []);
}

export function getPartnerName() {
  try {
    return (localStorage.getItem(LS_KEYS.PARTNER_NAME) || '').slice(0, 48);
  } catch {
    return '';
  }
}

export function getPartnerMoods() {
  const raw = readJSON(LS_KEYS.PARTNER_MOODS, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw;
}

export function savePartnerMoods(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    writeJSON(LS_KEYS.PARTNER_MOODS, {});
    return;
  }
  const clean = {};
  Object.entries(map)
    .slice(0, 12)
    .forEach(([k, v]) => {
      if (k && v && typeof v === 'object') clean[String(k).slice(0, 64)] = v;
    });
  writeJSON(LS_KEYS.PARTNER_MOODS, clean);
}

export function getMyMood() {
  const raw = readJSON(LS_KEYS.MY_MOOD, null);
  if (!raw || typeof raw !== 'object') return { emoji: '🥰', mood: 'Loving', note: '' };
  return {
    emoji: String(raw.emoji || '🥰').slice(0, 8),
    mood: String(raw.mood || 'Loving').slice(0, 28),
    note: String(raw.note || '').slice(0, 80),
    updatedAt: String(raw.updatedAt || ''),
  };
}

export function saveMyMood(moodObj) {
  if (!moodObj || typeof moodObj !== 'object') return;
  writeJSON(LS_KEYS.MY_MOOD, {
    emoji: String(moodObj.emoji || '🥰').slice(0, 8),
    mood: String(moodObj.mood || 'Loving').slice(0, 28),
    note: String(moodObj.note || '').slice(0, 80),
    updatedAt: String(moodObj.updatedAt || new Date().toISOString()).slice(0, 64),
  });
}

// ---------------- First-Screen 4-Digit PIN Lock Screen ----------------

export function isAppLockEnabled() {
  try {
    return localStorage.getItem(LS_KEYS.APP_LOCK_ENABLED) !== '0';
  } catch {
    return true;
  }
}

export function getAppLockHint() {
  try {
    return (localStorage.getItem(LS_KEYS.APP_LOCK_HINT) || '').slice(0, 80);
  } catch {
    return '';
  }
}

export function hasAppLockPasscode() {
  try {
    return Boolean(localStorage.getItem(LS_KEYS.APP_LOCK_HASH));
  } catch {
    return false;
  }
}

export async function setAppLockPasscode(passcode, hint = '') {
  const clean = String(passcode || '').trim();
  if (clean.length < 4) {
    throw new Error('Passcode must be at least 4 characters.');
  }
  const hash = await hashPasscode(`app-lock:${clean}`);
  localStorage.setItem(LS_KEYS.APP_LOCK_HASH, hash);
  localStorage.setItem(LS_KEYS.APP_LOCK_ENABLED, '1');
  try {
    localStorage.setItem('olu_app_lock_is_pin4_v1', /^\d{4}$/.test(clean) ? '1' : '0');
  } catch {
    // ignore
  }
  const cleanHint = String(hint || '').trim().slice(0, 80);
  if (cleanHint) {
    localStorage.setItem(LS_KEYS.APP_LOCK_HINT, cleanHint);
  } else {
    localStorage.removeItem(LS_KEYS.APP_LOCK_HINT);
  }
}

export function isFourDigitPinMode() {
  try {
    if (!localStorage.getItem(LS_KEYS.APP_LOCK_HASH)) return true;
    return localStorage.getItem('olu_app_lock_is_pin4_v1') === '1';
  } catch {
    return true;
  }
}

export function setAppLockEnabled(enabled) {
  try {
    localStorage.setItem(LS_KEYS.APP_LOCK_ENABLED, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function clearAppLockPasscode() {
  try {
    localStorage.removeItem(LS_KEYS.APP_LOCK_HASH);
    localStorage.removeItem(LS_KEYS.APP_LOCK_HINT);
    localStorage.removeItem('olu_app_lock_is_pin4_v1');
    localStorage.setItem(LS_KEYS.APP_LOCK_ENABLED, '1');
  } catch {
    // ignore storage errors
  }
}

export async function verifyAppLockPasscode(candidate) {
  const clean = String(candidate || '').trim();
  const storedHash = localStorage.getItem(LS_KEYS.APP_LOCK_HASH);
  const candidateHash = await hashPasscode(`app-lock:${clean}`);
  if (!storedHash) {
    const defaultHash = await hashPasscode(`app-lock:${DEFAULT_PASSCODE_PLAIN}`);
    return candidateHash === defaultHash;
  }
  return candidateHash === storedHash;
}

export function getStickers() {
  const list = readJSON(LS_KEYS.STICKERS, []);
  return Array.isArray(list)
    ? list.filter((s) => s && typeof s.id === 'string' && typeof s.pageId === 'string' && typeof s.kind === 'string')
    : [];
}

export function saveStickers(items) {
  writeJSON(LS_KEYS.STICKERS, Array.isArray(items) ? items.slice(0, 150) : []);
}

export function getStickersVisible() {
  try {
    return localStorage.getItem(LS_KEYS.STICKERS_VISIBLE) !== '0';
  } catch {
    return true;
  }
}

export function setStickersVisible(visible) {
  try {
    localStorage.setItem(LS_KEYS.STICKERS_VISIBLE, visible ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getSfxEnabled() {
  try {
    return localStorage.getItem(LS_KEYS.SFX_ENABLED) !== '0';
  } catch {
    return true;
  }
}

export function setSfxEnabled(enabled) {
  try {
    localStorage.setItem(LS_KEYS.SFX_ENABLED, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function savePartnerName(name) {
  try {
    const clean = String(name || '').trim().slice(0, 48);
    if (clean) {
      localStorage.setItem(LS_KEYS.PARTNER_NAME, clean);
    } else {
      localStorage.removeItem(LS_KEYS.PARTNER_NAME);
    }
  } catch {
    // ignore storage errors
  }
}

// ---------------- Backup Export & Import ----------------

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataURLToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function exportFullBackup() {
  const [photos, mediaItems, audioTrack] = await Promise.all([
    runTx(STORES.PHOTOS, 'readonly', (s) => s.getAll()),
    runTx(STORES.MEDIA, 'readonly', (s) => s.getAll()),
    runTx(STORES.AUDIO, 'readonly', (s) => s.getAll()),
  ]);

  const serializedPhotos = await Promise.all(
    photos.map(async (p) => ({
      id: p.id,
      caption: p.caption || '',
      date: p.date || '',
      description: p.description || '',
      sticker: p.sticker || 'none',
      album: p.album || '',
      createdAt: p.createdAt || Date.now(),
      fileName: p.fileName || '',
      mimeType: p.mimeType || 'image/jpeg',
      dataUrl: p.blob ? await blobToDataURL(p.blob) : null,
    }))
  );

  const serializedMedia = await Promise.all(
    mediaItems.map(async (m) => ({
      key: m.key,
      fileName: m.fileName || '',
      mimeType: m.mimeType || 'image/jpeg',
      dataUrl: m.blob ? await blobToDataURL(m.blob) : null,
    }))
  );

  const serializedAudio = await Promise.all(
    audioTrack.map(async (a) => ({
      key: a.key,
      title: a.title || '',
      fileName: a.fileName || '',
      mimeType: a.mimeType || 'audio/mpeg',
      dataUrl: a.blob ? await blobToDataURL(a.blob) : null,
    }))
  );

  return {
    app: 'Our Little Universe',
    version: 2,
    exportedAt: new Date().toISOString(),
    localStorage: {
      settings: getSettings(),
      story: getStoryEntries(),
      reasons: getReasons(),
      galaxy: getGalaxyStars(),
      letter: getLetter(),
      secret: getSecret(),
      albums: getAlbums(),
      dailyPrompts: getDailyPrompts(),
      reactions: getReactions(),
      likedReactions: getLikedReactions(),
      partnerMoods: getPartnerMoods(),
      stickers: getStickers(),
      voiceNotes: getVoiceNotes(),
      deletedPhotoIds: getDeletedPhotoIds(),
      replies: getReplies(),
      photoOrder: getPhotoOrder(),
    },
    indexedDB: {
      photos: serializedPhotos,
      media: serializedMedia,
      audio: serializedAudio,
    },
  };
}

export async function importFullBackup(backup) {
  if (!backup || typeof backup !== 'object' || !backup.localStorage || !backup.indexedDB) {
    throw new Error('Invalid backup file format.');
  }

  await Promise.all([
    runTx(STORES.PHOTOS, 'readwrite', (s) => s.clear()),
    runTx(STORES.MEDIA, 'readwrite', (s) => s.clear()),
    runTx(STORES.AUDIO, 'readwrite', (s) => s.clear()),
  ]);

  const ls = backup.localStorage;
  if (ls.settings) saveSettings({ ...DEFAULT_SETTINGS, ...ls.settings });
  if (Array.isArray(ls.story)) saveStoryEntries(ls.story);
  if (Array.isArray(ls.reasons)) saveReasons(ls.reasons);
  if (Array.isArray(ls.galaxy)) saveGalaxyStars(ls.galaxy);
  if (ls.letter) saveLetter({ ...DEFAULT_LETTER, ...ls.letter });
  if (ls.secret) saveSecret({ ...DEFAULT_SECRET, ...ls.secret });
  if (Array.isArray(ls.albums)) saveAlbums(ls.albums);
  if (Array.isArray(ls.dailyPrompts)) saveDailyPrompts(ls.dailyPrompts);
  if (ls.reactions && typeof ls.reactions === 'object') saveReactions(ls.reactions);
  if (Array.isArray(ls.likedReactions)) saveLikedReactions(ls.likedReactions);
  if (ls.partnerMoods && typeof ls.partnerMoods === 'object') savePartnerMoods(ls.partnerMoods);
  if (Array.isArray(ls.stickers)) saveStickers(ls.stickers);
  if (Array.isArray(ls.voiceNotes)) saveVoiceNotes(ls.voiceNotes);
  if (Array.isArray(ls.deletedPhotoIds)) saveDeletedPhotoIds(ls.deletedPhotoIds);
  if (Array.isArray(ls.replies)) saveReplies(ls.replies);
  if (Array.isArray(ls.photoOrder)) savePhotoOrder(ls.photoOrder);

  const photos = Array.isArray(backup.indexedDB.photos) ? backup.indexedDB.photos : [];
  for (const p of photos) {
    if (!p.dataUrl) continue;
    const blob = await dataURLToBlob(p.dataUrl);
    await savePhoto({
      id: p.id,
      blob,
      mimeType: p.mimeType || blob.type,
      fileName: p.fileName || '',
      caption: p.caption || '',
      date: p.date || '',
      description: p.description || '',
      sticker: p.sticker || 'none',
      album: p.album || '',
      createdAt: p.createdAt || Date.now(),
    });
  }

  const mediaItems = Array.isArray(backup.indexedDB.media) ? backup.indexedDB.media : [];
  for (const m of mediaItems) {
    if (!m.dataUrl) continue;
    const blob = await dataURLToBlob(m.dataUrl);
    await saveMedia(m.key, blob, m.mimeType || blob.type, m.fileName || '');
  }

  const audioItems = Array.isArray(backup.indexedDB.audio) ? backup.indexedDB.audio : [];
  for (const a of audioItems) {
    if (!a.dataUrl) continue;
    const blob = await dataURLToBlob(a.dataUrl);
    await addAudioTrack(blob, a.title || 'Uploaded Song', a.fileName || '');
  }
}

export async function resetAllStorage() {
  Object.values(LS_KEYS).forEach((k) => localStorage.removeItem(k));
  await Promise.all([
    runTx(STORES.PHOTOS, 'readwrite', (s) => s.clear()),
    runTx(STORES.MEDIA, 'readwrite', (s) => s.clear()),
    runTx(STORES.AUDIO, 'readwrite', (s) => s.clear()),
  ]);
}
