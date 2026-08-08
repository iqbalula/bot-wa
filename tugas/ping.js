module.exports = {
    name: 'ping',
    
    // 🟢 Menerima status isOwner dari index.js
    async execute(sock, msg, text, from, isOwner) {
        
        // 🛑 FILTER BARU: Hanya jalankan jika bukan grup DAN benar-benar dikirim oleh Anda
        if (from.endsWith('@g.us') || !isOwner) return false;

        if (text.toLowerCase() !== '!ping') return false;

        const reply = async (teks) => await sock.sendMessage(from, { text: teks }, { quoted: msg });
        
        await reply("Pong! Sistem modular berhasil berjalan.");
        
        return true; 
    }
};
