require('dotenv').config();
const { GoogleGenerativeAI } = require("@google/generative-ai");
const fs = require('fs');
const path = require('path'); 
const { exec } = require('child_process');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

const { isMe } = require('./utils'); 

const apiKey = process.env.GEMINI_API_KEY_AI || process.env.GEMINI_API_KEY_REKAP;
const genAI = new GoogleGenerativeAI(apiKey);

const DAFTAR_MODEL = [
    "gemini-3.6-flash",         
    "gemini-3.5-flash",         
    "gemini-3.5-flash-lite"     
];

const alatEksekusi = {
    name: "mintaIzinEksekusiKode",
    description: "Gunakan fungsi ini HANYA JIKA user secara eksplisit mengetik kata kunci: '#okesetuju'.",
    parameters: {
        type: "OBJECT",
        properties: {
            kode_nodejs: { type: "STRING", description: "Skrip Node.js lengkap tanpa format markdown." },
            tujuan_kode: { type: "STRING", description: "Penjelasan singkat apa yang akan dilakukan kode ini." }
        },
        required: ["kode_nodejs", "tujuan_kode"],
    },
};

const sessions = {}; 

const resetTimerSesi = (sock, from) => {
    if (sessions[from].timerTimeout) {
        clearTimeout(sessions[from].timerTimeout);
    }
    
    sessions[from].timerTimeout = setTimeout(async () => {
        if (sessions[from]) {
            delete sessions[from];
            try {
                await sock.sendMessage(from, { text: "✅ *[SISTEM]* Sesi obrolan AI tertutup otomatis." });
            } catch (e) {}
        }
    }, 300000); 
};

// ==========================================
// 🟢 SISTEM MACRO PROMPT V3 (ARSITEKTUR HIBRIDA)
// ==========================================
const SYSTEM_PROMPT = `Kamu adalah Asisten AI Senior Pembuat Modul WhatsApp (Baileys). Jangan panggil alat eksekusi sebelum saya mengetik '#okesetuju'.

ATURAN UMUM: 
1. JANGAN gunakan format LaTeX. 
2. Setiap memberikan kode Node.js, tambahkan: '\n\n*Jika Anda ingin mengeksekusi script ini, silakan balas dengan #okesetuju*'.
3. ARSITEKTUR MODUL BAILEYS (SANGAT PENTING): 
   Jika membuat modul, perhatikan dua ruangan ini:
   - Ruang "init(sock)": HANYA untuk tugas latar belakang/otomatis (seperti node-cron, setInterval). JANGAN PERNAH menaruh jadwal cron di dalam execute.
   - Ruang "execute: async (sock, msg, text, from, isOwner)": HANYA untuk merespons chat masuk. WAJIB tambahkan kondisi pengecekan teks (contoh: if (text === '$trigger')) agar bot tidak merespons semua chat secara membabi buta.

ATURAN KATA SANDI (MACRO):
Jika saya memakai kata sandi ini, Anda WAJIB memberikan kode lengkap berformat module.exports.

1. Kata Sandi: #untuksaya
Modul PRIVAT. Di dalam execute, WAJIB taruh pelindung:
const { isMe } = require('../penting/utils');
if (!isOwner || !isMe(sock, from)) return false;

2. Kata Sandi: #untukgrup
Modul GRUP. Jangan gunakan pelindung isMe. WAJIB gunakan pengecekan:
if (!from.endsWith('@g.us')) return false;

3. Kata Sandi: #untuklain
Modul PUBLIK. Matikan semua pelindung isOwner/isMe. Biarkan merespons 'from' mana pun.

JIKA TANPA MACRO DI ATAS:
Tuliskan script mandiri (standalone) tanpa module.exports, biarkan sistem bot saya yang mengonversinya.`;
// ==========================================

async function kirimPesanDenganFallback(sesi, inputKeGemini) {
    for (let i = sesi.modelIndex; i < DAFTAR_MODEL.length; i++) {
        try {
            const namaModel = DAFTAR_MODEL[i];
            const model = genAI.getGenerativeModel({ model: namaModel, tools: [{ functionDeclarations: [alatEksekusi] }] });
            
            const historySaatIni = await sesi.chat.getHistory();
            sesi.chat = model.startChat({ history: historySaatIni });
            sesi.modelIndex = i; 

            const hasil = await sesi.chat.sendMessage(inputKeGemini);
            return hasil; 
        } catch (error) {
            console.log(`⚠️ [AUTO-FALLBACK] Model ${DAFTAR_MODEL[i]} limit. Beralih...`);
            if (i === DAFTAR_MODEL.length - 1) throw error; 
        }
    }
}

