// 🟢 Panggil Satpam dari kamar sebelah (folder 'penting')
const { isMe } = require('./utils'); 

module.exports = {
    name: 'bantuan',
    
    async execute(sock, msg, text, from, isOwner) {
        // ==========================================
        // 🛑 BLOK KEAMANAN TERPUSAT
        // ==========================================
        // Jika bukan dari Anda atau bukan dari ruang chat pribadi Anda, tolak!
        if (!isOwner || !isMe(sock, from)) {
            return false; 
        }
        // ==========================================

        const cmd = text.toLowerCase().trim();

        if (cmd === '#help' || cmd === '#bantuan' || cmd === '#menu') {
            let helpText = `🤖 *PUSAT BANTUAN BOT (GLOBAL)* 🤖\n\n`;
            
            helpText += `*📁 MODUL KEUANGAN (Hanya di Grup)*\n`;
            helpText += `• #masuk/BANK/NOMINAL/KET\n`;
            helpText += `• #keluar/BANK/NOMINAL/KATG/KET\n`;
            helpText += `• #pindah/ASAL/TUJUAN/NOMINAL\n`;
            helpText += `• #rekapsaldo | #rekapmasuk | #rekapkeluar\n`;
            helpText += `• #batal | #ekspor\n`;
            helpText += `• #tutupbuku/yakin ➔ Tutup buku & reset mutasi\n`;
            helpText += `• #reset/yakin | #info\n\n`;
            
            helpText += `*🗓️ MODUL JADWAL FOTO (Chat Pribadi)*\n`;
            helpText += `• #jadwal HH.MM/ID_GRUP\n`;
            helpText += `• #selesai\n`;
            helpText += `• #batal HH.MM\n`;
            helpText += `• #infojadwal\n\n`;
            
            helpText += `*📊 MODUL REKAP GRUP (Chat Pribadi)*\n`;
            helpText += `• #list ➔ Lihat daftar ID grup & status\n`;
            helpText += `• #addgrup ID | Kategori | Nama Pendek\n`;
            helpText += `• #delgrup ID_Grup\n`;
            helpText += `• #rekapmanual ➔ Rekap instan Pekerjaan\n`;
            helpText += `• #rekappribadi ➔ Rekap instan Pribadi\n\n`;

            helpText += `*🧠 MODUL AI & OTOMASI (Chat Pribadi)*\n`;
            helpText += `• #ai ➔ Buka sesi obrolan/analisis foto dengan AI\n`;
            helpText += `• #aiselesai ➔ Tutup paksa sesi AI\n`;
            helpText += `• #okesetuju ➔ Beri izin AI mengeksekusi kode sistem\n\n`;

            helpText += `*📈 MODUL RISET TREN PRODUK*\n`;
            helpText += `• #cektren ➔ Cari ide produk viral hari ini\n\n`;
            
            helpText += `*🏓 MODUL SISTEM*\n`;
            helpText += `• !ping ➔ Cek status latensi bot\n`;
            // 🟢 TRIGGER BARU DITAMBAHKAN DI SINI
            helpText += `• #setidentitas ➔ Deteksi & simpan KTP bot ke .env\n`; 
            helpText += `• #restartbot ➔ Restart sistem PM2 Termux`;
            
            await sock.sendMessage(from, { text: helpText }, { quoted: msg });
            return true;
        }

        return false;
    }
};
