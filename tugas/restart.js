const { exec } = require('child_process');
// 🟢 PERBAIKAN: Keluar dari folder 'tugas' (../), lalu masuk ke folder 'penting'
const { isMe } = require('../penting/utils'); 

module.exports = {
  name: 'Restart',
  execute: async (sock, msg, text, from, isOwner) => {
    
    // ==========================================
    // 🛑 BLOK KEAMANAN TERPUSAT
    // ==========================================
    // Langsung tolak jika bukan Owner ATAU bukan chat dari diri sendiri
    if (!isOwner || !isMe(sock, from)) {
        return false; 
    }
    // ==========================================

    if (text.trim().toLowerCase() === '#restartbot') {
      await sock.sendMessage(from, { text: '🔄 *Mereset sistem PM2...*' }, { quoted: msg });
      
      exec('pm2 restart bot-wa', (error, stdout, stderr) => {
          if (error) {
              console.error(`Gagal mereset PM2: ${error.message}`);
          }
      });
      
      return true;
    }
    
    return false;
  }
};
