const axios = require('axios');
const cron = require('node-cron');
const { isMe } = require('../penting/utils');

async function getJadwalSholatSurabaya() {
    try {
        const response = await axios.get('https://api.aladhan.com/v1/timingsByCity', {
            params: {
                city: 'Surabaya',
                country: 'Indonesia',
                method: 20
            }
        });

        const timings = response.data.data.timings;
        const date = response.data.data.date.readable;

        return `*JADWAL SHOLAT SURABAYA*\n` +
               `Tanggal: ${date}\n\n` +
               `Fajr (Subuh) : ${timings.Fajr}\n` +
               `Dhuhr (Dzuhur): ${timings.Dhuhr}\n` +
               `Asr (Ashar)   : ${timings.Asr}\n` +
               `Maghrib       : ${timings.Maghrib}\n` +
               `Isha (Isya)   : ${timings.Isha}\n\n` +
               `_Imsak: ${timings.Imsak} | Terbit: ${timings.Sunrise}_`;
    } catch (error) {
        console.error('Error fetching prayer times:', error);
        return 'Gagal mengambil data jadwal sholat dari API Global.';
    }
}

module.exports = {
    name: 'sholat-surabaya',

    init: (sock) => {
        cron.schedule('0 5 * * *', async () => {
            console.log('[CRON] Mengirimkan jadwal sholat harian Surabaya (05:00)...');
            const jadwal = await getJadwalSholatSurabaya();
            
            if (sock.user && sock.user.id) {
                const selfJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
                await sock.sendMessage(selfJid, { 
                    text: `*[JADWAL OTOMATIS 05:00]*\n\n${jadwal}` 
                });
            }
        }, {
            scheduled: true,
            timezone: "Asia/Jakarta"
        });
    },

    execute: async (sock, msg, text, from, isOwner) => {
        if (!isOwner || !isMe(sock, from)) return false;

        if (text.trim().toLowerCase() !== '$sholat') return false;

        const pesanJadwal = await getJadwalSholatSurabaya();
        await sock.sendMessage(from, { text: pesanJadwal }, { quoted: msg });
    }
};