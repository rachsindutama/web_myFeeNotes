import 'dotenv/config';

const token = process.env.TELEGRAM_BOT_TOKEN;
const url = process.env.TELEGRAM_WEBHOOK_URL || 'https://telegrambot-nqijgo6doq-uc.a.run.app';

if (!token) {
  console.error('TELEGRAM_BOT_TOKEN belum diatur di .env');
  process.exit(1);
}

fetch(`https://api.telegram.org/bot${token}/setWebhook?url=${url}`)
  .then(res => res.json())
  .then(data => {
    if (data.ok) {
      console.log('Webhook berhasil diset:', data);
    } else {
      console.error('Gagal set webhook:', data);
    }
  })
  .catch(error => console.error('Error:', error));
