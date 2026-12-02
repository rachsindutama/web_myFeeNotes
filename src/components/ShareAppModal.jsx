import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import html2canvas from 'html2canvas';
import {
  X,
  Download,
  Copy,
  Check,
  Share2,
  ExternalLink,
  Loader2,
  Link2,
  Globe,
  RotateCcw,
} from 'lucide-react';
import { FaWhatsapp, FaInstagram, FaThreads } from 'react-icons/fa6';
import {
  DEFAULT_SHARE_CAPTION,
  getShareMetadata,
  buildWhatsAppShareUrl,
  buildThreadsShareUrl,
  copyTextToClipboard,
  canShareFiles,
  isMobileDevice,
} from '../utils/shareConfig';
import { logUserActivity } from '../utils/activityLogger';

const STORY_THEMES = {
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    swatch: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 65%, #0ea5e9 100%)',
    background: 'linear-gradient(160deg, #1e1b4b 0%, #312e81 36%, #4f46e5 74%, #0284c7 100%)',
    cardBg: '#ffffff',
    cardBorder: 'rgba(255,255,255,0.65)',
    badgeBg: 'rgba(255,255,255,0.16)',
    badgeText: '#e0e7ff',
    titleColor: '#ffffff',
    subColor: 'rgba(224,231,255,0.9)',
    accentColor: '#6ee7b7',
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight',
    swatch: 'linear-gradient(135deg, #09090b 0%, #1e293b 100%)',
    background: 'linear-gradient(160deg, #09090b 0%, #111827 50%, #1e1b4b 100%)',
    cardBg: '#ffffff',
    cardBorder: 'rgba(148,163,184,0.35)',
    badgeBg: 'rgba(255,255,255,0.12)',
    badgeText: '#e2e8f0',
    titleColor: '#ffffff',
    subColor: 'rgba(203,213,225,0.88)',
    accentColor: '#38bdf8',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    swatch: 'linear-gradient(135deg, #064e3b 0%, #059669 60%, #14b8a6 100%)',
    background: 'linear-gradient(160deg, #022c22 0%, #065f46 42%, #059669 78%, #0d9488 100%)',
    cardBg: '#ffffff',
    cardBorder: 'rgba(255,255,255,0.6)',
    badgeBg: 'rgba(255,255,255,0.16)',
    badgeText: '#d1fae5',
    titleColor: '#ffffff',
    subColor: 'rgba(209,250,229,0.92)',
    accentColor: '#fde68a',
  },
};

const PLATFORMS = [
  {
    id: 'whatsapp',
    label: 'Story WA',
    icon: FaWhatsapp,
    activeBg: '#16a34a',
  },
  {
    id: 'instagram',
    label: 'Story IG',
    icon: FaInstagram,
    activeBg: 'linear-gradient(135deg, #f58529 0%, #dd2a7b 55%, #8134af 100%)',
  },
  {
    id: 'threads',
    label: 'Threads',
    icon: FaThreads,
    activeBg: '#111827',
  },
];

