require('dotenv').config();
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// 🟢 Memanggil Satpam dari kamar sebelah (folder 'penting')
const { isMe } = require('../penting/utils'); 

// Gunakan API Key khusus Rekap dari .env
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY_REKAP);

const fileDaftarGrup = path.join(__dirname, '../daftar_grup.json');
const fileBufferChat = path.join(__dirname, '../buffer_chat.json');
const fileCacheRekap = path.join(__dirname, '../cache_rekap.json');

const KEYWORDS_PRIORITAS = [
    'trip', 'error', 'abnormal', 'gangguan', 'alarm', 'fault', 'mati', 'rusak', 'padam',
    'perbaikan', 'repair', 'service', 'solved', 'selesai', 'maintenance', 'pekerjaan',
    'power on', 'on power', 'power off', 'off power', 'start up', 'shutdown', 'standby', 'nyala'
];

function bacaJSON(file) {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function tulisJSON(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

if (!fs.existsSync(fileBufferChat)) tulisJSON(fileBufferChat, {});

// 🟢 1. MEMBUAT BUFFER RAM: Memuat isi awal file ke dalam memori
let chatBufferMemori = bacaJSON(fileBufferChat) || {};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 🟢 SISTEM PROTEKSI 3 LAPIS (CIRCUIT BREAKER)
async function prosesAI(promptText, dataText) {
    await sleep(3000); 

    try {
        const model = genAI.getGenerativeModel({ model: "gemini-3.6-flash" });
        const response = await model.generateContent([promptText, dataText]);
        return response.response.text();
        
    } catch (error) {
        const errMsg = error.message.toLowerCase();
        
        if (errMsg.includes('429') || errMsg.includes('quota') || errMsg.includes('503')) {
            console.log("⚠️ Limit API Utama penuh! Pendinginan 15 detik -> Beralih ke Cadangan 1...");
            await sleep(15000); 
            
            try {
                const fallbackModel1 = genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
                const fallbackResponse1 = await fallbackModel1.generateContent([promptText, dataText]);
                return fallbackResponse1.response.text();
                
            } catch (errFallback1) {
                console.log("⚠️ Cadangan 1 juga limit! Pendinginan 15 detik -> Beralih ke Cadangan 2...");
                await sleep(15000);
                
                try {
                    const fallbackModel2 = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
                    const fallbackResponse2 = await fallbackModel2.generateContent([promptText, dataText]);
                    return fallbackResponse2.response.text();
                    
                } catch (errFallback2) {
                    console.log("❌ Semua model AI limit! Mengaktifkan Bypass.");
                    return "[ERROR_LIMIT]"; 
                }
            }
        }
        
        console.error("❌ Error Murni AI:", error.message);
        return "[ERROR_SYSTEM]";
    }
}

const promptTeknis = `Anda adalah asisten operasional teknis. Rangkum riwayat obrolan ini ke dalam format laporan WhatsApp yang RAPI, EFEKTIF, dan MUDAH DIBACA (scannable).

ATURAN FORMAT WHATSAPP (SANGAT PENTING):
1. Gunakan bintang tunggal untuk cetak tebal (*teks*), JANGAN PERNAH gunakan bintang ganda (**teks**) atau tanda pagar (#).
2. Gunakan list dengan simbol (▪️).
3. JANGAN mencampur obrolan antar grup! Pisahkan hasil rekap secara jelas berdasarkan NAMA GRUP.
4. WAJIB menyertakan WAKTU (Jam) di awal setiap poin laporan berdasarkan data yang diberikan.

FORMAT LAPORAN WAJIB (Abaikan poin 1/2/3 jika tidak ada data terkait):
*🏢 GRUP: [Nama Grup]*
*1️⃣ 👷‍♂️ PEKERJAAN & OPERASIONAL*
▪️ [Jam] - (Detail pekerjaan/tugas yang dilakukan)

*2️⃣ 🚨 GANGGUAN & ABNORMALITAS*
▪️ [Jam] - (Detail kendala/abnormalitas. Jika aman, abaikan poin ini)

*3️⃣ 🔧 TINDAKAN & PERBAIKAN*
▪️ [Jam] - (Progres perbaikan/tindak lanjut)

*(Ulangi format grup di atas untuk setiap grup yang berbeda di dalam data)*`;

const promptUmum = `Anda adalah asisten pribadi. Rangkum obrolan grup ini ke dalam format pesan WhatsApp yang santai namun informatif.

ATURAN FORMAT WHATSAPP:
1. Gunakan bintang tunggal untuk cetak tebal (*teks*), JANGAN PERNAH gunakan bintang ganda (**teks**) atau tanda pagar (#).
2. Gunakan list dengan simbol (🔹).
3. JANGAN mencampur obrolan antar grup! Pisahkan hasil rekap berdasarkan NAMA GRUP.
4. WAJIB menyertakan WAKTU (Jam) di setiap poin informasi.

FORMAT LAPORAN:
*📱 GRUP: [Nama Grup]*
🔹 [Jam] - (Poin penting pertama dari obrolan)
🔹 [Jam] - (Poin penting kedua, dst)

*(Ulangi format grup di atas untuk setiap grup yang berbeda di dalam data)*`;

module.exports = {
    name: 'rekap-grup',
    
    init(sock) {
        console.log("🔄 Modul Auto-Rekap Grup (Sistem Proteksi AI 3 Lapis) Diaktifkan...");

        // 🟢 2. AUTO-SAVE: Menyimpan data dari RAM ke Harddisk setiap 5 menit
        cron.schedule('*/5 * * * *', () => {
            tulisJSON(fileBufferChat, chatBufferMemori);
        }, { timezone: "Asia/Jakarta" });

        cron.schedule('0 2,6,10,14,18,22 * * *', async () => {
            await jalankanRekap(sock, 'auto', null);
        }, { timezone: "Asia/Jakarta" });

        cron.schedule('50 5 * * *', async () => {
            await kirimRekapFinal(sock, 'pribadi');
        }, { timezone: "Asia/Jakarta" });

        cron.schedule('55 5 * * *', async () => {
            await kirimRekapFinal(sock, 'kerja');
        }, { timezone: "Asia/Jakarta" });

        cron.schedule('0 6 * * *', async () => {
            // 🟢 3. RESET GANDA: Bersihkan RAM dan Harddisk sekaligus
            chatBufferMemori = {};
            tulisJSON(fileBufferChat, {});
            tulisJSON(fileCacheRekap, {});
            console.log("🧹 [GARBAGE COLLECTOR] Database (RAM & Disk) disetel ulang.");
        }, { timezone: "Asia/Jakarta" });
    },

    async execute(sock, msg, text, from, isOwner) {
        let dbGrup = bacaJSON(fileDaftarGrup);
        if (!dbGrup) return false;

        let groupId = msg.key.remoteJid;
        let isGroup = groupId.endsWith('@g.us');

        // ==========================================
        // 👂 AREA A: "TELINGA" (Mendengarkan Grup)
        // ==========================================
        if (isGroup) {
            let kategoriAktif = null;
            for (let kat in dbGrup.kategori_aktif) {
                let found = dbGrup.kategori_aktif[kat].find(g => g.id === groupId);
                if (found) {
                    kategoriAktif = kat;
                    break;
                }
            }

            if (kategoriAktif) {
                let teksPesan = text || "";
                let jumlahKata = teksPesan.trim().split(/\s+/).length;
                
                if (teksPesan && teksPesan.length >= 3 && jumlahKata >= 4) {
                    
                    // 🟢 4. PENCATATAN KILAT KE RAM (Anti-lelet harddisk)
                    if (!chatBufferMemori[groupId]) chatBufferMemori[groupId] = [];

                    chatBufferMemori[groupId].push({
                        waktu: new Date().toISOString(),
                        pengirim: msg.pushName || "Seseorang",
                        pesan: teksPesan
                    });
                }
            }
        }

        // ==========================================
        // 🚪 AREA B: "PINTU ADMIN" (Eksekusi Perintah)
        // ==========================================
        if (!text) return false;
        
        const cmd = text.toLowerCase().trim();
        const isAdminCommand = cmd.startsWith('#list') || cmd.startsWith('#addgrup') || cmd.startsWith('#delgrup') || cmd === '#rekapmanual' || cmd === '#rekappribadi';

        // Jika pesan adalah perintah admin, panggil Satpam!
        if (isAdminCommand) {
            
            // 🛑 FILTER SATPAM: Tolak jika perintah diketik di grup ATAU bukan dari chat pribadi Anda
            if (isGroup || !isOwner || !isMe(sock, from)) {
                return false; 
            }

            // --- JIKA LOLOS FILTER, JALANKAN PERINTAH ---
            if (cmd === '#list') {
                let teksBalasan = "📋 *DAFTAR SELURUH GRUP & STATUS REKAPAN*\n\n";
                dbGrup.semua_grup_terdaftar.forEach((g, index) => {
                    let ikonStatus = g.status.includes("Aktif") ? "✅" : "❌";
                    teksBalasan += `${index + 1}. *${g.nama}*\n   ID: \`${g.id}\`\n   Status: ${ikonStatus} ${g.status}\n\n`;
                });
                await sock.sendMessage(from, { text: teksBalasan });
                return true;
            }

            if (text.startsWith('#addgrup')) {
                let parts = text.replace('#addgrup', '').trim().split('|').map(p => p.trim());
                if (parts.length < 3) {
                    await sock.sendMessage(from, { text: "❌ Format salah!\nGunakan format: `#addgrup ID_Grup | Kategori | Nama Pendek`" });
                    return true;
                }

                let [idGrup, kategoriBaru, namaPendek] = parts;
                if (!dbGrup.kategori_aktif[kategoriBaru]) dbGrup.kategori_aktif[kategoriBaru] = [];

                let existing = dbGrup.kategori_aktif[kategoriBaru].find(g => g.id === idGrup);
                if (!existing) {
                    dbGrup.kategori_aktif[kategoriBaru].push({ nama: namaPendek, id: idGrup });
                    let targetAll = dbGrup.semua_grup_terdaftar.find(g => g.id === idGrup);
                    if (targetAll) targetAll.status = `Aktif (${kategoriBaru})`;

                    tulisJSON(fileDaftarGrup, dbGrup);
                    await sock.sendMessage(from, { text: `✅ Berhasil menambahkan "${namaPendek}" ke kategori *${kategoriBaru}*!` });
                } else {
                    await sock.sendMessage(from, { text: `⚠️ Grup tersebut sudah terdaftar di kategori *${kategoriBaru}*.` });
                }
                return true;
            }

            if (text.startsWith('#delgrup')) {
                let idGrupTarget = text.replace('#delgrup', '').trim();
                if (!idGrupTarget) {
                    await sock.sendMessage(from, { text: "❌ Format salah!\nGunakan format: `#delgrup ID_Grup`" });
                    return true;
                }

                let ditemukan = false;
                for (let kat in dbGrup.kategori_aktif) {
                    let index = dbGrup.kategori_aktif[kat].findIndex(g => g.id === idGrupTarget);
                    if (index !== -1) {
                        dbGrup.kategori_aktif[kat].splice(index, 1);
                        ditemukan = true;
                    }
                }

                let targetAll = dbGrup.semua_grup_terdaftar.find(g => g.id === idGrupTarget);
                if (targetAll) targetAll.status = "Belum Masuk Rekapan";

                if (ditemukan) {
                    tulisJSON(fileDaftarGrup, dbGrup);
                    await sock.sendMessage(from, { text: `🗑️ Berhasil menghapus grup dengan ID \`${idGrupTarget}\` dari rekapan aktif.` });
                } else {
                    await sock.sendMessage(from, { text: `⚠️ Grup dengan ID \`${idGrupTarget}\` tidak ditemukan.` });
                }
                return true;
            }

            if (cmd === '#rekapmanual') {
                await sock.sendMessage(from, { text: "⏳ Memproses Rekap Pekerjaan secara BATCHING (Estimasi: 15-45 Detik)..." });
                await jalankanRekap(sock, 'kerja', from);
                return true;
            }

            if (cmd === '#rekappribadi') {
                await sock.sendMessage(from, { text: "⏳ Memproses Rekap Pribadi secara BATCHING (Estimasi: 15-45 Detik)..." });
                await jalankanRekap(sock, 'pribadi', from);
                return true;
            }
        }

        return false;
    }
};

// ==========================================
// FUNGSI INTI AI
// ==========================================

async function jalankanRekap(sock, mode = 'auto', targetChat = null) {
    const waktuEksekusi = new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' });
    let dbGrup = bacaJSON(fileDaftarGrup);
    
    // 🟢 5. BACA DARI RAM: Mengambil data terkini dari memori, bukan harddisk
    let buffer = chatBufferMemori; 
    
    let cache = bacaJSON(fileCacheRekap) || {};
    let jamSekarang = new Date().getHours();

    if (!cache[jamSekarang]) cache[jamSekarang] = {};

    try {
        let teksBatchPekerjaan = "";
        let teksBatchPribadi = "";

        for (let kategori in dbGrup.kategori_aktif) {
            const isTechnical = (kategori === 'Pekerjaan Formal');

            if (mode === 'kerja' && !isTechnical) continue;
            if (mode === 'pribadi' && isTechnical) continue;

            let teksGrupIni = "";
            for (let grup of dbGrup.kategori_aktif[kategori]) {
                let pesanGrup = buffer[grup.id] || [];
                let pesanFinal = isTechnical 
                    ? pesanGrup.filter(p => KEYWORDS_PRIORITAS.some(k => p.pesan.toLowerCase().includes(k)))
                    : pesanGrup.slice(-40);

                if (pesanFinal.length > 0) {
                    teksGrupIni += `\n--- Grup: ${grup.nama} ---\n`;
                    pesanFinal.forEach(p => {
                        let jamWIB = new Date(p.waktu).toLocaleTimeString('id-ID', { 
                            timeZone: 'Asia/Jakarta', 
                            hour: '2-digit', 
                            minute: '2-digit' 
                        });
                        teksGrupIni += `[${jamWIB}] ${p.pengirim}: ${p.pesan}\n`;
                    });
                }
            }

            if (teksGrupIni) {
                if (isTechnical) {
                    teksBatchPekerjaan += `\n\n=== KATEGORI: ${kategori} ===\n${teksGrupIni}`;
                } else {
                    teksBatchPribadi += `\n\n=== KATEGORI: ${kategori} ===\n${teksGrupIni}`;
                }
            }
        }

        // 🟢 FILTER PENYIMPANAN CACHE
        if (teksBatchPekerjaan) {
            const hasilAI = await prosesAI(promptTeknis, `Berikut adalah kumpulan data chat pekerjaan:\n` + teksBatchPekerjaan);
            if (hasilAI !== "[ERROR_LIMIT]" && hasilAI !== "[ERROR_SYSTEM]") {
                cache[jamSekarang]['Pekerjaan'] = hasilAI;
            } else if (targetChat) {
                await sock.sendMessage(targetChat, { text: "⚠️ Sistem AI sedang penuh/error. Gagal merangkum data Pekerjaan." });
            }
        }

        if (teksBatchPribadi) {
            const hasilAI = await prosesAI(promptUmum, `Berikut adalah kumpulan data chat umum:\n` + teksBatchPribadi);
            if (hasilAI !== "[ERROR_LIMIT]" && hasilAI !== "[ERROR_SYSTEM]") {
                cache[jamSekarang]['Pribadi'] = hasilAI;
            } else if (targetChat) {
                await sock.sendMessage(targetChat, { text: "⚠️ Sistem AI sedang penuh/error. Gagal merangkum data Pribadi." });
            }
        }

        tulisJSON(fileCacheRekap, cache);

        // BAGIAN PENGIRIMAN MANUAL
        if (targetChat && (mode === 'kerja' || mode === 'pribadi')) {
            let gabunganTeks = "Ringkasan data dari cache rekap hari ini:\n";
            let adaData = false;
            
            for (let jam in cache) {
                let isiCache = cache[jam][mode === 'kerja' ? 'Pekerjaan' : 'Pribadi'];
                if (isiCache) {
                    gabunganTeks += `\n[Sesi Jam ${jam}:00]\n${isiCache}\n`;
                    adaData = true;
                }
            }

            if (adaData) {
                const promptFinal = mode === 'kerja' 
                    ? promptTeknis + "\n\nSatu-padukan riwayat rekap hari ini menjadi Laporan Konsolidasi yang ELEGAN. Pastikan tetap terpisah antar grup dan tetap ada jam kejadian yang tepat:"
                    : promptUmum + "\n\nSatu-padukan riwayat rekap hari ini menjadi Rangkuman Umum yang ELEGAN. Pastikan tetap terpisah antar grup dan tetap ada jam kejadian yang tepat:";
                
                const responseFinal = await prosesAI(promptFinal, gabunganTeks);
                
                if (responseFinal !== "[ERROR_LIMIT]" && responseFinal !== "[ERROR_SYSTEM]") {
                    let kopLaporan = mode === 'kerja' ? `📊 *REKAP MANUAL PEKERJAAN*` : `☕ *REKAP MANUAL PRIBADI/UMUM*`;
                    await sock.sendMessage(targetChat, { 
                        text: `${kopLaporan}\n📅 ${new Date().toLocaleDateString('id-ID')}\n\n${responseFinal}` 
                    });
                } else {
                     await sock.sendMessage(targetChat, { text: `❌ Sistem API gagal memproses laporan konsolidasi akhir karena kuota limit. Coba lagi nanti.` });
                }
            } else {
                await sock.sendMessage(targetChat, { text: `✅ Belum ada obrolan masuk yang memenuhi kriteria untuk kategori ${mode === 'kerja' ? 'Pekerjaan' : 'Pribadi'}.` });
            }
        }

    } catch (error) {
        console.error(`[GAGAL] (${waktuEksekusi}) Error: ${error.message}`);
    }
}

async function kirimRekapFinal(sock, mode) {
    let cache = bacaJSON(fileCacheRekap);
    if (!cache || Object.keys(cache).length === 0) return;

    let gabunganTeks = "";
    let adaData = false;

    for (let jam in cache) {
        let isiCache = cache[jam][mode === 'kerja' ? 'Pekerjaan' : 'Pribadi'];
        if (isiCache) {
            gabunganTeks += `\n[Sesi Jam ${jam}:00]\n${isiCache}\n`;
            adaData = true;
        }
    }

    if (!adaData) return;

    try {
        const myJid = sock.user.id.split(':')[0].split('@')[0] + '@s.whatsapp.net';
        const promptFinal = mode === 'kerja' 
            ? promptTeknis + "\n\nBuat Laporan Operasional Harian Final berdasarkan data berikut. Pastikan tetap terpisah antar grup dan waktu kejadian (jam) TIDAK BOLEH dihilangkan:"
            : promptUmum + "\n\nBuat Laporan Pribadi/Umum Harian Final berdasarkan data berikut. Pastikan tetap terpisah antar grup dan waktu kejadian (jam) TIDAK BOLEH dihilangkan:";
        
        const response = await prosesAI(promptFinal, gabunganTeks);
        
        if (response !== "[ERROR_LIMIT]" && response !== "[ERROR_SYSTEM]") {
            let kopLaporan = mode === 'kerja' ? `🌅 *LAPORAN REKAP PEKERJAAN FINAL*` : `☕ *LAPORAN REKAP PRIBADI FINAL*`;
            await sock.sendMessage(myJid, { 
                text: `${kopLaporan}\n📅 ${new Date().toLocaleDateString('id-ID')}\n\n${response}` 
            });
        } else {
            console.error(`Gagal mengirim rekap final otomatis (${mode}) karena Limit API.`);
        }
        
    } catch (error) {
        console.error(`Gagal mengirim rekap harian final (${mode}):`, error);
    }
}
