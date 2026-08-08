const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');

const DIR_FOTO = './temp_foto';
const JADWAL_FILE = './jadwal.json';
const ID_GRUP_UTAMA = "120363428750836332@g.us"; 

// Membuat folder sementara jika belum ada
if (!fs.existsSync(DIR_FOTO)) fs.mkdirSync(DIR_FOTO);

// Memuat database jadwal dari file JSON
let databaseJadwal = {};
if (fs.existsSync(JADWAL_FILE)) {
    databaseJadwal = JSON.parse(fs.readFileSync(JADWAL_FILE));
}

const simpanJadwal = () => fs.writeFileSync(JADWAL_FILE, JSON.stringify(databaseJadwal, null, 2));

// Variabel penyimpan state (sementara selama bot hidup)
let sesiJadwal = {};
let alarmAktif = {};

module.exports = {
    name: 'jadwal-grup',

    init(sock) {
        console.log("🔄 Memeriksa jadwal pesan/foto yang tersimpan...");
        for (let waktu in databaseJadwal) {
            const dataJadwal = databaseJadwal[waktu];
            const [jam, menit] = waktu.split('.');
            const cronTime = `${menit} ${jam} * * *`;

            const tugas = cron.schedule(cronTime, async () => {
                tugas.stop(); 
                
                for (let i = 0; i < dataJadwal.foto.length; i++) {
                    const item = dataJadwal.foto[i];
                    try {
                        // 🟢 CEK APAKAH INI TEKS ATAU GAMBAR
                        if (item.textOnly) {
                            await sock.sendMessage(dataJadwal.target, { text: item.text });
                        } else if (item.path && fs.existsSync(item.path)) {
                            await sock.sendMessage(dataJadwal.target, {
                                image: fs.readFileSync(item.path),
                                caption: item.caption || ""
                            });
                            fs.unlinkSync(item.path); 
                        }
                    } catch (err) {
                        console.error("❌ GAGAL KIRIM KE GRUP:", err);
                    }
                    await new Promise(resolve => setTimeout(resolve, 3000)); 
                }

                delete databaseJadwal[waktu];
                simpanJadwal();
                delete alarmAktif[waktu];
            }, { timezone: "Asia/Jakarta" });

            alarmAktif[waktu] = tugas;
        }
    },

    async execute(sock, msg, text, from, isOwner) {
        if (from.endsWith('@g.us') || !isOwner) return false; 

        const reply = async (teks) => await sock.sendMessage(from, { text: teks }, { quoted: msg });
        const cmd = text.toLowerCase().trim();

        const getMediaMessage = (m) => {
            if (m.message?.imageMessage) return m;
            if (m.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage) {
                return { message: { imageMessage: m.message.extendedTextMessage.contextInfo.quotedMessage.imageMessage } };
            }
            return null;
        };

        const mediaMsg = getMediaMessage(msg);

        // 1. INFO JADWAL
        if (cmd === '#infojadwal') {
            await reply("Panduan Jadwal:\n1. Ketik `#jadwal HH.MM`\n2. Kirim teks ATAU gambar 1 per 1\n3. Akhiri dengan `#selesai`");
            return true;
        }

        // 2. MULAI SESI JADWAL
        if (text.startsWith('#jadwal')) {
            const parameter = text.split(' ')[1]; 
            if (!parameter) { 
                await reply("❌ Format salah! Masukkan format: #jadwal HH.MM\nContoh: #jadwal 12.30"); 
                return true; 
            }
            
            let [waktu, targetGrup] = parameter.includes('/') ? parameter.split('/') : [parameter, ID_GRUP_UTAMA];
            
            sesiJadwal[from] = { waktu: waktu, target: targetGrup, foto: [], processedIds: [] };
            await reply(`✅ MODE PENJADWALAN AKTIF (${waktu} WIB).\n\nSilakan kirimkan teks atau foto Anda sekarang. Jika sudah semua, ketik: *#selesai*`);
            return true;
        }

        // 3. MENGAKHIRI SESI & MENYETEL ALARM (Dipindah ke atas agar tidak dianggap teks biasa)
        if (cmd === '#selesai') {
            if (!sesiJadwal[from]) { 
                await reply("❌ Anda belum memulai sesi jadwal. Ketik #jadwal HH.MM terlebih dahulu."); 
                return true; 
            }
            if (sesiJadwal[from].foto.length === 0) {
                await reply("❌ Sesi dibatalkan karena belum ada pesan/foto yang dikirim.");
                delete sesiJadwal[from];
                return true;
            }

            const dataSesi = sesiJadwal[from];
            const waktu = dataSesi.waktu;

            databaseJadwal[waktu] = {
                pembuat: from,
                target: dataSesi.target,
                foto: dataSesi.foto
            };
            simpanJadwal();

            const [jam, menit] = waktu.split('.');
            const cronTime = `${menit} ${jam} * * *`;

            const tugas = cron.schedule(cronTime, async () => {
                tugas.stop();
                const jadwalSaatIni = databaseJadwal[waktu];
                if (!jadwalSaatIni) return;

                for (let i = 0; i < jadwalSaatIni.foto.length; i++) {
                    const item = jadwalSaatIni.foto[i];
                    try {
                        // 🟢 CEK APAKAH INI TEKS ATAU GAMBAR
                        if (item.textOnly) {
                            await sock.sendMessage(jadwalSaatIni.target, { text: item.text });
                        } else if (item.path && fs.existsSync(item.path)) {
                            await sock.sendMessage(jadwalSaatIni.target, {
                                image: fs.readFileSync(item.path),
                                caption: item.caption || ""
                            });
                            fs.unlinkSync(item.path);
                        }
                    } catch (err) {
                        console.error("❌ GAGAL KIRIM KE GRUP:", err);
                    }
                    await new Promise(resolve => setTimeout(resolve, 3000));
                }

                delete databaseJadwal[waktu];
                simpanJadwal();
                delete alarmAktif[waktu];

                await sock.sendMessage(from, { text: `🚀 *LAPORAN OTOMATIS*\nSebanyak ${jadwalSaatIni.foto.length} pesan/foto untuk jadwal *${waktu}* sukses dikirim ke grup!`});
            }, { timezone: "Asia/Jakarta" });

            alarmAktif[waktu] = tugas;
            await reply(`✅ *JADWAL DIKUNCI!*\nSistem akan mengirimkan ${dataSesi.foto.length} antrean pesan secara otomatis pada pukul ${waktu} WIB.\n\nTekan #batal ${waktu} untuk membatalkan pengiriman.`);
            
            delete sesiJadwal[from];
            return true;
        }

        // 4. BATALKAN JADWAL
        if (text.startsWith('#batal')) {
             const waktuBatal = text.split(' ')[1];
             if (!waktuBatal) {
                 await reply("❌ Masukkan jadwal yang ingin dibatalkan. Contoh: #batal 12.30");
                 return true;
             }

             if (databaseJadwal[waktuBatal]) {
                 if (alarmAktif[waktuBatal]) {
                     alarmAktif[waktuBatal].stop();
                     delete alarmAktif[waktuBatal];
                 }
                 
                 databaseJadwal[waktuBatal].foto.forEach(item => {
                     if (item.path && fs.existsSync(item.path)) fs.unlinkSync(item.path);
                 });

                 delete databaseJadwal[waktuBatal];
                 simpanJadwal();
                 await reply(`🗑️ Jadwal pukul ${waktuBatal} WIB berhasil dibatalkan dan memori dibersihkan.`);
             } else {
                 await reply(`❌ Tidak ditemukan jadwal untuk pukul ${waktuBatal}.`);
             }
             return true;
        }

        // 5. MENERIMA PESAN (TEKS MAUPUN GAMBAR) SELAMA SESI AKTIF
        if (sesiJadwal[from]) {
            if (sesiJadwal[from].processedIds.includes(msg.key.id)) return true;
            sesiJadwal[from].processedIds.push(msg.key.id);

            // Jika itu gambar
            if (mediaMsg) {
                try {
                    const buffer = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger: console });
                    if (!sesiJadwal[from]) return true;

                    const caption = mediaMsg.message.imageMessage.caption || text || ""; 
                    const filePath = path.join(DIR_FOTO, `foto_${Date.now()}.jpg`);
                    fs.writeFileSync(filePath, buffer);
                    
                    sesiJadwal[from].foto.push({ path: filePath, caption: caption });
                    await reply(`🖼️ Gambar ke-${sesiJadwal[from].foto.length} berhasil dimasukkan ke antrean.`);
                } catch (error) {
                    console.error("Gagal mendownload media:", error);
                    return false; 
                }
            } 
            // Jika itu hanya teks murni
            else if (text) {
                sesiJadwal[from].foto.push({ textOnly: true, text: text });
                await reply(`📝 Teks ke-${sesiJadwal[from].foto.length} berhasil dimasukkan ke antrean.`);
            }
            return true;
        }

        return false; 
    }
};
