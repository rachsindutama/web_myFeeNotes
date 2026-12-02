import TelegramBot from 'node-telegram-bot-api';
import admin from 'firebase-admin';
import dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));

// Initialize Firebase Admin
try {
  const serviceAccount = JSON.parse(readFileSync(resolve(__dirname, './serviceAccountKey.json'), 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
} catch (error) {
  console.error("Gagal memuat serviceAccountKey.json. Pastikan file tersebut ada dan formatnya benar.");
  process.exit(1);
}

const db = admin.firestore();

// Initialize Telegram Bot
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token || token === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
  console.error("TELEGRAM_BOT_TOKEN belum diatur di .env");
  process.exit(1);
}
const bot = new TelegramBot(token, { polling: true });

console.log("🤖 Telegram Bot sedang berjalan...");

// Helper: Check if user is linked
async function getUserByTelegramId(telegramId) {
  const usersRef = db.collection('users');
  const snapshot = await usersRef.where('telegramId', '==', telegramId.toString()).get();
  
  if (snapshot.empty) {
    return null;
  }
  
  // Assume one user per telegram ID
  let user = null;
  snapshot.forEach(doc => {
    user = { uid: doc.id, ...doc.data() };
  });
  return user;
}

// Command: /start
bot.onText(/\/start(?:\s+(.+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const token = match[1];

  if (token) {
    // Process deep link
    const usersRef = db.collection('users');
    const snapshot = await usersRef.where('telegramLinkToken', '==', token).get();
    
    if (snapshot.empty) {
      bot.sendMessage(chatId, "❌ Link tautan tidak valid atau sudah kadaluarsa. Silakan ulangi dari aplikasi web.");
      return;
    }
    
    let userId = null;
    let userData = {};
    snapshot.forEach(doc => {
      userId = doc.id;
      userData = doc.data() || {};
    });
    
    const nowIso = new Date().toISOString();
    // Update user doc
    await db.collection('users').doc(userId).update({
      telegramId: chatId.toString(),
      telegramEnabled: true,
      telegramLinkToken: admin.firestore.FieldValue.delete(),
      lastActiveAt: nowIso
    });

    await db.collection('activities').add({
      userId,
      userEmail: userData.email || '',
      userName: userData.name || 'Pengguna Aplikasi',
      action: 'telegram_connect',
      description: 'Berhasil menautkan akun ke Bot Telegram',
      metadata: { telegramId: chatId.toString() },
      source: 'telegram',
      createdAt: nowIso
    });
    
    bot.sendMessage(chatId, "🎉 *Sukses!* Akun Anda berhasil ditautkan.\n\nSekarang Anda bisa menambahkan transaksi langsung dari sini.\nContoh: `/keluar 25000 Makan`", { parse_mode: 'Markdown' });
  } else {
    // Standard start
    const message = `Halo! Selamat datang di Cashflow Bot. 🚀\n\nID Telegram Anda adalah:\n*${chatId}*\n\nJika Anda belum menautkan akun, silakan gunakan tombol "Hubungkan Telegram" di aplikasi web Anda.`;
    bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
  }
});

// Helper: Process Transaction
async function processTransaction(msg, match, type) {
  const chatId = msg.chat.id;
  
  const amountStr = match[1];
  const note = match[2] ? match[2].trim() : '';
  const amount = parseInt(amountStr.replace(/[^0-9]/g, ''), 10);
  
  if (isNaN(amount) || amount <= 0) {
    bot.sendMessage(chatId, "⚠️ Format nominal salah. Contoh: /masuk 50000 Gaji");
    return;
  }
  
  const user = await getUserByTelegramId(chatId);
  if (!user) {
    bot.sendMessage(chatId, `❌ Akun Anda belum tertaut.\n\nID Telegram Anda: *${chatId}*\nSilakan gunakan tombol "Hubungkan Telegram" di menu Profil pada aplikasi web Cashflow Anda.`, { parse_mode: 'Markdown' });
    return;
  }
  
  if (user.telegramEnabled === false) {
    bot.sendMessage(chatId, `⚠️ Bot saat ini dinonaktifkan untuk akun Anda.\n\nSilakan aktifkan kembali lewat menu Profil di aplikasi web.`, { parse_mode: 'Markdown' });
    return;
  }
  
  // Default Category Logic
  const category = type === 'income' ? 'Lainnya' : 'Lainnya';
  
  try {
    const transactionData = {
      userId: user.uid,
      type: type,
      amount: amount,
      category: category,
      date: new Date().toISOString(),
      note: note,
      imageUrl: null,
      createdAt: new Date().toISOString()
    };
    
    const txRef = await db.collection('transactions').add(transactionData);
    
    const typeLabel = type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    const formatter = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
    const nowIso = transactionData.createdAt;

    await Promise.all([
      db.collection('activities').add({
        userId: user.uid,
        userEmail: user.email || '',
        userName: user.name || 'Pengguna Aplikasi',
        action: 'transaction_create',
        description: `Menambah ${type === 'income' ? 'pemasukan' : 'pengeluaran'} Rp ${amount.toLocaleString('id-ID')} via Telegram`,
        metadata: {
          transactionId: txRef.id,
          type,
          amount,
          category,
          note
        },
        source: 'telegram',
        createdAt: nowIso
      }),
      db.collection('users').doc(user.uid).set({ lastActiveAt: nowIso }, { merge: true })
    ]);
    
    bot.sendMessage(chatId, `✅ *${typeLabel} Berhasil Ditambahkan!*\n\nNominal: ${formatter.format(amount)}\nCatatan: ${note || '-'}\n\nData sudah otomatis masuk ke aplikasi.`, { parse_mode: 'Markdown' });
  } catch (error) {
    console.error("Error adding transaction:", error);
    bot.sendMessage(chatId, "❌ Terjadi kesalahan saat menyimpan data. Coba lagi nanti.");
  }
}

// Command: /masuk <nominal> <keterangan>
bot.onText(/\/masuk\s+([0-9.,]+)(?:\s+(.+))?/i, (msg, match) => {
  processTransaction(msg, match, 'income');
});

// Command: /keluar <nominal> <keterangan>
bot.onText(/\/keluar\s+([0-9.,]+)(?:\s+(.+))?/i, (msg, match) => {
  processTransaction(msg, match, 'expense');
});

// Handle unhandled commands/text
bot.on('message', (msg) => {
  const text = msg.text || '';
  if (!text.startsWith('/start') && !text.startsWith('/masuk') && !text.startsWith('/keluar')) {
    bot.sendMessage(msg.chat.id, "🤖 *Cara Menggunakan Bot:*\n\n1. `/masuk [nominal] [catatan]`\nContoh: `/masuk 5000000 Gaji Bulanan`\n\n2. `/keluar [nominal] [catatan]`\nContoh: `/keluar 25000 Makan Siang`\n\nKetik `/start` untuk melihat ID Telegram Anda.", { parse_mode: 'Markdown' });
  }
});
