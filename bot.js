const TelegramBot = require('node-telegram-bot-api');
const { makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const fs = require('fs');

const TELEGRAM_TOKEN = '8227827045:AAEkUx7juJBpntnP538EYL1OP2oIbc5Xcw0';
const authFolder = './wa_session';

const bot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });

let waSocket = null;
let isWAConnected = false;

class WhatsAppChecker {
    constructor() {
        this.initWhatsApp();
    }

    async initWhatsApp() {
        try {
            console.log('🔗 Menghubungkan ke WhatsApp...');
            
            const { state, saveCreds } = await useMultiFileAuthState(authFolder);
            const { version } = await fetchLatestBaileysVersion();
            
            waSocket = makeWASocket({
                version,
                auth: state,
                printQRInTerminal: true,
                logger: { level: 'warn' }
            });

            waSocket.ev.on('connection.update', (update) => {
                const { connection, qr } = update;
                
                if (qr) {
                    console.log('📲 Scan QR Code WhatsApp:');
                    qrcode.generate(qr, { small: true });
                }

                if (connection === 'open') {
                    console.log('✅ Terhubung ke WhatsApp!');
                    isWAConnected = true;
                }
            });

            waSocket.ev.on('creds.update', saveCreds);

        } catch (error) {
            console.error('Error WhatsApp connection:', error);
        }
    }

    async checkNumberRegistration(number) {
        try {
            const jid = `${number}@s.whatsapp.net`;
            const [result] = await waSocket.onWhatsApp(jid);
            return result ? result.exists : false;
        } catch (error) {
            console.error('Error checking number:', error);
            return false;
        }
    }

    async checkNumberBio(number) {
        try {
            const jid = `${number}@s.whatsapp.net`;
            const profile = await waSocket.fetchStatus(jid);
            
            if (profile && profile.status) {
                return {
                    bio: profile.status,
                    timestamp: profile.setAt ? new Date(profile.setAt * 1000) : null
                };
            }
            return null;
        } catch (error) {
            console.error('Error checking bio:', error);
            return null;
        }
    }

    formatBioResult(bioInfo) {
        if (!bioInfo) return '❌ Tidak ada bio atau tidak dapat diakses';
        
        const time = bioInfo.timestamp ? 
            bioInfo.timestamp.toLocaleString('id-ID') : 'Waktu tidak diketahui';
        
        return `📝 Bio: "${bioInfo.bio}"\n🕒 Dibuat: ${time}`;
    }
}

const waChecker = new WhatsAppChecker();

bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    const menu = `
🤖 *WhatsApp Checker Bot*

Pilih perintah yang diinginkan:

/cek_reg - Cek registrasi nomor WhatsApp
/cek_bio - Cek bio WhatsApp
/status - Status koneksi WhatsApp

*Format Nomor:* 
- Gunakan format internasional
- Contoh: 628123456789, 628987654321
- Bisa multiple nomor per baris

*Contoh Penggunaan:*
/cek_reg
628123456789
628987654321
    `;
    
    bot.sendMessage(chatId, menu, { parse_mode: 'Markdown' });
});

bot.onText(/\/status/, (msg) => {
    const chatId = msg.chat.id;
    const status = isWAConnected ? '✅ Terhubung' : '❌ Terputus';
    bot.sendMessage(chatId, `Status WhatsApp: ${status}`);
});

bot.onText(/\/cek_reg/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, '📋 Masukkan nomor WhatsApp (satu atau multiple per baris):')
        .then(() => {
            bot.once('message', async (msg) => {
                if (msg.text.startsWith('/')) return;
                
                const numbers = msg.text.split('\n').filter(n => n.trim());
                let result = '📊 *Hasil Cek Registrasi:*\n\n';
                
                for (const number of numbers) {
                    const cleanNumber = number.trim().replace(/\D/g, '');
                    if (!cleanNumber) continue;
                    
                    const exists = await waChecker.checkNumberRegistration(cleanNumber);
                    const emoji = exists ? '✅' : '❌';
                    result += `${emoji} +${cleanNumber}\n`;
                    
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
                
                bot.sendMessage(chatId, result, { parse_mode: 'Markdown' });
            });
        });
});

bot.onText(/\/cek_bio/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, '📋 Masukkan nomor WhatsApp untuk cek bio:')
        .then(() => {
            bot.once('message', async (msg) => {
                if (msg.text.startsWith('/')) return;
                
                const number = msg.text.trim().replace(/\D/g, '');
                if (!number) {
                    bot.sendMessage(chatId, '❌ Format nomor tidak valid');
                    return;
                }
                
                const bioInfo = await waChecker.checkNumberBio(number);
                const result = waChecker.formatBioResult(bioInfo);
                
                bot.sendMessage(chatId, `📋 Bio untuk +${number}:\n${result}`);
            });
        });
});

bot.on('polling_error', (error) => {
    console.log('Polling error:', error);
});

console.log('🤖 Telegram Bot sedang berjalan...');
console.log('📱 Pastikan WhatsApp terhubung via QR code');
