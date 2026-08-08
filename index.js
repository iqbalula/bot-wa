const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');

const commands = [];
const tugasPath = path.join(__dirname, 'tugas');
const tugasFiles = fs.readdirSync(tugasPath).filter(file => file.endsWith('.js'));

// Prioritaskan jadwal-grup agar diproses pertama
const priorityFiles = ['jadwal-grup.js'];
const sortedFiles = [...priorityFiles, ...tugasFiles.filter(f => !priorityFiles.includes(f))];

for (const file of sortedFiles) {
    const command = require(path.join(tugasPath, file));
    commands.push(command);
    console.log(`✅ Memuat modul: ${file}`);
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sesi_keuangan_auth');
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
            
            // Memanggil init() agar bot membaca ulang jadwal.json saat restart
            for (const cmdModule of commands) {
                if (cmdModule && typeof cmdModule.init === 'function') {
                    cmdModule.init(sock);
                }
            }
        }
    });

    // 🟢 MENAMBAHKAN PARAMETER 'type' UNTUK MENCEGAH PESAN DOBEL
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        
        // 🛑 PENGAMAN SINKRONISASI: Hanya proses pesan yang benar-benar baru (notify)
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
                console.error("Error pada modul:", error);
            }
        }
    });
}
startBot();
