require('dotenv').config();
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const { PrismaClient } = require('@prisma/client');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const fs = require('fs');

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../public/uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer config for banner uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, Date.now() + '-' + Math.random().toString(36).substr(2, 9) + ext);
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 4 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowed = /jpeg|jpg|png|gif|webp/;
        const extOk = allowed.test(path.extname(file.originalname).toLowerCase());
        const mimeOk = allowed.test(file.mimetype.split('/')[1]);
        if (extOk && mimeOk) {
            cb(null, true);
        } else {
            cb(new Error('Format file tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.'));
        }
    }
});

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3000;

// Performance & Optimization Cache
let cachedArmadaResponse = null;
let lastArmadaFetchTime = 0;
const ARMADA_CACHE_TTL = 30000; // 30 seconds
const memoryTestBookings = {};

function invalidateArmadaCache() {
    cachedArmadaResponse = null;
    lastArmadaFetchTime = 0;
}

// ========================================================
// PERSISTENSI FILE UPLOAD KE DATABASE MYSQL & DISK
// Bertahan permanen meski container Docker diredeploy/rebuild
// ========================================================
async function persistUploadedFileToDb(file) {
    if (!file || !file.filename || !file.path) return;
    try {
        if (!prisma.uploadedFile) return;
        const buffer = fs.readFileSync(file.path);
        const base64 = buffer.toString('base64');
        await prisma.uploadedFile.upsert({
            where: { filename: file.filename },
            update: {
                mimeType: file.mimetype || 'image/jpeg',
                data: base64
            },
            create: {
                filename: file.filename,
                mimeType: file.mimetype || 'image/jpeg',
                data: base64
            }
        });
        console.log(`[PERSISTENCE] File ${file.filename} persisted to database.`);
    } catch (e) {
        console.warn(`[PERSISTENCE] Notice: Could not persist ${file.filename} to database:`, e.message);
    }
}

async function restoreUploadedFilesFromDb() {
    try {
        if (!prisma.uploadedFile) return;
        const files = await prisma.uploadedFile.findMany();
        if (!files || files.length === 0) return;
        let restoredCount = 0;
        for (const f of files) {
            const diskPath = path.join(uploadsDir, f.filename);
            if (!fs.existsSync(diskPath)) {
                try {
                    const buf = Buffer.from(f.data, 'base64');
                    fs.writeFileSync(diskPath, buf);
                    restoredCount++;
                } catch (writeErr) {
                    console.error(`Failed to write restored file ${f.filename}:`, writeErr.message);
                }
            }
        }
        if (restoredCount > 0) {
            console.log(`[PERSISTENCE] Restored ${restoredCount} uploaded file(s) from database to ${uploadsDir}`);
        }
    } catch (e) {
        console.warn('[PERSISTENCE] Notice: DB file restore skipped:', e.message);
    }
}

async function syncDiskUploadsToDb() {
    try {
        if (!prisma.uploadedFile) return;
        if (!fs.existsSync(uploadsDir)) return;
        const diskFiles = fs.readdirSync(uploadsDir).filter(f => !f.startsWith('.') && fs.statSync(path.join(uploadsDir, f)).isFile());
        for (const filename of diskFiles) {
            try {
                const exists = await prisma.uploadedFile.findUnique({ where: { filename }, select: { filename: true } });
                if (!exists) {
                    const filePath = path.join(uploadsDir, filename);
                    const buffer = fs.readFileSync(filePath);
                    const ext = path.extname(filename).toLowerCase();
                    let mimeType = 'application/octet-stream';
                    if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
                    else if (ext === '.png') mimeType = 'image/png';
                    else if (ext === '.webp') mimeType = 'image/webp';
                    else if (ext === '.svg') mimeType = 'image/svg+xml';
                    
                    await prisma.uploadedFile.create({
                        data: {
                            filename,
                            mimeType,
                            data: buffer.toString('base64')
                        }
                    });
                    console.log(`[PERSISTENCE] Synced existing disk file ${filename} to database.`);
                }
            } catch (err) {}
        }
    } catch (e) {
        console.warn('[PERSISTENCE] Notice: Disk-to-DB sync skipped:', e.message);
    }
}

// Middleware
app.use(cors());
app.use(compression({
    level: 6,
    threshold: 1024
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Socket.io Broadcaster for modifying actions & automatic cache invalidation
app.use('/api', (req, res, next) => {
    if (req.method === 'POST') {
        const originalJson = res.json;
        res.json = function(body) {
            if (body && (body.status === 'success' || body.success)) {
                let action = req.body?.action;
                if (typeof req.body === 'string') {
                    try { action = JSON.parse(req.body).action; } catch(e) {}
                }
                const nonBroadcastActions = ['loginAdmin', 'updateMyProfile', 'addAdmin', 'editAdmin', 'deleteAdmin'];
                if (!nonBroadcastActions.includes(action)) {
                    invalidateArmadaCache();
                }
                if (action && !nonBroadcastActions.includes(action)) {
                    io.emit('data_updated');
                }
            }
            return originalJson.call(this, body);
        };
    }
    next();
});

// Token parsing middleware
app.use((req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
        jwt.verify(token, JWT_SECRET, (err, user) => {
            if (!err) req.user = user;
        });
    }
    next();
});

// Serve frontend build from /public with high-performance caching headers
app.use(express.static(path.join(__dirname, '../public'), {
    maxAge: '1d',
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        } else if (filePath.match(/\.(webp|jpg|jpeg|png|svg|ico|gif|woff2?|ttf|eot)$/i)) {
            res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        } else if (filePath.match(/\.(css|js)$/i)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
        }
    }
}));
app.use('/uploads', express.static(path.join(__dirname, '../public/uploads'), {
    maxAge: '7d',
    etag: true,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    }
}));

// Route fallback untuk file uploads jika file fisik belum ada di disk (restore otomatis dari DB MySQL)
app.get('/uploads/:filename', async (req, res) => {
    const filename = req.params.filename;
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
        return res.status(400).send('Invalid filename');
    }
    const diskPath = path.join(uploadsDir, filename);
    if (fs.existsSync(diskPath)) {
        return res.sendFile(diskPath);
    }
    try {
        if (prisma.uploadedFile) {
            const dbFile = await prisma.uploadedFile.findUnique({ where: { filename } });
            if (dbFile && dbFile.data) {
                const buf = Buffer.from(dbFile.data, 'base64');
                try { fs.writeFileSync(diskPath, buf); } catch (e) {}
                res.setHeader('Content-Type', dbFile.mimeType || 'image/jpeg');
                res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
                return res.send(buf);
            }
        }
    } catch (e) {
        console.warn(`[PERSISTENCE] DB fallback check failed for ${filename}:`, e.message);
    }
    return res.status(404).send('File not found');
});

// Helper untuk parse tanggal dari format campuran (DD/MM/YYYY atau ISO)
function parseCustomDate(dateStr) {
    if (!dateStr) return new Date(0);
    if (dateStr.includes('T')) return new Date(dateStr);
    
    const parts = dateStr.split(' ');
    const dParts = parts[0].split('/');
    if (dParts.length === 3) {
        const day = parseInt(dParts[0], 10);
        const month = parseInt(dParts[1], 10) - 1;
        const year = parseInt(dParts[2], 10);
        
        const timePart = parts[1] || '00.00.00';
        const tParts = timePart.split('.');
        const hour = parseInt(tParts[0], 10) || 0;
        const min = parseInt(tParts[1], 10) || 0;
        const sec = parseInt(tParts[2], 10) || 0;
        
        return new Date(year, month, day, hour, min, sec);
    }
    return new Date(dateStr);
}

// Helper untuk konversi berbagai format tanggal keberangkatan menjadi ISO YYYY-MM-DD untuk index SQL
const INDO_MONTH_MAP = {
    januari: '01', jan: '01',
    februari: '02', feb: '02', pebruari: '02',
    maret: '03', mar: '03',
    april: '04', apr: '04',
    mei: '05', may: '05',
    juni: '06', jun: '06',
    juli: '07', jul: '07',
    agustus: '08', agu: '08', ags: '08', aug: '08',
    september: '09', sep: '09', sept: '09',
    oktober: '10', okt: '10', oct: '10',
    november: '11', nov: '11', nopember: '11',
    desember: '12', des: '12', dec: '12'
};

