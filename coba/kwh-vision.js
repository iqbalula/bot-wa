const { google } = require('googleapis');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
require('dotenv').config();

// ==============================================================
// 1. KONEKSI & KONFIGURASI
// ==============================================================
const auth = new google.auth.GoogleAuth({
    keyFile: path.join(__dirname, '../credentials.json'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const spreadsheetId = '1EeXbN4MKKQSPw_Fg-AJtGHX59fa-qyKuPSVS-0v_k0I';

const apiKey = process.env.GEMINI_API_KEY_AI || process.env.GEMINI_API_KEY_REKAP;
const genAI = new GoogleGenerativeAI(apiKey);
const aiModel = genAI.getGenerativeModel({ model: "gemini-3.5-flash" });

const columnMap = {
    'G1': 'B', 'G2': 'E', 'G3': 'H', 'G4': 'K',
    'P1E': 'P', 'P1I': 'S', 'P2E': 'V', 'P2I': 'Y',
    'P3E': 'AB', 'P3I': 'AE', 'P4E': 'AH', 'P4I': 'AK',
    'SU12': 'AP', 'AX1': 'AS', 'AX2': 'AV',
    'SU3': 'AY', 'AX3': 'BB', 'SU4': 'BE', 'AX4': 'BH'
};

const decimalBlueprint = {
    'G1': 1, 'G2': 1, 'G3': 1, 'G4': 2,
    'P1E': 1, 'P1I': 1, 'P2E': 1, 'P2I': 1,
    'P3E': 2, 'P3I': 3, 'P4E': 0, 'P4I': 0,
    'SU12': 2, 'AX1': 2, 'AX2': 2,
    'SU3': 1, 'AX3': 0, 'SU4': 2, 'AX4': 2 
};

const pendingDeleteRequests = {};

// ==============================================================
// 2. FUNGSI BANTUAN (HELPER)
// ==============================================================
function colToIndex(col) {
    let letter = 0;
    for (let i = 0; i < col.length; i++) letter = letter * 26 + (col.charCodeAt(i) - 64);
    return letter - 1;
}

function getTargetDateStr(day, monthIdx, year) {
    return `${day.toString().padStart(2, '0')}/${(monthIdx + 1).toString().padStart(2, '0')}/${year}`;
}

function excelDateToJSDate(serial) {
    if (!serial || isNaN(serial)) return serial;
    const date_info = new Date(Math.round((serial - 25569) * 86400 * 1000));
    return `${date_info.getUTCDate().toString().padStart(2, '0')}/${(date_info.getUTCMonth() + 1).toString().padStart(2, '0')}/${date_info.getUTCFullYear()}`;
}

function formatKWH(val) {
    if (val === undefined || val === null || val === '' || val === 'NaN' || val === '#DIV/0!' || val === '-') return "0";
    let num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '.'));
    if (isNaN(num)) return val;
    return Math.round(num).toLocaleString('id-ID'); 
}

function formatMW(val) {
    if (val === undefined || val === null || val === '' || val === 'NaN' || val === '#DIV/0!' || val === '-') return "0,00";
    let num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '.'));
    if (isNaN(num)) return val;
    return num.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); 
}

function formatInput(val) {
    if (val === undefined || val === null || val === '' || val === 'NaN' || val === '#DIV/0!' || val === '-') return "0";
    return String(val).replace(/\./g, ',');
}

const padL = (str, len) => String(str).padStart(len, ' ');

