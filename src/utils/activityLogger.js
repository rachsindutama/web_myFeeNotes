import { addDoc, collection, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';

const SESSION_OPEN_KEY = 'myfeenotes_session_logged_uid';

export const formatCurrencyId = (amount) => {
  const num = Number(amount) || 0;
  return `Rp ${num.toLocaleString('id-ID')}`;
};

export async function logUserActivity(user, action, description, metadata = {}, options = {}) {
  if (!user?.uid) return;

  const now = new Date().toISOString();

  try {
    await addDoc(collection(db, 'activities'), {
      userId: user.uid,
      userEmail: user.email || options.userEmail || '',
      userName: user.displayName || options.userName || 'Pengguna Aplikasi',
      action,
      description,
      metadata,
      source: options.source || 'web',
      createdAt: now,
    });

    if (options.skipUserTouch !== true) {
      const userPatch = {
        lastActiveAt: now,
      };
      if (action === 'login') {
        userPatch.lastLoginAt = now;
      }
      if (user.email) {
        userPatch.email = user.email;
      }
      await setDoc(doc(db, 'users', user.uid), userPatch, { merge: true });
    }
  } catch (err) {
    // Logging should never break main application flow
    console.error('Activity logging error:', err);
  }
}

export async function syncUserPresence(user) {
  if (!user?.uid) return;

  const now = new Date().toISOString();

  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      const creationTime = user.metadata?.creationTime
        ? new Date(user.metadata.creationTime).toISOString()
        : now;
      await setDoc(userRef, {
        name: user.displayName || 'Pengguna Aplikasi',
        email: user.email || '',
        phoneNumber: user.phoneNumber || '',
        photoURL: user.photoURL || '',
        telegramId: '',
        telegramEnabled: false,
        createdAt: creationTime,
        lastActiveAt: now,
      });
    } else {
      const existing = snap.data();
      const patch = {
        lastActiveAt: now,
      };
      if (!existing.email && user.email) {
        patch.email = user.email;
      }
      if (!existing.name && user.displayName) {
        patch.name = user.displayName;
      }
      if (!existing.createdAt) {
        patch.createdAt = user.metadata?.creationTime
          ? new Date(user.metadata.creationTime).toISOString()
          : now;
      }
      await setDoc(userRef, patch, { merge: true });
    }

    const alreadyLogged = sessionStorage.getItem(SESSION_OPEN_KEY);
    if (alreadyLogged !== user.uid) {
      sessionStorage.setItem(SESSION_OPEN_KEY, user.uid);
      await logUserActivity(
        user,
        'app_open',
        'Membuka aplikasi MyFeeNotes',
        {},
        { skipUserTouch: true }
      );
    }
  } catch (err) {
    console.error('syncUserPresence error:', err);
  }
}

