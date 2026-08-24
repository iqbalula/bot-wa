const axios = require('axios');
const cron = require('node-cron');
const { isMe } = require('../penting/utils');

async function getJadwalSholat() {
    try {
        const response = await axios.get('https://api.aladhan.com/v1/timingsByCity', {
            params: {
                city: 'Surabaya',
                country: 'Indonesia',
                method: 20
            }
        });

        const data = response.data.data;
        const timings = data.timings;
        const tanggal = data.date.readable;

        return `*JADWAL SHOLAT SURABAYA*\n` +
               `Tanggal: ${tanggal}\n\n` +
               `Subuh   : ${timings.Fajr}\n` +
               `Dzuhur  : ${timings.Dhuhr}\n` +
               `Ashar   : ${timings.Asr}\n` +
               `Maghrib : ${timings.Maghrib}\n` +
               `Isya    : ${timings.Isha}`;
    } catch (error) {
        console.error('Error fetching prayer times:', error);
        return 'Gagal mengambil data jadwal sholat dari API.';
    }
}

module.exports = {
    name: 'jadwal-sholat-surabaya',
    description: 'Modul jadwal sholat otomatis Surabaya dan trigger $sholat',

    init: (sock) => {
        cron.schedule('0 5 * * *', async () => {
            try {
                const pesan = await getJadwalSholat();
                console.log('[CRON 05:00] Berhasil mengambil/menjalankan pengingat jadwal sholat Surabaya.');
            } catch (err) {
                console.error('[CRON Error] Gagal menjalankan pengingat sholat:', err);
            }
        }, {
            scheduled: true,
            timezone: 'Asia/Jakarta'
        });
    },

    execute: async (sock, msg, text, from, isOwner) => {
        if (!isOwner || !isMe(sock, from)) return false;

        if (text && text.trim().toLowerCase() === '$sholat') {
            const jadwalPesan = await getJadwalSholat();
            await sock.sendMessage(from, { text: jadwalPesan }, { quoted: msg });
            return true;
        }

        return false;
    }
};