function parseTravelDateToIso(dateStr) {
    if (!dateStr) return null;
    let s = String(dateStr).trim();
    if (!s || s === '-') return null;

    // 1. Exact YYYY-MM-DD prefix without timezone shift
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

    // 2. Full ISO timestamp (convert to WIB UTC+7 date)
    if (s.includes('T')) {
        const d = new Date(s);
        if (!isNaN(d.getTime())) {
            const wib = new Date(d.getTime() + 7 * 3600 * 1000);
            const y = wib.getUTCFullYear();
            const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
            const day = String(wib.getUTCDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        }
    }

    // 3. Strip Indonesian day prefix ("Rabu, 25 November 2026")
    s = s.replace(/^[A-Za-zÀ-ÿ]+\s*,\s*/, '').trim();

    // 4. DD Month YYYY
    const parts = s.split(/\s+/);
    if (parts.length >= 3) {
        const dd = parseInt(parts[0], 10);
        const mm = INDO_MONTH_MAP[parts[1].toLowerCase()];
        const yyyy = parseInt(parts[2], 10);
        if (dd >= 1 && dd <= 31 && mm && yyyy >= 2000 && yyyy <= 2100) {
            return `${yyyy}-${mm}-${String(dd).padStart(2, '0')}`;
        }
    }

    // 5. DD/MM/YYYY or DD-MM-YYYY
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmy) {
        const dd = String(parseInt(dmy[1], 10)).padStart(2, '0');
        const mm = String(parseInt(dmy[2], 10)).padStart(2, '0');
        return `${dmy[3]}-${mm}-${dd}`;
    }

    const fb = new Date(s);
    if (!isNaN(fb.getTime())) {
        const y = fb.getFullYear();
        const m = String(fb.getMonth() + 1).padStart(2, '0');
        const day = String(fb.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }
    return null;
}

function getTodayWibIso(offsetDays = 0) {
    const wib = new Date(Date.now() + 7 * 3600 * 1000 + offsetDays * 86400000);
    const y = wib.getUTCFullYear();
    const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
    const d = String(wib.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// Helper untuk menyimpan data pelanggan secara otomatis
function normalizeHp(hp) {
    if (!hp) return hp;
    let norm = hp.replace(/[-\s]/g, '');
    if (norm.startsWith('+62')) norm = '0' + norm.substring(3);
    else if (norm.startsWith('62') && norm.length > 3) norm = '0' + norm.substring(2);
    else if (norm.startsWith('+')) norm = norm.replace(/^\+(\d{1,3})/, '0');
    return norm;
}

async function upsertPelanggan(hp, nama, alamat) {
    if (!hp || hp.trim() === '' || hp.trim() === '-') return;
    try {
        const hpTrim = normalizeHp(hp);
        // Cegah dummy phone number agar tidak menumpuk di 1 data pelanggan palsu
        if (/^0+$/.test(hpTrim) || hpTrim.length < 5) return;
        const namaTrim = nama ? nama.trim() : 'Tanpa Nama';
        const alamatTrim = alamat ? alamat.trim() : '-';
        await prisma.pelanggan.upsert({
            where: { nomorHp: hpTrim },
            update: { totalBooking: { increment: 1 }, alamat: alamatTrim !== '-' ? alamatTrim : undefined },
            create: { nomorHp: hpTrim, nama: namaTrim, alamat: alamatTrim, totalBooking: 1 }
        });
    } catch (e) {
        console.error('Failed to upsert pelanggan:', e);
    }
}

// Helper Denah Armada (Database with JSON File Fallback & Sync)
const DEFAULT_DENAH_FILE = path.join(__dirname, 'default-denah.json');
const DATA_DIR = path.join(__dirname, '../data');
const CUSTOM_DENAH_FILE = path.join(DATA_DIR, 'denah.json');

if (!fs.existsSync(DATA_DIR)) {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch(e) {}
}

const TIPE_ARMADA_FILE = path.join(DATA_DIR, 'tipe-armada.json');
const PO_PROFILES_FILE = path.join(DATA_DIR, 'po-profiles.json');
const SITE_CONFIG_FILE = path.join(DATA_DIR, 'site-config.json');
const ARMADA_CACHE_FILE = path.join(DATA_DIR, 'armada-cache.json');

const DEFAULT_SITE_CONFIG = {
    general: {
        namaAgen: "AGEN DAMRI KAWUNGANTEN",
        brandName: "AGEN BUS KAWUNGANTEN",
        tagline: "Pusat Penjualan Tiket Bus, Travel, Pesawat & Kapal",
        deskripsi: "Layanan resmi pemesanan tiket bus DAMRI, Efisiensi, Estu Trans, Best Premium, 77 Trans, Pesawat dan Kapal Laut online di Kawunganten Cilacap.",
        alamat: "Jl. Raya Kawunganten, Desa Kawunganten, Kec. Kawunganten, Kab. Cilacap, Jawa Tengah.",
        googleMapsUrl: "https://maps.app.goo.gl/mFP2Nn4KUyworYe66",
        whatsappUtama: "082133607759",
        whatsappDisplay: "0821-3360-7759",
        jamLayanan: "Setiap Hari (06.00 - 21.00 WIB)",
        runningText: "Selamat Datang di Agen Bus Kawunganten! Melayani tiket resmi bus DAMRI, Efisiensi, Estu Trans, 77 Trans, Best Premium, Travel, Pesawat & Kapal Laut.",
        runningTextActive: true
    },
    hero: {
        badge: "AGEN BUS KAWUNGANTEN",
        titleLine1: "Perjalanan Nyaman",
        titleLine2: "Pesan Tiket Aman",
        subtitle: "Pusat Penjualan Tiket Bus, Travel, Pesawat & Kapal Laut Resmi dan Terpercaya di Kawunganten Cilacap"
    },
    payments: [
        {
            id: "mandiri",
            name: "Transfer Mandiri",
            displayName: "BANK MANDIRI",
            bankName: "Bank Mandiri",
            nomorRekening: "1800013416526",
            atasNama: "ISNU FADKHUL ROIS",
            badgeColor: "#003d79",
            icon: "fa-university",
            isActive: true
        },
        {
            id: "seabank",
            name: "Transfer Seabank",
            displayName: "SEABANK",
            bankName: "SeaBank",
            nomorRekening: "901528007687",
            atasNama: "ISNU FADKHUL ROIS",
            badgeColor: "#f05a28",
            icon: "fa-shield-alt",
            isActive: true
        },
        {
            id: "dana",
            name: "Saldo Dana",
            displayName: "DANA (E-WALLET)",
            bankName: "DANA",
            nomorRekening: "082133607759",
            atasNama: "ISNU FADKHUL ROIS",
            badgeColor: "#118ee9",
            icon: "fa-wallet",
            isActive: true
        },
        {
            id: "qris",
            name: "QRIS AGEN",
            displayName: "QRIS SCAN (OTOMATIS)",
            bankName: "QRIS SCAN",
            nomorRekening: "SCAN KODE QR DI ATAS",
            atasNama: "AGEN DAMRI KAWUNGANTEN",
            badgeColor: "#0f172a",
            icon: "fa-qrcode",
            qrisImage: "qris.webp",
            isActive: true
        },
        {
            id: "bca",
            name: "Transfer BCA",
            displayName: "BANK BCA",
            bankName: "Bank BCA",
            nomorRekening: "",
            atasNama: "ISNU FADKHUL ROIS",
            badgeColor: "#003d79",
            icon: "fa-university",
            isActive: false
        },
        {
            id: "bri",
            name: "Transfer BRI",
            displayName: "BANK BRI",
            bankName: "Bank BRI",
            nomorRekening: "",
            atasNama: "ISNU FADKHUL ROIS",
            badgeColor: "#00529c",
            icon: "fa-university",
            isActive: false
        }
    ],
    policy: {
        catatanPembayaran: "PENTING: Dimohon untuk melakukan pembayaran sesuai total tagihan sebelum klik BOOKING, lalu sertakan bukti pembayaran saat chat WhatsApp.",
        syaratKetentuan: "Hadir 30 menit sebelum keberangkatan. Tiket yang sudah dibooking tidak bisa dicancel mendadak (max 1x24 jam)."
    },
    social: {
        facebook: "",
        instagram: "",
        tiktok: "",
        website: "agendamrikawunganten.net",
        copyright: "AGEN DAMRI KAWUNGANTEN. ALL RIGHTS RESERVED."
    },
    facilities: [
        {
            id: "fac-1",
            title: "Tampak Depan Agen",
            tag: "Titik Kumpul",
            image: "damri.webp",
            description: "Lokasi agen strategis di Kawunganten, mudah dijangkau dengan plang resmi dan titik kumpul yang jelas.",
            isActive: true
        },
        {
            id: "fac-2",
            title: "Ruang Tunggu Penumpang",
            tag: "Kenyamanan",
            image: "estutrans.webp",
            description: "Area tempat duduk yang nyaman dan teduh bagi calon penumpang selagi menunggu kedatangan armada.",
            isActive: true
        },
        {
            id: "fac-3",
            title: "Kamar Mandi & Toilet",
            tag: "Kebersihan",
            image: "bestpremium.webp",
            description: "Tersedia fasilitas toilet bersih dan terawat yang dapat digunakan oleh seluruh penumpang agen.",
            isActive: true
        },
        {
            id: "fac-4",
            title: "Area Parkir Kendaraan",
            tag: "Keamanan",
            image: "efisiensi.webp",
            description: "Area parkir yang luas dan aman untuk kendaraan pengantar, penjemput, maupun titip motor/mobil.",
            isActive: true
        }
    ]
};

let cachedSiteConfigData = null;

async function getSiteConfigData() {
    if (cachedSiteConfigData) {
        if (!cachedSiteConfigData.facilities || !Array.isArray(cachedSiteConfigData.facilities) || cachedSiteConfigData.facilities.length === 0) {
            cachedSiteConfigData.facilities = DEFAULT_SITE_CONFIG.facilities;
        }
        return cachedSiteConfigData;
    }

    // 1. Coba ambil dari Database terlebih dahulu (bertahan meski redeploy/rebuild container)
    try {
        if (prisma.siteConfig) {
            const dbRecord = await prisma.siteConfig.findUnique({ where: { key: 'main' } });
            if (dbRecord && dbRecord.data) {
                const parsed = JSON.parse(dbRecord.data);
                if (parsed && typeof parsed === 'object') {
                    if (!parsed.facilities || !Array.isArray(parsed.facilities) || parsed.facilities.length === 0) {
                        parsed.facilities = DEFAULT_SITE_CONFIG.facilities;
                    }
                    cachedSiteConfigData = parsed;
                    try { fs.writeFileSync(SITE_CONFIG_FILE, JSON.stringify(parsed, null, 2)); } catch(e) {}
                    return cachedSiteConfigData;
                }
            }
        }
    } catch (dbErr) {
        console.warn('Notice: SiteConfig DB load skipped, checking file:', dbErr.message);
    }

    // 2. Fallback ke file data/site-config.json jika DB kosong / belum terkoneksi
    try {
        if (fs.existsSync(SITE_CONFIG_FILE)) {
            const raw = fs.readFileSync(SITE_CONFIG_FILE, 'utf-8');
            if (raw && raw.trim()) {
                cachedSiteConfigData = JSON.parse(raw);
                if (!cachedSiteConfigData.facilities || !Array.isArray(cachedSiteConfigData.facilities) || cachedSiteConfigData.facilities.length === 0) {
                    cachedSiteConfigData.facilities = DEFAULT_SITE_CONFIG.facilities;
                    fs.writeFileSync(SITE_CONFIG_FILE, JSON.stringify(cachedSiteConfigData, null, 2));
                }
                // Sinkronkan ke database agar data tersimpan aman
                try {
                    if (prisma.siteConfig) {
                        await prisma.siteConfig.upsert({
                            where: { key: 'main' },
                            update: {},
                            create: { key: 'main', data: JSON.stringify(cachedSiteConfigData) }
                        });
                    }
                } catch(e) {}
                return cachedSiteConfigData;
            }
        }
        fs.writeFileSync(SITE_CONFIG_FILE, JSON.stringify(DEFAULT_SITE_CONFIG, null, 2));
        cachedSiteConfigData = DEFAULT_SITE_CONFIG;
        try {
            if (prisma.siteConfig) {
                await prisma.siteConfig.upsert({
                    where: { key: 'main' },
                    update: {},
                    create: { key: 'main', data: JSON.stringify(cachedSiteConfigData) }
                });
            }
        } catch(e) {}
        return cachedSiteConfigData;
    } catch (e) {
        console.error('Error reading site config:', e);
        return DEFAULT_SITE_CONFIG;
    }
}

async function saveSiteConfigData(data) {
    cachedSiteConfigData = data;
    // 1. Simpan ke file lokal data/site-config.json
    try {
        fs.writeFileSync(SITE_CONFIG_FILE, JSON.stringify(data, null, 2));
    } catch (e) {
        console.error('Error saving site config to file:', e);
    }
    // 2. Simpan ke database MySQL agar tidak hilang saat redeploy container
    try {
        if (prisma.siteConfig) {
            await prisma.siteConfig.upsert({
                where: { key: 'main' },
                update: { data: JSON.stringify(data) },
                create: { key: 'main', data: JSON.stringify(data) }
            });
        }
    } catch (e) {
        console.error('Error saving site config to DB:', e.message);
    }
}
const DEFAULT_PO_PROFILES = {
    "77 TRANS": {
        "image": "77trans.webp",
        "logo": "",
        "tagline": "Eksekutif & Nyaman",
        "description": "Layanan bus eksekutif full AC, nyaman dan terpercaya melayani rute Jawa Tengah & sekitarnya.",
        "facilities": ["Full AC", "Reclining Seat", "USB Charger", "Bagasi Luas", "Audio / Musik"]
    },
    "ESTU TRANS": {
        "image": "estutrans.webp",
        "logo": "",
        "tagline": "Cepat, Aman & Tepat Waktu",
        "description": "Perjalanan door-to-door dengan armada terawat, supir berpengalaman, dan kenyamanan prima.",
        "facilities": ["Full AC", "Reclining Seat", "Audio Musik", "Air Mineral", "USB Charger"]
    },
    "DAMRI": {
        "image": "damri.webp",
        "logo": "logo.png",
        "tagline": "Pelopor Angkutan Nasional",
        "description": "Layanan bus antar kota dan antar pulau BUMN terpercaya dengan rute terlengkap dan armada standar keselamatan tinggi.",
        "facilities": ["Full AC", "Reclining Seat", "Bagasi Luas", "Charging Port", "Toilet"]
    },
    "BEST PREMIUM": {
        "image": "bestpremium.webp",
        "logo": "",
        "tagline": "Luxury Travel Experience",
        "description": "Layanan travel eksekutif dengan kenyamanan kelas premium dan privasi maksimal sepanjang perjalanan.",
        "facilities": ["Captain Seat", "Full AC", "USB Charger", "Audio Video", "Air Mineral"]
    },
    "EFISIENSI": {
        "image": "efisiensi.webp",
        "logo": "",
        "tagline": "Cepat, Tepat & Terpercaya",
        "description": "Bus cepat eksekutif antar kota dengan armada modern, interior bersih, dan ketepatan waktu tinggi.",
        "facilities": ["Full AC", "Reclining Seat", "Snack & Minum", "Audio TV", "Bagasi Luas"]
    },
    "QYTA TRANS": {
        "image": "qyta.webp",
        "logo": "",
        "tagline": "Sahabat Perjalanan Anda",
        "description": "Shuttle dan travel antar kota dengan armada bersih, nyaman, dan pelayanan ramah keluarga.",
        "facilities": ["Full AC", "Comfort Seat", "Musik / Hiburan", "Driver Berpengalaman", "USB Charger"]
    },
    "RIYAN": {
        "image": "riyan.webp",
        "logo": "",
        "tagline": "Perjalanan Menyenangkan",
        "description": "Layanan bus reguler dan pariwisata terbaik dengan tarif bersahabat dan armada prima.",
        "facilities": ["Full AC", "Reclining Seat", "Bagasi Luas", "Sound System"]
    },
    "ARDY TRANS": {
        "image": "riyan.webp",
        "logo": "",
        "tagline": "Pelayanan Ramah & Aman",
        "description": "Travel dan shuttle antar kota yang handal dengan pelayanan prima dan armada selalu prima.",
        "facilities": ["Full AC", "Reclining Seat", "USB Charger", "Musik"]
    }
};

function loadPoProfilesData() {
    try {
        if (fs.existsSync(PO_PROFILES_FILE)) {
            const raw = fs.readFileSync(PO_PROFILES_FILE, 'utf-8');
            if (raw && raw.trim()) {
                const parsed = JSON.parse(raw);
                return { ...DEFAULT_PO_PROFILES, ...parsed };
            }
        }
        fs.writeFileSync(PO_PROFILES_FILE, JSON.stringify(DEFAULT_PO_PROFILES, null, 2));
        return DEFAULT_PO_PROFILES;
    } catch (e) {
        console.error('Error loading po profiles file:', e);
        return DEFAULT_PO_PROFILES;
    }
}

let cachedPoProfilesMerged = null;

async function getPoProfilesMerged() {
    if (cachedPoProfilesMerged) return cachedPoProfilesMerged;
    let fileProfiles = {};
    try {
        if (fs.existsSync(PO_PROFILES_FILE)) {
            const raw = fs.readFileSync(PO_PROFILES_FILE, 'utf-8');
            if (raw && raw.trim()) fileProfiles = JSON.parse(raw);
        }
    } catch (e) {
        console.error('Error reading po-profiles.json:', e);
    }

    let merged = { ...DEFAULT_PO_PROFILES, ...fileProfiles };

    try {
        if (prisma.poProfile) {
            const dbProfiles = await prisma.poProfile.findMany();
            if (dbProfiles && dbProfiles.length > 0) {
                for (const item of dbProfiles) {
                    let fac = [];
                    try { fac = item.facilities ? JSON.parse(item.facilities) : []; } catch(_) { fac = []; }
                    merged[item.namaArmada] = {
                        image: item.image || merged[item.namaArmada]?.image || 'damri.webp',
                        logo: item.logo !== undefined ? item.logo : (merged[item.namaArmada]?.logo || ''),
                        tagline: item.tagline !== undefined ? item.tagline : (merged[item.namaArmada]?.tagline || ''),
                        description: item.description !== undefined ? item.description : (merged[item.namaArmada]?.description || ''),
                        facilities: Array.isArray(fac) && fac.length > 0 ? fac : (merged[item.namaArmada]?.facilities || []),
                        komisiTipe: item.komisiTipe || merged[item.namaArmada]?.komisiTipe || 'persen',
                        komisiNilai: (item.komisiNilai !== undefined && item.komisiNilai !== null)
                            ? Number(item.komisiNilai)
                            : (merged[item.namaArmada]?.komisiNilai !== undefined ? Number(merged[item.namaArmada].komisiNilai) : 10)
                    };
                }
            } else {
                for (const [nama, prof] of Object.entries(merged)) {
                    try {
                        await prisma.poProfile.upsert({
                            where: { namaArmada: nama },
                            update: {},
                            create: {
                                namaArmada: nama,
                                image: prof.image || 'damri.webp',
                                logo: prof.logo || '',
                                tagline: prof.tagline || '',
                                description: prof.description || '',
                                facilities: JSON.stringify(prof.facilities || []),
                                komisiTipe: prof.komisiTipe === 'nominal' ? 'nominal' : 'persen',
                                komisiNilai: prof.komisiNilai !== undefined ? Number(prof.komisiNilai) : 10
                            }
                        });
                    } catch(seedErr) {}
                }
            }
        }
    } catch (dbErr) {
        console.warn('Notice: PoProfile DB query skipped/failed, using file:', dbErr.message);
    }

    // Normalize commission fields across all merged profiles
    for (const k of Object.keys(merged)) {
        merged[k] = {
            ...merged[k],
            komisiTipe: merged[k]?.komisiTipe === 'nominal' ? 'nominal' : 'persen',
            komisiNilai: (merged[k]?.komisiNilai !== undefined && merged[k]?.komisiNilai !== null && !isNaN(Number(merged[k].komisiNilai)))
                ? Number(merged[k].komisiNilai)
                : 10
        };
    }

    cachedPoProfilesMerged = merged;
    return merged;
}

function resolvePoCommissionRule(poName, profilesMap) {
    const map = profilesMap || {};
    const clean = String(poName || '').trim().toUpperCase();
    if (!clean) return { komisiTipe: 'persen', komisiNilai: 10 };

    let key = Object.keys(map).find(k => k.toUpperCase().trim() === clean);
    if (!key) {
        key = Object.keys(map)
            .sort((a, b) => b.length - a.length)
            .find(k => {
                const ku = k.toUpperCase().trim();
                return ku && (clean.startsWith(ku + ' ') || ku.startsWith(clean + ' '));
            });
    }
    if (key && map[key]) {
        return {
            komisiTipe: map[key].komisiTipe === 'nominal' ? 'nominal' : 'persen',
            komisiNilai: (map[key].komisiNilai !== undefined && !isNaN(Number(map[key].komisiNilai))) ? Number(map[key].komisiNilai) : 10
        };
    }
    return { komisiTipe: 'persen', komisiNilai: 10 };
}

function computeCommissionForBooking({ poName, harga, jumlahPnp, totalHarga }, profilesMap) {
    const rule = resolvePoCommissionRule(poName, profilesMap);
    const qty = Math.max(1, parseInt(jumlahPnp, 10) || 1);
    const unit = Math.max(0, parseInt(harga, 10) || 0);
    const tot = Math.max(0, parseInt(totalHarga, 10) || 0);

    if (rule.komisiTipe === 'nominal') {
        const perSeat = Math.max(0, Math.round(Number(rule.komisiNilai) || 0));
        return {
            komisi: perSeat,
            totalKomisi: perSeat * qty
        };
    }

    const pct = Math.max(0, Math.min(100, Number(rule.komisiNilai) ?? 10));
    const baseTotal = unit > 0 ? (unit * qty) : tot;
    return {
        komisi: unit > 0 ? Math.round(unit * (pct / 100)) : Math.round((tot / qty) * (pct / 100)),
        totalKomisi: Math.round(baseTotal * (pct / 100))
    };
}

async function persistPoProfile(nama, prof, allProfiles) {
    cachedPoProfilesMerged = null;
    try {
        fs.writeFileSync(PO_PROFILES_FILE, JSON.stringify(allProfiles, null, 2));
    } catch (e) {
        console.error('Error saving po profiles file:', e);
    }

    const kTipe = prof.komisiTipe === 'nominal' ? 'nominal' : 'persen';
    const kNilai = (prof.komisiNilai !== undefined && !isNaN(Number(prof.komisiNilai))) ? Number(prof.komisiNilai) : 10;

    try {
        if (prisma.poProfile) {
            await prisma.poProfile.upsert({
                where: { namaArmada: nama },
                update: {
                    image: prof.image || 'damri.webp',
                    logo: prof.logo !== undefined ? prof.logo : '',
                    tagline: prof.tagline !== undefined ? prof.tagline : '',
                    description: prof.description !== undefined ? prof.description : '',
                    facilities: JSON.stringify(prof.facilities || []),
                    komisiTipe: kTipe,
                    komisiNilai: kNilai
                },
                create: {
                    namaArmada: nama,
                    image: prof.image || 'damri.webp',
                    logo: prof.logo || '',
                    tagline: prof.tagline || '',
                    description: prof.description || '',
                    facilities: JSON.stringify(prof.facilities || []),
                    komisiTipe: kTipe,
                    komisiNilai: kNilai
                }
            });
        }
    } catch (dbErr) {
        console.error('Error saving PoProfile to database:', dbErr);
    }
}

function savePoProfilesData(data) {
    try {
        fs.writeFileSync(PO_PROFILES_FILE, JSON.stringify(data, null, 2));
    } catch (e) {
        console.error('Error saving po profiles file:', e);
    }
}

// ============================================================
// ADMIN AUTH & PROFILE HELPERS (Resilient DB + Legacy Fallback)
// ============================================================
const ADMIN_META_FILE = path.join(DATA_DIR, 'admin-meta.json');
let memoryTestAdmins = [
    {
        id: 'test-admin-1',
        nama: 'Admin Kawunganten',
        username: 'admin',
        password: 'password123',
        role: 'Super Admin',
        updatedAt: new Date().toISOString()
    }
];

function loadAdminMetaMap() {
    try {
        if (fs.existsSync(ADMIN_META_FILE)) {
            const raw = fs.readFileSync(ADMIN_META_FILE, 'utf-8');
            if (raw && raw.trim()) return JSON.parse(raw);
        }
    } catch (_) {}
    return {};
}

function saveAdminMetaEntry(id, { nama, role }) {
    try {
        if (!id) return;
        const map = loadAdminMetaMap();
        map[id] = {
            nama: nama || map[id]?.nama || 'Administrator',
            role: role || map[id]?.role || 'Administrator',
            updatedAt: new Date().toISOString()
        };
        fs.writeFileSync(ADMIN_META_FILE, JSON.stringify(map, null, 2));
    } catch (_) {}
}

let offlineAdminTestTripped = false;
function isDbOfflineForAdminTest(err) {
    const ok = process.env.ALLOW_OFFLINE_ADMIN_TEST === '1' &&
        err &&
        /Can't reach database server|ECONNREFUSED|ETIMEDOUT|P1001/i.test(String(err.message || ''));
    if (ok) offlineAdminTestTripped = true;
    return ok;
}

function isMissingAdminColumnError(err) {
    return err && (/P2022|Unknown column|does not exist/i.test(String(err.message || '')));
}

function enrichAdminWithMeta(row) {
    if (!row) return null;
    const meta = loadAdminMetaMap()[row.id] || {};
    return {
        id: row.id,
        nama: row.nama || meta.nama || row.username || 'Administrator',
        username: row.username,
        password: row.password,
        role: row.role || meta.role || 'Administrator',
        updatedAt: row.updatedAt || meta.updatedAt || null
    };
}

function formatAdminPublicProfile(row) {
    const full = enrichAdminWithMeta(row);
    if (!full) return null;
    return {
        id: full.id,
        nama: full.nama || full.username || 'Administrator',
        username: full.username,
        role: full.role || 'Administrator',
        updatedAt: full.updatedAt || null
    };
}

async function listAllAdminRecords() {
    try {
        const rows = await prisma.admin.findMany({ orderBy: { username: 'asc' } });
        return rows.map(enrichAdminWithMeta);
    } catch (err) {
        if (isMissingAdminColumnError(err)) {
            const legacy = await prisma.admin.findMany({ select: { id: true, username: true, password: true } });
            return legacy.map(enrichAdminWithMeta);
        }
        if (isDbOfflineForAdminTest(err)) {
            return memoryTestAdmins.map(a => ({ ...a }));
        }
        throw err;
    }
}

async function findAdminByUsername(username) {
    const clean = String(username || '').trim();
    if (!clean) return null;
    try {
        const row = await prisma.admin.findUnique({ where: { username: clean } });
        return enrichAdminWithMeta(row);
    } catch (err) {
        if (isMissingAdminColumnError(err)) {
            const legacy = await prisma.admin.findUnique({
                where: { username: clean },
                select: { id: true, username: true, password: true }
            });
            return enrichAdminWithMeta(legacy);
        }
        if (isDbOfflineForAdminTest(err)) {
            const hit = memoryTestAdmins.find(a => a.username.toLowerCase() === clean.toLowerCase());
            return hit ? { ...hit } : null;
        }
        throw err;
    }
}

async function findAdminById(id) {
    if (!id) return null;
    try {
        const row = await prisma.admin.findUnique({ where: { id } });
        return enrichAdminWithMeta(row);
    } catch (err) {
        if (isMissingAdminColumnError(err)) {
            const legacy = await prisma.admin.findUnique({
                where: { id },
                select: { id: true, username: true, password: true }
            });
            return enrichAdminWithMeta(legacy);
        }
        if (isDbOfflineForAdminTest(err)) {
            const hit = memoryTestAdmins.find(a => a.id === id);
            return hit ? { ...hit } : null;
        }
        throw err;
    }
}

async function resolveCurrentAdminRecord(userClaim) {
    if (!userClaim) return null;
    if (userClaim.id) {
        const byId = await findAdminById(userClaim.id);
        if (byId) return byId;
    }
    if (userClaim.username) {
        const byUsername = await findAdminByUsername(userClaim.username);
        if (byUsername) return byUsername;
    }
    return null;
}

async function createAdminRecord({ nama, username, password, role }) {
    try {
        const created = await prisma.admin.create({
            data: {
                nama: nama || username || 'Administrator',
                username,
                password,
                role: role || 'Administrator'
            }
        });
        return enrichAdminWithMeta(created);
    } catch (err) {
        if (isMissingAdminColumnError(err)) {
            const createdLegacy = await prisma.admin.create({
                data: { username, password },
                select: { id: true, username: true, password: true }
            });
            saveAdminMetaEntry(createdLegacy.id, { nama, role });
            return enrichAdminWithMeta(createdLegacy);
        }
        if (isDbOfflineForAdminTest(err)) {
            const item = {
                id: 'test-admin-' + Date.now(),
                nama: nama || username || 'Administrator',
                username,
                password,
                role: role || 'Administrator',
                updatedAt: new Date().toISOString()
            };
            memoryTestAdmins.push(item);
            return { ...item };
        }
        throw err;
    }
}

async function updateAdminRecordById(id, updateFields) {
    try {
        const updated = await prisma.admin.update({
            where: { id },
            data: updateFields
        });
        return enrichAdminWithMeta(updated);
    } catch (err) {
        if (isMissingAdminColumnError(err)) {
            const legacyUpdate = {};
            if (updateFields.username !== undefined) legacyUpdate.username = updateFields.username;
            if (updateFields.password !== undefined) legacyUpdate.password = updateFields.password;
            const updatedLegacy = Object.keys(legacyUpdate).length > 0
                ? await prisma.admin.update({
                    where: { id },
                    data: legacyUpdate,
                    select: { id: true, username: true, password: true }
                })
                : await prisma.admin.findUnique({
                    where: { id },
                    select: { id: true, username: true, password: true }
                });
            saveAdminMetaEntry(id, { nama: updateFields.nama, role: updateFields.role });
            return enrichAdminWithMeta(updatedLegacy);
        }
        if (isDbOfflineForAdminTest(err)) {
            const idx = memoryTestAdmins.findIndex(a => a.id === id);
            if (idx === -1) throw new Error('Admin tidak ditemukan');
            memoryTestAdmins[idx] = {
                ...memoryTestAdmins[idx],
                ...updateFields,
                updatedAt: new Date().toISOString()
            };
            return { ...memoryTestAdmins[idx] };
        }
        throw err;
    }
}

async function deleteAdminRecordById(id) {
    try {
        await prisma.admin.delete({ where: { id } });
    } catch (err) {
        if (isDbOfflineForAdminTest(err)) {
            memoryTestAdmins = memoryTestAdmins.filter(a => a.id !== id);
            return;
        }
        throw err;
    }
}

const DEFAULT_TIPE_ARMADA = [
    { id: 'tipe-1', nama: 'Hiace' },
    { id: 'tipe-2', nama: 'Bus Besar' },
    { id: 'tipe-3', nama: 'Long Elf' },
    { id: 'tipe-4', nama: 'Medium Bus' },
    { id: 'tipe-5', nama: 'Elf Short' },
    { id: 'tipe-6', nama: 'Innova / MPV' }
];

let cachedTipeArmadaData = null;

function loadTipeArmadaData() {
    if (cachedTipeArmadaData) return cachedTipeArmadaData;
    try {
        if (fs.existsSync(TIPE_ARMADA_FILE)) {
            const raw = fs.readFileSync(TIPE_ARMADA_FILE, 'utf-8');
            if (raw && raw.trim()) {
                cachedTipeArmadaData = JSON.parse(raw);
                return cachedTipeArmadaData;
            }
        }
        fs.writeFileSync(TIPE_ARMADA_FILE, JSON.stringify(DEFAULT_TIPE_ARMADA, null, 2));
        cachedTipeArmadaData = DEFAULT_TIPE_ARMADA;
        return cachedTipeArmadaData;
    } catch (e) {
        console.error('Error loading tipe armada file:', e);
        return DEFAULT_TIPE_ARMADA;
    }
}

function saveTipeArmadaData(list) {
    cachedTipeArmadaData = list;
    try {
        fs.writeFileSync(TIPE_ARMADA_FILE, JSON.stringify(list, null, 2));
    } catch (e) {
        console.error('Error saving tipe armada file:', e);
    }
}

function loadDefaultDenah() {
    try {
        if (fs.existsSync(CUSTOM_DENAH_FILE)) {
            const raw = fs.readFileSync(CUSTOM_DENAH_FILE, 'utf-8');
            if (raw && raw.trim()) return JSON.parse(raw);
        }
        if (fs.existsSync(DEFAULT_DENAH_FILE)) {
            const defaults = JSON.parse(fs.readFileSync(DEFAULT_DENAH_FILE, 'utf-8'));
            try { fs.writeFileSync(CUSTOM_DENAH_FILE, JSON.stringify(defaults, null, 2)); } catch(e) {}
            return defaults;
        }
    } catch (e) {
        console.error('Error loading denah json:', e);
    }
    return [];
}

let cachedAllDenah = null;

async function getAllDenah() {
    if (cachedAllDenah) return cachedAllDenah;
    try {
        const denahFromDb = await prisma.denahArmada.findMany({
            orderBy: { createdAt: 'asc' }
        });
        if (denahFromDb && denahFromDb.length > 0) {
            cachedAllDenah = denahFromDb.map(d => ({
                id: d.id,
                nama: d.nama,
                kategori: d.kategori,
                baris: d.baris,
                kolom: d.kolom,
                totalKursi: d.totalKursi,
                cells: typeof d.cells === 'string' ? JSON.parse(d.cells) : d.cells
            }));
            return cachedAllDenah;
        }

        const defaults = loadDefaultDenah();
        for (const item of defaults) {
            try {
                await prisma.denahArmada.create({
                    data: {
                        id: item.id,
                        nama: item.nama,
                        kategori: item.kategori || 'Bus Besar',
                        baris: item.baris || 5,
                        kolom: item.kolom || 4,
                        totalKursi: item.totalKursi || 0,
                        cells: JSON.stringify(item.cells || [])
                    }
                });
            } catch (err) {}
        }
        cachedAllDenah = defaults;
        return defaults;
    } catch (err) {
        return loadDefaultDenah();
    }
}

async function saveOrUpdateDenah(item, isEdit = false) {
    cachedAllDenah = null;
    const cellsArr = Array.isArray(item.cells) ? item.cells : (typeof item.cells === 'string' ? JSON.parse(item.cells) : []);
    const totalKursi = cellsArr.filter(c => c && c.t === 'seat').length;
    const cellsStr = JSON.stringify(cellsArr);

    let targetId = item.id;
    if (!targetId || targetId.trim() === '') {
        targetId = 'DENAH-' + Date.now().toString(36).toUpperCase();
    }

    let dbResult = null;
    try {
        if (isEdit && item.id) {
            dbResult = await prisma.denahArmada.update({
                where: { id: item.id },
                data: {
                    nama: item.nama,
                    kategori: item.kategori || 'Bus Besar',
                    baris: parseInt(item.baris) || 5,
                    kolom: parseInt(item.kolom) || 4,
                    totalKursi: totalKursi,
                    cells: cellsStr
                }
            });
        } else {
            dbResult = await prisma.denahArmada.create({
                data: {
                    id: targetId,
                    nama: item.nama,
                    kategori: item.kategori || 'Bus Besar',
                    baris: parseInt(item.baris) || 5,
                    kolom: parseInt(item.kolom) || 4,
                    totalKursi: totalKursi,
                    cells: cellsStr
                }
            });
        }
    } catch (err) {
        console.warn('Prisma denah save warning:', err.message);
    }

    try {
        let list = loadDefaultDenah();
        const obj = {
            id: targetId,
            nama: item.nama,
            kategori: item.kategori || 'Bus Besar',
            baris: parseInt(item.baris) || 5,
            kolom: parseInt(item.kolom) || 4,
            totalKursi: totalKursi,
            cells: cellsArr
        };
        const idx = list.findIndex(d => d.id === targetId);
        if (idx >= 0) {
            list[idx] = obj;
        } else {
            list.push(obj);
        }
        fs.writeFileSync(CUSTOM_DENAH_FILE, JSON.stringify(list, null, 2));
        return obj;
    } catch (err) {
        console.error('File fallback save error:', err);
    }
    return dbResult;
}

async function removeDenah(id) {
    cachedAllDenah = null;
    try {
        await prisma.denahArmada.delete({ where: { id: id } });
    } catch (err) {
        console.warn('Prisma denah delete warning:', err.message);
    }
    try {
        let list = loadDefaultDenah();
        list = list.filter(d => d.id !== id);
        fs.writeFileSync(CUSTOM_DENAH_FILE, JSON.stringify(list, null, 2));
    } catch(err) {}
}

// API Endpoints
app.get('/api', async (req, res) => {
    const action = req.query.action;

    try {
        const publicActions = ['getArmada', 'getDenahArmada', 'getTipeArmada', 'getPoProfiles', 'getTakenSeats', 'getBookingById', 'getPelangganTable', 'getHargaKhusus', 'getPopupIklan', 'getSiteConfig'];
        if (!publicActions.includes(action) && !req.user) {
            return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        }

        if (action === 'getSiteConfig') {
            const data = await getSiteConfigData();
            return res.json({ status: 'success', data });
        }

        if (action === 'getPoProfiles') {
            const data = await getPoProfilesMerged();
            return res.json({ status: 'success', data });
        }

        if (action === 'getDenahArmada') {
            const list = await getAllDenah();
            return res.json({ status: 'success', data: list });
        }

        if (action === 'getTipeArmada') {
            const list = loadTipeArmadaData();
            return res.json({ status: 'success', data: list });
        }

        if (action === 'getTakenSeats') {
            const { tanggal, armada, waktu, tujuan, exclude_id } = req.query;
            if (!tanggal || !armada) {
                return res.json({ status: 'success', data: { taken: {} } });
            }
            const whereClause = {
                tanggalPemberangkatan: tanggal,
                jenisKendaraan: armada
            };
            if (waktu) whereClause.waktu = waktu;
            if (exclude_id) {
                whereClause.bookingId = { not: exclude_id };
            }
            let bookings = [];
            try {
                bookings = await prisma.booking.findMany({
                    where: whereClause
                });
            } catch (dbErr) {
                console.warn('Prisma getKursiTerisi notice, using memory fallback:', dbErr.message);
                bookings = Object.values(memoryTestBookings).filter(b => 
                    b['TANGGAL PEMBERANGKATAN'] === tanggal && 
                    b['JENIS KENDARAAN'] === armada &&
                    (!waktu || b['WAKTU'] === waktu) &&
                    (!exclude_id || b['ID_TIKET'] !== exclude_id)
                ).map(b => ({
                    status: b['Status'],
                    nomorKursi: b['NOMOR KURSI'],
                    nama: b['NAMA'],
                    bookingId: b['ID_TIKET']
                }));
            }
            const taken = {};
            bookings.forEach(b => {
                if (b.status === 'DITOLAK' || b.status === 'CANCEL') return;
                if (b.nomorKursi) {
                    const seats = b.nomorKursi.split(',').map(s => s.trim()).filter(Boolean);
                    seats.forEach(s => {
                        taken[s] = {
                            status: b.status,
                            nama: b.nama,
                            bookingId: b.bookingId
                        };
                    });
                }
            });
            return res.json({ status: 'success', data: { taken } });
        }

        if (action === 'getBookingById') {
            const id = req.query.id;
            if (!id) return res.status(400).json({ status: 'error', message: 'ID_TIKET is required' });
            
            let booking = null;
            try {
                booking = await prisma.booking.findFirst({
                    where: { bookingId: id }
                });
            } catch (dbErr) {
                console.warn('Prisma getBookingById notice, checking memory fallback:', dbErr.message);
                if (memoryTestBookings[id]) {
                    return res.json({ status: 'success', data: memoryTestBookings[id] });
                }
            }
            
            if (!booking) {
                if (memoryTestBookings[id]) {
                    return res.json({ status: 'success', data: memoryTestBookings[id] });
                }
                return res.json({ status: 'success', data: null });
            }
            
            const formattedBooking = {
                'Timestamp': booking.createdAt,
                'TANGGAL PEMBERANGKATAN': booking.tanggalPemberangkatan,
                'TANGGAL_ISO': booking.tanggalIso || parseTravelDateToIso(booking.tanggalPemberangkatan),
                'ID_TIKET': booking.bookingId,
                'JENIS KENDARAAN': booking.jenisKendaraan,
                'Tujuan': booking.tujuan,
                'Harga': booking.harga,
                'NAMA': booking.nama,
                'NOMOR HP': booking.nomorHp,
                'JUMLAH PNP': booking.jumlahPnp,
                'WAKTU': booking.waktu,
                'NOMOR KURSI': booking.nomorKursi,
                'KETERANGAN': booking.keterangan,
                'ALAMAT': booking.alamat,
                'Total Harga': booking.totalHarga,
                'Komisi': booking.komisi || 0,
                'Total Komisi': booking.totalKomisi || 0,
                'PEMBAYARAN': booking.pembayaran,
                'Status': booking.status,
                'CHECK_IN_STATUS': booking.checkInStatus || 'BELUM',
                'CHECK_IN_AT': booking.checkInAt || null
            };
            return res.json({ status: 'success', data: formattedBooking });
        }

        if (action === 'getBookings') {
            const scope = String(req.query.scope || '').toLowerCase();
            let fromIso = req.query.from && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from)) ? String(req.query.from) : null;
            let toIso = req.query.to && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to)) ? String(req.query.to) : null;

            if (!fromIso && !toIso && scope === 'active') {
                const startOfYear = `${new Date(Date.now() + 7 * 3600 * 1000).getUTCFullYear()}-01-01`;
                const ninetyDaysAgo = getTodayWibIso(-90);
                fromIso = startOfYear < ninetyDaysAgo ? startOfYear : ninetyDaysAgo;
                toIso = getTodayWibIso(365);
            }

            const hasDateFilter = Boolean(fromIso || toIso);
            let bookings = [];
            try {
                if (hasDateFilter) {
                    const isoCond = {};
                    if (fromIso) isoCond.gte = fromIso;
                    if (toIso) isoCond.lte = toIso;
                    const rawRows = await prisma.booking.findMany({
                        where: {
                            OR: [
                                { tanggalIso: isoCond },
                                { tanggalIso: null }
                            ]
                        }
                    });
                    bookings = rawRows.filter(b => {
                        const iso = b.tanggalIso || parseTravelDateToIso(b.tanggalPemberangkatan);
                        if (!iso) return true;
                        if (fromIso && iso < fromIso) return false;
                        if (toIso && iso > toIso) return false;
                        return true;
                    });
                } else {
                    bookings = await prisma.booking.findMany();
                }
                bookings.sort((a, b) => parseCustomDate(b.createdAt) - parseCustomDate(a.createdAt));
            } catch (dbErr) {
                console.warn('Prisma getBookings notice, using fallback:', dbErr.message);
                const memRows = Object.values(memoryTestBookings).filter(b => {
                    if (!hasDateFilter) return true;
                    const iso = b['TANGGAL_ISO'] || parseTravelDateToIso(b['TANGGAL PEMBERANGKATAN']);
                    if (!iso) return true;
                    if (fromIso && iso < fromIso) return false;
                    if (toIso && iso > toIso) return false;
                    return true;
                });
                return res.json({ status: 'success', data: memRows, meta: { scope: scope || 'all', from: fromIso, to: toIso } });
            }

            const poProfiles = await getPoProfilesMerged();
            const formattedBookings = bookings.map(b => {
                let komisi = b.komisi || 0;
                let totalKomisi = b.totalKomisi || 0;
                if (!totalKomisi && (b.harga > 0 || b.totalHarga > 0)) {
                    const calc = computeCommissionForBooking({
                        poName: b.jenisKendaraan,
                        harga: b.harga,
                        jumlahPnp: b.jumlahPnp,
                        totalHarga: b.totalHarga
                    }, poProfiles);
                    komisi = calc.komisi;
                    totalKomisi = calc.totalKomisi;
                }
                return {
                    'Timestamp': b.createdAt,
                    'TANGGAL PEMBERANGKATAN': b.tanggalPemberangkatan,
                    'TANGGAL_ISO': b.tanggalIso || parseTravelDateToIso(b.tanggalPemberangkatan),
                    'ID_TIKET': b.bookingId,
                    'JENIS KENDARAAN': b.jenisKendaraan,
                    'Tujuan': b.tujuan,
                    'Harga': b.harga,
                    'NAMA': b.nama,
                    'NOMOR HP': b.nomorHp,
                    'JUMLAH PNP': b.jumlahPnp,
                    'WAKTU': b.waktu,
                    'NOMOR KURSI': b.nomorKursi,
                    'KETERANGAN': b.keterangan,
                    'ALAMAT': b.alamat,
                    'Total Harga': b.totalHarga,
                    'Komisi': komisi,
                    'Total Komisi': totalKomisi,
                    'PEMBAYARAN': b.pembayaran,
                    'Status': b.status,
                    'CHECK_IN_STATUS': b.checkInStatus || 'BELUM',
                    'CHECK_IN_AT': b.checkInAt || null
                };
            });
            return res.json({ status: 'success', data: formattedBookings, meta: { scope: scope || 'all', from: fromIso, to: toIso } });
        }
        
        if (action === 'getArmada') {
            if (cachedArmadaResponse && (Date.now() - lastArmadaFetchTime < ARMADA_CACHE_TTL)) {
                return res.json({ status: 'success', data: cachedArmadaResponse });
            }

            let armadas = [];
            try {
                armadas = await prisma.armada.findMany({
                    orderBy: { namaArmada: 'asc' }
                });
                if (armadas && armadas.length > 0) {
                    try { fs.writeFileSync(ARMADA_CACHE_FILE, JSON.stringify(armadas, null, 2)); } catch(e) {}
                }
            } catch (dbErr) {
                console.warn('Prisma getArmada notice, using cache file:', dbErr.message);
                if (fs.existsSync(ARMADA_CACHE_FILE)) {
                    try { armadas = JSON.parse(fs.readFileSync(ARMADA_CACHE_FILE, 'utf-8')); } catch(e) {}
                }
            }

            // Ambil statistik pesanan riil untuk sorting armada paling ramai / laku
            const bookingCounts = {};
            try {
                const grouped = await prisma.booking.groupBy({
                    by: ['jenisKendaraan'],
                    _count: { bookingId: true }
                });
                grouped.forEach(g => {
                    if (g.jenisKendaraan) {
                        const k = String(g.jenisKendaraan).trim().toUpperCase();
                        bookingCounts[k] = (bookingCounts[k] || 0) + (g._count.bookingId || 0);
                    }
                });
            } catch (e) {
                console.warn('Booking stats groupBy notice:', e.message);
            }

            // Bobot prioritas armada populer agen Kawunganten sebagai acuan / tie-breaker
            const POPULAR_RANKS = [
                'DAMRI JAKARTA',
                'DAMRI SUMATRA',
                'DAMRI',
                'EFISIENSI',
                'BEST PREMIUM',
                'ESTU TRANS',
                '77 TRANS',
                'QYTA TRANS',
                'BUS JOGJA',
                'ARDY TRANS',
                'RIYAN',
                'HANDOYO',
                'MADU KISMO'
            ];

            const getArmadaRank = (nama) => {
                const upper = String(nama || '').trim().toUpperCase();
                const idx = POPULAR_RANKS.findIndex(p => upper === p || upper.includes(p) || p.includes(upper));
                return idx === -1 ? 999 : idx;
            };

            const formattedArmadas = armadas.map(a => {
                const cleanName = String(a.namaArmada || '').trim().toUpperCase();
                const bCount = bookingCounts[cleanName] || 0;
                return {
                    'id_armada': a.idArmada,
                    'nama_armada': a.namaArmada,
                    'tujuan_armada': a.tujuanArmada,
                    'jam': a.jam,
                    'harga': a.harga,
                    'Seat': a.seat,
                    'is_active': a.isActive,
                    'tipe_armada': a.tipeArmada || 'Bus Besar',
                    'denah_id': a.denahId || null,
                    'booking_count': bCount
                };
            });

            // Urutkan armada:
            // 1. Jumlah pesanan terbanyak (paling laku / ramai)
            // 2. Prioritas armada populer (DAMRI, Efisiensi, Best Premium, Estu Trans, dst.)
            // 3. Nama armada (abjad)
            formattedArmadas.sort((a, b) => {
                const countDiff = (b.booking_count || 0) - (a.booking_count || 0);
                if (countDiff !== 0) return countDiff;

                const rankA = getArmadaRank(a.nama_armada);
                const rankB = getArmadaRank(b.nama_armada);
                if (rankA !== rankB) return rankA - rankB;

                return (a.nama_armada || '').localeCompare(b.nama_armada || '');
            });

            cachedArmadaResponse = formattedArmadas;
            lastArmadaFetchTime = Date.now();
            return res.json({ status: 'success', data: formattedArmadas });
        }
        
        if (action === 'getHargaKhusus') {
            let hargaKhusus = [];
            try {
                hargaKhusus = await prisma.hargaKhusus.findMany({
                    orderBy: { tanggalAwal: 'desc' }
                });
            } catch (dbErr) {
                console.warn('Prisma getHargaKhusus notice:', dbErr.message);
            }
            return res.json({ status: 'success', data: hargaKhusus });
        }
        
        if (action === 'getEkstraBookings') {
            let bookings = [];
            try {
                bookings = await prisma.ekstraBooking.findMany();
                // Sort in memory for accurate chronological order
                bookings.sort((a, b) => parseCustomDate(b.createdAt) - parseCustomDate(a.createdAt));
            } catch (dbErr) {
                console.warn('Prisma getEkstraBookings notice:', dbErr.message);
            }
            return res.json({ status: 'success', data: bookings });
        }
        
        if (action === 'getLaporan') {
            const fromIso = req.query.from && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from)) ? String(req.query.from) : null;
            const toIso = req.query.to && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to)) ? String(req.query.to) : null;
            const hasDateFilter = Boolean(fromIso || toIso);
            let laporan = [];
            try {
                if (hasDateFilter) {
                    const isoCond = {};
                    if (fromIso) isoCond.gte = fromIso;
                    if (toIso) isoCond.lte = toIso;
                    const rawRows = await prisma.booking.findMany({
                        where: {
                            OR: [
                                { tanggalIso: isoCond },
                                { tanggalIso: null }
                            ]
                        }
                    });
                    laporan = rawRows.filter(b => {
                        const iso = b.tanggalIso || parseTravelDateToIso(b.tanggalPemberangkatan);
                        if (!iso) return true;
                        if (fromIso && iso < fromIso) return false;
                        if (toIso && iso > toIso) return false;
                        return true;
                    });
                } else {
                    laporan = await prisma.booking.findMany();
                }
                laporan.sort((a, b) => parseCustomDate(b.createdAt) - parseCustomDate(a.createdAt));
            } catch (dbErr) {
                console.warn('Prisma getLaporan notice, using fallback:', dbErr.message);
                return res.json({ status: 'success', data: Object.values(memoryTestBookings) });
            }
            const poProfiles = await getPoProfilesMerged();
            const formattedLaporan = laporan.map(l => {
                let komisi = l.komisi || 0;
                let totalKomisi = l.totalKomisi || 0;
                if (!totalKomisi && (l.harga > 0 || l.totalHarga > 0)) {
                    const calc = computeCommissionForBooking({
                        poName: l.jenisKendaraan,
                        harga: l.harga,
                        jumlahPnp: l.jumlahPnp,
                        totalHarga: l.totalHarga
                    }, poProfiles);
                    komisi = calc.komisi;
                    totalKomisi = calc.totalKomisi;
                }
                return {
                    'Timestamp': l.createdAt,
                    'TANGGAL PEMBERANGKATAN': l.tanggalPemberangkatan,
                    'TANGGAL_ISO': l.tanggalIso || parseTravelDateToIso(l.tanggalPemberangkatan),
                    'ID_TIKET': l.bookingId,
                    'JENIS KENDARAAN': l.jenisKendaraan,
                    'Tujuan': l.tujuan,
                    'Harga': l.harga,
                    'NAMA': l.nama,
                    'NOMOR HP': l.nomorHp,
                    'JUMLAH PNP': l.jumlahPnp,
                    'WAKTU': l.waktu,
                    'NOMOR KURSI': l.nomorKursi,
                    'KETERANGAN': l.keterangan,
                    'Total Harga': l.totalHarga,
                    'Komisi': komisi,
                    'Total Komisi': totalKomisi,
                    'PEMBAYARAN': l.pembayaran
                };
            });
            return res.json({ status: 'success', data: formattedLaporan });
        }

        if (action === 'getMyProfile') {
            const profile = await resolveCurrentAdminRecord(req.user);
            if (!profile) {
                return res.status(404).json({ status: 'error', message: 'Data profil tidak ditemukan' });
            }
            return res.json({
                status: 'success',
                data: formatAdminPublicProfile(profile)
            });
        }

        if (action === 'getAdmin') {
            const admins = await listAllAdminRecords();
            const formattedAdmins = admins.map(a => ({
                id: a.id,
                Nama: a.nama || a.username || 'Administrator',
                Username: a.username,
                Role: a.role || 'Administrator',
                updatedAt: a.updatedAt || null,
                isSelf: Boolean(req.user && (req.user.id === a.id || req.user.username === a.username))
            }));
            return res.json({ status: 'success', data: formattedAdmins });
        }

        if (action === 'getPelanggan') {
            try {
                const pelanggan = await prisma.pelanggan.findMany({
                    orderBy: { totalBooking: 'desc' }
                });
                return res.json({ status: 'success', data: pelanggan });
            } catch (e) {
                return res.json({ status: 'success', data: [] });
            }
        }
        
        
        if (action === 'getPelangganTable') {
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 25;
            const search = req.query.search || '';
            
            const whereClause = search ? {
                OR: [
                    { nama: { contains: search } },
                    { nomorHp: { contains: search } },
                    { alamat: { contains: search } }
                ]
            } : {};
            
            try {
                const total = await prisma.pelanggan.count({ where: whereClause });
                const pelangganList = await prisma.pelanggan.findMany({
                    where: whereClause,
                    orderBy: { totalBooking: 'desc' },
                    skip: (page - 1) * limit,
                    take: limit
                });
                
                return res.json({ 
                    status: 'success', 
                    data: pelangganList,
                    page: page,
                    totalPages: Math.ceil(total / limit) || 1,
                    totalItems: total
                });
            } catch (e) {
                console.warn('Notice: getPelangganTable query error:', e.message);
                return res.json({ 
                    status: 'success', 
                    data: [],
                    page: 1,
                    totalPages: 1,
                    totalItems: 0
                });
            }
        }

        if (action === 'cariPelanggan') {
            const q = req.query.q;
            if (!q || q.length < 2) return res.json({ status: 'success', data: [] });
            
            try {
                const results = await prisma.pelanggan.findMany({
                    where: {
                        OR: [
                            { nama: { contains: q } },
                            { nomorHp: { contains: q } }
                        ]
                    },
                    take: 10,
                    orderBy: { totalBooking: 'desc' }
                });
                return res.json({ status: 'success', data: results });
            } catch (e) {
                return res.json({ status: 'success', data: [] });
            }
        }

        if (action === 'getPopupIklan') {
            try {
                const now = new Date();
                const today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
                const iklanList = await prisma.popupIklan.findMany({
                    where: {
                        isActive: true,
                        tanggalMulai: { lte: today },
                        tanggalBerakhir: { gte: today }
                    },
                    orderBy: { createdAt: 'desc' }
                });
                return res.json({ status: 'success', data: iklanList });
            } catch (dbErr) {
                console.warn('Prisma getPopupIklan notice:', dbErr.message);
                return res.json({ status: 'success', data: [] });
            }
        }

        if (action === 'getSemuaIklan') {
            try {
                const iklanList = await prisma.popupIklan.findMany({
                    orderBy: { createdAt: 'desc' }
                });
                return res.json({ status: 'success', data: iklanList });
            } catch (dbErr) {
                console.warn('Prisma getSemuaIklan notice:', dbErr.message);
                return res.json({ status: 'success', data: [] });
            }
        }

        return res.status(400).json({ status: 'error', message: 'Action not found' });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: 'error', message: 'Server error' });
    }
});


