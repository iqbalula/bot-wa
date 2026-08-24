const cron = require('node-cron');
const axios = require('axios');
const { isMe } = require('../penting/utils');

async function getRandomAyah() {
    try {
        const randomAyahNumber = Math.floor(Math.random() * 6236) + 1;
        
        const [resArabic, resTranslation] = await Promise.all([
            axios.get(`https://api.alquran.cloud/v1/ayah/${randomAyahNumber}/quran-uthmani`),
            axios.get(`https://api.alquran.cloud/v1/ayah/${randomAyahNumber}/id.indonesian`)
        ]);

        const arabicText = resArabic.data.data.text;
        const translationText = resTranslation.data.data.text;
        const surahName = resArabic.data.data.surah.englishName;
        const surahNumber = resArabic.data.data.surah.number;
        const ayahInSurah = resArabic.data.data.numberInSurah;

        return `📖 *Renungan Al-Qur'an*\n\n` +
               `*QS. ${surahName} [${surahNumber}:${ayahInSurah}]*\n\n` +
               `${arabicText}\n\n` +
               `_"${translationText}"_`;
    } catch (error) {
        console.error('Gagal mengambil ayat Al-Qur\'an:', error);
        return 'Maaf, terjadi kesalahan saat mengambil data ayat Al-Qur\'an.';
    }
}

module.exports = {
    name: 'quran-hybrid',
    description: 'Kirim ayat Al-Qur\'an otomatis setiap jam 05:00 dan manual via $quran',

    init: (sock) => {
        cron.schedule('0 5 * * *', async () => {
            const targetJid = '6285791219787@s.whatsapp.net';
            const message = await getRandomAyah();
            await sock.sendMessage(targetJid, { text: message });
        });
    },

    execute: async (sock, msg, text, from, isOwner) => {
        if (!isOwner || !isMe(sock, from)) return false;

        if (text === '$quran') {
            const message = await getRandomAyah();
            await sock.sendMessage(from, { text: message }, { quoted: msg });
            return true;
        }

        return false;
    }
};