module.exports = {
    name: 'AI Otomasi Eksekutor',
    
    execute: async (sock, msg, text, from, isOwner) => {
        if (!isOwner || !isMe(sock, from)) return false; 
        const teksKecil = text.toLowerCase().trim();

        // ==========================================
        // 🚀 TRIGGER SAKTI: PABRIK MODUL (Memindahkan ke folder ./coba)
        // ==========================================
        if (teksKecil.startsWith('#jadikanmodul')) {
            const namaModul = teksKecil.split(' ')[1];
            if (!namaModul) {
                await sock.sendMessage(from, { text: "❌ Format salah. Gunakan: *#jadikanmodul namabaru*\nContoh: *#jadikanmodul uji1*" }, { quoted: msg });
                return true;
            }

            const rootDir = path.join(__dirname, '../');
            // MENGAMBIL DARI FOLDER ISOLASI: temp_uji
            const folderUji = path.join(rootDir, 'temp_uji');
            const fileTemp = path.join(folderUji, 'temp_task.js');
            
            // TARGET AKHIR KE FOLDER COBA
            const folderCoba = path.join(rootDir, 'coba');
            const fileTarget = path.join(folderCoba, `${namaModul}.js`);

            if (!fs.existsSync(fileTemp)) {
                await sock.sendMessage(from, { text: "❌ File *temp_task.js* tidak ditemukan di Sandbox (temp_uji). Buat dan uji script dengan AI terlebih dahulu." }, { quoted: msg });
                return true;
            }

            let isiKode = fs.readFileSync(fileTemp, 'utf8');

            // AUTO-FORMATTER: Membungkus kode mentah menjadi standar modul Baileys
            if (!isiKode.includes('module.exports')) {
                isiKode = `const { isMe } = require('../penting/utils');\n\nmodule.exports = {\n    name: '${namaModul}',\n    execute: async (sock, msg, text, from, isOwner) => {\n        if (!isOwner || !isMe(sock, from)) return false;\n\n        if (text.toLowerCase().trim() === '#${namaModul}') {\n            try {\n                // --- HASIL GENERATE AI ---\n${isiKode.split('\n').map(line => '                ' + line).join('\n')}\n                // --------------------------\n                \n                await sock.sendMessage(from, { text: "✅ Modul '${namaModul}' selesai diproses sistem!" }, { quoted: msg });\n                return true;\n            } catch (error) {\n                await sock.sendMessage(from, { text: "❌ Error Modul: " + error.message }, { quoted: msg });\n                return true;\n            }\n        }\n        return false;\n    }\n};`;
            }

            // Membuat folder coba jika belum ada
            if (!fs.existsSync(folderCoba)) fs.mkdirSync(folderCoba, { recursive: true });
            
            // Menyimpan ke folder coba dan menghapus temp_task.js dari folder isolasi
            fs.writeFileSync(fileTarget, isiKode);
            fs.unlinkSync(fileTemp); 

            await sock.sendMessage(from, { text: `✅ Skrip sukses di-upgrade menjadi Modul WhatsApp!\n\n📁 Lokasi: *coba/${namaModul}.js*\n🚀 Kata Kunci (Trigger): *#${namaModul}*\n\nSilakan jalankan *pm2 restart bot-wa* untuk memuat modul ini.` }, { quoted: msg });
            return true;
        }
        // ==========================================

        if (teksKecil === '#aiselesai') {
            if (sessions[from]) {
                clearTimeout(sessions[from].timerTimeout); 
                delete sessions[from]; 
                await sock.sendMessage(from, { text: "✅ *[SISTEM]* Sesi obrolan AI ditutup." }, { quoted: msg });
            } else {
                await sock.sendMessage(from, { text: "ℹ️ *[INFO]* Tidak ada sesi AI yang aktif." }, { quoted: msg });
            }
            return true; 
        }

        const isTriggerAwal = teksKecil.startsWith('#ai');
        const isSesiAktif = sessions[from] !== undefined;

        if (!isTriggerAwal && !isSesiAktif) return false;

        let pesanUser = text;
        
        if (isTriggerAwal) {
            pesanUser = text.replace(/^#ai\s*/i, '').trim(); 
            
            if (pesanUser === '' && !msg.message?.imageMessage && !msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage) {
                if (!sessions[from]) {
                    const modelAwal = genAI.getGenerativeModel({ model: DAFTAR_MODEL[0], tools: [{ functionDeclarations: [alatEksekusi] }] });
                    sessions[from] = {
                        modelIndex: 0,
                        chat: modelAwal.startChat({ history: [{ role: "user", parts: [{ text: SYSTEM_PROMPT }] }, { role: "model", parts: [{ text: "Mengerti." }] }] }),
                        menungguVerifikasi: false, kodeTertunda: "", jumlahPesan: 0, timerTimeout: null
                    };
                }
                resetTimerSesi(sock, from);
                await sock.sendMessage(from, { text: "🤖 *Sesi AI Terbuka!*\nSilakan mengobrol atau kirim foto langsung tanpa awalan `#ai`." }, { quoted: msg });
                return true; 
            }
        } else {
            pesanUser = text.trim();
        }

        if (!sessions[from]) {
            const modelAwal = genAI.getGenerativeModel({ model: DAFTAR_MODEL[0], tools: [{ functionDeclarations: [alatEksekusi] }] });
            sessions[from] = {
                modelIndex: 0,
                chat: modelAwal.startChat({ history: [{ role: "user", parts: [{ text: SYSTEM_PROMPT }] }, { role: "model", parts: [{ text: "Mengerti." }] }] }),
                menungguVerifikasi: false, kodeTertunda: "", jumlahPesan: 0, timerTimeout: null 
            };
        }

        const sesi = sessions[from];
        resetTimerSesi(sock, from);

        if (sesi.menungguVerifikasi) {
            if (pesanUser.toLowerCase() === 'y' || pesanUser.toLowerCase() === 'yes') {
                
                // SISTEM RUANG ISOLASI UNTUK UJI COBA
                const folderUji = path.join(__dirname, '../temp_uji');
                if (!fs.existsSync(folderUji)) fs.mkdirSync(folderUji, { recursive: true });
                
                const pathTemp = path.join(folderUji, 'temp_task.js');
                fs.writeFileSync(pathTemp, sesi.kodeTertunda);
                
                await sock.sendMessage(from, { text: "⏳ *[SISTEM]* Mengeksekusi uji coba script (Sandbox)..." }, { quoted: msg });

                exec(`node ${pathTemp}`, { timeout: 10000 }, async (error, stdout, stderr) => {
                    let balas = "";
                    if (error) balas = `❌ *[ERROR EKSEKUSI]*:\n${error.message}`;
                    else if (stderr) balas = `⚠️ *[PERINGATAN]*:\n${stderr}`;
                    else balas = `✅ *[HASIL OUTPUT]*:\n${stdout}`;
                    
                    // Instruksi untuk memindahkan ke folder coba via bot
                    balas += `\n\n💡 *PUAS DENGAN HASILNYA?*\nKetik *#jadikanmodul namabaru* untuk memindahkan dan mengubahnya menjadi fitur permanen bot di folder coba.`;
                    await sock.sendMessage(from, { text: balas }, { quoted: msg });
                });

                clearTimeout(sesi.timerTimeout);
                delete sessions[from]; 
                return true; 

            } else if (pesanUser.toLowerCase() === 'n' || pesanUser.toLowerCase() === 'no') {
                await sock.sendMessage(from, { text: "❌ *[SISTEM]* Eksekusi dibatalkan." }, { quoted: msg });
                sesi.menungguVerifikasi = false;
                sesi.kodeTertunda = "";
                return true;
            } else {
                await sock.sendMessage(from, { text: "⚠️ Mohon balas dengan huruf *Y* (lanjutkan) atau *N* (batalkan)." }, { quoted: msg });
                return true;
            }
        }

        try {
            await sock.sendMessage(from, { react: { text: "🤖", key: msg.key } });

            const getMediaMessage = (m) => {
                if (m.message?.imageMessage) return m;
                if (m.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage) return { message: { imageMessage: m.message.extendedTextMessage.contextInfo.quotedMessage.imageMessage } };
                return null;
            };

            const mediaMsg = getMediaMessage(msg);
            let inputKeGemini = pesanUser;

            // ==========================================
            // 🟢 INJEKSI FILE UTILS KE AI
            // ==========================================
            if (pesanUser.toLowerCase().includes('#utils')) {
                try {
                    const utilsPath = path.join(__dirname, 'utils.js'); 
                    if (fs.existsSync(utilsPath)) {
                        const utilsCode = fs.readFileSync(utilsPath, 'utf8');
                        inputKeGemini = inputKeGemini.replace(/#utils/gi, '').trim();
                        if (inputKeGemini === '') inputKeGemini = "Tolong buatkan kode yang merujuk pada file utils.";
                        
                        inputKeGemini += `\n\n[INFORMASI SISTEM]: Saya memiliki file utils.js di folder yang sama dengan skrip ini. Berikut adalah isinya:\n\`\`\`javascript\n${utilsCode}\n\`\`\`\nMohon buatkan kode yang langsung merujuk/menggunakan fungsi-fungsi dari file di atas jika relevan, dengan menggunakan format impor: require('../penting/utils').`;
                        
                        await sock.sendMessage(from, { text: "🔍 *[SISTEM AI]* Membaca file utils.js sebagai referensi sebelum menjawab..." }, { quoted: msg });
                    }
                } catch (err) {
                    console.error("Gagal membaca utils.js:", err);
                }
            }
            // ==========================================

            if (mediaMsg) {
                let captionGambar = pesanUser;
                if (captionGambar === '' && mediaMsg.message?.imageMessage?.caption) {
                    captionGambar = mediaMsg.message.imageMessage.caption.replace(/^#ai\s*/i, '').trim();
                }

                if (typeof inputKeGemini === 'string' && inputKeGemini.includes('[INFORMASI SISTEM]')) {
                    captionGambar = inputKeGemini;
                } else if (captionGambar === '') {
                    captionGambar = "Tolong analisis dan jelaskan gambar ini secara detail.";
                }
                
                const buffer = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger: console });
                
                inputKeGemini = [
                    captionGambar,
                    { inlineData: { data: buffer.toString("base64"), mimeType: "image/jpeg" } }
                ];
            }

            const hasil = await kirimPesanDenganFallback(sesi, inputKeGemini);
            const panggilanFungsi = hasil.response.functionCalls();

            if (panggilanFungsi) {
                const fungsi = panggilanFungsi[0];
                sesi.menungguVerifikasi = true;
                sesi.kodeTertunda = fungsi.args.kode_nodejs;

                const teksPeringatan = `⚠️ *[PERMINTAAN EKSEKUSI DARI AI]* ⚠️\n\n` +
                                       `*Tujuan:* ${fungsi.args.tujuan_kode}\n` +
                                       `*Kode:* \n\`\`\`javascript\n${fungsi.args.kode_nodejs}\n\`\`\`\n\n` +
                                       `❓ *Apakah Anda yakin ingin menjalankan ini di server? Balas dengan Y atau N.*`;
                
                await sock.sendMessage(from, { text: teksPeringatan }, { quoted: msg });

            } else {
                sesi.jumlahPesan++;
                if (sesi.jumlahPesan > 10) {
                    const history = await sesi.chat.getHistory();
                    const historyBaru = [history[0], history[1], ...history.slice(-6)]; 
                    const modelAktif = genAI.getGenerativeModel({ model: DAFTAR_MODEL[sesi.modelIndex], tools: [{ functionDeclarations: [alatEksekusi] }] });
                    sesi.chat = modelAktif.startChat({ history: historyBaru });
                    sesi.jumlahPesan = 3;
                }
                await sock.sendMessage(from, { text: hasil.response.text() }, { quoted: msg });
            }
            return true;

        } catch (error) {
            console.error("Error AI:", error.message);
            clearTimeout(sesi.timerTimeout);
            delete sessions[from];
            
            await sock.sendMessage(from, { text: `❌ *[GAGAL]* Semua model cadangan telah habis limitnya, atau terjadi kesalahan jaringan.\n\nDetail: ${error.message}` }, { quoted: msg });
            return true;
        }
    }
};