app.get('/api/export-pelanggan', async (req, res) => {
    try {
        const token = req.query.token;
        if (!token) return res.status(401).send('Unauthorized');
        try {
            jwt.verify(token, JWT_SECRET);
        } catch(err) {
            return res.status(401).send('Invalid token');
        }

        const pelanggan = await prisma.pelanggan.findMany({
            orderBy: { totalBooking: 'desc' }
        });
        
        let csvContent = 'Nama Pelanggan,Nomor HP,Total Booking,Terdaftar Sejak\n';
        pelanggan.forEach(p => {
            const date = new Date(p.createdAt).toLocaleDateString('id-ID');
            const safeNama = (p.nama || '').replace(/"/g, '""');
            csvContent += `"${safeNama}","${p.nomorHp}",${p.totalBooking},"${date}"\n`;
        });
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="Data_Pelanggan_Loyal.csv"');
        return res.send(csvContent);
    } catch (err) {
        console.error('Export Error:', err);
        res.status(500).send('Failed to export pelanggan');
    }
});

app.get('/api/export', async (req, res) => {
    try {
        const token = req.query.token;
        if (!token) return res.status(401).send('Unauthorized');
        
        try {
            jwt.verify(token, JWT_SECRET);
        } catch(err) {
            return res.status(401).send('Invalid token');
        }

        const xlsx = require('xlsx');
        const bookings = await prisma.booking.findMany();
        const armadas = await prisma.armada.findMany();
        const ekstraBookings = await prisma.ekstraBooking.findMany();

        // Format bookings for better readability in Excel
        const formattedBookings = bookings.map(l => ({
            'Timestamp': l.createdAt,
            'ID_TIKET': l.bookingId,
            'TANGGAL PEMBERANGKATAN': l.tanggalPemberangkatan,
            'NAMA': l.nama,
            'NOMOR HP': l.nomorHp,
            'JENIS KENDARAAN': l.jenisKendaraan,
            'Tujuan': l.tujuan,
            'JUMLAH PNP': l.jumlahPnp,
            'WAKTU': l.waktu,
            'NOMOR KURSI': l.nomorKursi,
            'Harga': l.harga,
            'Total Harga': l.totalHarga,
            'Komisi': l.komisi,
            'Total Komisi': l.totalKomisi,
            'PEMBAYARAN': l.pembayaran,
            'KETERANGAN': l.keterangan
        }));

        const wb = xlsx.utils.book_new();
        
        const wsBookings = xlsx.utils.json_to_sheet(formattedBookings);
        xlsx.utils.book_append_sheet(wb, wsBookings, 'Daftar Pesanan');
        
        const wsArmada = xlsx.utils.json_to_sheet(armadas);
        xlsx.utils.book_append_sheet(wb, wsArmada, 'Data Armada');

        const wsEkstra = xlsx.utils.json_to_sheet(ekstraBookings);
        xlsx.utils.book_append_sheet(wb, wsEkstra, 'Pesanan Ekstra');

        const buffer = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
        
        res.setHeader('Content-Disposition', 'attachment; filename="Backup_Database_Damri.xlsx"');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (err) {
        console.error('Export Error:', err);
        res.status(500).send('Failed to export database');
    }
});

app.post('/api', async (req, res) => {
    try {
        const body = req.body;
        // Check if payload needs to be parsed (if frontend sends stringified body)
        let data = body;
        if (typeof body === 'string') {
            data = JSON.parse(body);
        }
        
        const { action, payload } = data;

        const publicActions = ['addBooking', 'loginAdmin'];
        if (!publicActions.includes(action) && !req.user) {
            return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        }

        if (action === 'addBooking') {
            const harga = payload['Harga'] ? parseInt(payload['Harga'].toString().replace(/\D/g,'')) || 0 : 0;
            const qtyPnp = parseInt(payload['JUMLAH PNP']) || 1;
            const totalHarga = parseInt(payload['Total Harga']) || harga * qtyPnp;
            const poProfiles = await getPoProfilesMerged();
            const commCalc = computeCommissionForBooking({
                poName: payload['JENIS KENDARAAN'],
                harga,
                jumlahPnp: qtyPnp,
                totalHarga
            }, poProfiles);
            const tanggalIso = parseTravelDateToIso(payload['TANGGAL PEMBERANGKATAN']);
            
            const bookingRecord = {
                'Timestamp': new Date().toISOString(),
                'TANGGAL PEMBERANGKATAN': payload['TANGGAL PEMBERANGKATAN'],
                'TANGGAL_ISO': tanggalIso,
                'ID_TIKET': payload['ID_TIKET'],
                'JENIS KENDARAAN': payload['JENIS KENDARAAN'],
                'Tujuan': payload['Tujuan'],
                'Harga': harga,
                'NAMA': payload['NAMA'],
                'NOMOR HP': payload['NOMOR HP'],
                'JUMLAH PNP': qtyPnp,
                'WAKTU': payload['WAKTU'],
                'NOMOR KURSI': payload['NOMOR KURSI'] || '',
                'KETERANGAN': payload['KETERANGAN'] || payload['Keterangan'] || payload['keterangan'] || '',
                'ALAMAT': payload['ALAMAT'] || payload['alamat'] || '-',
                'Total Harga': totalHarga,
                'PEMBAYARAN': payload['PEMBAYARAN'] || 'CASH',
                'Status': payload['Status'] ? payload['Status'] : (payload['PEMBAYARAN'] === 'LUNAS' || payload['PEMBAYARAN'] === 'ACC' ? 'LUNAS' : 'WAITING'),
                'Komisi': commCalc.komisi,
                'Total Komisi': commCalc.totalKomisi,
                'CHECK_IN_STATUS': 'BELUM',
                'CHECK_IN_AT': null
            };

            memoryTestBookings[payload['ID_TIKET']] = bookingRecord;

            let newBooking = null;
            try {
                newBooking = await prisma.booking.create({
                    data: {
                        bookingId: payload['ID_TIKET'],
                        createdAt: new Date().toISOString(),
                        tanggalPemberangkatan: payload['TANGGAL PEMBERANGKATAN'],
                        tanggalIso: tanggalIso,
                        jenisKendaraan: payload['JENIS KENDARAAN'],
                        tujuan: payload['Tujuan'],
                        harga: harga,
                        nama: payload['NAMA'],
                        nomorHp: payload['NOMOR HP'],
                        jumlahPnp: qtyPnp,
                        waktu: payload['WAKTU'],
                        nomorKursi: payload['NOMOR KURSI'] || '',
                        keterangan: payload['KETERANGAN'] || payload['Keterangan'] || payload['keterangan'] || '',
                        alamat: payload['ALAMAT'] || payload['alamat'] || '-',
                        totalHarga: totalHarga,
                        pembayaran: payload['PEMBAYARAN'] || 'CASH',
                        status: payload['Status'] ? payload['Status'] : (payload['PEMBAYARAN'] === 'LUNAS' || payload['PEMBAYARAN'] === 'ACC' ? 'LUNAS' : 'WAITING'),
                        komisi: commCalc.komisi,
                        totalKomisi: commCalc.totalKomisi,
                        checkInStatus: 'BELUM',
                        checkInAt: null
                    }
                });
                
                // Upsert pelanggan
                payload['NOMOR HP'] = normalizeHp(payload['NOMOR HP']);
                await upsertPelanggan(payload['NOMOR HP'], payload['NAMA'], payload['ALAMAT'] || payload['alamat']);
            } catch (dbErr) {
                console.warn('Prisma addBooking notice, saved to memory fallback:', dbErr.message);
                newBooking = bookingRecord;
            }
            
            return res.json({ status: 'success', message: 'Booking berhasil', data: newBooking });
        }

        if (action === 'toggleCheckIn') {
            const { id_tiket, status } = payload || {};
            if (!id_tiket) return res.status(400).json({ status: 'error', message: 'ID tiket wajib diisi' });
            const nextStatus = String(status || '').toUpperCase() === 'HADIR' ? 'HADIR' : 'BELUM';
            const nextAt = nextStatus === 'HADIR' ? new Date().toISOString() : null;

            if (memoryTestBookings[id_tiket]) {
                memoryTestBookings[id_tiket]['CHECK_IN_STATUS'] = nextStatus;
                memoryTestBookings[id_tiket]['CHECK_IN_AT'] = nextAt;
            }
            try {
                await prisma.booking.updateMany({
                    where: { bookingId: id_tiket },
                    data: {
                        checkInStatus: nextStatus,
                        checkInAt: nextAt
                    }
                });
            } catch (dbErr) {
                console.warn('Prisma toggleCheckIn notice:', dbErr.message);
            }
            return res.json({
                status: 'success',
                message: nextStatus === 'HADIR' ? 'Penumpang ditandai sudah hadir di ruang tunggu' : 'Status ruang tunggu direset ke Belum Tiba',
                data: { id_tiket, checkInStatus: nextStatus, checkInAt: nextAt }
            });
        }

        if (action === 'updateStatus') {
            const { id_tiket, status } = payload;
            if (memoryTestBookings[id_tiket]) {
                memoryTestBookings[id_tiket]['PEMBAYARAN'] = status;
                memoryTestBookings[id_tiket]['Status'] = status;
            }
            try {
                await prisma.booking.updateMany({
                    where: { bookingId: id_tiket },
                    data: { 
                        pembayaran: status,
                        status: status 
                    }
                });
            } catch (dbErr) {
                console.warn('Prisma updateStatus notice:', dbErr.message);
            }
            
            return res.json({ status: 'success', message: 'Status berhasil diupdate' });
        }

        if (action === 'deleteBooking') {
            const { id_tiket } = payload;
            delete memoryTestBookings[id_tiket];
            try {
                await prisma.booking.delete({
                    where: { bookingId: id_tiket }
                });
            } catch (dbErr) {
                console.warn('Prisma deleteBooking notice:', dbErr.message);
            }
            return res.json({ status: 'success', message: 'Data pesanan ditolak dan dihapus' });
        }

        if (action === 'editBookingData') {
            const { id_tiket, nama, hp, tanggalPemberangkatan, jenisKendaraan, tujuan, jumlahPnp, harga, totalHarga, waktu, nomorKursi, status, keterangan, alamat } = payload;
            const qtyPnp = parseInt(jumlahPnp) || 1;
            const unitHarga = parseInt(harga) || 0;
            const totHarga = parseInt(totalHarga) || 0;
            const poProfiles = await getPoProfilesMerged();
            const commCalc = computeCommissionForBooking({
                poName: jenisKendaraan,
                harga: unitHarga,
                jumlahPnp: qtyPnp,
                totalHarga: totHarga
            }, poProfiles);
            const tanggalIso = parseTravelDateToIso(tanggalPemberangkatan);
            
            const updateData = {
                nama: nama,
                nomorHp: hp,
                tanggalPemberangkatan: tanggalPemberangkatan,
                tanggalIso: tanggalIso,
                jenisKendaraan: jenisKendaraan,
                tujuan: tujuan,
                jumlahPnp: qtyPnp,
                waktu: waktu,
                nomorKursi: nomorKursi || '',
                alamat: alamat || '-',
                harga: unitHarga,
                totalHarga: totHarga,
                komisi: commCalc.komisi,
                totalKomisi: commCalc.totalKomisi
            };
            if (status) {
                updateData.status = status;
                updateData.pembayaran = status;
            }
            if (keterangan !== undefined) updateData.keterangan = keterangan;

            if (memoryTestBookings[id_tiket]) {
                Object.assign(memoryTestBookings[id_tiket], {
                    'NAMA': nama,
                    'NOMOR HP': hp,
                    'TANGGAL PEMBERANGKATAN': tanggalPemberangkatan,
                    'TANGGAL_ISO': tanggalIso,
                    'JENIS KENDARAAN': jenisKendaraan,
                    'Tujuan': tujuan,
                    'JUMLAH PNP': qtyPnp,
                    'WAKTU': waktu,
                    'NOMOR KURSI': nomorKursi || '',
                    'ALAMAT': alamat || '-',
                    'Harga': unitHarga,
                    'Total Harga': totHarga,
                    'Komisi': commCalc.komisi,
                    'Total Komisi': commCalc.totalKomisi,
                    ...(status ? { 'Status': status, 'PEMBAYARAN': status } : {}),
                    ...(keterangan !== undefined ? { 'KETERANGAN': keterangan } : {})
                });
            }

            try {
                await prisma.booking.update({
                    where: { bookingId: id_tiket },
                    data: updateData
                });
            } catch (dbErr) {
                console.warn('Prisma editBookingData notice:', dbErr.message);
            }
            return res.json({ status: 'success', message: 'Data pesanan berhasil diperbarui' });
        }

        if (action === 'getTipeArmada') {
            const list = loadTipeArmadaData();
            return res.json({ status: 'success', data: list });
        }

        if (action === 'addTipeArmada') {
            const { nama } = payload;
            const cleanName = String(nama || '').trim();
            if (!cleanName) return res.status(400).json({ status: 'error', message: 'Nama tipe armada wajib diisi' });
            const list = loadTipeArmadaData();
            if (list.some(t => t.nama.toLowerCase() === cleanName.toLowerCase())) {
                return res.status(400).json({ status: 'error', message: 'Tipe armada sudah ada' });
            }
            const newItem = {
                id: 'tipe-' + Date.now().toString(36),
                nama: cleanName
            };
            list.push(newItem);
            saveTipeArmadaData(list);
            return res.json({ status: 'success', message: 'Tipe armada berhasil ditambahkan', data: newItem });
        }

        if (action === 'editTipeArmada') {
            const { old_nama, new_nama } = payload;
            const oldClean = String(old_nama || '').trim();
            const newClean = String(new_nama || '').trim();
            if (!oldClean || !newClean) return res.status(400).json({ status: 'error', message: 'Nama lama dan baru wajib diisi' });
            
            const list = loadTipeArmadaData();
            const idx = list.findIndex(t => t.nama.toLowerCase() === oldClean.toLowerCase());
            if (idx === -1) return res.status(404).json({ status: 'error', message: 'Tipe armada tidak ditemukan' });
            
            list[idx].nama = newClean;
            saveTipeArmadaData(list);

            try {
                await prisma.denahArmada.updateMany({
                    where: { kategori: oldClean },
                    data: { kategori: newClean }
                });
                await prisma.armada.updateMany({
                    where: { tipeArmada: oldClean },
                    data: { tipeArmada: newClean }
                });
            } catch (err) {
                console.warn('Sync tipe armada error:', err.message);
            }

            return res.json({ status: 'success', message: `Nama tipe armada berhasil diubah menjadi ${newClean}` });
        }

        if (action === 'deleteTipeArmada') {
            const { nama } = payload;
            const cleanName = String(nama || '').trim();
            let list = loadTipeArmadaData();
            list = list.filter(t => t.nama.toLowerCase() !== cleanName.toLowerCase());
            saveTipeArmadaData(list);
            return res.json({ status: 'success', message: 'Tipe armada berhasil dihapus' });
        }

        if (action === 'setPoType') {
            const { nama_armada, tipe_armada, denah_id, image, description, facilities, tagline } = payload;
            let computedSeat = 0;
            if (denah_id) {
                const d = await prisma.denahArmada.findUnique({ where: { id: denah_id } });
                if (d && d.totalKursi) computedSeat = d.totalKursi;
            }
            
            const updateData = { 
                tipeArmada: tipe_armada || 'Bus Besar', 
                denahId: denah_id || null 
            };
            if (computedSeat > 0) updateData.seat = computedSeat;

            await prisma.armada.updateMany({
                where: { namaArmada: nama_armada },
                data: updateData
            });

            // Update PO Profile if provided
            if (image || logo !== undefined || description !== undefined || facilities !== undefined || tagline !== undefined) {
                const profiles = await getPoProfilesMerged();
                const cleanKey = String(nama_armada || '').trim().toUpperCase();
                let foundKey = Object.keys(profiles).find(k => k.toUpperCase() === cleanKey) || String(nama_armada || '').trim();
                profiles[foundKey] = {
                    image: image || profiles[foundKey]?.image || 'damri.webp',
                    logo: logo !== undefined ? logo : (profiles[foundKey]?.logo || ''),
                    tagline: tagline !== undefined ? tagline : (profiles[foundKey]?.tagline || ''),
                    description: description !== undefined ? description : (profiles[foundKey]?.description || ''),
                    facilities: Array.isArray(facilities) ? facilities : (profiles[foundKey]?.facilities || [])
                };
                await persistPoProfile(foundKey, profiles[foundKey], profiles);
            }

            return res.json({ status: 'success', message: `Profil dan tipe bus PO ${nama_armada} berhasil diperbarui!` });
        }

        if (action === 'savePoProfile') {
            const { nama_armada, image, logo, description, facilities, tagline, tipe_armada, denah_id, komisi_tipe, komisi_nilai, terapkan_pesanan_aktif } = payload;
            if (!nama_armada) return res.status(400).json({ status: 'error', message: 'Nama PO wajib diisi' });

            const profiles = await getPoProfilesMerged();
            const cleanKey = String(nama_armada || '').trim().toUpperCase();
            let foundKey = Object.keys(profiles).find(k => k.toUpperCase() === cleanKey) || String(nama_armada || '').trim();
            const prevKomisiTipe = profiles[foundKey]?.komisiTipe === 'nominal' ? 'nominal' : 'persen';
            const prevKomisiNilai = profiles[foundKey]?.komisiNilai !== undefined ? Number(profiles[foundKey].komisiNilai) : 10;

            const nextKomisiTipe = komisi_tipe !== undefined ? (komisi_tipe === 'nominal' ? 'nominal' : 'persen') : prevKomisiTipe;
            const nextKomisiNilai = (komisi_nilai !== undefined && komisi_nilai !== '' && !isNaN(Number(komisi_nilai)))
                ? Math.max(0, Number(komisi_nilai))
                : prevKomisiNilai;

            profiles[foundKey] = {
                image: image || profiles[foundKey]?.image || 'damri.webp',
                logo: logo !== undefined ? logo : (profiles[foundKey]?.logo || ''),
                tagline: tagline !== undefined ? tagline : (profiles[foundKey]?.tagline || ''),
                description: description !== undefined ? description : (profiles[foundKey]?.description || ''),
                facilities: Array.isArray(facilities) ? facilities : (profiles[foundKey]?.facilities || []),
                komisiTipe: nextKomisiTipe,
                komisiNilai: nextKomisiNilai
            };
            await persistPoProfile(foundKey, profiles[foundKey], profiles);

            // Recalculate commission on active (today & future) bookings of this PO when requested
            if (komisi_tipe !== undefined && terapkan_pesanan_aktif !== false) {
                const todayIso = getTodayWibIso(0);
                // Update in-memory fallback bookings
                Object.values(memoryTestBookings).forEach(mb => {
                    const mbPo = String(mb['JENIS KENDARAAN'] || '').trim().toUpperCase();
                    const mbIso = mb['TANGGAL_ISO'] || parseTravelDateToIso(mb['TANGGAL PEMBERANGKATAN']);
                    if ((mbPo === cleanKey || mbPo.startsWith(cleanKey + ' ')) && (!mbIso || mbIso >= todayIso)) {
                        const c = computeCommissionForBooking({
                            poName: mb['JENIS KENDARAAN'],
                            harga: mb['Harga'],
                            jumlahPnp: mb['JUMLAH PNP'],
                            totalHarga: mb['Total Harga']
                        }, profiles);
                        mb['Komisi'] = c.komisi;
                        mb['Total Komisi'] = c.totalKomisi;
                    }
                });
                // Update database active bookings
                try {
                    const activeRows = await prisma.booking.findMany({
                        where: {
                            OR: [
                                { jenisKendaraan: nama_armada },
                                { jenisKendaraan: { startsWith: `${foundKey} ` } }
                            ]
                        }
                    });
                    for (const row of activeRows) {
                        const iso = row.tanggalIso || parseTravelDateToIso(row.tanggalPemberangkatan);
                        if (!iso || iso >= todayIso) {
                            const c = computeCommissionForBooking({
                                poName: row.jenisKendaraan,
                                harga: row.harga,
                                jumlahPnp: row.jumlahPnp,
                                totalHarga: row.totalHarga
                            }, profiles);
                            await prisma.booking.update({
                                where: { bookingId: row.bookingId },
                                data: { komisi: c.komisi, totalKomisi: c.totalKomisi, tanggalIso: iso || row.tanggalIso }
                            });
                        }
                    }
                } catch (recalcErr) {
                    console.warn('Notice: Could not recalculate active bookings commission in DB:', recalcErr.message);
                }
            }

            // Also synchronize tipe_armada and denah_id to database if provided
            if (tipe_armada || denah_id) {
                try {
                    let computedSeat = 0;
                    if (denah_id) {
                        const d = await prisma.denahArmada.findUnique({ where: { id: denah_id } });
                        if (d && d.totalKursi) computedSeat = d.totalKursi;
                    }
                    const updateData = {};
                    if (tipe_armada) updateData.tipeArmada = tipe_armada;
                    if (denah_id) updateData.denahId = denah_id;
                    if (computedSeat > 0) updateData.seat = computedSeat;

                    await prisma.armada.updateMany({
                        where: { namaArmada: nama_armada },
                        data: updateData
                    });
                } catch (dbErr) {
                    console.warn('Warning: Could not sync tipe_armada/denah to database:', dbErr.message);
                }
            }

            return res.json({ status: 'success', message: `Informasi dan foto armada PO ${nama_armada} berhasil disimpan!`, data: profiles[foundKey] });
        }

        if (action === 'addArmada') {
            let { nama_armada, tujuan_armada, jam, harga, seat, tipe_armada, denah_id } = payload;
            
            // Cek apakah PO sudah ada rute sebelumnya: jika sudah ada, warisi tipe armada dan denahnya!
            const existingPo = await prisma.armada.findFirst({
                where: { namaArmada: nama_armada }
            });
            if (existingPo) {
                tipe_armada = existingPo.tipeArmada || tipe_armada;
                denah_id = existingPo.denahId || denah_id;
                seat = existingPo.seat || seat;
            }

            let computedSeat = parseInt(seat) || 0;
            if (!computedSeat && denah_id) {
                const d = await prisma.denahArmada.findUnique({ where: { id: denah_id } });
                if (d && d.totalKursi) computedSeat = d.totalKursi;
            }
            if (!computedSeat) computedSeat = 40;

            const newArmada = await prisma.armada.create({
                data: {
                    idArmada: 'ARM' + Math.floor(Math.random() * 1000000).toString().padStart(6, '0'),
                    namaArmada: nama_armada,
                    tujuanArmada: tujuan_armada,
                    jam: jam,
                    harga: harga.toString(),
                    seat: computedSeat,
                    tipeArmada: tipe_armada || 'Bus Besar',
                    denahId: denah_id || null
                }
            });
            return res.json({ status: 'success', message: 'Armada berhasil ditambahkan', data: newArmada });
        }

        if (action === 'editArmadaData') {
            const { id_armada, nama_armada, tujuan_armada, jam, harga, seat, tipe_armada, denah_id } = payload;
            
            let computedSeat = parseInt(seat) || 0;
            if (!computedSeat && denah_id) {
                const d = await prisma.denahArmada.findUnique({ where: { id: denah_id } });
                if (d && d.totalKursi) computedSeat = d.totalKursi;
            }
            if (!computedSeat) computedSeat = 40;

            const updatePayload = {
                namaArmada: nama_armada,
                tujuanArmada: tujuan_armada,
                jam: jam,
                harga: harga.toString(),
                seat: computedSeat
            };
            if (tipe_armada !== undefined) updatePayload.tipeArmada = tipe_armada;
            if (denah_id !== undefined) updatePayload.denahId = denah_id || null;

            await prisma.armada.update({
                where: { idArmada: id_armada },
                data: updatePayload
            });

            // PO konsisten: update tipe armada dan denah ke semua rute PO ini
            if (nama_armada && (tipe_armada !== undefined || denah_id !== undefined)) {
                const poSync = {};
                if (tipe_armada !== undefined) poSync.tipeArmada = tipe_armada;
                if (denah_id !== undefined) poSync.denahId = denah_id || null;
                if (computedSeat > 0) poSync.seat = computedSeat;

                await prisma.armada.updateMany({
                    where: { namaArmada: nama_armada },
                    data: poSync
                });
            }

            return res.json({ status: 'success', message: 'Data armada berhasil diperbarui' });
        }

        if (action === 'addDenahArmada') {
            const resData = await saveOrUpdateDenah(payload, false);
            return res.json({ status: 'success', message: 'Denah format tempat duduk berhasil disimpan', data: resData });
        }

        if (action === 'editDenahArmada') {
            const resData = await saveOrUpdateDenah(payload, true);
            return res.json({ status: 'success', message: 'Denah format tempat duduk berhasil diperbarui', data: resData });
        }

        if (action === 'deleteDenahArmada') {
            await removeDenah(payload.id);
            return res.json({ status: 'success', message: 'Denah format tempat duduk berhasil dihapus' });
        }

        if (action === 'toggleArmadaStatus') {
            const { id_armada, is_active } = payload;
            await prisma.armada.update({
                where: { idArmada: id_armada },
                data: { isActive: is_active }
            });
            return res.json({ status: 'success', message: `Status armada berhasil ${is_active ? 'diaktifkan' : 'dinonaktifkan'}` });
        }

        if (action === 'deleteArmada') {
            const { id_armada } = payload;
            await prisma.armada.delete({
                where: { idArmada: id_armada }
            });
            return res.json({ status: 'success', message: 'Data armada berhasil dihapus' });
        }

        if (action === 'addHargaKhususMassal') {
            const { idArmadaList, tanggalAwal, tanggalAkhir, hargaBaru } = payload;
            
            if (!Array.isArray(idArmadaList) || idArmadaList.length === 0) {
                return res.json({ status: 'error', message: 'Tidak ada armada yang dipilih.' });
            }

            const startNew = new Date(tanggalAwal).getTime();
            const endNew = new Date(tanggalAkhir).getTime();
            
            let idListToCheck = [];
            // Untuk tiap rute (idArmada), kita harus kumpulkan semua jamnya (armada lain dengan nama & tujuan sama)
            // agar pengecekan overlap mencakup semuanya.
            for (let id of idArmadaList) {
                const targetArmada = await prisma.armada.findUnique({ where: { idArmada: id } });
                if (targetArmada) {
                    const relatedArmadas = await prisma.armada.findMany({
                        where: { namaArmada: targetArmada.namaArmada, tujuanArmada: targetArmada.tujuanArmada },
                        select: { idArmada: true }
                    });
                    relatedArmadas.forEach(r => idListToCheck.push(r.idArmada));
                }
            }

            // Hapus duplikat ID
            idListToCheck = [...new Set(idListToCheck)];
            
            // Cek apakah ada yang overlap untuk rute-rute tersebut
            const existing = await prisma.hargaKhusus.findMany({
                where: { idArmada: { in: idListToCheck } }
            });
            
            let isOverlap = false;
            for (let e of existing) {
                let startE = new Date(e.tanggalAwal).getTime();
                let endE = new Date(e.tanggalAkhir).getTime();
                if (startNew <= endE && endNew >= startE) {
                    isOverlap = true;
                    break;
                }
            }
            
            if (isOverlap) {
                return res.json({ status: 'error', message: 'Rentang tanggal bertabrakan dengan harga khusus yang sudah ada untuk armada/rute yang dipilih.' });
            }

            // Insert massal
            const dataToInsert = idArmadaList.map(id => ({
                idArmada: id,
                tanggalAwal,
                tanggalAkhir,
                hargaBaru: hargaBaru.toString()
            }));

            const baru = await prisma.hargaKhusus.createMany({
                data: dataToInsert
            });
            
            return res.json({ status: 'success', message: 'Harga Khusus Massal berhasil ditambahkan', count: baru.count });
        }

        if (action === 'deleteHargaKhusus') {
            const { id } = payload;
            await prisma.hargaKhusus.delete({
                where: { id: id }
            });
            return res.json({ status: 'success', message: 'Harga Khusus berhasil dihapus' });
        }

        if (action === 'deleteHargaKhususMassal') {
            const { ids } = payload;
            if (!Array.isArray(ids) || ids.length === 0) {
                return res.json({ status: 'error', message: 'Tidak ada data yang dihapus' });
            }
            
            const result = await prisma.hargaKhusus.deleteMany({
                where: { id: { in: ids } }
            });
            
            return res.json({ status: 'success', message: 'Harga Khusus berhasil dihapus', count: result.count });
        }

        if (action === 'addEkstraBooking') {
            const { tipe, vendor, rute, tanggalBerangkat, jamBerangkat, kodeBooking, namaPenumpang, statusPembayaran } = payload;
            
            let parsedPnp = [];
            let sumHargaBase = 0;
            try {
                const parsed = JSON.parse(namaPenumpang);
                if (parsed && parsed.pnp && Array.isArray(parsed.pnp)) {
                    parsedPnp = parsed.pnp;
                } else if (Array.isArray(parsed)) {
                    parsedPnp = parsed;
                }
                parsedPnp.forEach(p => sumHargaBase += parseInt(p.harga) || 0);
            } catch (e) {
                sumHargaBase = 0;
            }

            const pnpCount = parsedPnp.length > 0 ? parsedPnp.length : 1;
            const adminFee = pnpCount * 25000;
            const komisi = tipe === 'PESAWAT' ? Math.floor(sumHargaBase * 0.10) : Math.floor(sumHargaBase * 0.25);
            const totalHarga = sumHargaBase + adminFee;

            const newBooking = await prisma.ekstraBooking.create({
                data: {
                    tipe: tipe,
                    vendor: vendor,
                    rute: rute,
                    tanggalBerangkat: tanggalBerangkat,
                    jamBerangkat: jamBerangkat,
                    kodeBooking: kodeBooking || '',
                    namaPenumpang: namaPenumpang,
                    hargaTiket: sumHargaBase,
                    totalHarga: totalHarga,
                    komisi: komisi,
                    statusPembayaran: statusPembayaran || 'LUNAS',
                    createdAt: new Date().toISOString()
                }
            });
            return res.json({ status: 'success', message: 'Tiket berhasil ditambahkan', data: newBooking });
        }

        if (action === 'editEkstraBooking') {
            const { id, tipe, vendor, rute, tanggalBerangkat, jamBerangkat, kodeBooking, namaPenumpang, statusPembayaran } = payload;
            
            let parsedPnp = [];
            let sumHargaBase = 0;
            try {
                const parsed = JSON.parse(namaPenumpang);
                if (parsed && parsed.pnp && Array.isArray(parsed.pnp)) {
                    parsedPnp = parsed.pnp;
                } else if (Array.isArray(parsed)) {
                    parsedPnp = parsed;
                }
                parsedPnp.forEach(p => sumHargaBase += parseInt(p.harga) || 0);
            } catch (e) {
                sumHargaBase = 0;
            }

            const pnpCount = parsedPnp.length > 0 ? parsedPnp.length : 1;
            const adminFee = pnpCount * 25000;
            const komisi = tipe === 'PESAWAT' ? Math.floor(sumHargaBase * 0.10) : Math.floor(sumHargaBase * 0.25);
            const totalHarga = sumHargaBase + adminFee;

            await prisma.ekstraBooking.update({
                where: { id: id },
                data: {
                    tipe: tipe,
                    vendor: vendor,
                    rute: rute,
                    tanggalBerangkat: tanggalBerangkat,
                    jamBerangkat: jamBerangkat,
                    kodeBooking: kodeBooking || '',
                    namaPenumpang: namaPenumpang,
                    hargaTiket: sumHargaBase,
                    totalHarga: totalHarga,
                    komisi: komisi,
                    statusPembayaran: statusPembayaran
                }
            });
            return res.json({ status: 'success', message: 'Data tiket berhasil diperbarui' });
        }

        if (action === 'deleteEkstraBooking') {
            const { id } = payload;
            await prisma.ekstraBooking.delete({
                where: { id: id }
            });
            return res.json({ status: 'success', message: 'Tiket berhasil dihapus' });
        }

        if (action === 'loginAdmin') {
            const cleanUsername = String(payload?.username || '').trim();
            const rawPassword = String(payload?.password ?? '');
            const rememberMe = Boolean(payload?.rememberMe);
            if (!cleanUsername || !rawPassword) {
                return res.json({ status: 'error', message: 'Username dan password wajib diisi' });
            }
            const admin = await findAdminByUsername(cleanUsername);
            if (admin && admin.password === rawPassword) {
                const publicUser = formatAdminPublicProfile(admin);
                const token = jwt.sign(
                    { username: publicUser.username, id: publicUser.id, nama: publicUser.nama },
                    JWT_SECRET,
                    { expiresIn: rememberMe ? '7d' : '1d' }
                );
                return res.json({
                    status: 'success',
                    message: `Selamat datang kembali, ${publicUser.nama}!`,
                    token,
                    user: publicUser
                });
            }
            return res.json({ status: 'error', message: 'Username atau password salah' });
        }

        if (action === 'updateMyProfile') {
            const currentAdmin = await resolveCurrentAdminRecord(req.user);
            if (!currentAdmin) {
                return res.status(404).json({ status: 'error', message: 'Akun aktif tidak ditemukan. Silakan login ulang.' });
            }

            const cleanNama = String(payload?.nama ?? '').trim();
            const cleanUsername = String(payload?.username ?? '').trim();
            const currentPassword = String(payload?.currentPassword ?? '');
            const newPassword = String(payload?.newPassword ?? '');

            if (cleanNama.length < 2) {
                return res.json({ status: 'error', message: 'Nama profil minimal 2 karakter' });
            }
            if (cleanUsername.length < 3 || /\s/.test(cleanUsername)) {
                return res.json({ status: 'error', message: 'Username minimal 3 karakter dan tidak boleh mengandung spasi' });
            }

            const conflict = await findAdminByUsername(cleanUsername);
            if (conflict && conflict.id !== currentAdmin.id) {
                return res.json({ status: 'error', message: 'Username sudah digunakan oleh akun lain' });
            }

            const updateFields = {
                nama: cleanNama,
                username: cleanUsername
            };

            if (newPassword.length > 0) {
                if (!currentPassword) {
                    return res.json({ status: 'error', message: 'Masukkan password lama untuk mengonfirmasi perubahan password' });
                }
                if (currentAdmin.password !== currentPassword) {
                    return res.json({ status: 'error', message: 'Password lama yang Anda masukkan salah' });
                }
                if (newPassword.length < 4) {
                    return res.json({ status: 'error', message: 'Password baru minimal 4 karakter' });
                }
                updateFields.password = newPassword;
            }

            const updatedAdmin = await updateAdminRecordById(currentAdmin.id, updateFields);
            const publicUser = formatAdminPublicProfile(updatedAdmin);
            const newToken = jwt.sign(
                { username: publicUser.username, id: publicUser.id, nama: publicUser.nama },
                JWT_SECRET,
                { expiresIn: '7d' }
            );

            return res.json({
                status: 'success',
                message: newPassword.length > 0
                    ? 'Nama, username, dan password berhasil diperbarui!'
                    : 'Profil akun berhasil diperbarui!',
                token: newToken,
                user: publicUser
            });
        }

        if (action === 'addAdmin') {
            const cleanUsername = String(payload?.username || '').trim();
            const rawPassword = String(payload?.password ?? '');
            const cleanNama = String(payload?.nama || cleanUsername || 'Administrator').trim();
            const cleanRole = String(payload?.role || 'Administrator').trim();

            if (cleanUsername.length < 3 || /\s/.test(cleanUsername)) {
                return res.json({ status: 'error', message: 'Username minimal 3 karakter dan tanpa spasi' });
            }
            if (rawPassword.length < 4) {
                return res.json({ status: 'error', message: 'Password minimal 4 karakter' });
            }

            const existing = await findAdminByUsername(cleanUsername);
            if (existing) {
                return res.json({ status: 'error', message: 'Username sudah digunakan' });
            }
            await createAdminRecord({
                nama: cleanNama,
                username: cleanUsername,
                password: rawPassword,
                role: cleanRole
            });
            return res.json({ status: 'success', message: 'Akun admin baru berhasil ditambahkan' });
        }

        if (action === 'editAdmin') {
            const { id } = payload || {};
            const cleanUsername = String(payload?.username || '').trim();
            const rawPassword = String(payload?.password ?? '');
            const cleanNama = payload?.nama !== undefined ? String(payload.nama).trim() : undefined;
            const cleanRole = payload?.role !== undefined ? String(payload.role).trim() : undefined;

            if (!id || cleanUsername.length < 3 || /\s/.test(cleanUsername)) {
                return res.json({ status: 'error', message: 'Username minimal 3 karakter dan tanpa spasi' });
            }
            const existing = await findAdminByUsername(cleanUsername);
            if (existing && existing.id !== id) {
                return res.json({ status: 'error', message: 'Username sudah digunakan' });
            }
            const updateData = { username: cleanUsername };
            if (cleanNama && cleanNama.length >= 2) updateData.nama = cleanNama;
            if (cleanRole) updateData.role = cleanRole;
            if (rawPassword && rawPassword.trim() !== '') {
                if (rawPassword.length < 4) {
                    return res.json({ status: 'error', message: 'Password baru minimal 4 karakter' });
                }
                updateData.password = rawPassword;
            }
            const updated = await updateAdminRecordById(id, updateData);
            const publicUser = formatAdminPublicProfile(updated);
            const isEditingSelf = Boolean(req.user && (req.user.id === id || req.user.username === updated.username));
            let refreshedToken = null;
            if (isEditingSelf) {
                refreshedToken = jwt.sign(
                    { username: publicUser.username, id: publicUser.id, nama: publicUser.nama },
                    JWT_SECRET,
                    { expiresIn: '7d' }
                );
            }
            return res.json({
                status: 'success',
                message: 'Data akun admin berhasil diperbarui',
                ...(isEditingSelf ? { token: refreshedToken, user: publicUser } : {})
            });
        }

        if (action === 'deleteAdmin') {
            const { id } = payload || {};
            if (req.user && req.user.id === id) {
                return res.json({ status: 'error', message: 'Tidak dapat menghapus akun yang sedang Anda gunakan' });
            }
            const allAdmins = await listAllAdminRecords();
            if (allAdmins.length <= 1) {
                return res.json({ status: 'error', message: 'Tidak dapat menghapus admin terakhir' });
            }
            await deleteAdminRecordById(id);
            return res.json({ status: 'success', message: 'Akun admin berhasil dihapus' });
        }

        
        if (action === 'editPelanggan') {
            const { nomorHp, nomorHpBaru, namaBaru, alamatBaru } = payload;
            if (!nomorHp || !namaBaru) {
                return res.status(400).json({ status: 'error', message: 'Nomor HP dan Nama wajib diisi' });
            }
            const cleanOldHp = normalizeHp(nomorHp);
            const cleanNewHp = nomorHpBaru ? normalizeHp(nomorHpBaru) : cleanOldHp;
            const cleanNama = namaBaru.trim();
            const cleanAlamat = alamatBaru ? alamatBaru.trim() : '-';

            // Jika nomor HP diubah
            if (cleanNewHp !== cleanOldHp) {
                const existing = await prisma.pelanggan.findUnique({
                    where: { nomorHp: cleanNewHp }
                });
                if (existing && existing.nomorHp !== cleanOldHp) {
                    return res.status(400).json({ status: 'error', message: `Nomor HP ${cleanNewHp} sudah terdaftar pada pelanggan lain (${existing.nama})` });
                }

                await prisma.pelanggan.update({
                    where: { nomorHp: cleanOldHp },
                    data: {
                        nomorHp: cleanNewHp,
                        nama: cleanNama,
                        alamat: cleanAlamat
                    }
                });

                // Sinkronkan juga nomor HP & nama ke seluruh riwayat booking terkait
                await prisma.booking.updateMany({
                    where: { nomorHp: cleanOldHp },
                    data: { nomorHp: cleanNewHp, nama: cleanNama }
                });
            } else {
                await prisma.pelanggan.update({
                    where: { nomorHp: cleanOldHp },
                    data: {
                        nama: cleanNama,
                        alamat: cleanAlamat
                    }
                });

                await prisma.booking.updateMany({
                    where: { nomorHp: cleanOldHp },
                    data: { nama: cleanNama }
                });
            }

            return res.json({
                status: 'success',
                message: 'Data pelanggan berhasil diperbarui',
                data: { nomorHp: cleanNewHp, nama: cleanNama, alamat: cleanAlamat }
            });
        }

        if (action === 'deletePelanggan') {
            const { nomorHp } = payload;
            const cleanHp = normalizeHp(nomorHp);
            try {
                await prisma.pelanggan.delete({
                    where: { nomorHp: cleanHp }
                });
            } catch (err) {
                // If not found by cleanHp, try raw
                await prisma.pelanggan.delete({
                    where: { nomorHp: nomorHp }
                });
            }
            return res.json({ status: 'success', message: 'Pelanggan berhasil dihapus dari kontak' });
        }

        if (action === 'migratePelanggan') {
            const bookings = await prisma.booking.findMany({
                orderBy: { createdAt: 'desc' }
            });
            const pelangganMap = new Map();
            for (const b of bookings) {
                if (!b.nomorHp || b.nomorHp.trim() === '' || b.nomorHp.trim() === '-') continue;
                const hp = b.nomorHp.trim();
                const nama = b.nama ? b.nama.trim() : 'Tanpa Nama';
                if (!pelangganMap.has(hp)) {
                    pelangganMap.set(hp, { nomorHp: hp, nama: nama, totalBooking: 1 });
                } else {
                    pelangganMap.get(hp).totalBooking += 1;
                }
            }
            const pelangganList = Array.from(pelangganMap.values());
            let inserted = 0;
            for (const p of pelangganList) {
                try {
                    await prisma.pelanggan.upsert({
                        where: { nomorHp: p.nomorHp },
                        update: { totalBooking: p.totalBooking },
                        create: p
                    });
                    inserted++;
                } catch(e){}
            }
            return res.json({ status: 'success', message: `Migrasi selesai. ${inserted} pelanggan diproses.` });
        }

        if (action === 'toggleIklan') {
            const { id, isActive } = payload;
            await prisma.popupIklan.update({
                where: { id },
                data: { isActive }
            });
            return res.json({ status: 'success', message: `Iklan berhasil ${isActive ? 'diaktifkan' : 'dinonaktifkan'}` });
        }

        if (action === 'deleteIklan') {
            const { id } = payload;
            const iklan = await prisma.popupIklan.findUnique({ where: { id } });
            if (iklan && iklan.bannerUrl) {
                const filePath = path.join(__dirname, '../public', iklan.bannerUrl);
                try { fs.unlinkSync(filePath); } catch(e) {}
            }
            await prisma.popupIklan.delete({ where: { id } });
            return res.json({ status: 'success', message: 'Iklan berhasil dihapus' });
        }

        if (action === 'saveSiteConfig') {
            const newConfig = payload;
            if (!newConfig) return res.status(400).json({ status: 'error', message: 'Payload konfigurasi kosong' });
            await saveSiteConfigData(newConfig);
            io.emit('site_config_updated', newConfig);
            return res.json({ status: 'success', message: 'Konfigurasi website berhasil disimpan', data: newConfig });
        }

        return res.status(400).json({ status: 'error', message: 'Action not found' });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: 'error', message: 'Server error' });
    }
});


