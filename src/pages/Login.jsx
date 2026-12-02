import { useState, useRef } from 'react';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, sendPasswordResetEmail, sendEmailVerification, signOut } from 'firebase/auth';
import { auth, db, storage } from '../firebase/config';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, XCircle } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { logUserActivity } from '../utils/activityLogger';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef(null);

  const navigate = useNavigate();

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setError('Ukuran file maksimal 2MB');
        return;
      }
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
      setError('');
    }
  };

  const removePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!email) {
      setError('Masukkan email Anda terlebih dahulu.');
      return;
    }
    setLoading(true);
    setError('');
    setResetEmailSent(false);

    try {
      await sendPasswordResetEmail(auth, email);
      setResetEmailSent(true);
    } catch (err) {
      console.error(err);
      if (err.code === 'auth/user-not-found') {
        setError('Email tidak terdaftar.');
      } else if (err.code === 'auth/invalid-email') {
        setError('Format email tidak valid.');
      } else {
        setError(err.message || 'Gagal mengirim link reset password.');
      }
    }
    setLoading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isRegister) {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;

        let uploadedPhotoURL = '';
        if (photoFile) {
          const options = { maxSizeMB: 1, maxWidthOrHeight: 800, useWebWorker: true };
          const compressedFile = await imageCompression(photoFile, options);
          const storageRef = ref(storage, `profiles/${user.uid}/${Date.now()}_${compressedFile.name}`);
          await uploadBytes(storageRef, compressedFile);
          uploadedPhotoURL = await getDownloadURL(storageRef);
        }

        await updateProfile(user, {
          displayName: name || 'Pengguna Aplikasi',
          photoURL: uploadedPhotoURL || ''
        });

        const nowIso = new Date().toISOString();
        await setDoc(doc(db, 'users', user.uid), {
          name: name || 'Pengguna Aplikasi',
          email: user.email || '',
          phoneNumber: phoneNumber || '',
          photoURL: uploadedPhotoURL || '',
          telegramId: '',
          telegramEnabled: false,
          createdAt: nowIso,
          lastActiveAt: nowIso
        });

        await logUserActivity(
          user,
          'register',
          `Mendaftar akun baru (${user.email || '-'})`,
          { name: name || 'Pengguna Aplikasi' },
          { userName: name || 'Pengguna Aplikasi', skipUserTouch: true }
        );

        await sendEmailVerification(user);
        await signOut(auth);

        setIsRegister(false);
        setVerificationSent(true);
        setError('');
        setLoading(false);
        return;
      } else {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        if (!userCredential.user.emailVerified) {
          await signOut(auth);
          setError('Email belum diverifikasi. Silakan periksa inbox atau folder spam Anda untuk link verifikasi atau klik Lupa Password untuk mengirim ulang link verifikasi.');
          setLoading(false);
          return;
        }
        await logUserActivity(
          userCredential.user,
          'login',
          'Masuk ke aplikasi MyFeeNotes'
        );
      }
      navigate('/');
    } catch (err) {
      console.error(err);
      if (err.code === 'auth/email-already-in-use') {
        setError('Email sudah terdaftar. Silakan login.');
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        setError('Email atau password salah.');
      } else if (err.code === 'auth/weak-password') {
        setError('Password minimal 6 karakter.');
      } else {
        setError(err.message || 'Terjadi kesalahan. Silakan coba lagi.');
      }
    }
    setLoading(false);
  };

  return (
    <div className="page-container flex items-center justify-center animate-fade-in" style={{ backgroundColor: 'var(--app-bg)', padding: '0 20px' }}>
      <div className="glass-card animate-slide-up" style={{ width: '100%', maxWidth: '400px', backgroundColor: '#ffffff', padding: '32px 24px' }}>
        <div className="text-center mb-4">
          <div style={{ width: 64, height: 64, margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <img src="/logo.png" alt="myfeenotes Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
          <h2 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '8px' }}>MyFeeNotes</h2>
          <p className="text-muted" style={{ fontSize: '14px' }}>
            {isForgotPassword ? 'Masukkan email untuk reset password' : isRegister ? 'Daftar akun baru' : 'Masuk dengan email Anda'}
          </p>
        </div>

        {resetEmailSent && (
          <div style={{
            background: '#f0fdf4',
            color: '#166534',
            padding: '12px 16px',
            borderRadius: '12px',
            fontSize: '13.5px',
            marginBottom: '16px',
            lineHeight: '1.6',
            textAlign: 'left',
            border: '1px solid #bbf7d0'
          }}>
            Link reset password telah dikirim ke email Anda. Silakan periksa inbox atau folder spam.
          </div>
        )}

        {verificationSent && (
          <div style={{
            background: '#f0fdf4',
            color: '#166534',
            padding: '12px 16px',
            borderRadius: '12px',
            fontSize: '13.5px',
            marginBottom: '16px',
            lineHeight: '1.6',
            textAlign: 'left',
            border: '1px solid #bbf7d0'
          }}>
            Pendaftaran berhasil! Link verifikasi telah dikirim ke email Anda. Harap klik link tersebut untuk verifikasi sebelum masuk.
          </div>
        )}

        {error && (
          <div style={{
            background: '#fef2f2',
            color: '#991b1b',
            padding: '12px 16px',
            borderRadius: '12px',
            fontSize: '13.5px',
            marginBottom: '16px',
            lineHeight: '1.6',
            textAlign: 'left',
            border: '1px solid #fecaca'
          }}>
            {error}
          </div>
        )}

        <form onSubmit={isForgotPassword ? handleResetPassword : handleSubmit}>
          {!isForgotPassword && isRegister && (
            <>
              <div className="input-group">
                <label>Nama Lengkap</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Nama lengkap Anda"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="input-group">
                <label>Nomor Telepon</label>
                <input
                  type="tel"
                  className="input-field"
                  placeholder="08123456789"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label>Foto Profil</label>
                {!photoPreview ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      border: '2px dashed #e5e7eb', borderRadius: '14px', padding: '16px',
                      textAlign: 'center', cursor: 'pointer', background: '#f9fafb',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px'
                    }}
                  >
                    <ImagePlus size={24} color="var(--primary)" opacity={0.7} />
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 500 }}>
                      Pilih Foto (Maks 2MB)
                    </span>
                  </div>
                ) : (
                  <div style={{ position: 'relative', borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--primary)', width: '80px', height: '80px', margin: '0 auto' }}>
                    <img src={photoPreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      onClick={removePhoto}
                      style={{
                        position: 'absolute', top: '0', right: '0', bottom: '0', left: '0',
                        background: 'rgba(0,0,0,0.5)', border: 'none',
                        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        opacity: 0, transition: 'opacity 0.2s'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.opacity = 1}
                      onMouseLeave={(e) => e.currentTarget.style.opacity = 0}
                    >
                      <XCircle size={24} color="#fff" />
                    </button>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  ref={fileInputRef}
                  onChange={handlePhotoChange}
                  style={{ display: 'none' }}
                />
              </div>
            </>
          )}
          <div className="input-group">
            <label>Email</label>
            <input
              type="email"
              className="input-field"
              placeholder="nama@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {!isForgotPassword && (
            <div className="input-group">
              <label>Password</label>
              <input
                type="password"
                className="input-field"
                placeholder="Minimal 6 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
          )}

          {!isForgotPassword && !isRegister && (
            <div style={{ textAlign: 'right', marginBottom: '16px', marginTop: '-8px' }}>
              <button
                type="button"
                style={{ background: 'transparent', color: 'var(--primary)', border: 'none', boxShadow: 'none', fontSize: '13px', cursor: 'pointer', padding: 0 }}
                onClick={() => {
                  setIsForgotPassword(true);
                  setError('');
                  setResetEmailSent(false);
                }}
              >
                Lupa password?
              </button>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={loading || !email || (!isForgotPassword && !password)}>
            {loading ? 'Memproses...' : isForgotPassword ? 'Kirim Link Reset' : isRegister ? 'Daftar' : 'Masuk'}
          </button>

          <button
            type="button"
            className="btn btn-block mt-4"
            style={{ background: 'transparent', color: 'var(--primary)', border: 'none', boxShadow: 'none' }}
            onClick={() => {
              if (isForgotPassword) {
                setIsForgotPassword(false);
                setError('');
                setResetEmailSent(false);
                setVerificationSent(false);
              } else {
                setIsRegister(!isRegister);
                setError('');
                setVerificationSent(false);
              }
            }}
          >
            {isForgotPassword ? 'Kembali ke Login' : isRegister ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}
          </button>
        </form>
      </div>
    </div>
  );
}