function StoryCardCanvas({ meta, theme, caption, platform }) {
  return (
    <div
      style={{
        width: '360px',
        height: '640px',
        background: theme.background,
        position: 'relative',
        overflow: 'hidden',
        padding: '28px 22px 26px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        color: theme.titleColor,
        boxSizing: 'border-box',
      }}
    >
      {/* Decorative soft ambient circles */}
      <div
        style={{
          position: 'absolute',
          width: '260px',
          height: '260px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 72%)',
          top: '-75px',
          right: '-70px',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: '240px',
          height: '240px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16,185,129,0.22) 0%, rgba(16,185,129,0) 72%)',
          bottom: '-65px',
          left: '-70px',
          pointerEvents: 'none',
        }}
      />

      {/* Top Header */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: '#ffffff',
            padding: '6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 8px 20px rgba(15, 23, 42, 0.22)',
          }}
        >
          <img
            src={meta.localLogo}
            alt={meta.siteName}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </div>
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15 }}>
            {meta.siteName}
          </div>
          <div style={{ fontSize: '11px', fontWeight: 500, color: theme.subColor, marginTop: '2px' }}>
            Pencatat Fee &amp; Keuangan
          </div>
        </div>
      </div>

      {/* Center Content: Caption + Link Preview Card */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {(caption.trim() || DEFAULT_SHARE_CAPTION) && (
          <div
            style={{
              textAlign: 'left',
              fontSize: '15px',
              lineHeight: 1.48,
              color: theme.titleColor,
              fontWeight: 600,
              letterSpacing: '-0.01em',
            }}
          >
            {caption.trim() || DEFAULT_SHARE_CAPTION}
          </div>
        )}

        {/* Embedded Open Graph Preview Card */}
        <div
          style={{
            background: theme.cardBg,
            borderRadius: '20px',
            overflow: 'hidden',
            border: `1px solid ${theme.cardBorder}`,
            boxShadow: '0 22px 44px rgba(15, 23, 42, 0.34)',
            textAlign: 'left',
          }}
        >
          <div style={{ width: '100%', aspectRatio: '1200 / 630', background: '#1e1b4b', overflow: 'hidden' }}>
            <img
              src={meta.localPreviewImage}
              alt={meta.title}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>
          <div style={{ padding: '14px 15px 15px' }}>
            <div
              style={{
                fontSize: '10.5px',
                fontWeight: 600,
                color: '#4f46e5',
                marginBottom: '4px',
              }}
            >
              {meta.domain}
            </div>
            <div
              style={{
                fontSize: '13.5px',
                fontWeight: 700,
                color: '#111827',
                lineHeight: 1.32,
                marginBottom: '5px',
              }}
            >
              {meta.title}
            </div>
            <div
              style={{
                fontSize: '11px',
                color: '#6b7280',
                lineHeight: 1.45,
              }}
            >
              {meta.description}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Link Pill */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div
          style={{
            background: '#ffffff',
            color: '#111827',
            borderRadius: '14px',
            padding: '10px 18px',
            boxShadow: '0 12px 26px rgba(15, 23, 42, 0.28)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: 700,
            letterSpacing: '-0.01em',
          }}
        >
          <span
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '6px',
              background: platform === 'instagram'
                ? 'linear-gradient(135deg, #f58529 0%, #dd2a7b 55%, #8134af 100%)'
                : platform === 'whatsapp'
                  ? '#16a34a'
                  : '#4f46e5',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
            }}
          >
            ↗
          </span>
          <span>{meta.domain}</span>
        </div>
      </div>
    </div>
  );
}