// Iklan upload endpoints (multipart form)
// Wrapper to handle multer errors gracefully
function handleMulterError(err, req, res, next) {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ status: 'error', message: 'Ukuran file terlalu besar. Maksimal 4MB.' });
        }
        return res.status(400).json({ status: 'error', message: 'Upload error: ' + err.message });
    } else if (err) {
        return res.status(400).json({ status: 'error', message: err.message });
    }
    next();
}

app.post('/api/iklan', (req, res, next) => {
    upload.single('banner')(req, res, (err) => {
        if (err) return handleMulterError(err, req, res, next);
        next();
    });
}, async (req, res) => {
    try {
        const token = req.headers['authorization']?.split(' ')[1];
        if (!token) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        try { jwt.verify(token, JWT_SECRET); } catch(e) { return res.status(401).json({ status: 'error', message: 'Token tidak valid. Silakan login ulang.' }); }

        if (!req.file) return res.status(400).json({ status: 'error', message: 'File banner wajib diupload' });
        await persistUploadedFileToDb(req.file);

        const { judul, deskripsiSingkat, deskripsiLengkap, nomorWhatsapp, pesanWhatsapp, tanggalMulai, tanggalBerakhir, isActive } = req.body;
        const bannerUrl = '/uploads/' + req.file.filename;

        const iklan = await prisma.popupIklan.create({
            data: {
                judul,
                deskripsiSingkat,
                deskripsiLengkap: deskripsiLengkap || '',
                bannerUrl,
                nomorWhatsapp,
                pesanWhatsapp: pesanWhatsapp || 'Halo, saya tertarik dengan iklan Anda',
                tanggalMulai,
                tanggalBerakhir,
                isActive: isActive === 'true'
            }
        });
        io.emit('data_updated');
        return res.json({ status: 'success', message: 'Iklan berhasil ditambahkan', data: iklan });
    } catch (err) {
        console.error('Add Iklan Error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menambahkan iklan: ' + (err.message || 'Server error') });
    }
});

