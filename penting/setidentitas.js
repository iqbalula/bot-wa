const fs = require('fs');
const path = require('path');

module.exports = {
  name: 'AutoSetIdentitas',
  execute: async (sock, msg, text, from, isOwner) => {
    
    // 🛑 SYARAT MUTLAK: Harus diketik langsung dari HP Anda
    if (!msg.key.fromMe) return false;

    if (text.trim().toLowerCase() === '#setidentitas') {
      // 1. Mendeteksi LID dari ruang obrolan
      const lidBaru = from.split('@')[0];
      
      // 2. Mendeteksi Nomor HP dari akun bot yang login
      const nomorHpBaru = sock.user.id.split(':')[0];

      const envPath = path.join(__dirname, '../.env');
      let envContent = '';
      
      if (fs.existsSync(envPath)) {
          envContent = fs.readFileSync(envPath, 'utf8');
      }

      // Proses update MY_LID dan MY_PHONE di .env
      const keysToUpdate = [
          { key: 'MY_LID', value: lidBaru },
          { key: 'MY_PHONE', value: nomorHpBaru }
      ];

      keysToUpdate.forEach(item => {
          if (envContent.includes(item.key + '=')) {
              const regex = new RegExp(item.key + '=.*', 'g');
              envContent = envContent.replace(regex, `${item.key}=${item.value}`);
          } else {
              envContent += `\n${item.key}=${item.value}`;
          }
      });

      fs.writeFileSync(envPath, envContent.trim(), 'utf8');

      // Update memori sistem agar tidak perlu restart
      process.env.MY_LID = lidBaru;
      process.env.MY_PHONE = nomorHpBaru;

      await sock.sendMessage(from, { 
          text: `✅ *OTOMASI IDENTITAS BERHASIL!*\n\nSistem telah mendeteksi identitas Anda:\n\n🔐 LID: ` + lidBaru + `\n📱 PHONE: ` + nomorHpBaru + `\n\nData telah disimpan ke brankas .env.` 
      }, { quoted: msg });
      
      return true;
    }
    
    return false;
  }
};