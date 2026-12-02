import { useEffect, useState, useRef, useMemo } from 'react';
import { auth, db, storage } from '../firebase/config';
import { signOut, updatePassword, reauthenticateWithCredential, EmailAuthProvider, updateProfile } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { User, LogOut, Edit2, Mail, Phone, Save, X, Loader2, Lock, Eye, EyeOff, CheckCircle, AlertCircle, MessageCircle, Info, Power, ChevronDown, ChevronUp, ChevronRight, Settings, Camera, Trash2, MessageSquare, Share2, Globe, Hash, Send, Link, Users } from 'lucide-react';
import { FaWhatsapp, FaInstagram, FaThreads } from 'react-icons/fa6';
import imageCompression from 'browser-image-compression';
import { isAdminUser } from '../utils/admin';
import { logUserActivity } from '../utils/activityLogger';
import ShareAppModal from '../components/ShareAppModal';
import {
  DEFAULT_SHARE_CAPTION,
  getShareMetadata,
  buildWhatsAppShareUrl,
  buildTelegramShareUrl,
  copyTextToClipboard,
} from '../utils/shareConfig';

export default function Profile({ user }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState({
    name: '',
    email: '',
    phoneNumber: '',
    telegramId: '',
    telegramEnabled: false
  });
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // Change password states
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  // Dropdown states
  const [showTelegramDrop, setShowTelegramDrop] = useState(false);
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [showFeedbackDrop, setShowFeedbackDrop] = useState(false);
  const [showShareDrop, setShowShareDrop] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareModalPlatform, setShareModalPlatform] = useState('whatsapp');
  const shareMeta = useMemo(() => getShareMetadata(), []);

  // Temporary state for editing
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhoneNumber, setEditPhoneNumber] = useState('');
  const [editPhotoFile, setEditPhotoFile] = useState(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);

  const fileInputRef = useRef(null);

  // Notification state
  const [notification, setNotification] = useState({ type: '', message: '' });

  const showNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification({ type: '', message: '' });
    }, 4000);
  };

  useEffect(() => {
    if (!user) return;

    const docRef = doc(db, 'users', user.uid);
    const unsubscribe = onSnapshot(docRef, async (docSnap) => {
      if (docSnap.exists()) {
        setProfile(docSnap.data());
        setLoadingProfile(false);
      } else {
        // Fallback to Auth data if profile doesn't exist in Firestore
        const defaultProfile = {
          name: user.displayName || 'Pengguna Aplikasi',
          email: user.email || '',
          phoneNumber: user.phoneNumber || '',
          telegramId: '',
          telegramEnabled: false
        };
        setProfile(defaultProfile);
        // Save default profile to Firestore
        await setDoc(docRef, defaultProfile);
        setLoadingProfile(false);
      }
    }, (error) => {
      console.error("Gagal mengambil data profil:", error);
      // Fallback to Auth data if fetch fails (e.g. offline)
      setProfile({
        name: user.displayName || 'Pengguna Aplikasi',
        email: user.email || '',
        phoneNumber: user.phoneNumber || '',
        telegramId: '',
        telegramEnabled: false
      });
      setLoadingProfile(false);
    });

    return () => unsubscribe();
  }, [user]);

  const handleConnectTelegram = async () => {
    try {
      const linkToken = 'link-' + Math.random().toString(36).substring(2, 10);
      const docRef = doc(db, 'users', user.uid);
      await setDoc(docRef, { telegramLinkToken: linkToken }, { merge: true });
      await logUserActivity(user, 'telegram_connect', 'Memulai penautan Bot Telegram');

      const botUsername = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'myfeenotesbot';
      window.open(`https://t.me/${botUsername}?start=${linkToken}`, '_blank');
    } catch (error) {
      showNotification('error', 'Gagal membuat link tautan');
    }
  };

  const handleToggleTelegram = async () => {
    try {
      const nextStatus = !profile.telegramEnabled;
      const docRef = doc(db, 'users', user.uid);
      await setDoc(docRef, { telegramEnabled: nextStatus }, { merge: true });
      await logUserActivity(
        user,
        'telegram_toggle',
        nextStatus ? 'Mengaktifkan Bot Telegram' : 'Menonaktifkan Bot Telegram',
        { telegramEnabled: nextStatus }
      );
    } catch (error) {
      showNotification('error', 'Gagal mengubah status bot');
    }
  };

  const handleLogout = async () => {
    try {
      await logUserActivity(user, 'logout', 'Keluar dari akun');
      await signOut(auth);
      navigate('/login');
    } catch (error) {
      console.error(error);
      showNotification('error', 'Gagal keluar dari akun');
    }
  };

  const handleEdit = () => {
    setEditName(profile.name);
    setEditEmail(profile.email);
    setEditPhoneNumber(profile.phoneNumber);
    setEditPhotoFile(null);
    setEditPhotoPreview(profile.photoURL || null);
    setRemovePhoto(false);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setIsEditing(false);
    setEditPhotoFile(null);
    setEditPhotoPreview(null);
    setRemovePhoto(false);
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        showNotification('error', 'Ukuran foto maksimal 2MB');
        return;
      }
      setEditPhotoFile(file);
      setEditPhotoPreview(URL.createObjectURL(file));
      setRemovePhoto(false);
    }
  };

  const handleRemovePhoto = () => {
    setEditPhotoFile(null);
    setEditPhotoPreview(null);
    setRemovePhoto(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      showNotification('error', 'Nama tidak boleh kosong');
      return;
    }
    setSaving(true);
    try {
      let finalPhotoURL = profile.photoURL || '';

      if (removePhoto) {
        if (profile.photoURL && profile.photoURL.includes('firebasestorage.googleapis.com')) {
          try {
            const oldStorageRef = ref(storage, profile.photoURL);
            await deleteObject(oldStorageRef);
          } catch (err) {
            console.error("Gagal menghapus foto lama di Storage:", err);
          }
        }
        finalPhotoURL = '';
      } else if (editPhotoFile) {
        if (profile.photoURL && profile.photoURL.includes('firebasestorage.googleapis.com')) {
          try {
            const oldStorageRef = ref(storage, profile.photoURL);
            await deleteObject(oldStorageRef);
          } catch (err) {
            console.error("Gagal menghapus foto lama di Storage:", err);
          }
        }
        const options = { maxSizeMB: 1, maxWidthOrHeight: 800, useWebWorker: true };
        const compressedFile = await imageCompression(editPhotoFile, options);
        const storageRef = ref(storage, `profiles/${user.uid}/${Date.now()}_${compressedFile.name}`);
        await uploadBytes(storageRef, compressedFile);
        finalPhotoURL = await getDownloadURL(storageRef);
      }

      if (auth.currentUser) {
        await updateProfile(auth.currentUser, {
          displayName: editName.trim(),
          photoURL: finalPhotoURL
        });
      }

      const updatedProfile = {
        name: editName.trim(),
        email: editEmail.trim(),
        phoneNumber: editPhoneNumber.trim(),
        photoURL: finalPhotoURL,
        updatedAt: new Date().toISOString()
      };
      const docRef = doc(db, 'users', user.uid);
      await setDoc(docRef, updatedProfile, { merge: true });
      await logUserActivity(
        user,
        'profile_update',
        'Memperbarui informasi profil',
        { name: updatedProfile.name },
        { userName: updatedProfile.name }
      );
      setProfile(prev => ({ ...prev, ...updatedProfile }));
      setIsEditing(false);
      showNotification('success', 'Profil berhasil diperbarui');
    } catch (error) {
      console.error("Gagal memperbarui profil:", error);
      showNotification('error', "Gagal memperbarui profil: " + error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showNotification('error', 'Password baru minimal 6 karakter');
      return;
    }
    if (newPassword !== confirmPassword) {
      showNotification('error', 'Password baru dan konfirmasi tidak cocok');
      return;
    }
    setChangingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);
      await logUserActivity(user, 'password_change', 'Mengubah password akun');
      setPasswordSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setPasswordSuccess(false);
        setShowChangePassword(false);
      }, 2000);
    } catch (error) {
      console.error('Gagal ubah password:', error);
      if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        showNotification('error', 'Password lama salah. Silakan coba lagi.');
      } else if (error.code === 'auth/too-many-requests') {
        showNotification('error', 'Terlalu banyak percobaan. Coba lagi nanti.');
      } else {
        showNotification('error', 'Gagal mengubah password: ' + error.message);
      }
    } finally {
      setChangingPassword(false);
    }
  };

  if (loadingProfile) {
    return (
      <div className="page-container flex items-center justify-center animate-fade-in">
        <div className="flex flex-col items-center gap-2" style={{ color: 'var(--primary)', fontWeight: 600 }}>
          <Loader2 className="animate-spin" size={32} />
          <span>Memuat Profil...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container animate-fade-in">
      <div className="header-title">
        <span>Profil Saya</span>
      </div>

      {/* Global Toast Notification */}
      {notification.message && (
        <div style={{
          position: 'fixed',
          top: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
          padding: '12px 20px',
          borderRadius: '30px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          background: notification.type === 'error' ? '#fee2e2' : '#d1fae5',
          color: notification.type === 'error' ? 'var(--danger)' : 'var(--success)',
          border: `1px solid ${notification.type === 'error' ? '#fca5a5' : '#86efac'}`,
          boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
          fontSize: '13px',
          fontWeight: 600,
          animation: 'slideDown 0.3s ease-out'
        }}>
          {notification.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      <div className="glass-card animate-slide-up" style={{ padding: '36px 24px 40px' }}>
        {isEditing ? (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ position: 'relative', display: 'inline-block' }}>
                <div style={{ background: '#e0e7ff', width: 88, height: 88, borderRadius: '50%', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  {editPhotoPreview ? (
                    <img src={editPhotoPreview} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <User size={44} color="var(--primary)" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    background: 'var(--primary)',
                    border: '2px solid #fff',
                    borderRadius: '50%',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
                  }}
                  title="Ubah Foto"
                >
                  <Camera size={16} color="#fff" />
                </button>
                <input type="file" accept="image/*" ref={fileInputRef} onChange={handlePhotoChange} style={{ display: 'none' }} />
              </div>

              {editPhotoPreview && (
                <div style={{ marginTop: '10px' }}>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    style={{
                      background: '#fee2e2',
                      border: 'none',
                      color: '#dc2626',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 14px',
                      borderRadius: '20px',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <Trash2 size={14} color="#dc2626" />
                    <span>Hapus Foto Profil</span>
                  </button>
                </div>
              )}

              <h3 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-main)', marginTop: '14px' }}>Edit Profil</h3>
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: 600, fontSize: '14px', marginBottom: '8px', display: 'block' }}>Nama Lengkap</label>
              <input
                type="text"
                className="input-field"
                placeholder="Nama Lengkap"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: 600, fontSize: '14px', marginBottom: '8px', display: 'block' }}>Email</label>
              <input
                type="email"
                className="input-field"
                placeholder="Alamat Email"
                value={editEmail}
                readOnly
                style={{
                  background: '#f3f4f6',
                  color: 'var(--text-muted)',
                  cursor: 'not-allowed',
                  border: '1px solid #e5e7eb'
                }}
              />
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label style={{ fontWeight: 600, fontSize: '14px', marginBottom: '8px', display: 'block' }}>No Telepon</label>
              <input
                type="tel"
                className="input-field"
                placeholder="Nomor Telepon"
                value={editPhoneNumber}
                onChange={(e) => setEditPhoneNumber(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '16px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn"
                onClick={handleCancel}
                disabled={saving}
                style={{ flex: 1, background: '#f3f4f6', color: 'var(--text-main)', border: '1.5px solid #e5e7eb', padding: '14px' }}
              >
                <X size={18} />
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
                style={{ flex: 1, padding: '14px' }}
              >
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" size={18} />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save size={18} />
                    <span>Simpan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col items-center">
            {/* Profile Avatar Header */}
            <div style={{ background: '#f3f4f6', width: 92, height: 92, borderRadius: '50%', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {profile.photoURL ? (
                <img src={profile.photoURL} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <User size={46} color="var(--primary)" />
              )}
            </div>

            <h2 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '28px', color: 'var(--text-main)' }}>
              {profile.name || 'Pengguna Aplikasi'}
            </h2>

            {/* 1. DATA DIRI CARD (SEPARATE) */}
            <div className="w-full flex flex-col" style={{
              marginBottom: '20px',
              background: '#f9fafb',
              padding: '20px 24px',
              borderRadius: '20px',
              border: '1px solid #e5e7eb'
            }}>
              <div className="flex items-center gap-4" style={{ paddingBottom: '16px' }}>
                <div style={{ background: '#e0e7ff', width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <User size={20} color="var(--primary)" />
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '2px', fontWeight: 500 }}>Nama Lengkap</div>
                  <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>{profile.name || '-'}</div>
                </div>
              </div>

              <div style={{ height: '1px', background: '#e5e7eb' }} />

              <div className="flex items-center gap-4" style={{ paddingTop: '16px', paddingBottom: '16px' }}>
                <div style={{ background: '#e0e7ff', width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Mail size={20} color="var(--primary)" />
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '2px', fontWeight: 500 }}>Email</div>
                  <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', wordBreak: 'break-all' }}>{profile.email || '-'}</div>
                </div>
              </div>

              <div style={{ height: '1px', background: '#e5e7eb' }} />

              <div className="flex items-center gap-4" style={{ paddingTop: '16px' }}>
                <div style={{ background: '#e0e7ff', width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Phone size={20} color="var(--primary)" />
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '2px', fontWeight: 500 }}>No Telepon</div>
                  <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>{profile.phoneNumber || '-'}</div>
                </div>
              </div>
            </div>

            {/* 2. MENU DROPLISTS CARD (BOT TELEGRAM + PENGATURAN AKUN COMBINED) */}
            <div className="w-full flex flex-col" style={{
              marginBottom: '24px',
              background: '#ffffff',
              borderRadius: '20px',
              border: '1px solid #e5e7eb',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.04)',
              overflow: 'hidden'
            }}>
              {/* Admin Only: Monitoring Akun & Aktivitas */}
              {isAdminUser(user) && (
                <>
                  <div
                    className="flex items-center justify-between cursor-pointer select-none"
                    onClick={() => navigate('/admin')}
                    style={{
                      padding: '18px 20px',
                      background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.06) 0%, rgba(99, 102, 241, 0.02) 100%)',
                      transition: 'background 0.2s'
                    }}
                  >
                    <div className="flex items-center gap-4">
                      <div style={{
                        background: 'linear-gradient(135deg, var(--primary) 0%, #3730a3 100%)',
                        width: 42,
                        height: 42,
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ffffff',
                        flexShrink: 0,
                        boxShadow: '0 4px 10px rgba(79, 70, 229, 0.25)'
                      }}>
                        <Users size={20} />
                      </div>
                      <div style={{ textAlign: 'left' }}>
                        <div className="flex items-center gap-2">
                          <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Monitoring Akun</span>
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: '#e0e7ff',
                            color: 'var(--primary)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em'
                          }}>Admin</span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Semua akun terdaftar & aktivitas terbaru</div>
                      </div>
                    </div>
                    <ChevronRight size={18} color="var(--primary)" />
                  </div>

                  <div style={{ height: '1px', background: '#e5e7eb', margin: '0 20px' }} />
                </>
              )}

              {/* Bot Telegram Dropdown Row */}
              <div
                className="flex items-center justify-between cursor-pointer select-none"
                onClick={() => setShowTelegramDrop(!showTelegramDrop)}
                style={{ padding: '18px 20px', background: showTelegramDrop ? '#f8fafc' : 'transparent', transition: 'background 0.2s' }}
              >
                <div className="flex items-center gap-4">
                  <div style={{
                    background: profile.telegramId ? 'linear-gradient(135deg, #37aee2 0%, #1e96c8 100%)' : '#e0f2fe',
                    width: 42,
                    height: 42,
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: profile.telegramId ? '#fff' : '#0284c7',
                    flexShrink: 0
                  }}>
                    <MessageCircle size={20} />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Bot Telegram</div>
                    <div style={{ fontSize: '12px', fontWeight: 500, color: profile.telegramId ? '#059669' : '#6b7280' }}>
                      {profile.telegramId ? '● Terhubung' : 'Belum Terhubung'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {profile.telegramId && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleToggleTelegram(); }}
                      style={{
                        background: profile.telegramEnabled ? '#fee2e2' : '#d1fae5',
                        color: profile.telegramEnabled ? 'var(--danger)' : 'var(--success)',
                        border: 'none',
                        padding: '6px 12px',
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Power size={13} />
                      {profile.telegramEnabled ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  )}
                  {showTelegramDrop ? <ChevronUp size={18} color="var(--text-muted)" /> : <ChevronDown size={18} color="var(--text-muted)" />}
                </div>
              </div>

              {/* Telegram Dropdown Content */}
              {showTelegramDrop && (
                <div className="animate-fade-in" style={{ padding: '0 20px 20px', background: '#ffffff' }}>
                  {!profile.telegramId ? (
                    <div>
                      <p style={{ fontSize: '13px', color: '#6b7280', marginBottom: '16px', lineHeight: 1.6, textAlign: 'left' }}>
                        Hubungkan akun Anda dengan Bot Telegram untuk mencatat pengeluaran & pemasukan secara instan lewat chat.
                      </p>
                      <button
                        className="btn btn-primary btn-block"
                        onClick={handleConnectTelegram}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          justifyContent: 'center',
                          padding: '12px',
                          borderRadius: '12px',
                          fontSize: '14px',
                          fontWeight: 600,
                          background: 'linear-gradient(135deg, #37aee2 0%, #1e96c8 100%)',
                          border: 'none',
                          color: '#ffffff'
                        }}
                      >
                        <MessageCircle size={18} />
                        Hubungkan Telegram
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {profile.telegramEnabled ? (
                        <>
                          <button
                            onClick={() => window.open(`https://t.me/${import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'myfeenotesbot'}`, '_blank')}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              justifyContent: 'center',
                              padding: '12px',
                              borderRadius: '12px',
                              fontSize: '14px',
                              fontWeight: 600,
                              background: 'linear-gradient(135deg, #37aee2 0%, #1e96c8 100%)',
                              color: '#ffffff',
                              border: 'none',
                              cursor: 'pointer',
                              width: '100%'
                            }}
                          >
                            <MessageCircle size={18} />
                            Buka Bot Telegram (@myfeenotesbot)
                          </button>

                          <div style={{
                            background: '#f8fafc',
                            borderRadius: '12px',
                            padding: '14px',
                            border: '1px dashed #e2e8f0',
                            textAlign: 'left'
                          }}>
                            <div className="flex items-center gap-2" style={{ marginBottom: '8px' }}>
                              <Info size={15} color="#0f766e" />
                              <span style={{ fontSize: '13px', color: '#0f766e', fontWeight: 600 }}>Petunjuk Penggunaan Bot:</span>
                            </div>
                            <ul style={{
                              margin: 0,
                              paddingLeft: '18px',
                              fontSize: '12px',
                              color: '#475569',
                              lineHeight: 1.7
                            }}>
                              <li style={{ marginBottom: '4px' }}>Ketik <code style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>/masuk 50000 Sallary</code><br />untuk input pemasukan.</li>
                              <li>Ketik <code style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>/keluar 25000 Operasional</code><br />untuk input pengeluaran.</li>
                            </ul>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-start gap-3" style={{
                          background: '#fffbeb',
                          borderRadius: '12px',
                          padding: '14px',
                          border: '1px solid #fef3c7',
                          color: '#b45309',
                          fontSize: '13px',
                          lineHeight: 1.5,
                          textAlign: 'left'
                        }}>
                          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                          <div>
                            <strong style={{ display: 'block', marginBottom: '2px', fontWeight: 600 }}>Bot Telegram Dinonaktifkan</strong>
                            Aktifkan kembali bot untuk mencatat transaksi secara otomatis dari Telegram.
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div style={{ height: '1px', background: '#e5e7eb', margin: '0 20px' }} />

              {/* Pengaturan Akun Dropdown Row */}
              <div
                className="flex items-center justify-between cursor-pointer select-none"
                onClick={() => setShowAccountSettings(!showAccountSettings)}
                style={{ padding: '18px 20px', background: showAccountSettings ? '#f8fafc' : 'transparent', transition: 'background 0.2s' }}
              >
                <div className="flex items-center gap-4">
                  <div style={{ background: '#e0e7ff', width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Settings size={20} color="var(--primary)" />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Pengaturan Akun</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Edit profil & ubah password</div>
                  </div>
                </div>
                {showAccountSettings ? <ChevronUp size={18} color="var(--text-muted)" /> : <ChevronDown size={18} color="var(--text-muted)" />}
              </div>

              {/* Account Settings Dropdown Content */}
              {showAccountSettings && (
                <div className="animate-fade-in" style={{ padding: '0 20px 20px', background: '#ffffff', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <button
                      className="btn btn-primary btn-block"
                      onClick={handleEdit}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center', padding: '12px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, width: '100%' }}
                    >
                      <Edit2 size={16} />
                      Edit Profil
                    </button>

                    <button
                      className="btn btn-block"
                      onClick={() => { setShowChangePassword(!showChangePassword); setPasswordSuccess(false); setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); }}
                      style={{ background: '#e0e7ff', color: 'var(--primary)', border: '1.5px solid #c7d2fe', display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center', padding: '12px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, width: '100%' }}
                    >
                      <Lock size={16} />
                      Ubah Password
                    </button>
                  </div>

                  {/* Change Password Form */}
                  {showChangePassword && (
                    <div className="animate-slide-up" style={{ background: '#f9fafb', padding: '18px', borderRadius: '14px', border: '1px solid #e5e7eb', marginTop: '4px' }}>
                      {passwordSuccess ? (
                        <div className="flex flex-col items-center gap-2" style={{ padding: '16px 0' }}>
                          <CheckCircle size={36} color="#10b981" />
                          <p style={{ fontWeight: 600, color: '#10b981', fontSize: '14px' }}>Password berhasil diubah!</p>
                        </div>
                      ) : (
                        <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          <h4 style={{ fontWeight: 700, fontSize: '14px', margin: 0, color: 'var(--text-main)' }}>Form Ubah Password</h4>

                          <div>
                            <label style={{ fontWeight: 600, fontSize: '12px', marginBottom: '4px', display: 'block', color: 'var(--text-main)' }}>Password Lama</label>
                            <div style={{ position: 'relative' }}>
                              <input
                                type={showCurrentPw ? 'text' : 'password'}
                                className="input-field"
                                placeholder="Masukkan password lama"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required
                                style={{ paddingRight: '40px', fontSize: '13px' }}
                              />
                              <button type="button" onClick={() => setShowCurrentPw(!showCurrentPw)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--text-muted)' }}>
                                {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                          </div>

                          <div>
                            <label style={{ fontWeight: 600, fontSize: '12px', marginBottom: '4px', display: 'block', color: 'var(--text-main)' }}>Password Baru</label>
                            <div style={{ position: 'relative' }}>
                              <input
                                type={showNewPw ? 'text' : 'password'}
                                className="input-field"
                                placeholder="Minimal 6 karakter"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
                                minLength={6}
                                style={{ paddingRight: '40px', fontSize: '13px' }}
                              />
                              <button type="button" onClick={() => setShowNewPw(!showNewPw)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--text-muted)' }}>
                                {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                          </div>

                          <div>
                            <label style={{ fontWeight: 600, fontSize: '12px', marginBottom: '4px', display: 'block', color: 'var(--text-main)' }}>Konfirmasi Password Baru</label>
                            <div style={{ position: 'relative' }}>
                              <input
                                type={showConfirmPw ? 'text' : 'password'}
                                className="input-field"
                                placeholder="Ulangi password baru"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                required
                                minLength={6}
                                style={{ paddingRight: '40px', fontSize: '13px' }}
                              />
                              <button type="button" onClick={() => setShowConfirmPw(!showConfirmPw)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--text-muted)' }}>
                                {showConfirmPw ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                            {confirmPassword && newPassword !== confirmPassword && (
                              <p style={{ color: 'var(--danger)', fontSize: '12px', marginTop: '4px' }}>Password tidak cocok</p>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => setShowChangePassword(false)}
                              disabled={changingPassword}
                              style={{ flex: 1, background: '#fff', color: 'var(--text-main)', border: '1.5px solid #e5e7eb', padding: '10px', borderRadius: '10px', fontWeight: 600, fontSize: '13px' }}
                            >
                              Batal
                            </button>
                            <button
                              type="submit"
                              className="btn btn-primary"
                              disabled={changingPassword || !currentPassword || !newPassword || !confirmPassword || newPassword !== confirmPassword}
                              style={{ flex: 1, padding: '10px', borderRadius: '10px', fontWeight: 600, fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                            >
                              {changingPassword ? (
                                <>
                                  <Loader2 className="animate-spin" size={15} />
                                  <span>Mengubah...</span>
                                </>
                              ) : (
                                <>
                                  <Lock size={15} />
                                  <span>Simpan</span>
                                </>
                              )}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div style={{ height: '1px', background: '#e5e7eb', margin: '0 20px' }} />

              {/* Kritik dan Saran Row */}
              <div
                className="flex items-center justify-between cursor-pointer select-none"
                onClick={() => setShowFeedbackDrop(!showFeedbackDrop)}
                style={{ padding: '18px 20px', background: showFeedbackDrop ? '#f8fafc' : 'transparent', transition: 'background 0.2s' }}
              >
                <div className="flex items-center gap-4">
                  <div style={{ background: '#dcfce7', width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <MessageSquare size={20} color="#16a34a" />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Kritik dan Saran</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Hubungi via WhatsApp</div>
                  </div>
                </div>
                {showFeedbackDrop ? <ChevronUp size={18} color="var(--text-muted)" /> : <ChevronDown size={18} color="var(--text-muted)" />}
              </div>

              {/* Kritik & Saran Dropdown Content */}
              {showFeedbackDrop && (
                <div className="animate-fade-in" style={{ padding: '0 20px 20px', background: '#ffffff' }}>
                  <p style={{ fontSize: '13px', color: '#6b7280', marginBottom: '16px', lineHeight: 1.6, textAlign: 'left' }}>
                    Punya ide fitur baru, menemukan bug, atau sekadar ingin memberikan masukan? Jangan ragu untuk menghubungi kami!
                  </p>
                  <button
                    className="btn btn-primary btn-block"
                    onClick={() => window.open('https://wa.me/6289685566888', '_blank')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      justifyContent: 'center',
                      padding: '12px',
                      borderRadius: '12px',
                      fontSize: '14px',
                      fontWeight: 600,
                      background: '#16a34a',
                      color: '#ffffff',
                      border: 'none',
                      cursor: 'pointer',
                      width: '100%'
                    }}
                  >
                    <MessageSquare size={18} />
                    Hubungi via WhatsApp
                  </button>
                </div>
              )}

              <div style={{ height: '1px', background: '#e5e7eb', margin: '0 20px' }} />

              {/* Bagikan Aplikasi Row */}
              <div
                className="flex items-center justify-between cursor-pointer select-none"
                onClick={() => setShowShareDrop(!showShareDrop)}
                style={{ padding: '18px 20px', background: showShareDrop ? '#f8fafc' : 'transparent', transition: 'background 0.2s' }}
              >
                <div className="flex items-center gap-4">
                  <div style={{ background: '#fef3c7', width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Share2 size={20} color="#d97706" />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Bagikan Aplikasi</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>WhatsApp, Instagram, Threads &amp; Telegram</div>
                  </div>
                </div>
                {showShareDrop ? <ChevronUp size={18} color="var(--text-muted)" /> : <ChevronDown size={18} color="var(--text-muted)" />}
              </div>

              {/* Bagikan Aplikasi Dropdown Content */}
              {showShareDrop && (
                <div className="animate-fade-in" style={{ padding: '0 20px 20px', background: '#ffffff' }}>
                  {/* Link Preview Card */}
                  <div
                    style={{
                      border: '1px solid #e5e7eb',
                      borderRadius: '16px',
                      overflow: 'hidden',
                      background: '#f8fafc',
                      marginBottom: '12px',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ width: '100%', aspectRatio: '1200 / 630', background: '#1e1b4b' }}>
                      <img
                        src={shareMeta.localPreviewImage}
                        alt={shareMeta.title}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </div>
                    <div style={{ padding: '12px 14px', background: '#ffffff' }}>
                      <div className="flex items-center gap-1" style={{ fontSize: '11px', color: '#4f46e5', fontWeight: 600, marginBottom: '3px' }}>
                        <Globe size={11} />
                        <span>{shareMeta.domain}</span>
                      </div>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#111827', lineHeight: 1.35, marginBottom: '4px' }}>
                        {shareMeta.title}
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280', lineHeight: 1.45 }}>
                        {shareMeta.description}
                      </div>
                    </div>
                  </div>

                  {/* Primary Share Buttons: Story WA / Story IG / Threads */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '8px' }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setShareModalPlatform('whatsapp');
                        setShareModalOpen(true);
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px',
                        padding: '11px 6px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: '#dcfce7',
                        color: '#15803d',
                        border: '1px solid #bbf7d0',
                      }}
                    >
                      <FaWhatsapp size={18} />
                      <span>Story WA</span>
                    </button>

                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setShareModalPlatform('instagram');
                        setShareModalOpen(true);
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px',
                        padding: '11px 6px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: 'linear-gradient(135deg, rgba(245,133,41,0.14) 0%, rgba(221,42,123,0.16) 55%, rgba(129,52,175,0.14) 100%)',
                        color: '#be185d',
                        border: '1px solid #fbcfe8',
                      }}
                    >
                      <FaInstagram size={18} />
                      <span>Story IG</span>
                    </button>

                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setShareModalPlatform('threads');
                        setShareModalOpen(true);
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px',
                        padding: '11px 6px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: 700,
                        background: '#f3f4f6',
                        color: '#111827',
                        border: '1px solid #d1d5db',
                      }}
                    >
                      <FaThreads size={18} />
                      <span>Threads</span>
                    </button>
                  </div>

                  {/* Quick Direct Links */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => window.open(buildWhatsAppShareUrl(DEFAULT_SHARE_CAPTION, shareMeta.url), '_blank', 'noopener,noreferrer')}
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'center', padding: '9px 6px', borderRadius: '10px', fontSize: '12px', fontWeight: 600, background: '#f0fdf4', color: '#16a34a', border: '1px solid #dcfce7' }}
                    >
                      <MessageCircle size={14} />
                      <span>Chat WA</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => window.open(buildTelegramShareUrl(DEFAULT_SHARE_CAPTION, shareMeta.url), '_blank', 'noopener,noreferrer')}
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'center', padding: '9px 6px', borderRadius: '10px', fontSize: '12px', fontWeight: 600, background: '#e0f2fe', color: '#0284c7', border: '1px solid #bae6fd' }}
                    >
                      <Send size={14} />
                      <span>Telegram</span>
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        const copied = await copyTextToClipboard(shareMeta.url);
                        if (copied) {
                          showNotification('success', 'Tautan berhasil disalin.');
                        } else {
                          showNotification('error', 'Gagal menyalin tautan.');
                        }
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'center', padding: '9px 6px', borderRadius: '10px', fontSize: '12px', fontWeight: 600, background: '#fef3c7', color: '#d97706', border: '1px solid #fde68a' }}
                    >
                      <Link size={14} />
                      <span>Salin Link</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Logout Button */}
            <button
              className="btn btn-block"
              onClick={handleLogout}
              style={{ background: '#fee2e2', color: 'var(--danger)', border: '1.5px solid #fecaca', display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'center', padding: '16px', borderRadius: '14px', fontSize: '15px', fontWeight: 600 }}
            >
              <LogOut size={18} />
              Keluar dari Akun
            </button>
          </div>
        )}
      </div>
      {shareModalOpen && (
        <ShareAppModal
          key={shareModalPlatform}
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          initialPlatform={shareModalPlatform}
          user={user}
          onNotify={showNotification}
        />
      )}
    </div>
  );
}


