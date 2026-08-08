// Mengimpor modul File System dan node-cron
const fs = require('fs');
const cron = require('node-cron'); 

// Menentukan jalur penyimpanan database keuangan berupa file JSON
const dbPath = './keuangan.json';
// Menyiapkan struktur data awal
let db = { saldo: {}, mutasi: [] };

if (fs.existsSync(dbPath)) {
    db = JSON.parse(fs.readFileSync(dbPath));
}
const saveDb = () => fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));

const formatRp = (angka) => "Rp" + parseInt(angka).toLocaleString('id-ID');
const isCurrentMonth = (dateString) => {
    const d = new Date(dateString);
    const now = new Date();
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
};

const kategoriValid = ['anak', 'istri', 'suami', 'keluarga', 'tabungan'];
const ID_GRUP = "120363428750836332@g.us"; 

// 🟢 Menambahkan #tutupbuku ke daftar perintah yang sah
const validCommands = [
    '#masuk', '#keluar', '#pindah', '#rekapsaldo', 
    '#rekapmasuk', '#rekapkeluar', '#batal', '#ekspor', 
    '#reset', '#info', '#tutupbuku' 
];

module.exports = {
    name: 'keuangan',

    init(sock) {
        console.log("🔄 Sistem Auto-Ekspor Keuangan Bulanan Aktif...");
        
        // Jadwal: Menit ke-10, Jam 00, Tanggal 1, Setiap Bulan
        cron.schedule('10 0 1 * *', async () => {
            console.log("📊 Menjalankan Auto-Ekspor & Reset Keuangan...");
            
            if (db.mutasi.length === 0) {
                console.log("Tidak ada data untuk diekspor bulan ini.");
                return;
            }

            try {
                // 1. Membuat data CSV
                let csv = "ID,Tanggal,Jenis,Bank/Dari,Ke,Kategori,Nominal,Keterangan\n";
                db.mutasi.forEach(m => {
                    let tgl = new Date(m.tanggal).toLocaleString('id-ID');
                    let ketAman = (m.ket || '').replace(/,/g, ' '); 
                    csv += `${m.id},${tgl},${m.jenis},${m.bank||m.dari||''},${m.ke||''},${m.kategori||''},${m.nominal},${ketAman}\n`;
                });
                
                let prevDate = new Date();
                prevDate.setDate(0); 
                let namaBulan = prevDate.toLocaleString('id-ID', { month: 'long', year: 'numeric' });
                
                let fileName = `./Rekap_Keluarga_${namaBulan.replace(/\s/g, '_')}.csv`;
                fs.writeFileSync(fileName, csv); 

                // 2. Mengirim file ke Grup
                await sock.sendMessage(ID_GRUP, { 
                    document: fs.readFileSync(fileName), 
                    mimetype: 'text/csv', 
                    fileName: `Rekap_Keuangan_${namaBulan}.csv`,
                    caption: `📁 *LAPORAN KEUANGAN BULANAN OTOMATIS*\n\nBerikut rekap bulan *${namaBulan}*.\n\n⚠️ _Data transaksi telah dihapus, namun Saldo bank tetap tersimpan untuk bulan baru._`
                });

                // 3. Menghapus file CSV
                try { fs.unlinkSync(fileName); } catch(e) {}

                // 4. Hapus mutasi saja, SALDO TETAP DISIMPAN
                db.mutasi = []; 
                saveDb();
                
                console.log("✅ Auto-Ekspor sukses & Mutasi berhasil di-reset!");
            } catch (error) {
                console.error("❌ Gagal melakukan auto-ekspor:", error);
            }
        }, { timezone: "Asia/Jakarta" });
    },

    async execute(sock, msg, text, from) {
        if (from !== ID_GRUP) return false;

        const parts = text.split('/').map(part => part ? part.trim() : '');
        const cmd = parts[0].toLowerCase();
        
        if (!validCommands.includes(cmd)) return false;

        const sender = msg.key.participant || msg.key.remoteJid; 
        const reply = async (teks) => await sock.sendMessage(from, { text: teks }, { quoted: msg });

        try {
            if (cmd === '#masuk' && parts.length >= 3) {
                let bank = parts[1].toUpperCase();
                let nominal = parseInt(parts[2]);
                let ket = parts[3] || "Tanpa Keterangan";

                if (isNaN(nominal)) {
                    await reply("❌ Nominal harus berupa angka!");
                    return true;
                }

                db.saldo[bank] = (db.saldo[bank] || 0) + nominal;
                db.mutasi.push({ id: Date.now(), jenis: 'masuk', bank, nominal, ket, tanggal: new Date().toISOString(), pengirim: sender });
                saveDb();

                await reply(`✅ *PEMASUKAN DICATAT*\nBank: ${bank}\nJumlah: ${formatRp(nominal)}\nKet: ${ket}\n\nSaldo ${bank} sekarang: ${formatRp(db.saldo[bank])}`);
                return true;
            }

            if (cmd === '#keluar' && parts.length >= 4) {
                let bank = parts[1].toUpperCase();
                let nominal = parseInt(parts[2]);
                let kategori = parts[3].toLowerCase();
                let ket = parts[4] || "Tanpa Keterangan";

                if (isNaN(nominal)) {
                    await reply("❌ Nominal harus berupa angka!");
                    return true;
                }
                if (!kategoriValid.includes(kategori)) {
                    await reply(`❌ Kategori tidak valid!\nPilihan: ${kategoriValid.join(', ')}`);
                    return true;
                }
                if ((db.saldo[bank] || 0) < nominal) {
                    await reply(`❌ Saldo ${bank} tidak mencukupi! Sisa: ${formatRp(db.saldo[bank] || 0)}`);
                    return true;
                }

                db.saldo[bank] -= nominal;
                db.mutasi.push({ id: Date.now(), jenis: 'keluar', bank, nominal, kategori, ket, tanggal: new Date().toISOString(), pengirim: sender });
                saveDb();

                await reply(`✅ *PENGELUARAN DICATAT*\nBank: ${bank}\nJumlah: ${formatRp(nominal)}\nKategori: ${kategori}\nKet: ${ket}\n\nSisa saldo ${bank}: ${formatRp(db.saldo[bank])}`);
                return true;
            }

            if (cmd === '#pindah' && parts.length === 4) {
                let dari = parts[1].toUpperCase();
                let ke = parts[2].toUpperCase();
                let nominal = parseInt(parts[3]);

                if (isNaN(nominal)) {
                    await reply("❌ Nominal harus berupa angka!");
                    return true;
                }
                if ((db.saldo[dari] || 0) < nominal) {
                    await reply(`❌ Saldo ${dari} tidak cukup untuk transfer!`);
                    return true;
                }

                db.saldo[dari] -= nominal;
                db.saldo[ke] = (db.saldo[ke] || 0) + nominal;
                db.mutasi.push({ id: Date.now(), jenis: 'pindah', dari, ke, nominal, tanggal: new Date().toISOString(), pengirim: sender });
                saveDb();

                await reply(`✅ *TRANSFER INTERNAL BERHASIL*\nDari: ${dari}\nKe: ${ke}\nJumlah: ${formatRp(nominal)}`);
                return true;
            }

            if (cmd === '#rekapsaldo') {
                let msgText = "💰 *REKAP SALDO KELUARGA*\n\n";
                let total = 0;
                for (let b in db.saldo) {
                    msgText += `- ${b}: ${formatRp(db.saldo[b])}\n`;
                    total += db.saldo[b];
                }
                msgText += `\n*TOTAL KESELURUHAN: ${formatRp(total)}*`;
                await reply(msgText);
                return true;
            }

            if (cmd === '#rekapmasuk') {
                let tx = db.mutasi.filter(m => m.jenis === 'masuk' && isCurrentMonth(m.tanggal));
                let total = 0;
                let msgText = "📈 *REKAP PEMASUKAN BULAN INI*\n\n";
                
                tx.forEach(t => {
                    total += t.nominal;
                    msgText += `- [${t.bank}] ${formatRp(t.nominal)} (${t.ket})\n`;
                });
                msgText += `\n*TOTAL: ${formatRp(total)}*`;
                await reply(msgText);
                return true;
            }

            if (cmd === '#rekapkeluar') {
                let tx = db.mutasi.filter(m => m.jenis === 'keluar' && isCurrentMonth(m.tanggal));
                if (tx.length === 0) {
                    await reply("📉 Belum ada catatan pengeluaran bulan ini.");
                    return true;
                }

                let totalKeseluruhan = 0;
                let dataGrup = {};

                tx.forEach(t => {
                    if (!dataGrup[t.kategori]) dataGrup[t.kategori] = [];
                    dataGrup[t.kategori].push(t);
                    totalKeseluruhan += t.nominal;
                });

                let msgText = "📉 *REKAP PENGELUARAN BULAN INI*\n\n";
                for (let kat in dataGrup) {
                    msgText += `*📁 KATEGORI: ${kat.toUpperCase()}*\n`;
                    let subTotal = 0;
                    dataGrup[kat].forEach(item => {
                        subTotal += item.nominal;
                        msgText += `  ├ [${item.bank}] ${formatRp(item.nominal)} (${item.ket})\n`;
                    });
                    msgText += `  └ *Total ${kat}: ${formatRp(subTotal)}*\n\n`;
                }
                msgText += `=====================\n*🔴 GRAND TOTAL: ${formatRp(totalKeseluruhan)}*`;
                await reply(msgText);
                return true;
            }

            if (cmd === '#batal') {
                if (db.mutasi.length === 0) {
                    await reply("❌ Tidak ada transaksi untuk dibatalkan.");
                    return true;
                }
                let lastTx = db.mutasi.pop();
                
                if (lastTx.jenis === 'masuk') {
                    db.saldo[lastTx.bank] -= lastTx.nominal;
                } else if (lastTx.jenis === 'keluar') {
                    db.saldo[lastTx.bank] += lastTx.nominal;
                } else if (lastTx.jenis === 'pindah') {
                    db.saldo[lastTx.dari] += lastTx.nominal;
                    db.saldo[lastTx.ke] -= lastTx.nominal;
                }
                saveDb();
                await reply(`⏪ *TRANSAKSI DIBATALKAN*\nTransaksi terakhir [${lastTx.jenis} - ${formatRp(lastTx.nominal)}] dihapus dan saldo dikembalikan.`);
                return true;
            }

            if (cmd === '#ekspor') {
                if (db.mutasi.length === 0) {
                    await reply("❌ Belum ada data mutasi untuk diekspor.");
                    return true;
                }

                let csv = "ID,Tanggal,Jenis,Bank/Dari,Ke,Kategori,Nominal,Keterangan\n";
                db.mutasi.forEach(m => {
                    let tgl = new Date(m.tanggal).toLocaleString('id-ID');
                    let ketAman = (m.ket || '').replace(/,/g, ' '); 
                    csv += `${m.id},${tgl},${m.jenis},${m.bank||m.dari||''},${m.ke||''},${m.kategori||''},${m.nominal},${ketAman}\n`;
                });
                
                let fileName = './Rekap_Keluarga.csv';
                fs.writeFileSync(fileName, csv); 
                
                await sock.sendMessage(from, { 
                    document: fs.readFileSync(fileName), 
                    mimetype: 'text/csv', 
                    fileName: 'Rekap_Keuangan_Keluarga.csv' 
                }, { quoted: msg });
                try { fs.unlinkSync(fileName); } catch(e) {}
                return true;
            }

            // 🟢 FITUR MANUAL: JIKA AUTO-EKSPOR GAGAL (KARENA TERMUX MATI)
            if (cmd === '#tutupbuku') {
                if (db.mutasi.length === 0) {
                    await reply("❌ Belum ada data mutasi untuk diekspor.");
                    return true;
                }

                if (!parts[1] || parts[1].toLowerCase() !== 'yakin') {
                    await reply("⚠️ *PERINGATAN TUTUP BUKU MANUAL*\nFitur ini akan mengekspor CSV lalu **Menghapus Riwayat Mutasi** (Saldo tetap aman).\n\nJika yakin, ketik: *#tutupbuku/yakin*");
                    return true;
                }

                // 1. Ekspor CSV
                let csv = "ID,Tanggal,Jenis,Bank/Dari,Ke,Kategori,Nominal,Keterangan\n";
                db.mutasi.forEach(m => {
                    let tgl = new Date(m.tanggal).toLocaleString('id-ID');
                    let ketAman = (m.ket || '').replace(/,/g, ' '); 
                    csv += `${m.id},${tgl},${m.jenis},${m.bank||m.dari||''},${m.ke||''},${m.kategori||''},${m.nominal},${ketAman}\n`;
                });
                
                let fileName = `./Rekap_Keluarga_Manual.csv`;
                fs.writeFileSync(fileName, csv); 
                
                // 2. Kirim ke grup
                await sock.sendMessage(from, { 
                    document: fs.readFileSync(fileName), 
                    mimetype: 'text/csv', 
                    fileName: 'Rekap_Keuangan_Manual.csv',
                    caption: '📁 *LAPORAN KEUANGAN MANUAL*\nBerhasil mengekspor data mutasi dan menutup buku.' 
                }, { quoted: msg });
                try { fs.unlinkSync(fileName); } catch(e) {}

                // 3. Reset Mutasi (Sapu Bersih)
                db.mutasi = [];
                saveDb();
                
                await reply("✅ *MUTASI BERHASIL DIRESET*\nBuku keuangan telah ditutup secara manual, siap untuk pembukuan baru.");
                return true;
            }

            if (cmd === '#reset') {
                if (!parts[1] || parts[1].toLowerCase() !== 'yakin') {
                    await reply("⚠️ Yakin ingin menghapus semua data keuangan (termasuk Saldo)?\nJika yakin, ketik: *#reset/yakin*");
                    return true;
                }
                db = { saldo: {}, mutasi: [] };
                saveDb();
                await reply("⚠️ *DATA BERHASIL DIRESET*\nSistem dimulai kembali dari 0.");
                return true;
            }

            if (cmd === '#info') {
                let msgText = `🤖 *PANDUAN ASISTEN KEUANGAN KELUARGA* 🤖\n\n`;
                msgText += `📥 *1. MENCATAT PEMASUKAN*\nKetik: *#masuk/BANK/NOMINAL/KETERANGAN*\n\n`;
                msgText += `📤 *2. MENCATAT PENGELUARAN*\nKetik: *#keluar/BANK/NOMINAL/KATEGORI/KETERANGAN*\n*(Kategori: ${kategoriValid.join(', ')})*\n\n`;
                msgText += `🔀 *3. TRANSFER*\nKetik: *#pindah/ASAL/TUJUAN/NOMINAL*\n\n`;
                msgText += `📊 *4. CEK LAPORAN*\n*#rekapsaldo* | *#rekapmasuk* | *#rekapkeluar*\n\n`;
                msgText += `⚙️ *5. LAINNYA*\n*#batal* ➔ Undo transaksi\n*#ekspor* ➔ Download CSV (Tanpa Reset)\n*#tutupbuku/yakin* ➔ Ekspor & Hapus Mutasi\n*#reset/yakin* ➔ Hapus SEMUA data`;
                await reply(msgText);
                return true;
            }

            return false;
        } catch (err) {
            console.error("Error:", err);
            await reply("❌ Terjadi kesalahan sistem. Cek format pengetikan Anda.");
            return true;
        }
    }
};
