const { google } = require('googleapis');

// Menggunakan GoogleAuth (Metode modern yang lebih aman dan anti-error)
const auth = new google.auth.GoogleAuth({
    keyFile: './credentials.json',
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
});

const sheets = google.sheets({ version: 'v4', auth: auth });

// ID Rahasia file Laporan KWH Anda
const spreadsheetId = '1EeXbN4MKKQSPw_Fg-AJtGHX59fa-qyKuPSVS-0v_k0I';

async function cekKoneksi() {
    console.log("Mencoba mengetuk pintu Google Sheets dengan KTP baru...");
    try {
        const response = await sheets.spreadsheets.values.get({
            spreadsheetId: spreadsheetId,
            range: 'DASHBOARD!A4',
        });

        console.log("SUKSES MASUK! 🎉");
        console.log("Bot melihat isi sel A4 adalah:", response.data.values[0][0]);
    } catch (error) {
        console.error("Masih gagal:", error.message);
    }
}

cekKoneksi();