app.put('/api/iklan/:id', (req, res, next) => {
    upload.single('banner')(req, res, (err) => {
        if (err) return handleMulterError(err, req, res, next);
        next();
    });
}, async (req, res) => {
    try {
        const token = req.headers['authorization']?.split(' ')[1];
        if (!token) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        try { jwt.verify(token, JWT_SECRET); } catch(e) { return res.status(401).json({ status: 'error', message: 'Token tidak valid. Silakan login ulang.' }); }

        const { id } = req.params;
        const { judul, deskripsiSingkat, deskripsiLengkap, nomorWhatsapp, pesanWhatsapp, tanggalMulai, tanggalBerakhir, isActive } = req.body;

        const updateData = {
            judul,
            deskripsiSingkat,
            deskripsiLengkap: deskripsiLengkap || '',
            nomorWhatsapp,
            pesanWhatsapp: pesanWhatsapp || 'Halo, saya tertarik dengan iklan Anda',
            tanggalMulai,
            tanggalBerakhir,
            isActive: isActive === 'true'
        };

        if (req.file) {
            await persistUploadedFileToDb(req.file);
            // Delete old banner
            const old = await prisma.popupIklan.findUnique({ where: { id } });
            if (old && old.bannerUrl) {
                const oldPath = path.join(__dirname, '../public', old.bannerUrl);
                try { fs.unlinkSync(oldPath); } catch(e) {}
            }
            updateData.bannerUrl = '/uploads/' + req.file.filename;
        }

        const iklan = await prisma.popupIklan.update({ where: { id }, data: updateData });
        io.emit('data_updated');
        return res.json({ status: 'success', message: 'Iklan berhasil diperbarui', data: iklan });
    } catch (err) {
        console.error('Edit Iklan Error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memperbarui iklan: ' + (err.message || 'Server error') });
    }
});