// ==============================================================
// 3. FUNGSI EKSEKUSI HARI INI (OCR & TIMPA MANUAL & AUTO-FILL)
// ==============================================================
async function dapatkanBarisHariIni(sheets) {
    const response = await sheets.spreadsheets.values.get({
        spreadsheetId, range: 'DATABASE!A1:A100', valueRenderOption: 'UNFORMATTED_VALUE'
    });
    const rows = response.data.values || [];
    const dateObj = new Date();
    const currentMonthIdx = dateObj.getMonth();
    const currentDay = dateObj.getDate();
    const currentYear = dateObj.getFullYear();
    const targetFullDate = getTargetDateStr(currentDay, currentMonthIdx, currentYear);
    const todayVisualStr = `${currentDay}-${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][currentMonthIdx]}`;

    for (let i = 0; i < rows.length; i++) {
        if (rows[i]) {
            let cellStr = typeof rows[i][0] === 'number' ? excelDateToJSDate(rows[i][0]) : String(rows[i][0]);
            if (cellStr.includes('-')) {
                let p = cellStr.split('-');
                if (p.length === 3 && p[0].length === 4) cellStr = `${p[2]}/${p[1]}/${p[0]}`;
            }
            if (cellStr === targetFullDate || rows[i][0] === todayVisualStr) return i + 1;
        }
    }
    return -1;
}

async function suntikDataKeSheets(daftarUpdate) {
    const client = await auth.getClient();
    const sheets = google.sheets({ version: 'v4', auth: client });
    const targetRowNumber = await dapatkanBarisHariIni(sheets);
    
    if (targetRowNumber === -1) {
        return `❌ Gagal: Baris tanggal hari ini tidak ditemukan di Google Sheets.`;
    }

    const rowsData = await sheets.spreadsheets.values.get({
        spreadsheetId, 
        range: `DATABASE!A${targetRowNumber - 1}:BH${targetRowNumber}`, 
        valueRenderOption: 'UNFORMATTED_VALUE'
    });
    const rowKemarin = rowsData.data.values[0] || [];
    const rowHariIni = rowsData.data.values[1] || []; 

    const dataToUpdate = [];
    let logSukses = "";
    let jumlahAutoFill = 0;

    const updateMap = {};
    for(const item of daftarUpdate) updateMap[item.kode] = item.angka;

    for (const key in columnMap) {
        const colIdx = colToIndex(columnMap[key]);
        let yesterdayValRaw = rowKemarin[colIdx];
        let todayValRaw = rowHariIni[colIdx];

        if (updateMap[key] !== undefined) {
            let rawAngka = updateMap[key];
            let hasPunctuation = rawAngka.includes(',') || rawAngka.includes('.');
            let numValue = parseFloat(rawAngka.replace(/,/g, '.'));
            
            if (!isNaN(numValue)) {
                if (!hasPunctuation) numValue = numValue / Math.pow(10, decimalBlueprint[key] || 0);
                numValue = parseFloat(numValue.toFixed(4));
                let finalValueToSheet = numValue.toString().replace(/\./g, ',');

                dataToUpdate.push({ range: `DATABASE!${columnMap[key]}${targetRowNumber}`, values: [[finalValueToSheet]] });
                
                // 🟢 PERBAIKAN: Menambahkan keterangan (kwh kemarin : ...)
                let kwhKemarinFormatted = formatInput(yesterdayValRaw);
                logSukses += `▪️ *${key}* ➡️ ${finalValueToSheet} (kwh kemarin : ${kwhKemarinFormatted})\n`;
            }
        } else {
            if ((todayValRaw === undefined || todayValRaw === '') && yesterdayValRaw !== undefined && yesterdayValRaw !== '') {
                let finalAutoFill = typeof yesterdayValRaw === 'number' ? String(yesterdayValRaw).replace(/\./g, ',') : yesterdayValRaw;
                dataToUpdate.push({ range: `DATABASE!${columnMap[key]}${targetRowNumber}`, values: [[finalAutoFill]] });
                jumlahAutoFill++;
            }
        }
    }

    if (dataToUpdate.length === 0) return "⚠️ Tidak ada data angka valid untuk diperbarui.";
    await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'USER_ENTERED', data: dataToUpdate } });
    
    let pesanAkhir = `✅ *UPDATE KWH HARI INI BERHASIL!*\n\n${logSukses}`;
    if (jumlahAutoFill > 0) {
        pesanAkhir += `\n_(Terdapat ${jumlahAutoFill} parameter otomatis disamakan dengan hari kemarin)_\n`;
    }
    pesanAkhir += `\n_(Ketik $laporankwh untuk melihat hasil rekap)_`;
    
    return pesanAkhir;
}

