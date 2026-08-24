const cron = require('node-cron');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const TARGET_GROUP_ID = '120363428750836332@g.us';

const SYSTEM_PROMPT = `Bertindaklah sebagai Analis Data E-Commerce Senior. Analisis dan buat daftar produk terlaris di Shopee dan Tokopedia Indonesia. WAJIB dasarkan data Anda pada 3 sumber faktual: 1) Laporan riset pasar (seperti Compas.co.id / iPrice), 2) Lonjakan kata kunci di Google Trends Indonesia, dan 3) Barang yang sedang viral di TikTok/Sosial Media. Jangan mengarang data.

ATURAN KONTEKS MUSIMAN (SANGAT PENTING):
Perhatikan bulan apa yang sedang Anda analisis. Anda WAJIB memasukkan minimal 5 produk musiman (seasonal) yang berkaitan erat dengan perayaan atau event nasional di bulan tersebut (Contoh: Agustus wajib ada produk Kemerdekaan/HUT RI, Ramadhan/April wajib ada produk puasa/lebaran, Desember wajib ada produk akhir tahun).

ATURAN FORMAT WHATSAPP (SANGAT PENTING):
Jangan gunakan bullet points bertingkat. Gunakan format Blockquote WhatsApp (tanda >) agar rapi. Buat paragraf pengantar sesingkat mungkin. 
Tulis setiap produk TEPAT seperti format di bawah ini:

*1. [Nama Kategori Produk] [Emoji]*
> 🏷️ *Produk:* [Nama spesifik/merk]
> 📈 *Tren:* [Penjelasan singkat viral di TikTok & Google Trends]
> 🛒 *Pasar:* [Penjelasan data penjualan Shopee/Tokopedia & Riset]`;

// 🟢 FUNGSI BARU: Mengambil Kalender Dinamis (Tanggal, Bulan, Tahun)
function getWaktuSekarang() {
    const namaBulan = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const sekarang = new Date();
    return {
        tanggal: sekarang.getDate(),
        bulan: namaBulan[sekarang.getMonth()],
        tahunIni: sekarang.getFullYear(),
        tahunLalu: sekarang.getFullYear() - 1
    };
}

async function generateEcommerceReport(userPrompt) {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY_AI);
    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });
    
    const response = await model.generateContent([
        { text: SYSTEM_PROMPT },
        { text: userPrompt }
    ]);

    return response.response.text();
}

module.exports = {
    name: 'ecommerce-report',

    init: (sock) => {
        // 1. Cron Bulanan: Setiap tanggal 1 jam 07:00
        cron.schedule('0 7 1 * *', async () => {
            try {
                const waktu = getWaktuSekarang();
                // 🟢 PROMPT DIUPDATE: Menginjeksikan konteks bulan dan tahun
                const prompt = `Sekarang adalah bulan ${waktu.bulan} ${waktu.tahunIni}. Buat laporan history penjualan bulan yang sama tahun lalu, yaitu khusus untuk bulan ${waktu.bulan} tahun ${waktu.tahunLalu} (15 produk terlaris).`;
                
                const report = await generateEcommerceReport(prompt);
                await sock.sendMessage(TARGET_GROUP_ID, {
                    text: `📊 *LAPORAN E-COMMERCE BULANAN (HISTORIS)* 📊\n\n${report}`
                });
            } catch (error) {
                console.error('[CRON ERROR] Gagal membuat laporan bulanan:', error);
            }
        });

        // 2. Cron Mingguan: Setiap hari Minggu jam 06:50
        cron.schedule('50 6 * * 0', async () => {
            try {
                const waktu = getWaktuSekarang();
                // 🟢 PROMPT DIUPDATE: Menginjeksikan konteks tanggal spesifik
                const prompt = `Sekarang adalah tanggal ${waktu.tanggal} ${waktu.bulan} ${waktu.tahunIni}. Buat laporan tren viral seminggu terakhir mundur dari tanggal hari ini (7 produk terlaris/viral).`;
                
                const report = await generateEcommerceReport(prompt);
                await sock.sendMessage(TARGET_GROUP_ID, {
                    text: `🔥 *LAPORAN TREN E-COMMERCE MINGGUAN* 🔥\n\n${report}`
                });
            } catch (error) {
                console.error('[CRON ERROR] Gagal membuat laporan mingguan:', error);
            }
        });
    },

    execute: async (sock, msg, text, from, isOwner) => {
        // Pelindung Khusus Grup
        if (!from.endsWith('@g.us')) return false;

        const command = text ? text.trim() : '';

        // Trigger Manual Bulanan
        if (command === '$trenbulan') {
            await sock.sendMessage(from, { text: '⏳ Sedang menganalisis data e-commerce bulanan...' }, { quoted: msg });
            try {
                const waktu = getWaktuSekarang();
                const prompt = `Sekarang adalah bulan ${waktu.bulan} ${waktu.tahunIni}. Buat laporan history penjualan bulan yang sama tahun lalu, yaitu khusus untuk bulan ${waktu.bulan} tahun ${waktu.tahunLalu} (15 produk terlaris).`;
                
                const report = await generateEcommerceReport(prompt);
                await sock.sendMessage(from, {
                    text: `📊 *LAPORAN E-COMMERCE BULANAN (HISTORIS)* 📊\n\n${report}`
                }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { text: `❌ Gagal mengambil data: ${error.message}` }, { quoted: msg });
            }
            return true;
        }

        // Trigger Manual Mingguan
        if (command === '$trenminggu') {
            await sock.sendMessage(from, { text: '⏳ Sedang menganalisis tren viral seminggu terakhir...' }, { quoted: msg });
            try {
                const waktu = getWaktuSekarang();
                const prompt = `Sekarang adalah tanggal ${waktu.tanggal} ${waktu.bulan} ${waktu.tahunIni}. Buat laporan tren viral seminggu terakhir mundur dari tanggal hari ini (7 produk terlaris/viral).`;
                
                const report = await generateEcommerceReport(prompt);
                await sock.sendMessage(from, {
                    text: `🔥 *LAPORAN TREN E-COMMERCE MINGGUAN* 🔥\n\n${report}`
                }, { quoted: msg });
            } catch (error) {
                await sock.sendMessage(from, { text: `❌ Gagal mengambil data: ${error.message}` }, { quoted: msg });
            }
            return true;
        }

        return false;
    }
};
