// 🟢 REVISI 1: Panggil .env di gerbang utama (Baris paling atas)
require('dotenv').config(); 

const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');

const commands = [];

// ==========================================
// 📂 SISTEM MULTI-FOLDER OTOMATIS (AUTO-DETECT)
// ==========================================

// 1. Daftar folder sistem yang DILARANG dibaca oleh bot
const folderAbaikan = ['node_modules', 'sesi_auth', '.git', '.pm2'];

// 2. Mesin otomatis mencari semua folder di Termux Anda
const semuaItem = fs.readdirSync(__dirname);
const folderModul = semuaItem.filter(item => {
    const itemPath = path.join(__dirname, item);
    // Syarat: Harus berupa folder, bukan file tersembunyi (.), dan tidak ada di daftar abaikan
    return fs.statSync(itemPath).isDirectory() && !item.startsWith('.') && !folderAbaikan.includes(item);
});

let semuaFile = [];

// 3. Mengumpulkan semua file .js dari folder-folder yang terdeteksi
for (const folder of folderModul) {
    const folderPath = path.join(__dirname, folder);
    const files = fs.readdirSync(folderPath).filter(file => file.endsWith('.js'));
    files.forEach(file => semuaFile.push({ file: file, dir: folder }));
}

// 4. Urutan Prioritas (Wajib dimuat duluan)
const priorityNames = ['jadwal-grup.js', 'rekap-grup.js'];

// 5. Susun ulang: File prioritas ditaruh di atas, sisanya di bawah
const sortedModules = [
    ...semuaFile.filter(item => priorityNames.includes(item.file)),
    ...semuaFile.filter(item => !priorityNames.includes(item.file))
];

// 6. Eksekusi pemuatan modul dari berbagai folder
for (const item of sortedModules) {
    try {
        const command = require(path.join(__dirname, item.dir, item.file));
        commands.push(command);
        console.log(`✅ Memuat modul: ${item.file} [Folder: ${item.dir}]`);
    } catch (err) {
        console.error(`❌ Gagal memuat modul ${item.file} dari ${item.dir}:`, err.message);
    }
}
// ==========================================


async function startBot() {
    // 🟢 REVISI 3: Pastikan ini folder sesi yang benar untuk bot utama Anda
    const { state, saveCreds } = await useMultiFileAuthState('sesi_auth'); 
    
    const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) qrcode.generate(qr, { small: true });
        
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) startBot();
        } else if (connection === 'open') {
            console.log('✅ Bot Berhasil Terhubung!');
            
            // Memanggil init() agar bot membaca cron job / jadwal saat bot restart
            for (const cmdModule of commands) {
                if (cmdModule && typeof cmdModule.init === 'function') {
                    cmdModule.init(sock);
                }
            }
        }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        // PENGAMAN SINKRONISASI: Hanya proses pesan yang benar-benar baru (notify)
        if (type !== 'notify') return;

        const msg = messages[0];
        if (!msg.message) return;

        const from = msg.key.remoteJid;
        const msgContent = msg.message;
        const text = msgContent.conversation || 
                     msgContent.extendedTextMessage?.text || 
                     msgContent.imageMessage?.caption || "";

        for (const cmdModule of commands) {
            try {
                if (cmdModule && typeof cmdModule.execute === 'function') {
                    // MENGIRIM STATUS ISOWNER KE SETIAP MODUL
                    const isOwner = msg.key.fromMe; 
                    const status = await cmdModule.execute(sock, msg, text, from, isOwner);
                    if (status === true) break;
                }
            } catch (error) {
                console.error(`Error pada modul ${cmdModule.name || 'Unknown'}:`, error);
            }
        }
    });
}

startBot();
