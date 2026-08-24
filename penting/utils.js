module.exports = {
    // Fungsi untuk memvalidasi apakah chat ini benar-benar dari Tuan Pemilik
    isMe: (sock, from) => {
        // Ambil ID pengirim pesan saat ini
        const senderId = from.split(':')[0].split('@')[0];
        
        // 1. Cek Dinamis: Membaca nomor bot yang sedang login
        const myBotId = sock.user.id.split(':')[0]; 
        const isNomorLogin = (senderId === myBotId);
        
        // 2. Cek Brankas KTP 1: Membaca Nomor HP dari .env
        const isPhoneBrankas = (senderId === process.env.MY_PHONE);
        
        // 3. Cek Brankas KTP 2: Membaca LID dari .env
        const isLIDBrankas = (senderId === process.env.MY_LID);
        
        // Jika SATU SAJA dari ketiga syarat di atas terpenuhi, pintu DIBUKA!
        return isNomorLogin || isPhoneBrankas || isLIDBrankas;
    }
};