export default function ShareAppModal({
  isOpen,
  onClose,
  initialPlatform = 'whatsapp',
  user,
  onNotify,
}) {
  const meta = useMemo(() => getShareMetadata(), []);
  const [platform, setPlatform] = useState(initialPlatform);
  const [themeId, setThemeId] = useState('indigo');
  const [caption, setCaption] = useState(DEFAULT_SHARE_CAPTION);
  const [exporting, setExporting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const exportCardRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const theme = STORY_THEMES[themeId] || STORY_THEMES.indigo;

  const notify = (type, msg) => {
    setStatusMessage(msg);
    if (onNotify) onNotify(type, msg);
  };

  const generateStoryImage = async () => {
    if (!exportCardRef.current) {
      throw new Error('Elemen kartu story belum siap.');
    }

    const canvas = await html2canvas(exportCardRef.current, {
      scale: 3, // 360x640 * 3 = 1080x1920 HD 9:16 Story PNG
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#1e1b4b',
      logging: false,
    });

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Gagal membuat file gambar Story.'));
      }, 'image/png', 1);
    });

    const fileName = `MyFeeNotes_Story_${platform}.png`;
    const file = new File([blob], fileName, { type: 'image/png' });
    return { canvas, blob, file, fileName };
  };

  const downloadDataUrl = (canvas, fileName) => {
    const link = document.createElement('a');
    link.download = fileName;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(meta.url);
    if (ok) {
      setCopiedLink(true);
      notify('success', 'Tautan berhasil disalin.');
      setTimeout(() => setCopiedLink(false), 2500);
    } else {
      notify('error', 'Gagal menyalin tautan.');
    }
  };

  const handleDownloadStory = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { canvas, fileName } = await generateStoryImage();
      downloadDataUrl(canvas, fileName);
      await copyTextToClipboard(meta.url);
      notify('success', 'Gambar Story tersimpan dan tautan sudah disalin.');
      logUserActivity(user, 'share_app', `Mengunduh gambar Story (${platform})`, { platform, theme: themeId });
    } catch (err) {
      console.error('Story export error:', err);
      notify('error', 'Gagal membuat gambar Story.');
    }
    setExporting(false);
  };

  const handleShareWhatsAppLink = () => {
    const waUrl = buildWhatsAppShareUrl(caption, meta.url);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    notify('success', 'WhatsApp dibuka. Pilih Status Saya untuk membagikan ke Story WA.');
    logUserActivity(user, 'share_app', 'Membagikan tautan ke WhatsApp', { platform: 'whatsapp_link' });
  };

  const handleShareThreadsLink = () => {
    const threadsUrl = buildThreadsShareUrl(caption, meta.url);
    window.open(threadsUrl, '_blank', 'noopener,noreferrer');
    notify('success', 'Threads dibuka dengan tautan aplikasi.');
    logUserActivity(user, 'share_app', 'Membagikan tautan ke Threads', { platform: 'threads_link' });
  };

  const handleShareStoryImage = async (targetPlatform) => {
    if (exporting) return;
    setExporting(true);
    try {
      await copyTextToClipboard(meta.url);
      const { canvas, file, fileName } = await generateStoryImage();

      if (canShareFiles(file)) {
        try {
          await navigator.share({
            files: [file],
            title: meta.title,
            text: `${caption.trim() || DEFAULT_SHARE_CAPTION}\n${meta.url}`,
          });
          notify('success', 'Gambar Story siap dibagikan. Tautan juga sudah disalin.');
          logUserActivity(user, 'share_app', `Membagikan gambar Story ke ${targetPlatform}`, {
            platform: targetPlatform,
            method: 'web_share_file',
          });
          setExporting(false);
          return;
        } catch (shareErr) {
          if (shareErr?.name === 'AbortError') {
            setExporting(false);
            return;
          }
        }
      }

      downloadDataUrl(canvas, fileName);

      if (targetPlatform === 'instagram') {
        notify('success', 'Gambar Story tersimpan dan tautan disalin. Unggah ke Instagram Story lalu tempel tautan.');
        if (isMobileDevice()) {
          window.location.href = 'instagram://story-camera';
        }
      } else if (targetPlatform === 'whatsapp') {
        notify('success', 'Gambar Story tersimpan dan tautan disalin. Siap diunggah ke Status WhatsApp.');
      } else {
        notify('success', 'Gambar Story tersimpan dan tautan disalin.');
      }

      logUserActivity(user, 'share_app', `Mengunduh gambar Story (${targetPlatform})`, {
        platform: targetPlatform,
        method: 'download_fallback',
      });
    } catch (err) {
      console.error('Share story error:', err);
      notify('error', 'Gagal memproses gambar Story.');
    }
    setExporting(false);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bagikan ke Story WA, IG, dan Threads"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '12px',
      }}
    >
      <div
        className="animate-slide-up"
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '24px',
          boxShadow: '0 24px 64px rgba(15, 23, 42, 0.35)',
          padding: '20px 20px 24px',
          position: 'relative',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between" style={{ marginBottom: '16px' }}>
          <div className="flex items-center gap-2">
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '11px',
                background: '#eef2ff',
                color: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Share2 size={18} />
            </div>
            <div style={{ textAlign: 'left' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#111827', lineHeight: 1.2 }}>
                Bagikan Aplikasi
              </h3>
              <p style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>
                WhatsApp, Instagram, atau Threads
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bagikan"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              border: '1px solid #e5e7eb',
              background: '#f9fafb',
              color: '#4b5563',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Platform Switcher Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px',
            background: '#f3f4f6',
            padding: '5px',
            borderRadius: '14px',
            marginBottom: '16px',
          }}
        >
          {PLATFORMS.map((item) => {
            const Icon = item.icon;
            const active = platform === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPlatform(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '9px 8px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  background: active ? item.activeBg : 'transparent',
                  color: active ? '#ffffff' : '#4b5563',
                  boxShadow: active ? '0 4px 12px rgba(15,23,42,0.16)' : 'none',
                  transition: 'all 0.2s ease',
                }}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Preview Area */}
        {platform === 'threads' ? (
          <div
            style={{
              background: '#f9fafb',
              border: '1px solid #e5e7eb',
              borderRadius: '18px',
              padding: '16px',
              marginBottom: '16px',
              textAlign: 'left',
            }}
          >
            <div className="flex items-center gap-2" style={{ marginBottom: '10px' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: '#111827',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <FaThreads size={16} />
              </div>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#111827' }}>
                  {meta.siteName}
                </div>
                <div style={{ fontSize: '11px', color: '#6b7280' }}>Threads</div>
              </div>
            </div>

            <p style={{ fontSize: '13px', color: '#1f2937', lineHeight: 1.5, marginBottom: '12px', whiteSpace: 'pre-line' }}>
              {caption.trim() || DEFAULT_SHARE_CAPTION}
            </p>

            {/* Open Graph Link Preview Card */}
            <div
              style={{
                borderRadius: '14px',
                overflow: 'hidden',
                border: '1px solid #e5e7eb',
                background: '#ffffff',
              }}
            >
              <div style={{ width: '100%', aspectRatio: '1200 / 630', background: '#1e1b4b' }}>
                <img
                  src={meta.localPreviewImage}
                  alt={meta.title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <div style={{ padding: '12px 14px' }}>
                <div className="flex items-center gap-1" style={{ fontSize: '11px', color: '#6b7280', marginBottom: '3px' }}>
                  <Globe size={11} />
                  <span>{meta.domain}</span>
                </div>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#111827', lineHeight: 1.35, marginBottom: '4px' }}>
                  {meta.title}
                </div>
                <div style={{ fontSize: '12px', color: '#6b7280', lineHeight: 1.45 }}>
                  {meta.description}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '16px' }}>
            <div
              style={{
                width: '234px',
                height: '416px',
                borderRadius: '22px',
                overflow: 'hidden',
                boxShadow: '0 16px 36px rgba(15, 23, 42, 0.22)',
                border: '3px solid #e5e7eb',
                position: 'relative',
                background: '#1e1b4b',
              }}
            >
              <div
                style={{
                  transform: 'scale(0.65)',
                  transformOrigin: 'top left',
                  width: '360px',
                  height: '640px',
                  pointerEvents: 'none',
                }}
              >
                <StoryCardCanvas
                  meta={meta}
                  theme={theme}
                  caption={caption}
                  platform={platform}
                />
              </div>
            </div>

            {/* Theme Picker for 9:16 Story */}
            <div className="flex items-center justify-center gap-2" style={{ marginTop: '12px' }}>
              {Object.values(STORY_THEMES).map((item) => {
                const selected = themeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setThemeId(item.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 11px',
                      borderRadius: '999px',
                      border: selected ? '2px solid var(--primary)' : '1px solid #e5e7eb',
                      background: selected ? '#eef2ff' : '#ffffff',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: selected ? 'var(--primary)' : '#4b5563',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        width: '13px',
                        height: '13px',
                        borderRadius: '50%',
                        background: item.swatch,
                        display: 'inline-block',
                      }}
                    />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Caption & Recommender Controls */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '12px',
            marginBottom: '14px',
            textAlign: 'left',
          }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: '6px' }}>
            <label htmlFor="share-caption-input" style={{ fontSize: '12px', fontWeight: 700, color: '#374151' }}>
              Keterangan
            </label>
            {caption !== DEFAULT_SHARE_CAPTION && (
              <button
                type="button"
                onClick={() => setCaption(DEFAULT_SHARE_CAPTION)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--primary)',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={12} />
                Reset
              </button>
            )}
          </div>
          <textarea
            id="share-caption-input"
            rows={2}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Tulis keterangan singkat..."
            style={{
              width: '100%',
              borderRadius: '10px',
              border: '1px solid #d1d5db',
              padding: '8px 10px',
              fontSize: '12.5px',
              color: '#1f2937',
              background: '#ffffff',
              resize: 'none',
              lineHeight: 1.45,
            }}
          />
        </div>

        {/* Status Toast Inside Modal */}
        {statusMessage && (
          <div
            style={{
              background: '#eef2ff',
              border: '1px solid #c7d2fe',
              color: '#3730a3',
              fontSize: '12px',
              fontWeight: 600,
              padding: '10px 12px',
              borderRadius: '12px',
              marginBottom: '12px',
              textAlign: 'left',
              lineHeight: 1.45,
            }}
          >
            {statusMessage}
          </div>
        )}

        {/* Primary Action Buttons per Platform */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {platform === 'whatsapp' && (
            <>
              <button
                type="button"
                onClick={handleShareWhatsAppLink}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '13px 16px',
                  borderRadius: '13px',
                  border: 'none',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 6px 18px rgba(22, 163, 74, 0.28)',
                }}
              >
                <FaWhatsapp size={18} />
                <span>Bagikan ke WhatsApp</span>
                <ExternalLink size={14} />
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={() => handleShareStoryImage('whatsapp')}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '12px 16px',
                  borderRadius: '13px',
                  border: '1.5px solid #bbf7d0',
                  background: '#f0fdf4',
                  color: '#15803d',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: exporting ? 'not-allowed' : 'pointer',
                }}
              >
                {exporting ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
                <span>{exporting ? 'Menyiapkan gambar...' : 'Bagikan Gambar Story'}</span>
              </button>
            </>
          )}

          {platform === 'instagram' && (
            <>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleShareStoryImage('instagram')}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '13px 16px',
                  borderRadius: '13px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #f58529 0%, #dd2a7b 55%, #8134af 100%)',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: exporting ? 'not-allowed' : 'pointer',
                  boxShadow: '0 6px 18px rgba(221, 42, 123, 0.28)',
                }}
              >
                {exporting ? <Loader2 size={17} className="animate-spin" /> : <FaInstagram size={18} />}
                <span>{exporting ? 'Menyiapkan gambar...' : 'Bagikan ke Instagram Story'}</span>
              </button>

              <div
                style={{
                  background: '#fdf2f8',
                  border: '1px solid #fbcfe8',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  fontSize: '11.5px',
                  color: '#9d174d',
                  textAlign: 'left',
                  lineHeight: 1.5,
                }}
              >
                Tautan <code>{meta.domain}</code> otomatis disalin. Tempel pada stiker tautan di Instagram Story.
              </div>
            </>
          )}

          {platform === 'threads' && (
            <>
              <button
                type="button"
                onClick={handleShareThreadsLink}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '13px 16px',
                  borderRadius: '13px',
                  border: 'none',
                  background: '#111827',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 6px 18px rgba(17, 24, 39, 0.25)',
                }}
              >
                <FaThreads size={17} />
                <span>Bagikan ke Threads</span>
                <ExternalLink size={14} />
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={() => handleShareStoryImage('threads')}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '12px 16px',
                  borderRadius: '13px',
                  border: '1.5px solid #e5e7eb',
                  background: '#f9fafb',
                  color: '#111827',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: exporting ? 'not-allowed' : 'pointer',
                }}
              >
                {exporting ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
                <span>{exporting ? 'Menyiapkan gambar...' : 'Bagikan Gambar Story'}</span>
              </button>
            </>
          )}

          {/* Secondary Utility Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '2px' }}>
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadStory}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '10px 12px',
                borderRadius: '11px',
                border: '1px solid #e5e7eb',
                background: '#ffffff',
                color: '#374151',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: exporting ? 'not-allowed' : 'pointer',
              }}
            >
              <Download size={15} />
              <span>Unduh Gambar</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '10px 12px',
                borderRadius: '11px',
                border: '1px solid #e5e7eb',
                background: copiedLink ? '#ecfdf5' : '#ffffff',
                color: copiedLink ? '#059669' : '#374151',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {copiedLink ? <Check size={15} /> : <Copy size={15} />}
              <span>{copiedLink ? 'Tersalin' : 'Salin Tautan'}</span>
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              marginTop: '4px',
              fontSize: '11px',
              color: '#9ca3af',
            }}
          >
            <Link2 size={12} />
            <span>{meta.url}</span>
          </div>
        </div>
      </div>

      {/* Off-screen Full-Size 360x640 Card (exported at scale: 3 -> 1080x1920 HD Story PNG) */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <div ref={exportCardRef}>
          <StoryCardCanvas
            meta={meta}
            theme={theme}
            caption={caption}
            platform={platform}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