// ==============================================================
// 4. FUNGSI TEKS LAMA ($LAPORAN, $UPDATEKWH, $DELETEKWH)
// ==============================================================
async function prosesDataKWHLama(pesan, from, sender) {
    try {
        const textUpper = pesan.trim().toUpperCase();
        const isPendingConfirm = pendingDeleteRequests[sender] !== undefined;

        if (textUpper === '$INFOKWH') {
            let info = `📖 *PANDUAN KWH BOT AI* 📖\n\n`;
            info += `1️⃣ *[FOTO]* Kirim foto panel dengan caption kodenya (Contoh: G1)\n`;
            info += `2️⃣ *$input g1 1234* (Koreksi cepat untuk hari ini)\n`;
            info += `3️⃣ *$updatekwh<tgl>* (Revisi data masa lalu. Contoh: $updatekwh21)\n`;
            info += `4️⃣ *$deletekwh<tgl>* (Hapus data historis)\n`;
            info += `5️⃣ *$laporankwh* (Cetak rekap hari ini)\n\n`;
            info += `===================================\n`;
            info += `*Daftar Kode Mesin / Parameter:*\n`;
            info += `▪️ *Generator* : G1, G2, G3, G4\n`;
            info += `▪️ *PLN Ekspor* : P1E, P2E, P3E, P4E\n`;
            info += `▪️ *PLN Impor* : P1I, P2I, P3I, P4I\n`;
            info += `▪️ *Startup (SU)* : SU12, SU3, SU4\n`;
            info += `▪️ *Auxiliary (AX)* : AX1, AX2, AX3, AX4`;
            return info;
        }

        const client = await auth.getClient();
        const sheets = google.sheets({ version: 'v4', auth: client });
        const dateObj = new Date();
        const namaBulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const currentMonthIdx = dateObj.getMonth();
        const currentDay = dateObj.getDate();
        const currentYear = dateObj.getFullYear();
        const todayVisualStr = `${currentDay}-${namaBulan[currentMonthIdx]}`; 

        if (textUpper === '$LAPORANKWH') {
            const dashResponse = await sheets.spreadsheets.values.get({ 
                spreadsheetId, 
                range: 'DASHBOARD!A1:L40', 
                valueRenderOption: 'UNFORMATTED_VALUE', 
                dateTimeRenderOption: 'FORMATTED_STRING' 
            });
            const dashRows = dashResponse.data.values || [];
            const findRow = (paramName) => dashRows.find(row => row[0] === paramName) || [];
            
            const blnValue = dashRows[0]?.[1];
            const tahun = dashRows[1]?.[1] || currentYear;
            const arrBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
            
            let namaBulanStr = blnValue;
            if (!isNaN(blnValue) && parseInt(blnValue) >= 1 && parseInt(blnValue) <= 12) {
                namaBulanStr = arrBulan[parseInt(blnValue) - 1];
            }
            
            const tglBulanTahun = `${currentDay} ${namaBulanStr} ${tahun}`;
            const lastDayOfMonth = new Date(tahun, currentMonthIdx + 1, 0).getDate();
            const sisaHari = lastDayOfMonth - currentDay;

            const G1 = findRow('Generator 1'); const G2 = findRow('Generator 2'); const G3 = findRow('Generator 3'); const G4 = findRow('Generator 4');
            const TotGen = findRow('Total Generator'); const TotPLN = findRow('Total PLN');
            const SU12 = findRow('StartUp 1&2'); const AX1 = findRow('Auxilary 1'); const AX2 = findRow('Auxilary 2');
            const SU3 = findRow('StartUp 3'); const AX3 = findRow('Auxilary 3'); const SU4 = findRow('StartUp 4'); const AX4 = findRow('Auxilary 4');
            const TotAux = findRow('Total StartUp+Aux');

            let laporan = `📊 *LAPORAN PRODUKSI KWH PLTU*\n`;
            laporan += `📅 *${tglBulanTahun}*\n\n`;

            laporan += `🏭 *PRODUKSI GENERATOR*\n`;
            laporan += `▪️ G1: ${formatKWH(G1[1])} kWh / ${formatMW(G1[2])} MW\n`;
            laporan += `▪️ G2: ${formatKWH(G2[1])} kWh / ${formatMW(G2[2])} MW\n`;
            laporan += `▪️ G3: ${formatKWH(G3[1])} kWh / ${formatMW(G3[2])} MW\n`;
            laporan += `▪️ G4: ${formatKWH(G4[1])} kWh / ${formatMW(G4[2])} MW\n`;
            laporan += `📈 Tot Gen: ${formatKWH(TotGen[1])} kWh / ${formatMW(TotGen[2])} MW\n`;
            laporan += `⚡ Tot PLN: ${formatKWH(TotPLN[1])} kWh / ${formatMW(TotPLN[2])} MW\n`;
            laporan += `─────────────────────\n\n`;

            laporan += `🗓️ *MTD S/D HARI INI*\n`;
            laporan += `▪️ G1: ${formatKWH(G1[3])} kWh / ${formatMW(G1[5])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G1[4])} kWh\n`;
            laporan += `▪️ G2: ${formatKWH(G2[3])} kWh / ${formatMW(G2[5])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G2[4])} kWh\n`;
            laporan += `▪️ G3: ${formatKWH(G3[3])} kWh / ${formatMW(G3[5])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G3[4])} kWh\n`;
            laporan += `▪️ G4: ${formatKWH(G4[3])} kWh / ${formatMW(G4[5])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G4[4])} kWh\n`;
            laporan += `📈 MTD Gen: ${formatKWH(TotGen[3])} kWh / ${formatMW(TotGen[5])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(TotGen[4])} kWh\n`;
            laporan += `⚡ MTD PLN: ${formatKWH(TotPLN[3])} kWh / ${formatMW(TotPLN[5])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(TotPLN[4])} kWh\n`;
            laporan += `─────────────────────\n\n`;

            laporan += `🎯 *TARGET BULANAN*\n`;
            laporan += `▪️ G1: ${formatKWH(G1[6])} kWh / ${formatMW(G1[8])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G1[7])} kWh\n`;
            laporan += `▪️ G2: ${formatKWH(G2[6])} kWh / ${formatMW(G2[8])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G2[7])} kWh\n`;
            laporan += `▪️ G3: ${formatKWH(G3[6])} kWh / ${formatMW(G3[8])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G3[7])} kWh\n`;
            laporan += `▪️ G4: ${formatKWH(G4[6])} kWh / ${formatMW(G4[8])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G4[7])} kWh\n`;
            laporan += `📈 Tar Gen: ${formatKWH(TotGen[6])} kWh / ${formatMW(TotGen[8])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(TotGen[7])} kWh\n`;
            laporan += `⚡ Tar PLN: ${formatKWH(TotPLN[6])} kWh / ${formatMW(TotPLN[8])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(TotPLN[7])} kWh\n`;
            laporan += `─────────────────────\n\n`;

            laporan += `⏳ *SISA MTG (${sisaHari} HARI)*\n`;
            laporan += `▪️ G1: ${formatKWH(G1[9])} kWh / ${formatMW(G1[11])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G1[10])} kWh\n`;
            laporan += `▪️ G2: ${formatKWH(G2[9])} kWh / ${formatMW(G2[11])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G2[10])} kWh\n`;
            laporan += `▪️ G3: ${formatKWH(G3[9])} kWh / ${formatMW(G3[11])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G3[10])} kWh\n`;
            laporan += `▪️ G4: ${formatKWH(G4[9])} kWh / ${formatMW(G4[11])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(G4[10])} kWh\n`;
            laporan += `📈 Sisa Gen: ${formatKWH(TotGen[9])} kWh / ${formatMW(TotGen[11])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(TotGen[10])} kWh\n`;
            laporan += `⚡ Sisa PLN: ${formatKWH(TotPLN[9])} kWh / ${formatMW(TotPLN[11])} MW\n`;
            laporan += `  └ Rata²: ${formatKWH(TotPLN[10])} kWh\n`;
            laporan += `─────────────────────\n\n`;

            laporan += `⚙️ *AUX & STARTUP HARI INI*\n`;
            laporan += `▪️ SU12: ${formatKWH(SU12[1])} kWh / ${formatMW(SU12[2])} MW\n`;
            laporan += `▪️ AX1 : ${formatKWH(AX1[1])} kWh / ${formatMW(AX1[2])} MW\n`;
            laporan += `▪️ AX2 : ${formatKWH(AX2[1])} kWh / ${formatMW(AX2[2])} MW\n`;
            laporan += `▪️ SU3 : ${formatKWH(SU3[1])} kWh / ${formatMW(SU3[2])} MW\n`;
            laporan += `▪️ AX3 : ${formatKWH(AX3[1])} kWh / ${formatMW(AX3[2])} MW\n`;
            laporan += `▪️ SU4 : ${formatKWH(SU4[1])} kWh / ${formatMW(SU4[2])} MW\n`;
            laporan += `▪️ AX4 : ${formatKWH(AX4[1])} kWh / ${formatMW(AX4[2])} MW\n`;
            laporan += `📉 Tot Aux: ${formatKWH(TotAux[1])} kWh / ${formatMW(TotAux[2])} MW\n\n`;

            laporan += `_Diperbarui otomatis dari KWH Bot_ 🤖`;
            return laporan;
        }

        const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: 'DATABASE!A1:BH100', valueRenderOption: 'UNFORMATTED_VALUE' });
        const rows = response.data.values || [];
        const updateMatch = textUpper.match(/^\$UPDATEKWH(\d{1,2})$/);
        const deleteMatch = textUpper.match(/^\$DELETEKWH(\d{1,2})$/);

        if (isPendingConfirm && (textUpper === 'Y' || textUpper === 'N')) {
            const targetDateStr = pendingDeleteRequests[sender]; 
            delete pendingDeleteRequests[sender];
            if (textUpper === 'N') return `✅ *Dibatalkan.* Data KWH aman.`;
            
            let targetRowIdx = rows.findIndex(r => r[0] && (String(r[0]) === targetDateStr || excelDateToJSDate(r[0]) === getTargetDateStr(parseInt(targetDateStr.split('-')[0]), namaBulan.indexOf(targetDateStr.split('-')[1]), currentYear)));
            if (targetRowIdx === -1) return `❌ Gagal hapus.`;
            
            const dataToUpdate = Object.values(columnMap).map(col => ({ range: `DATABASE!${col}${targetRowIdx + 1}`, values: [[""]] }));
            await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'USER_ENTERED', data: dataToUpdate } });
            return `🗑️ *SUKSES MENGHAPUS DATA* tanggal ${targetDateStr}.`;
        }

        if (updateMatch || deleteMatch) {
            let visualDateStr = todayVisualStr; 
            const inputDay = parseInt((updateMatch || deleteMatch)[1], 10);
            let targetMonthIdx = currentMonthIdx;
            if (inputDay > currentDay + 5) targetMonthIdx = currentMonthIdx === 0 ? 11 : currentMonthIdx - 1;
            visualDateStr = `${inputDay}-${namaBulan[targetMonthIdx]}`;

            let targetRowIdx = rows.findIndex(r => r[0] && (String(r[0]) === visualDateStr || excelDateToJSDate(r[0]) === getTargetDateStr(inputDay, targetMonthIdx, currentYear)));
            if (targetRowIdx === -1) return `❌ Gagal: Tanggal ${visualDateStr} tidak ditemukan.`;

            if (deleteMatch) {
                pendingDeleteRequests[sender] = visualDateStr;
                return `⚠️ *KONFIRMASI HAPUS SEMUA DATA KWH TANGGAL ${visualDateStr}*\nBalas dengan Y atau N.`;
            }
            
            let templateReply = `🤖 *Data KWH Tanggal (${visualDateStr}):*\n_(Ganti angka untuk merevisi. Kosongkan jika tetap)_\n\n`;
            for (const key in columnMap) {
                templateReply += `${key} = ${formatInput(rows[targetRowIdx][colToIndex(columnMap[key])])}\n`;
            }
            return templateReply;
        }

        if (pesan.includes('=') && pesan.includes('Tanggal (')) {
            const visualDateStr = pesan.match(/Tanggal \((.*?)\)/)[1].trim(); 
            let targetRowIdx = rows.findIndex(r => r[0] && (String(r[0]) === visualDateStr || excelDateToJSDate(r[0]) === getTargetDateStr(parseInt(visualDateStr.split('-')[0]), namaBulan.indexOf(visualDateStr.split('-')[1]), currentYear)));
            if (targetRowIdx === -1) return `❌ Gagal update historis.`;

            const dataToUpdate = [];
            const barisPesan = pesan.split('\n');
            let rowKemarin = rows[targetRowIdx > 0 ? targetRowIdx - 1 : targetRowIdx] || [];

            for (const baris of barisPesan) {
                if (baris.includes('=')) {
                    const [kode, rawNilai] = baris.split('=');
                    const key = kode.trim().toUpperCase();
                    if (columnMap[key]) {
                        let cleanText = rawNilai.split('(')[0].trim().toUpperCase();
                        let targetValRaw = (rows[targetRowIdx] || [])[colToIndex(columnMap[key])];
                        let finalVal = cleanText === '' ? String(targetValRaw !== undefined ? targetValRaw : '0').replace(/\./g, ',') : cleanText.replace(/[A-Z\s]/g, '').replace(/\./g, ',');
                        dataToUpdate.push({ range: `DATABASE!${columnMap[key]}${targetRowIdx + 1}`, values: [[finalVal]] });
                    }
                }
            }
            if (dataToUpdate.length > 0) {
                await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'USER_ENTERED', data: dataToUpdate } });
                return `✅ *SUKSES REVISI HISTORIS* tanggal ${visualDateStr}.`;
            }
        }
        return null;
    } catch (error) { return `❌ *ERROR GOOGLE SHEETS:* ${error.message}`; }
}

