require('dotenv').config();
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');

// 🟢 1. Panggil Satpam dari kamar sebelah (folder 'penting')
const { isMe } = require('../penting/utils'); 

const DIR_FOTO = './temp_foto';
const JADWAL_FILE = './jadwal.json';
// 🟢 2. Membaca ID dari brankas .env
const ID_GRUP_UTAMA = process.env.ID_GRUP_UTAMA; 

if (!fs.existsSync(DIR_FOTO)) fs.mkdirSync(DIR_FOTO);

let databaseJadwal = {};
if (fs.existsSync(JADWAL_FILE)) {
    databaseJadwal = JSON.parse(fs.readFileSync(JADWAL_FILE));
}

const simpanJadwal = () => fs.writeFileSync(JADWAL_FILE, JSON.stringify(databaseJadwal, null, 2));

let sesiJadwal = {};
let alarmAktif = {};

function jadwalkanCron(sock, waktuJadwal) {
    const [jam, menit] = waktuJadwal.split('.');
    const cronTime = `${menit} ${jam} * * *`;

    const tugas = cron.schedule(cronTime, async () => {
        tugas.stop(); 
        const dataEksekusi = databaseJadwal[waktuJadwal];
        if (!dataEksekusi) return;

        const targetKirim = dataEksekusi.target;
        const pembuatJadwal = dataEksekusi.pembuat;

        for (let i = 0; i < dataEksekusi.foto.length; i++) {
            const item = dataEksekusi.foto[i];
            try {
                if (item.textOnly) {
                    await sock.sendMessage(targetKirim, { text: item.text });
                } else if (item.path && fs.existsSync(item.path)) {
                    await sock.sendMessage(targetKirim, {
                        image: fs.readFileSync(item.path),
                        caption: item.caption || ""
                    });
                    fs.unlinkSync(item.path); 
                }
            } catch (err) {
                console.error(`❌ GAGAL KIRIM KE GRUP ${targetKirim}:`, err);
            }
            // Anti-Spam: Jeda 3 detik per pesan
            await new Promise(resolve => setTimeout(resolve, 3000)); 
        }

        try {
            await sock.sendMessage(pembuatJadwal, { text: `🚀 *LAPORAN OTOMATIS*\nSebanyak ${dataEksekusi.foto.length} pesan/foto untuk jadwal *${waktuJadwal} WIB* sukses dikirim ke grup!`});
        } catch (e) {}

        delete databaseJadwal[waktuJadwal];
        simpanJadwal();
        delete alarmAktif[waktuJadwal];

    }, { timezone: "Asia/Jakarta" });

    alarmAktif[waktuJadwal] = tugas;
}

module.exports = {
    name: 'jadwal-grup',

    init(sock) {
        console.log("🔄 Memeriksa jadwal pesan/foto yang tersimpan...");
        
        // ==========================================
        // 🟢 TAMBAHAN: GARBAGE COLLECTOR (Pembersih File Hantu)
        // ==========================================
        if (fs.existsSync(DIR_FOTO)) {
            // 1. Catat semua nama file foto yang jadwalnya masih berstatus valid di JSON
            let daftarFotoSah = [];
            for (let waktu in databaseJadwal) {
                databaseJadwal[waktu].foto.forEach(item => {
                    if (item.path) {
                        daftarFotoSah.push(path.basename(item.path)); // Ambil namanya saja
                    }
                });
            }

            // 2. Bandingkan dengan wujud fisik di folder temp_foto
            const files = fs.readdirSync(DIR_FOTO);
            let jumlahDihapus = 0;
            
            for (const fileFisik of files) {
                // Jika file fisik TIDAK ADA di dalam catatan yang sah, HAPUS!
                if (!daftarFotoSah.includes(fileFisik)) {
                    try {
                        fs.unlinkSync(path.join(DIR_FOTO, fileFisik));
                        jumlahDihapus++;
                    } catch (e) {
                        console.error(`Gagal menghapus file hantu ${fileFisik}:`, e);
                    }
                }
            }
            
            if (jumlahDihapus > 0) {
                console.log(`🧹 [CLEANUP] Membuang ${jumlahDihapus} file hantu dari folder temp_foto.`);
            } else {
                console.log(`✅ [CLEANUP] Folder temp_foto bersih, semua antrean valid.`);
            }
        }
        // ==========================================

        for (let waktu in databaseJadwal) {
            jadwalkanCron(sock, waktu);
        }
    },

    async execute(sock, msg, text, from, isOwner) {
        
        // ==========================================
        // 🛑 BLOK KEAMANAN TERPUSAT
        // ==========================================
        // Pastikan hanya dari Owner, dari chat pribadi (isMe), dan BUKAN dari grup
        if (!isOwner || !isMe(sock, from) || from.endsWith('@g.us')) {
            return false;
        }
        // ==========================================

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
            
            waktu = waktu.trim().replace(':', '.'); 
            targetGrup = targetGrup.trim();
            
            sesiJadwal[from] = { waktu: waktu, target: targetGrup, foto: [], processedIds: [] };
            await reply(`✅ MODE PENJADWALAN AKTIF (${waktu} WIB).\nTarget: ${targetGrup === ID_GRUP_UTAMA ? 'Grup Utama' : 'Grup Khusus'}\n\nSilakan kirimkan teks atau foto Anda sekarang. Jika sudah semua, ketik: *#selesai*`);
            return true;
        }

        // 3. MENGAKHIRI SESI & MENYETEL ALARM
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

            jadwalkanCron(sock, waktu);

            await reply(`✅ *JADWAL DIKUNCI!*\nSistem akan mengirimkan ${dataSesi.foto.length} antrean pesan secara otomatis pada pukul ${waktu} WIB.\n\nTekan #batal ${waktu} untuk membatalkan pengiriman.`);
            
            delete sesiJadwal[from];
            return true;
        }

        // 4. BATALKAN JADWAL
        if (text.startsWith('#batal')) {
             const waktuBatal = text.split(' ')[1]?.trim().replace(':', '.'); 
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

        // 5. MENERIMA PESAN
        if (sesiJadwal[from]) {
            if (sesiJadwal[from].processedIds.includes(msg.key.id)) return true;
            sesiJadwal[from].processedIds.push(msg.key.id);

            if (mediaMsg) {
                try {
                    const buffer = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger: console });
                    if (!sesiJadwal[from]) return true;

                    const caption = mediaMsg.message.imageMessage.caption || text || ""; 
                    const filePath = path.join(DIR_FOTO, `foto_${Date.now()}.jpg`);
                    fs.writeFileSync(filePath, buffer);
                    
                    sesiJadwal[from].foto.push({ path: filePath, caption: caption });
                    await reply(`🖼️ Gambar ke-${sesiJadwal[from].foto.length} masuk antrean.`);
                } catch (error) {
                    console.error("Gagal mendownload media:", error);
                    return false; 
                }
            } else if (text) {
                sesiJadwal[from].foto.push({ textOnly: true, text: text });
                await reply(`📝 Teks ke-${sesiJadwal[from].foto.length} masuk antrean.`);
            }
            return true;
        }

        return false; 
    }
};
