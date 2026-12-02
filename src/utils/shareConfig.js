const DEFAULT_PRODUCTION_URL = 'https://myfeenotes.web.app';

export const CAPTION_PRESETS = [
  {
    id: 'default',
    label: 'Standar',
    text: 'Coba myFeeNotes untuk catat fee dan transaksi harian.'
  },
  {
    id: 'singkat',
    label: 'Singkat',
    text: 'Catat pemasukan dan pengeluaran harian pakai myFeeNotes.'
  }
];

export const DEFAULT_SHARE_CAPTION = CAPTION_PRESETS[0].text;

export const STORY_THEMES = [
  {
    id: 'indigo',
    label: 'Indigo Glow',
    bg: 'linear-gradient(160deg, #1e1b4b 0%, #3730a3 48%, #4f46e5 100%)',
    textPrimary: '#ffffff',
    textSecondary: '#e0e7ff',
    badgeBg: 'rgba(255, 255, 255, 0.16)',
    badgeBorder: 'rgba(255, 255, 255, 0.28)',
    badgeText: '#ffffff',
    cardBg: '#ffffff',
    cardTitle: '#111827',
    cardDesc: '#4b5563',
    cardDomain: '#4f46e5',
    cardBorder: 'rgba(255, 255, 255, 0.9)',
    stickerBg: '#ffffff',
    stickerText: '#312e81',
    accentDot: '#34d399',
    swatch: 'linear-gradient(135deg, #312e81, #6366f1)'
  },
  {
    id: 'light',
    label: 'Clean Light',
    bg: 'linear-gradient(160deg, #eef2ff 0%, #f8fafc 52%, #ecfdf5 100%)',
    textPrimary: '#111827',
    textSecondary: '#4b5563',
    badgeBg: 'rgba(79, 70, 229, 0.1)',
    badgeBorder: 'rgba(79, 70, 229, 0.22)',
    badgeText: '#4338ca',
    cardBg: '#ffffff',
    cardTitle: '#111827',
    cardDesc: '#4b5563',
    cardDomain: '#4f46e5',
    cardBorder: '#e5e7eb',
    stickerBg: '#4f46e5',
    stickerText: '#ffffff',
    accentDot: '#10b981',
    swatch: 'linear-gradient(135deg, #e0e7ff, #d1fae5)'
  },
  {
    id: 'midnight',
    label: 'Midnight Dark',
    bg: 'linear-gradient(160deg, #090d16 0%, #111827 52%, #1e1b4b 100%)',
    textPrimary: '#f9fafb',
    textSecondary: '#cbd5e1',
    badgeBg: 'rgba(255, 255, 255, 0.1)',
    badgeBorder: 'rgba(255, 255, 255, 0.2)',
    badgeText: '#e2e8f0',
    cardBg: '#182135',
    cardTitle: '#f8fafc',
    cardDesc: '#94a3b8',
    cardDomain: '#818cf8',
    cardBorder: 'rgba(129, 140, 248, 0.28)',
    stickerBg: '#f8fafc',
    stickerText: '#0f172a',
    accentDot: '#34d399',
    swatch: 'linear-gradient(135deg, #090d16, #312e81)'
  }
];

function readMetaTag(selector) {
  if (typeof document === 'undefined') return '';
  const el = document.querySelector(selector);
  return el?.getAttribute('content')?.trim() || '';
}

function isLocalHostname(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.local') ||
    /^192\.168\./.test(hostname) ||
    /^10\./.test(hostname)
  );
}

/**
 * Resolve the public shareable URL so Open Graph crawlers (WhatsApp, Threads, Telegram, etc.)
 * always receive a crawlable HTTPS URL instead of localhost during local testing.
 */
export function getShareAppUrl() {
  const configuredUrl = import.meta.env.VITE_APP_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined') {
    const { origin, hostname } = window.location;
    if (!isLocalHostname(hostname) && origin.startsWith('https://')) {
      return origin.replace(/\/+$/, '');
    }
  }

  const ogUrl = readMetaTag('meta[property="og:url"]');
  if (ogUrl && ogUrl.startsWith('https://')) {
    return ogUrl.replace(/\/+$/, '');
  }

  return DEFAULT_PRODUCTION_URL;
}

export function getShareDomainLabel(url = getShareAppUrl()) {
  try {
    return new URL(url).host;
  } catch {
    return 'myfeenotes.web.app';
  }
}

/**
 * Read active Open Graph metadata from document.head with reliable fallbacks.
 */
export function getOpenGraphMeta() {
  const appUrl = getShareAppUrl();
  const domain = getShareDomainLabel(appUrl);
  const ogImageUrl = readMetaTag('meta[property="og:image"]') || `${appUrl}/og-image.jpg`;

  return {
    siteName: readMetaTag('meta[property="og:site_name"]') || 'myFeeNotes',
    title:
      readMetaTag('meta[property="og:title"]') ||
      'myFeeNotes - Pencatat Fee & Keuangan',
    description:
      readMetaTag('meta[property="og:description"]') ||
      'Kelola catatan fee, pemasukan, pengeluaran, dan rekap keuangan harian dengan integrasi Bot Telegram.',
    image: '/og-image.jpg',
    localPreviewImage: '/og-image.jpg',
    localLogo: '/logo.png',
    imageUrl: ogImageUrl,
    ogImageUrl,
    url: appUrl,
    domain
  };
}

export const getShareMetadata = getOpenGraphMeta;

/**
 * WhatsApp share link (works for both WhatsApp Status/Story and Chats with auto OG preview).
 */
export function buildWhatsAppShareUrl(caption, appUrl = getShareAppUrl()) {
  const cleanCaption = (caption || DEFAULT_SHARE_CAPTION).trim();
  const text = `${cleanCaption}\n\n${appUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Official Meta Threads Web Intent URL.
 * Passing `url` triggers Meta's Open Graph crawler to attach the rich link preview card.
 */
export function buildThreadsIntentUrl(caption, appUrl = getShareAppUrl()) {
  const cleanCaption = (caption || DEFAULT_SHARE_CAPTION).trim();
  const params = new URLSearchParams({
    text: cleanCaption,
    url: appUrl
  });
  return `https://www.threads.com/intent/post?${params.toString()}`;
}

export const buildThreadsShareUrl = buildThreadsIntentUrl;

/**
 * Telegram share URL with auto Open Graph preview.
 */
export function buildTelegramShareUrl(caption, appUrl = getShareAppUrl()) {
  const cleanCaption = (caption || DEFAULT_SHARE_CAPTION).trim();
  const params = new URLSearchParams({
    url: appUrl,
    text: cleanCaption
  });
  return `https://t.me/share/url?${params.toString()}`;
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const copyTextToClipboard = copyToClipboard;

export function canNativeShareFile(file) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export const canShareFiles = canNativeShareFile;

export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
