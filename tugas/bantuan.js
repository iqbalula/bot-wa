module.exports = {
    name: 'bantuan',
    
    // 🟢 Menerima status isOwner dari index.js
    async execute(sock, msg, text, from, isOwner) {
        
        // 🛑 FILTER: Hanya jalankan jika bukan grup DAN benar-benar dikirim oleh Anda
        if (from.endsWith('@g.us') || !isOwner) return false;

        const cmd = text.toLowerCase().trim();

        // Jika user mengetik #help, #bantuan, atau #menu
        if (cmd === '#help' || cmd === '#bantuan' || cmd === '#menu') {
            let helpText = `🤖 *PUSAT BANTUAN BOT (GLOBAL)* 🤖\n\n`;
            
            helpText += `*📁 MODUL KEUANGAN (Hanya di Grup)*\n`;
            helpText += `• #masuk/BANK/NOMINAL/KET\n`;
            helpText += `• #keluar/BANK/NOMINAL/KATG/KET\n`;
            helpText += `• #pindah/ASAL/TUJUAN/NOMINAL\n`;
            helpText += `• #rekapsaldo | #rekapmasuk | #rekapkeluar\n`;
            helpText += `• #batal | #ekspor | #reset/yakin | #info\n\n`;
            
            helpText += `*🗓️ MODUL JADWAL FOTO (Chat Pribadi)*\n`;
            helpText += `* #jadwal HH.MM\n`;
            helpText += `• #jadwal HH.MM/ID_GRUP\n`;
            helpText += `• #selesai\n`;
            helpText += `• #batal HH.MM\n`;
            helpText += `• #infojadwal\n\n`;
            
            helpText += `*🏓 MODUL SISTEM*\n`;
            helpText += `• !ping ➔ Cek status bot`;
            
            await sock.sendMessage(from, { text: helpText }, { quoted: msg });
            return true;
        }

        return false;
    }
};
