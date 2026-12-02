import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useNavigate } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  Activity,
  AlertCircle,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  Calendar,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
  Loader2,
} from 'lucide-react';
import { db } from '../firebase/config';
import { ADMIN_EMAIL, isAdminUser } from '../utils/admin';
import { formatCurrencyId } from '../utils/activityLogger';

function toValidDate(value) {
  if (!value) return null;
  if (typeof value?.toDate === 'function') {
    const d = value.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getTimestampMs(value) {
  const d = toValidDate(value);
  return d ? d.getTime() : 0;
}

function formatCompactRelative(value, nowMs) {
  const d = toValidDate(value);
  if (!d) return '-';
  const diffSec = Math.max(0, Math.floor((nowMs - d.getTime()) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} hari lalu`;
  try {
    return format(d, 'dd MMM yyyy', { locale: idLocale });
  } catch {
    return '-';
  }
}

function formatDateTime(value) {
  const d = toValidDate(value);
  if (!d) return '-';
  try {
    return format(d, 'dd MMM yyyy, HH:mm', { locale: idLocale });
  } catch {
    return '-';
  }
}

function formatShortDate(value) {
  const d = toValidDate(value);
  if (!d) return '-';
  try {
    return format(d, 'dd MMM yyyy', { locale: idLocale });
  } catch {
    return '-';
  }
}

function getActionGroup(action) {
  if (action?.startsWith('transaction_')) return 'transaction';
  if (['register', 'login', 'logout', 'app_open'].includes(action)) return 'auth';
  if (action?.startsWith('category_')) return 'category';
  if (['profile_update', 'password_change', 'telegram_connect', 'telegram_toggle'].includes(action)) return 'profile';
  return 'other';
}

function getActionMeta(activity) {
  const { action, metadata } = activity;
  switch (action) {
    case 'register':
      return { label: 'Daftar Akun', bg: '#dcfce7', color: '#15803d', icon: UserPlus };
    case 'login':
      return { label: 'Login', bg: '#dbeafe', color: '#1d4ed8', icon: LogIn };
    case 'logout':
      return { label: 'Logout', bg: '#f3f4f6', color: '#4b5563', icon: LogOut };
    case 'app_open':
      return { label: 'Buka Aplikasi', bg: '#eef2ff', color: '#4338ca', icon: Eye };
    case 'transaction_create':
      if (metadata?.type === 'income') {
        return { label: 'Pemasukan', bg: '#d1fae5', color: '#059669', icon: ArrowDownCircle };
      }
      return { label: 'Pengeluaran', bg: '#fee2e2', color: '#dc2626', icon: ArrowUpCircle };
    case 'transaction_update':
      return { label: 'Edit Transaksi', bg: '#fef3c7', color: '#d97706', icon: Edit3 };
    case 'transaction_delete':
      return { label: 'Hapus Transaksi', bg: '#fee2e2', color: '#b91c1c', icon: Trash2 };
    case 'category_create':
    case 'category_update':
    case 'category_delete':
      return { label: 'Kategori', bg: '#f3e8ff', color: '#7e22ce', icon: Tag };
    case 'profile_update':
      return { label: 'Update Profil', bg: '#e0e7ff', color: '#4f46e5', icon: Settings };
    case 'password_change':
      return { label: 'Ubah Password', bg: '#ffedd5', color: '#c2410c', icon: Lock };
    case 'telegram_connect':
    case 'telegram_toggle':
      return { label: 'Bot Telegram', bg: '#e0f2fe', color: '#0284c7', icon: MessageCircle };
    default:
      return { label: 'Aktivitas', bg: '#f3f4f6', color: '#4b5563', icon: Activity };
  }
}

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Admin({ user }) {
  const navigate = useNavigate();
  const isAdmin = isAdminUser(user);

  const [rawUsers, setRawUsers] = useState([]);
  const [rawActivities, setRawActivities] = useState([]);
  const [rawTransactions, setRawTransactions] = useState([]);
  const [loadedFlags, setLoadedFlags] = useState({ users: false, activities: false, transactions: false });
  const [errorMsg, setErrorMsg] = useState('');

  const [activeTab, setActiveTab] = useState('accounts'); // 'accounts' | 'activities'
  const [accountSearch, setAccountSearch] = useState('');
  const [accountSort, setAccountSort] = useState('recent_active'); // 'recent_active' | 'newest' | 'most_tx'

  const [activitySearch, setActivitySearch] = useState('');
  const [activityUserFilter, setActivityUserFilter] = useState('all');
  const [activityGroupFilter, setActivityGroupFilter] = useState('all'); // 'all' | 'transaction' | 'auth' | 'category' | 'profile'
  const [visibleActivitiesCount, setVisibleActivitiesCount] = useState(30);

  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [modalActivitiesCount, setModalActivitiesCount] = useState(25);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isAdmin) return undefined;

    const handleSnapshotError = (label) => (err) => {
      console.error(`Admin listener (${label}) error:`, err);
      setErrorMsg('Gagal memuat sebagian data dari Firestore. Pastikan aturan akses Firestore sudah mengizinkan email admin.');
      setLoadedFlags((prev) => ({ ...prev, [label]: true }));
    };

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setRawUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setNowMs(Date.now());
        setLoadedFlags((prev) => ({ ...prev, users: true }));
      },
      handleSnapshotError('users')
    );

    const unsubActivities = onSnapshot(
      collection(db, 'activities'),
      (snap) => {
        setRawActivities(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setNowMs(Date.now());
        setLoadedFlags((prev) => ({ ...prev, activities: true }));
      },
      handleSnapshotError('activities')
    );

    const unsubTransactions = onSnapshot(
      collection(db, 'transactions'),
      (snap) => {
        setRawTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setNowMs(Date.now());
        setLoadedFlags((prev) => ({ ...prev, transactions: true }));
      },
      handleSnapshotError('transactions')
    );

    return () => {
      unsubUsers();
      unsubActivities();
      unsubTransactions();
    };
  }, [isAdmin]);

  const { accounts, accountsById, allActivities, stats } = useMemo(() => {
    const txByUser = new Map();
    rawTransactions.forEach((tx) => {
      if (!tx.userId) return;
      if (!txByUser.has(tx.userId)) txByUser.set(tx.userId, []);
      txByUser.get(tx.userId).push(tx);
    });

    const actByUser = new Map();
    rawActivities.forEach((act) => {
      if (!act.userId) return;
      if (!actByUser.has(act.userId)) actByUser.set(act.userId, []);
      actByUser.get(act.userId).push(act);
    });

    const accMap = new Map();
    rawUsers.forEach((u) => {
      accMap.set(u.id, {
        id: u.id,
        name: u.name || 'Pengguna Aplikasi',
        email: u.email || '',
        phoneNumber: u.phoneNumber || '',
        photoURL: u.photoURL || '',
        telegramId: u.telegramId || '',
        telegramEnabled: Boolean(u.telegramEnabled),
        createdAt: u.createdAt || '',
        updatedAt: u.updatedAt || '',
        lastLoginAt: u.lastLoginAt || '',
        lastActiveAt: u.lastActiveAt || '',
        isAdminAccount: Boolean(u.email && u.email.trim().toLowerCase() === ADMIN_EMAIL),
      });
    });

    const extraUids = new Set([...txByUser.keys(), ...actByUser.keys()]);
    extraUids.forEach((uid) => {
      if (accMap.has(uid)) return;
      const sampleAct = (actByUser.get(uid) || [])[0];
      accMap.set(uid, {
        id: uid,
        name: sampleAct?.userName || 'Pengguna Terdaftar',
        email: sampleAct?.userEmail || '',
        phoneNumber: '',
        photoURL: '',
        telegramId: '',
        telegramEnabled: false,
        createdAt: '',
        updatedAt: '',
        lastLoginAt: '',
        lastActiveAt: '',
        isAdminAccount: false,
      });
    });

    const loggedTxCreateIds = new Set();
    const loggedRegisterUserIds = new Set();

    const mergedActivities = rawActivities.map((act) => {
      if (act.action === 'transaction_create' && act.metadata?.transactionId) {
        loggedTxCreateIds.add(act.metadata.transactionId);
      }
      if (act.action === 'register' && act.userId) {
        loggedRegisterUserIds.add(act.userId);
      }
      const acc = accMap.get(act.userId);
      return {
        ...act,
        userName: acc?.name || act.userName || 'Pengguna Aplikasi',
        userEmail: acc?.email || act.userEmail || '',
        userPhoto: acc?.photoURL || '',
        source: act.source || 'web',
      };
    });

    rawTransactions.forEach((tx) => {
      if (!tx.userId || loggedTxCreateIds.has(tx.id)) return;
      const acc = accMap.get(tx.userId);
      const typeLabel = tx.type === 'income' ? 'pemasukan' : 'pengeluaran';
      const catLabel = tx.category ? ` (${tx.category})` : '';
      const noteLabel = tx.note ? ` • ${tx.note}` : '';
      mergedActivities.push({
        id: `hist_tx_${tx.id}`,
        userId: tx.userId,
        userName: acc?.name || 'Pengguna Aplikasi',
        userEmail: acc?.email || '',
        userPhoto: acc?.photoURL || '',
        action: 'transaction_create',
        description: `Mencatat ${typeLabel} ${formatCurrencyId(tx.amount)}${catLabel}${noteLabel}`,
        metadata: {
          transactionId: tx.id,
          type: tx.type,
          amount: Number(tx.amount) || 0,
          category: tx.category || '',
          note: tx.note || '',
        },
        source: 'history',
        createdAt: tx.createdAt || tx.date || '',
      });
    });

    accMap.forEach((acc) => {
      if (acc.createdAt && !loggedRegisterUserIds.has(acc.id)) {
        mergedActivities.push({
          id: `hist_reg_${acc.id}`,
          userId: acc.id,
          userName: acc.name,
          userEmail: acc.email,
          userPhoto: acc.photoURL,
          action: 'register',
          description: `Mendaftar akun baru${acc.email ? ` (${acc.email})` : ''}`,
          metadata: {},
          source: 'history',
          createdAt: acc.createdAt,
        });
      }
    });

    mergedActivities.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));

    const mergedByUser = new Map();
    mergedActivities.forEach((act) => {
      if (!act.userId) return;
      if (!mergedByUser.has(act.userId)) mergedByUser.set(act.userId, []);
      mergedByUser.get(act.userId).push(act);
    });

    const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
    let activeLast7Days = 0;
    let telegramConnectedCount = 0;

    const enrichedAccounts = Array.from(accMap.values()).map((acc) => {
      const userTxs = txByUser.get(acc.id) || [];
      const userActs = mergedByUser.get(acc.id) || [];

      const incomeCount = userTxs.filter((t) => t.type === 'income').length;
      const expenseCount = userTxs.filter((t) => t.type === 'expense').length;

      const candidateTimestamps = [
        acc.lastActiveAt,
        acc.lastLoginAt,
        acc.updatedAt,
        acc.createdAt,
        ...userActs.slice(0, 3).map((a) => a.createdAt),
      ].filter(Boolean);

      let latestIso = '';
      let latestMs = 0;
      candidateTimestamps.forEach((ts) => {
        const ms = getTimestampMs(ts);
        if (ms > latestMs) {
          latestMs = ms;
          latestIso = ts;
        }
      });

      let registeredIso = acc.createdAt;
      if (!registeredIso && userTxs.length > 0) {
        let minMs = Infinity;
        userTxs.forEach((t) => {
          const ts = t.createdAt || t.date;
          const ms = getTimestampMs(ts);
          if (ms > 0 && ms < minMs) {
            minMs = ms;
            registeredIso = ts;
          }
        });
      }

      if (latestMs >= sevenDaysAgo) {
        activeLast7Days += 1;
      }
      if (acc.telegramId && acc.telegramEnabled) {
        telegramConnectedCount += 1;
      }

      return {
        ...acc,
        registeredAt: registeredIso || '',
        computedLastActiveAt: latestIso,
        computedLastActiveMs: latestMs,
        txCount: userTxs.length,
        incomeCount,
        expenseCount,
        activityCount: userActs.length,
        recentActivities: userActs,
      };
    });

    const enrichedById = new Map(enrichedAccounts.map((a) => [a.id, a]));

    return {
      accounts: enrichedAccounts,
      accountsById: enrichedById,
      allActivities: mergedActivities,
      stats: {
        totalAccounts: enrichedAccounts.length,
        activeLast7Days,
        totalTransactions: rawTransactions.length,
        telegramConnectedCount,
      },
    };
  }, [rawUsers, rawActivities, rawTransactions, nowMs]);

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    const list = accounts.filter((acc) => {
      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        (acc.phoneNumber || '').toLowerCase().includes(q) ||
        acc.id.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (accountSort === 'newest') {
        return getTimestampMs(b.registeredAt) - getTimestampMs(a.registeredAt);
      }
      if (accountSort === 'most_tx') {
        return b.txCount - a.txCount || b.computedLastActiveMs - a.computedLastActiveMs;
      }
      return b.computedLastActiveMs - a.computedLastActiveMs;
    });
  }, [accounts, accountSearch, accountSort]);

  const filteredActivities = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    return allActivities.filter((act) => {
      if (activityUserFilter !== 'all' && act.userId !== activityUserFilter) {
        return false;
      }
      if (activityGroupFilter !== 'all' && getActionGroup(act.action) !== activityGroupFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (act.description || '').toLowerCase().includes(q) ||
        (act.userName || '').toLowerCase().includes(q) ||
        (act.userEmail || '').toLowerCase().includes(q) ||
        (act.metadata?.note || '').toLowerCase().includes(q) ||
        (act.metadata?.category || '').toLowerCase().includes(q)
      );
    });
  }, [allActivities, activityUserFilter, activityGroupFilter, activitySearch]);

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  const isLoading = !loadedFlags.users || !loadedFlags.activities || !loadedFlags.transactions;
  const selectedAccount = selectedAccountId ? accountsById.get(selectedAccountId) || null : null;

  const openAccountModal = (accountId) => {
    setSelectedAccountId(accountId);
    setModalActivitiesCount(25);
  };

  return (
    <div className="page-container animate-fade-in">
      {/* Header */}
      <div className="header-title" style={{ marginBottom: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            style={{
              background: '#ffffff',
              border: '1px solid #e5e7eb',
              borderRadius: '12px',
              width: 38,
              height: 38,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-main)',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              flexShrink: 0,
            }}
            aria-label="Kembali"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 700, lineHeight: 1.2 }}>Panel Admin</div>
            <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)', marginTop: '2px' }}>
              Monitoring Akun &amp; Aktivitas
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 10px',
            borderRadius: '999px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#047857',
            fontSize: '11px',
            fontWeight: 700,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#10b981',
              display: 'inline-block',
            }}
          />
          <span>Live</span>
        </div>
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            marginBottom: '16px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            padding: '12px 14px',
            borderRadius: '14px',
            fontSize: '13px',
            lineHeight: 1.5,
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Summary KPI Card */}
      <div
        className="glass-card"
        style={{
          marginBottom: '18px',
          background: 'linear-gradient(135deg, var(--primary) 0%, #3730a3 100%)',
          color: '#ffffff',
          border: 'none',
          boxShadow: '0 10px 28px rgba(79, 70, 229, 0.28)',
          padding: '20px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <div style={{ fontSize: '13px', opacity: 0.85, fontWeight: 500 }}>Total Akun Terdaftar</div>
          <div
            style={{
              fontSize: '11px',
              background: 'rgba(255,255,255,0.18)',
              padding: '3px 9px',
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontWeight: 600,
            }}
          >
            <ShieldCheck size={12} />
            <span>Admin Only</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '16px' }}>
          <span style={{ fontSize: '34px', fontWeight: 700, lineHeight: 1.1 }}>
            {isLoading ? '...' : stats.totalAccounts.toLocaleString('id-ID')}
          </span>
          <span style={{ fontSize: '14px', fontWeight: 500, opacity: 0.85 }}>akun</span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            background: 'rgba(255,255,255,0.12)',
            borderRadius: '12px',
            padding: '10px 4px',
          }}
        >
          <div style={{ padding: '0 10px' }}>
            <div style={{ fontSize: '11px', opacity: 0.8 }}>Aktif 7 Hari</div>
            <div style={{ fontSize: '17px', fontWeight: 700, marginTop: '2px' }}>
              {isLoading ? '-' : stats.activeLast7Days}
            </div>
          </div>
          <div style={{ padding: '0 10px', borderLeft: '1px solid rgba(255,255,255,0.18)' }}>
            <div style={{ fontSize: '11px', opacity: 0.8 }}>Transaksi</div>
            <div style={{ fontSize: '17px', fontWeight: 700, marginTop: '2px' }}>
              {isLoading ? '-' : stats.totalTransactions.toLocaleString('id-ID')}
            </div>
          </div>
          <div style={{ padding: '0 10px', borderLeft: '1px solid rgba(255,255,255,0.18)' }}>
            <div style={{ fontSize: '11px', opacity: 0.8 }}>Bot Telegram</div>
            <div style={{ fontSize: '17px', fontWeight: 700, marginTop: '2px' }}>
              {isLoading ? '-' : stats.telegramConnectedCount}
            </div>
          </div>
        </div>
      </div>

      {/* Main Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px',
          marginBottom: '14px',
        }}
      >
        {[
          { key: 'accounts', label: `Daftar Akun`, count: accounts.length, icon: Users },
          { key: 'activities', label: `Aktivitas`, count: allActivities.length, icon: Activity },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          const TabIcon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              style={{
                height: '44px',
                padding: '0 12px',
                borderRadius: '12px',
                border: isActive ? '1.5px solid var(--primary)' : '1.5px solid #e5e7eb',
                background: isActive ? '#eef2ff' : '#ffffff',
                color: isActive ? 'var(--primary)' : 'var(--text-muted)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                transition: 'all 0.2s ease',
                boxShadow: isActive ? '0 2px 8px rgba(79, 70, 229, 0.12)' : '0 1px 2px rgba(0,0,0,0.02)',
              }}
            >
              <TabIcon size={15} />
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '1px 7px',
                  borderRadius: '999px',
                  background: isActive ? 'var(--primary)' : '#f3f4f6',
                  color: isActive ? '#ffffff' : 'var(--text-muted)',
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div
          className="glass-card"
          style={{
            padding: '48px 20px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
        >
          <Loader2 className="animate-spin" size={28} color="var(--primary)" />
          <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 500 }}>
            Memuat data akun &amp; aktivitas...
          </span>
        </div>
      ) : activeTab === 'accounts' ? (
        /* TAB 1: REGISTERED ACCOUNTS */
        <div className="animate-fade-in">
          {/* Search & Sort Controls (clean flat layout) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                type="text"
                className="input-field"
                placeholder="Cari nama, email, atau no. HP..."
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                style={{
                  height: '42px',
                  padding: '0 34px 0 38px',
                  fontSize: '13.5px',
                  borderRadius: '12px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
                }}
              />
              {accountSearch && (
                <button
                  type="button"
                  onClick={() => setAccountSearch('')}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--text-muted)',
                    padding: '4px',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              {[
                { key: 'recent_active', label: 'Terbaru Aktif' },
                { key: 'newest', label: 'Terbaru Daftar' },
                { key: 'most_tx', label: 'Terbanyak Tx' },
              ].map((opt) => {
                const isSelected = accountSort === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setAccountSort(opt.key)}
                    style={{
                      height: '34px',
                      padding: '0 8px',
                      borderRadius: '10px',
                      border: isSelected ? '1.5px solid var(--primary)' : '1px solid #e5e7eb',
                      background: isSelected ? '#eef2ff' : '#ffffff',
                      color: isSelected ? 'var(--primary)' : 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Account Cards */}
          {filteredAccounts.length === 0 ? (
            <div className="glass-card text-center" style={{ padding: '40px 20px', color: 'var(--text-muted)' }}>
              <Users size={34} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
              <div style={{ fontSize: '14px', fontWeight: 600 }}>Tidak ada akun ditemukan</div>
              <div style={{ fontSize: '12.5px', marginTop: '4px' }}>Coba ubah kata kunci pencarian Anda.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredAccounts.map((acc) => (
                <div
                  key={acc.id}
                  onClick={() => openAccountModal(acc.id)}
                  style={{
                    padding: '14px 16px',
                    cursor: 'pointer',
                    background: '#ffffff',
                    borderRadius: '16px',
                    border: '1px solid #e5e7eb',
                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                  }}
                >
                  {/* Top Row: Avatar + Identity + Tx Pill & Chevron */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: '50%',
                          background: '#e0e7ff',
                          color: 'var(--primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '14px',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {acc.photoURL ? (
                          <img
                            src={acc.photoURL}
                            alt={acc.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          getInitials(acc.name, acc.email)
                        )}
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              fontSize: '14.5px',
                              fontWeight: 700,
                              color: 'var(--text-main)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {acc.name}
                          </span>
                          {acc.isAdminAccount && (
                            <span
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: '999px',
                                background: '#eef2ff',
                                color: 'var(--primary)',
                                flexShrink: 0,
                              }}
                            >
                              ADMIN
                            </span>
                          )}
                          {acc.telegramId && acc.telegramEnabled && (
                            <span
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 600,
                                padding: '2px 6px',
                                borderRadius: '999px',
                                background: '#e0f2fe',
                                color: '#0284c7',
                                flexShrink: 0,
                              }}
                            >
                              TG
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: '12.5px',
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            marginTop: '2px',
                          }}
                        >
                          {acc.email || 'Email tidak tersedia'}
                        </div>
                        {acc.phoneNumber && (
                          <div style={{ fontSize: '11.5px', color: '#9ca3af', marginTop: '1px' }}>
                            {acc.phoneNumber}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span
                        style={{
                          background: '#f3f4f6',
                          color: 'var(--text-main)',
                          padding: '4px 9px',
                          borderRadius: '8px',
                          fontWeight: 600,
                          fontSize: '11.5px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {acc.txCount} tx
                      </span>
                      <ChevronRight size={16} color="#9ca3af" />
                    </div>
                  </div>

                  {/* Bottom Row: Fixed 2-column Metadata */}
                  <div
                    style={{
                      marginTop: '12px',
                      paddingTop: '10px',
                      borderTop: '1px solid #f3f4f6',
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '8px',
                      fontSize: '11.5px',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                      <Calendar size={12} style={{ flexShrink: 0, opacity: 0.75 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        Daftar {formatShortDate(acc.registeredAt)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '5px', minWidth: 0 }}>
                      <Clock size={12} style={{ flexShrink: 0, opacity: 0.75 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        Aktif {formatCompactRelative(acc.computedLastActiveAt, nowMs)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* TAB 2: GLOBAL RECENT ACTIVITIES */
        <div className="animate-fade-in">
          {/* Activity Filters (clean flat layout) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                />
                <input
                  type="text"
                  className="input-field"
                  placeholder="Cari aktivitas..."
                  value={activitySearch}
                  onChange={(e) => {
                    setActivitySearch(e.target.value);
                    setVisibleActivitiesCount(30);
                  }}
                  style={{
                    height: '42px',
                    padding: '0 28px 0 34px',
                    fontSize: '13px',
                    borderRadius: '12px',
                  }}
                />
                {activitySearch && (
                  <button
                    type="button"
                    onClick={() => setActivitySearch('')}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      padding: '2px',
                      display: 'flex',
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <select
                className="input-field"
                value={activityUserFilter}
                onChange={(e) => {
                  setActivityUserFilter(e.target.value);
                  setVisibleActivitiesCount(30);
                }}
                style={{
                  height: '42px',
                  padding: '0 28px 0 11px',
                  fontSize: '13px',
                  borderRadius: '12px',
                  backgroundPosition: 'right 9px center',
                  backgroundSize: '14px',
                }}
              >
                <option value="all">Semua Akun ({accounts.length})</option>
                {accounts
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="hide-scrollbar" style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
              {[
                { key: 'all', label: 'Semua' },
                { key: 'transaction', label: 'Transaksi' },
                { key: 'auth', label: 'Login & Akun' },
                { key: 'category', label: 'Kategori' },
                { key: 'profile', label: 'Profil & Bot' },
              ].map((grp) => {
                const isSelected = activityGroupFilter === grp.key;
                return (
                  <button
                    key={grp.key}
                    type="button"
                    onClick={() => {
                      setActivityGroupFilter(grp.key);
                      setVisibleActivitiesCount(30);
                    }}
                    style={{
                      height: '32px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: isSelected ? '1.5px solid var(--primary)' : '1px solid #e5e7eb',
                      background: isSelected ? '#eef2ff' : '#ffffff',
                      color: isSelected ? 'var(--primary)' : 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {grp.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Activity Timeline */}
          {filteredActivities.length === 0 ? (
            <div className="glass-card text-center" style={{ padding: '40px 20px', color: 'var(--text-muted)' }}>
              <Activity size={34} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
              <div style={{ fontSize: '14px', fontWeight: 600 }}>Belum ada aktivitas</div>
              <div style={{ fontSize: '12.5px', marginTop: '4px' }}>
                Aktivitas pengguna akan muncul secara real-time di sini.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredActivities.slice(0, visibleActivitiesCount).map((act) => {
                const meta = getActionMeta(act);
                const ActionIcon = meta.icon;
                return (
                  <div
                    key={act.id}
                    style={{
                      padding: '14px 16px',
                      background: '#ffffff',
                      borderRadius: '16px',
                      border: '1px solid #e5e7eb',
                      boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '10px',
                          background: meta.bg,
                          color: meta.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: '1px',
                        }}
                      >
                        <ActionIcon size={17} />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: meta.bg,
                                color: meta.color,
                              }}
                            >
                              {meta.label}
                            </span>
                            {act.source === 'telegram' && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 600,
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: '#e0f2fe',
                                  color: '#0284c7',
                                }}
                              >
                                Telegram
                              </span>
                            )}
                            {act.source === 'history' && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 600,
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: '#f3f4f6',
                                  color: '#6b7280',
                                }}
                              >
                                Riwayat
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '11px', color: '#9ca3af', whiteSpace: 'nowrap' }}>
                            {formatCompactRelative(act.createdAt, nowMs)}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: 'var(--text-main)',
                            lineHeight: 1.4,
                            wordBreak: 'break-word',
                          }}
                        >
                          {act.description}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            marginTop: '8px',
                            paddingTop: '8px',
                            borderTop: '1px solid #f3f4f6',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => openAccountModal(act.userId)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: 0,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              cursor: 'pointer',
                              minWidth: 0,
                              flex: 1,
                              textAlign: 'left',
                            }}
                          >
                            <User size={12} color="var(--primary)" style={{ flexShrink: 0 }} />
                            <span
                              style={{
                                fontSize: '11.5px',
                                fontWeight: 600,
                                color: 'var(--text-main)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {act.userName}
                            </span>
                          </button>

                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {formatDateTime(act.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredActivities.length > visibleActivitiesCount && (
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => setVisibleActivitiesCount((prev) => prev + 30)}
                  style={{
                    background: '#ffffff',
                    color: 'var(--primary)',
                    border: '1.5px solid #c7d2fe',
                    padding: '12px',
                    fontSize: '13px',
                  }}
                >
                  Muat Lebih Banyak ({filteredActivities.length - visibleActivitiesCount} tersisa)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Account Detail & User Recent Activities Modal */}
      {selectedAccount &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(15, 23, 42, 0.55)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedAccountId(null);
            }}
          >
            <div
              className="animate-slide-up"
              style={{
                background: '#ffffff',
                width: '100%',
                maxWidth: '480px',
                borderTopLeftRadius: '24px',
                borderTopRightRadius: '24px',
                padding: '22px 20px 28px',
                maxHeight: '88vh',
                overflowY: 'auto',
              }}
            >
              {/* Modal Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--text-main)' }}>
                  Detail Akun &amp; Aktivitas
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedAccountId(null)}
                  style={{
                    background: '#f3f4f6',
                    border: 'none',
                    borderRadius: '50%',
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                  aria-label="Tutup"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Account Profile Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  marginBottom: '14px',
                  background: '#f9fafb',
                  padding: '14px',
                  borderRadius: '16px',
                  border: '1px solid #e5e7eb',
                }}
              >
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    background: '#e0e7ff',
                    color: 'var(--primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '17px',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {selectedAccount.photoURL ? (
                    <img
                      src={selectedAccount.photoURL}
                      alt={selectedAccount.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    getInitials(selectedAccount.name, selectedAccount.email)
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '15.5px', fontWeight: 700, color: 'var(--text-main)' }}>
                      {selectedAccount.name}
                    </span>
                    {selectedAccount.isAdminAccount && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: '999px',
                          background: '#e0e7ff',
                          color: 'var(--primary)',
                        }}
                      >
                        ADMIN
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '3px', wordBreak: 'break-all' }}>
                    <Mail size={12} style={{ flexShrink: 0 }} />
                    <span>{selectedAccount.email || '-'}</span>
                  </div>
                  {selectedAccount.phoneNumber && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      <Phone size={12} style={{ flexShrink: 0 }} />
                      <span>{selectedAccount.phoneNumber}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Account Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                  marginBottom: '18px',
                }}
              >
                <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '12px', border: '1px solid #f3f4f6' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tanggal Daftar</div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)', marginTop: '3px' }}>
                    {formatShortDate(selectedAccount.registeredAt)}
                  </div>
                </div>
                <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '12px', border: '1px solid #f3f4f6' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Aktif Terakhir</div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)', marginTop: '3px' }}>
                    {formatCompactRelative(selectedAccount.computedLastActiveAt, nowMs)}
                  </div>
                </div>
                <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '12px', border: '1px solid #f3f4f6' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Transaksi</div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)', marginTop: '3px' }}>
                    {selectedAccount.txCount} ({selectedAccount.incomeCount} masuk / {selectedAccount.expenseCount} keluar)
                  </div>
                </div>
                <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '12px', border: '1px solid #f3f4f6' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Bot Telegram</div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: selectedAccount.telegramId ? (selectedAccount.telegramEnabled ? '#059669' : '#d97706') : 'var(--text-muted)', marginTop: '3px' }}>
                    {selectedAccount.telegramId
                      ? selectedAccount.telegramEnabled
                        ? 'Terhubung & Aktif'
                        : 'Terhubung (Nonaktif)'
                      : 'Belum Terhubung'}
                  </div>
                </div>
              </div>

              {/* Recent Activities for this Account */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h4 style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-main)' }}>
                  Aktivitas Terbaru ({selectedAccount.recentActivities.length})
                </h4>
                <span style={{ fontSize: '11px', color: '#9ca3af', fontFamily: 'monospace' }}>
                  UID: {selectedAccount.id.slice(0, 8)}...
                </span>
              </div>

              {selectedAccount.recentActivities.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '28px 16px',
                    background: '#f9fafb',
                    borderRadius: '14px',
                    color: 'var(--text-muted)',
                    fontSize: '13px',
                  }}
                >
                  Belum ada aktivitas tercatat untuk akun ini.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedAccount.recentActivities.slice(0, modalActivitiesCount).map((act) => {
                    const meta = getActionMeta(act);
                    const ActionIcon = meta.icon;
                    return (
                      <div
                        key={act.id}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          padding: '11px 12px',
                          background: '#f9fafb',
                          borderRadius: '12px',
                          border: '1px solid #f3f4f6',
                        }}
                      >
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: '9px',
                            background: meta.bg,
                            color: meta.color,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <ActionIcon size={15} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 700, color: meta.color }}>
                              {meta.label}
                              {act.source === 'telegram' ? ' • Telegram' : act.source === 'history' ? ' • Riwayat' : ''}
                            </span>
                            <span style={{ fontSize: '10.5px', color: '#9ca3af', whiteSpace: 'nowrap' }}>
                              {formatCompactRelative(act.createdAt, nowMs)}
                            </span>
                          </div>
                          <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-main)', marginTop: '2px', lineHeight: 1.4, wordBreak: 'break-word' }}>
                            {act.description}
                          </div>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
                            {formatDateTime(act.createdAt)}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {selectedAccount.recentActivities.length > modalActivitiesCount && (
                    <button
                      type="button"
                      className="btn btn-block"
                      onClick={() => setModalActivitiesCount((prev) => prev + 25)}
                      style={{
                        marginTop: '4px',
                        background: '#eef2ff',
                        color: 'var(--primary)',
                        padding: '10px',
                        fontSize: '13px',
                      }}
                    >
                      Tampilkan Lebih Banyak ({selectedAccount.recentActivities.length - modalActivitiesCount} lagi)
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