// Endpoint upload foto armada PO (Admin)
app.post('/api/upload-armada', (req, res, next) => {
    upload.single('image')(req, res, (err) => {
        if (err) return handleMulterError(err, req, res, next);
        next();
    });
}, async (req, res) => {
    try {
        const token = req.headers['authorization']?.split(' ')[1];
        if (!token) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        try { jwt.verify(token, JWT_SECRET); } catch(e) { return res.status(401).json({ status: 'error', message: 'Token tidak valid' }); }

        if (!req.file) return res.status(400).json({ status: 'error', message: 'File gambar wajib diupload' });
        await persistUploadedFileToDb(req.file);
        const imageUrl = '/uploads/' + req.file.filename;
        return res.json({ status: 'success', url: imageUrl, message: 'Foto armada berhasil diunggah' });
    } catch (err) {
        console.error('Upload Armada Photo Error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengunggah foto armada: ' + (err.message || 'Server error') });
    }
});

// Endpoint upload logo PO (Admin)
app.post('/api/upload-logo', (req, res, next) => {
    upload.single('logo')(req, res, (err) => {
        if (err) return handleMulterError(err, req, res, next);
        next();
    });
}, async (req, res) => {
    try {
        const token = req.headers['authorization']?.split(' ')[1];
        if (!token) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        try { jwt.verify(token, JWT_SECRET); } catch(e) { return res.status(401).json({ status: 'error', message: 'Token tidak valid' }); }

        if (!req.file) return res.status(400).json({ status: 'error', message: 'File logo wajib diupload' });
        await persistUploadedFileToDb(req.file);
        const logoUrl = '/uploads/' + req.file.filename;
        return res.json({ status: 'success', url: logoUrl, message: 'Logo PO berhasil diunggah' });
    } catch (err) {
        console.error('Upload Logo Error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengunggah logo PO: ' + (err.message || 'Server error') });
    }
});