// ==============================================================
// 5. MAIN EXECUTE ROUTER
// ==============================================================
module.exports = {
    name: 'Vision KWH PLTU (Full Version)',
    init: () => { console.log(`✅ Mesin Mata Gemini & Dasbor Historis KWH Berhasil Dihidupkan!`); },
    execute: async (sock, msg, text, from, isOwner) => {
        const targetGrupKWH = "120363235020452154@g.us";
        if (from !== targetGrupKWH) return false;

        const senderId = msg.key.participant || msg.key.remoteJid;
        const tipePesan = Object.keys(msg.message || {})[0];
        const isiPesanTeks = (msg.message.conversation || msg.message.extendedTextMessage?.text || "");
        const textUpper = isiPesanTeks.trim().toUpperCase();

        if (textUpper.startsWith('$INPUT')) {
            let teksKoreksi = textUpper.replace('$INPUT', '').trim();
            const parts = teksKoreksi.split(/[\s=]+/); 
            if (parts.length >= 2 && columnMap[parts[0].toUpperCase()]) {
                await sock.sendPresenceUpdate('composing', from);
                let angkaMentah = parts[1].replace(/[^0-9.,]/g, ''); 
                const hasil = await suntikDataKeSheets([{ kode: parts[0].toUpperCase(), angka: angkaMentah }]);
                await sock.sendMessage(from, { text: hasil }, { quoted: msg });
                return true;
            }
        }

        const isUserPendingConfirm = pendingDeleteRequests[senderId] !== undefined && (textUpper === 'Y' || textUpper === 'N');
        const isTriggerLama = textUpper === '$LAPORANKWH' || textUpper === '$INFOKWH' || textUpper.match(/^\$UPDATEKWH(\d{1,2})$/) || textUpper.match(/^\$DELETEKWH(\d{1,2})$/) || (isiPesanTeks.includes('=') && isiPesanTeks.includes('Tanggal (')) || isUserPendingConfirm;

        if (isTriggerLama) {
            await sock.sendPresenceUpdate('composing', from);
            const balasanKWH = await prosesDataKWHLama(isiPesanTeks, from, senderId);
            if (balasanKWH) {
                if (isUserPendingConfirm) await sock.sendMessage(from, { text: balasanKWH });
                else await sock.sendMessage(from, { text: balasanKWH }, { quoted: msg });
                return true;
            }
        }

        if (tipePesan === 'imageMessage') {
            const captionBersih = (msg.message.imageMessage.caption || "").trim().toUpperCase().replace(/\s+/g, '');
            let kodeDitemukan = [];
            for (const item of captionBersih.split(',')) if (columnMap[item]) kodeDitemukan.push(item);

            if (kodeDitemukan.length > 0) {
                await sock.sendMessage(from, { text: "⏳ _Mata AI sedang membaca foto KWH meter Anda..._" });
                try {
                    const stream = await downloadContentFromMessage(msg.message.imageMessage, 'image');
                    let buffer = Buffer.from([]);
                    for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);

                    const prompt = `Anda adalah ahli pembaca meteran listrik.
                    - Baca angka di layar dari BARIS PALING ATAS hingga KE BAWAH.
                    - KHUSUS METERAN ANALOG: Jika tidak ada titik/koma tercetak di layar, tulis angkanya lurus saja. Jika digit belakang menggantung, baca angka yang sedang dilewati.
                    - KHUSUS METERAN DIGITAL: Jika terlihat jelas ada titik atau koma (contoh: 8.2182 atau 606.75), TULIS TITIK/KOMA TERSEBUT APA ADANYA.
                    - Abaikan teks huruf (KWH, MWH, dll).
                    - PENTING: Pisahkan setiap baris angka dengan tanda TITIK KOMA (;). Jangan menggunakan koma untuk memisahkan baris!`;

                    const result = await aiModel.generateContent([prompt, { inlineData: { data: buffer.toString("base64"), mimeType: msg.message.imageMessage.mimetype } }]);
                    const responseAI = await result.response;
                    
                    const angkaDiekstrak = responseAI.text().split(';').map(str => str.replace(/[^0-9.,]/g, ''));
                    const angkaValid = angkaDiekstrak.filter(val => val !== '');

                    if (angkaValid.length === 0) {
                        await sock.sendMessage(from, { text: `⚠️ *GAGAL BACA ANGKA*\nPastikan foto jelas. Silakan timpa manual: *$input ${kodeDitemukan[0]} 123456*` });
                        return true;
                    }

                    const daftarKirim = [];
                    for (let i = 0; i < Math.min(kodeDitemukan.length, angkaValid.length); i++) {
                        daftarKirim.push({ kode: kodeDitemukan[i], angka: angkaValid[i] });
                    }

                    const hasilAkhir = await suntikDataKeSheets(daftarKirim);
                    
                    // 🟢 PERBAIKAN: Menambahkan pesan override manual di bawah hasil foto
                    let pesanSukses = hasilAkhir + `\n\n_Jika angka AI keliru, timpa manual dengan mengetik:_`;
                    for (const req of daftarKirim) pesanSukses += `\n*$input ${req.kode.toLowerCase()} [angkanya]*`;

                    await sock.sendMessage(from, { text: pesanSukses });
                    return true;
                } catch (error) {
                    await sock.sendMessage(from, { text: `❌ *ERROR AI:* ${error.message}` });
                }
            }
        }
        return false;
    }
};