// Endpoint upload gambar QRIS pembayaran (Admin)
app.post('/api/upload-qris', (req, res, next) => {
    upload.fields([{ name: 'qris', maxCount: 1 }, { name: 'qrisImage', maxCount: 1 }])(req, res, (err) => {
        if (err) return handleMulterError(err, req, res, next);
        if (req.files) {
            req.file = req.files['qris']?.[0] || req.files['qrisImage']?.[0];
        }
        next();
    });
}, async (req, res) => {
    try {
        const token = req.headers['authorization']?.split(' ')[1];
        if (!token) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        try { jwt.verify(token, JWT_SECRET); } catch(e) { return res.status(401).json({ status: 'error', message: 'Token tidak valid' }); }

        if (!req.file) return res.status(400).json({ status: 'error', message: 'File QRIS wajib diupload' });
        await persistUploadedFileToDb(req.file);
        const qrisUrl = '/uploads/' + req.file.filename;
        return res.json({ status: 'success', success: true, url: qrisUrl, message: 'Gambar QRIS berhasil diunggah' });
    } catch (err) {
        console.error('Upload QRIS Error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengunggah gambar QRIS: ' + (err.message || 'Server error') });
    }
});

// Endpoint upload foto fasilitas agen (Admin)
app.post('/api/upload-fasilitas', (req, res, next) => {
    upload.single('image')(req, res, (err) => {
        if (err) return handleMulterError(err, req, res, next);
        next();
    });
}, async (req, res) => {
    try {
        const token = req.headers['authorization']?.split(' ')[1];
        if (!token) return res.status(401).json({ status: 'error', message: 'Unauthorized' });
        try { jwt.verify(token, JWT_SECRET); } catch(e) { return res.status(401).json({ status: 'error', message: 'Token tidak valid' }); }

        if (!req.file) return res.status(400).json({ status: 'error', message: 'File gambar wajib diunggah' });
        await persistUploadedFileToDb(req.file);
        const imageUrl = '/uploads/' + req.file.filename;
        return res.json({ status: 'success', success: true, url: imageUrl, message: 'Foto fasilitas agen berhasil diunggah' });
    } catch (err) {
        console.error('Upload Fasilitas Error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengunggah foto fasilitas: ' + (err.message || 'Server error') });
    }
});

app.use((req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

async function backfillBookingIsoDates() {
    try {
        const missing = await prisma.booking.findMany({
            where: { tanggalIso: null },
            select: { bookingId: true, tanggalPemberangkatan: true },
            take: 2000
        });
        if (!missing || missing.length === 0) return;
        let updated = 0;
        for (const row of missing) {
            const iso = parseTravelDateToIso(row.tanggalPemberangkatan);
            if (iso) {
                try {
                    await prisma.booking.update({
                        where: { bookingId: row.bookingId },
                        data: { tanggalIso: iso }
                    });
                    updated++;
                } catch (_) {}
            }
        }
        if (updated > 0) {
            console.log(`[INDEX-BACKFILL] Normalized tanggalIso on ${updated} booking row(s).`);
        }
    } catch (e) {
        console.warn('[INDEX-BACKFILL] Skipped (DB offline or migrating):', e.message);
    }
}

server.listen(PORT, async () => {
    console.log(`Server is running on port ${PORT}`);
    try {
        await restoreUploadedFilesFromDb();
        await syncDiskUploadsToDb();
        await getSiteConfigData();
        await backfillBookingIsoDates();
    } catch (e) {
        console.warn('Startup sync notice:', e.message);
    }
});
