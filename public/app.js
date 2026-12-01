const SCRIPT_URL = "/api";

// ==========================================
// 0. GLOBAL FETCH INTERCEPTOR (AUTO LOGOUT)
// ==========================================
const originalFetch = window.fetch;
window.fetch = async function() {
    const response = await originalFetch.apply(this, arguments);
    if (response.status === 401 || response.status === 403) {
        // Jika token tidak valid / habis, bersihkan sesi
        if (localStorage.getItem('isAdminLoggedIn') === 'true' || localStorage.getItem('adminToken')) {
            console.warn('Sesi login telah habis. Auto-logout...');
            localStorage.removeItem('isAdminLoggedIn');
            localStorage.removeItem('adminToken');
            localStorage.removeItem('adminProfile');
            
            // Redirect ke halaman login jika sedang di halaman admin
            if (window.location.pathname.includes('admin.html')) {
                alert('Sesi login Anda telah berakhir. Silakan login kembali.');
                window.location.replace('login.html');
            }
        }
    }
    return response;
};

// ==========================================
// 1. DATA CACHE & STATE
// ==========================================
let cachedArmadas = [];
let cachedHargaKhusus = [];
let cachedBookings = [];
let cachedLaporan = [];
let cachedEkstraBookings = [];
let cachedDenah = [];
let cachedTipeArmada = [];
let cachedPoProfiles = {};
let cachedSiteConfig = null;
let isDataLoaded = false;
window.__currentBookingScope = 'active';
window.__currentBookingRange = { from: '', to: '' };

// Pre-hydrate from localStorage for instantaneous 0ms initial render
try {
    const _rawA = localStorage.getItem("app_armadas");
    if (_rawA) cachedArmadas = JSON.parse(_rawA);
    const _rawP = localStorage.getItem("app_po_profiles");
    if (_rawP) cachedPoProfiles = JSON.parse(_rawP);
    const _rawD = localStorage.getItem("app_denah");
    if (_rawD) cachedDenah = JSON.parse(_rawD);
    const _rawT = localStorage.getItem("app_tipe_armada");
    if (_rawT) cachedTipeArmada = JSON.parse(_rawT);
    const _rawS = localStorage.getItem("app_site_config");
    if (_rawS) cachedSiteConfig = JSON.parse(_rawS);
    const _rawB = localStorage.getItem("app_bookings");
    if (_rawB) cachedBookings = JSON.parse(_rawB);
} catch(e) {}

// ==========================================
// 2. NETWORK HELPER (FETCH & POST)
// ==========================================
async function fetchFromSheets(action, params = "") {
    try {
        const url = `${SCRIPT_URL}?action=${action}${params}&_t=${Date.now()}`;
        const headers = {};
        const token = localStorage.getItem('adminToken');
        if (token) headers['Authorization'] = `Bearer ${token}`;
        
        const res = await fetch(url, { headers });
        if (!res.ok) throw new Error("Network response was not ok");
        const json = await res.json();
        
        // Database API returns { status: "success", data: [...] }
        if (json && json.status === "success" && json.data) {
            return json.data;
        }
        // Fallback returns raw array if it was not nested
        return json.data || json;
    } catch (e) {
        console.error(`Error fetching ${action}:`, e);
        return null;
    }
}

async function postToSheets(action, payload) {
    try {
            const headers = { 'Content-Type': 'application/json' };
            const token = localStorage.getItem('adminToken');
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(SCRIPT_URL, {
                method: 'POST',
                headers: headers,
            body: JSON.stringify({ action: action, payload: payload })
        });
        return await res.json();
    } catch (e) {
        console.error("Error posting to database:", e);
        return { status: "error", message: "Gagal menghubungi server" };
    }
}

// ==========================================
// 3. INITIALIZATION & MAPPING DATA
// ==========================================
function hydrateBookingsAndLaporan(bData) {
    if (!bData || !Array.isArray(bData)) return;
    const normTime = (s) => String(s || '').trim().replace(':', '.');
    const findBestArmada = (bArmada, bTujuan, bWaktu, bUnitPrice) => {
        const cleanTujuan = String(bTujuan || '').replace(/^\[PULANG\]\s*/i, '').trim();
        const cleanWaktu = normTime(bWaktu);
        const candidates = cachedArmadas.filter(a =>
            (a.name === bArmada || bArmada.includes(a.name) || a.name.includes(bArmada)) &&
            (a.destination === cleanTujuan || cleanTujuan.includes(a.destination) || a.destination.includes(cleanTujuan))
        );
        if (!candidates.length) return null;
        let best = candidates[0];
        let bestScore = -1;
        for (const a of candidates) {
            let score = 0;
            if (a.isActive !== false) score += 100;
            if (cleanWaktu && normTime(a.time) === cleanWaktu) score += 50;
            if (a.name.toUpperCase() === bArmada.toUpperCase()) score += 30;
            if (a.destination.toUpperCase() === cleanTujuan.toUpperCase()) score += 25;
            if (bUnitPrice > 0 && parseInt(a.price, 10) === bUnitPrice) score += 20;
            if (score > bestScore) {
                bestScore = score;
                best = a;
            }
        }
        return best;
    };

    cachedBookings = bData.map(b => {
        const bArmada = b["JENIS KENDARAAN"] ? String(b["JENIS KENDARAAN"]).trim() : "";
        const bTujuan = b["Tujuan"] ? String(b["Tujuan"]).trim() : "";
        const bWaktu = b["WAKTU"] ? String(b["WAKTU"]).trim() : "";
        const bUnitPrice = parseInt(b["Harga"]) || 0;
        const bQty = parseInt(b["JUMLAH PNP"]) || 1;
        const bTotalPrice = parseInt(b["Total Harga"]) || (bUnitPrice * bQty) || 0;

        const armadaMatch = findBestArmada(bArmada, bTujuan, bWaktu, bUnitPrice);
        const effectivePoName = armadaMatch ? armadaMatch.name : bArmada;
        const commCalc = computePoCommission(effectivePoName, bUnitPrice, bQty, bTotalPrice);
        const serverTotalKomisi = (b["Total Komisi"] !== undefined && b["Total Komisi"] !== null && Number(b["Total Komisi"]) > 0)
            ? Number(b["Total Komisi"])
            : commCalc.totalKomisi;
        const serverKomisi = (b["Komisi"] !== undefined && b["Komisi"] !== null && Number(b["Komisi"]) > 0)
            ? Number(b["Komisi"])
            : commCalc.komisi;

        let statusLocal = "waiting_payment";
        const bStatus = b["Status"] ? String(b["Status"]).toUpperCase() : "";
        const bPembayaran = b["PEMBAYARAN"] ? String(b["PEMBAYARAN"]).toUpperCase() : "";

        if (bStatus === "LUNAS" || bStatus === "ACC" || bPembayaran === "LUNAS" || bPembayaran === "ACC") {
            statusLocal = "paid";
        } else if (bStatus === "BELUM LUNAS" || bPembayaran === "BELUM LUNAS") {
            statusLocal = "BELUM LUNAS";
        } else {
            statusLocal = bStatus || bPembayaran || "waiting_payment";
        }

        let tgl = "";
        if (b["TANGGAL PEMBERANGKATAN"]) {
            const rawDate = String(b["TANGGAL PEMBERANGKATAN"]);
            if (rawDate.includes('T')) {
                const d = new Date(rawDate);
                if (!isNaN(d.getTime())) {
                    tgl = String(d.getDate()).padStart(2,'0') + '/' + String(d.getMonth()+1).padStart(2,'0') + '/' + d.getFullYear();
                } else {
                    tgl = rawDate.split('T')[0];
                }
            } else {
                tgl = rawDate;
            }
        }

        const rawCheckIn = String(b["CHECK_IN_STATUS"] || "BELUM").toUpperCase();

        return {
            bookingId: b["ID_TIKET"] || "UNKNOWN",
            name: b["NAMA"] || "Tanpa Nama",
            hp: b["NOMOR HP"] || "-",
            alamat: b["ALAMAT"] || b["alamat"] || "-",
            armadaId: armadaMatch ? armadaMatch.id : "UNKNOWN",
            kendaraan: bArmada,
            tujuan: bTujuan,
            qty: bQty,
            unitPrice: bUnitPrice,
            totalPrice: bTotalPrice,
            komisi: serverKomisi,
            totalKomisi: serverTotalKomisi,
            status: statusLocal,
            dateCreated: b["Timestamp"] || "",
            dateTravel: tgl,
            tanggalIso: b["TANGGAL_ISO"] || "",
            waktu: bWaktu,
            pembayaran: b["PEMBAYARAN"] || "",
            keterangan: b["KETERANGAN"] || b["Keterangan"] || b["keterangan"] || "",
            kursi: b["NOMOR KURSI"] || "",
            checkInStatus: rawCheckIn === "HADIR" ? "HADIR" : "BELUM",
            checkInAt: b["CHECK_IN_AT"] || null
        };
    });
    localStorage.setItem("app_bookings", JSON.stringify(cachedBookings));

    cachedLaporan = bData
        .filter(l => {
            const st = String(l["Status"] || l["PEMBAYARAN"] || "").toUpperCase();
            return st !== "DITOLAK" && st !== "CANCEL";
        })
        .map(l => {
            const harga = parseInt(String(l["Harga"] || '0').replace(/[^0-9]/g, '')) || 0;
            const jumlahPnp = parseInt(l["JUMLAH PNP"]) || 1;
            const totalHarga = parseInt(String(l["Total Harga"] || '0').replace(/[^0-9]/g, '')) || 0;
            const jenisKendaraan = l["JENIS KENDARAAN"] || '';
            const commCalc = computePoCommission(jenisKendaraan, harga, jumlahPnp, totalHarga);
            const totalKomisi = (l["Total Komisi"] !== undefined && l["Total Komisi"] !== null && Number(l["Total Komisi"]) > 0)
                ? Number(l["Total Komisi"])
                : commCalc.totalKomisi;
            const komisi = (l["Komisi"] !== undefined && l["Komisi"] !== null && Number(l["Komisi"]) > 0)
                ? Number(l["Komisi"])
                : commCalc.komisi;
            return {
                timestamp: l["Timestamp"] || '',
                tanggal: l["TANGGAL PEMBERANGKATAN"] || '',
                tanggalIso: l["TANGGAL_ISO"] || '',
                idTiket: l["ID_TIKET"] || '',
                jenisKendaraan,
                tujuan: l["Tujuan"] || '',
                harga,
                jumlahPnp,
                totalHarga,
                komisi,
                totalKomisi
            };
        });
    localStorage.setItem('app_laporan', JSON.stringify(cachedLaporan));
}

window.fetchServerBookingsRange = async function({ scope = '', from = '', to = '' } = {}) {
    let params = '';
    if (from) params += `&from=${encodeURIComponent(from)}`;
    if (to) params += `&to=${encodeURIComponent(to)}`;
    if (scope) params += `&scope=${encodeURIComponent(scope)}`;
    const bData = await fetchFromSheets('getBookings', params);
    if (bData && Array.isArray(bData)) {
        window.__currentBookingScope = (from || to) ? 'custom' : (scope || 'all');
        window.__currentBookingRange = { from: from || '', to: to || '' };
        hydrateBookingsAndLaporan(bData);
        return bData;
    }
    return null;
};

async function initData() {
    if (isDataLoaded) return true;

    try {
        const isAdmin = localStorage.getItem('isAdminLoggedIn') === 'true';
        const scopeParam = window.__currentBookingRange?.from || window.__currentBookingRange?.to
            ? `${window.__currentBookingRange.from ? '&from=' + encodeURIComponent(window.__currentBookingRange.from) : ''}${window.__currentBookingRange.to ? '&to=' + encodeURIComponent(window.__currentBookingRange.to) : ''}`
            : `&scope=${encodeURIComponent(window.__currentBookingScope || 'active')}`;
        
        const promises = [
            fetchFromSheets('getArmada'),
            fetchFromSheets('getHargaKhusus'),
            fetchFromSheets('getDenahArmada'),
            fetchFromSheets('getTipeArmada'),
            fetchFromSheets('getPoProfiles'),
            fetchFromSheets('getSiteConfig')
        ];
        
        if (isAdmin) {
            promises.push(
                fetchFromSheets('getBookings', scopeParam),
                fetchFromSheets('getEkstraBookings')
            );
        }
        
        const results = await Promise.all(promises);
        
        const aData = results[0];
        const hData = results[1];
        const dData = results[2];
        const tData = results[3];
        const pData = results[4];
        const sData = results[5];
        let bData = [], eData = [];
        
        if (isAdmin) {
            bData = results[6];
            eData = results[7];
        }

        if (sData && typeof sData === 'object') {
            cachedSiteConfig = sData;
            localStorage.setItem("app_site_config", JSON.stringify(cachedSiteConfig));
        } else {
            try {
                const rawS = localStorage.getItem("app_site_config");
                if (rawS) cachedSiteConfig = JSON.parse(rawS);
            } catch(e) {}
        }

        if (pData && typeof pData === 'object') {
            cachedPoProfiles = pData;
            localStorage.setItem("app_po_profiles", JSON.stringify(cachedPoProfiles));
        } else {
            try {
                const rawP = localStorage.getItem("app_po_profiles");
                if (rawP) cachedPoProfiles = JSON.parse(rawP);
            } catch(e) {}
        }

        if (tData && Array.isArray(tData)) {
            cachedTipeArmada = tData;
            localStorage.setItem("app_tipe_armada", JSON.stringify(cachedTipeArmada));
        } else {
            try {
                const rawT = localStorage.getItem("app_tipe_armada");
                if (rawT) cachedTipeArmada = JSON.parse(rawT);
            } catch(e) {}
            if (!cachedTipeArmada || !cachedTipeArmada.length) {
                cachedTipeArmada = [
                    { id: 'tipe-1', nama: 'Hiace' },
                    { id: 'tipe-2', nama: 'Bus Besar' },
                    { id: 'tipe-3', nama: 'Long Elf' },
                    { id: 'tipe-4', nama: 'Medium Bus' },
                    { id: 'tipe-5', nama: 'Elf Short' },
                    { id: 'tipe-6', nama: 'Innova / MPV' }
                ];
            }
        }

        if (dData && Array.isArray(dData)) {
            cachedDenah = dData;
            localStorage.setItem("app_denah", JSON.stringify(cachedDenah));
        }

        if (aData && Array.isArray(aData)) {
            cachedArmadas = aData.map(a => {
                // Cari nama kolom secara fleksibel (case-insensitive)
                const keys = Object.keys(a);
                const find = (candidates) => {
                    for (const c of candidates) {
                        const match = keys.find(k => k.toLowerCase().trim() === c.toLowerCase());
                        if (match && a[match] !== undefined && a[match] !== "") return a[match];
                    }
                    return null;
                };
                return {
                    id: String(find(["id_armada", "idArmada", "ID Armada", "ID"]) || ("ARM" + Math.random().toString(36).substr(2, 5))).trim(),
                    name: String(find(["Armada", "nama_armada", "Nama Armada", "ARMADA"]) || "Unknown").trim(),
                    destination: String(find(["Tujuan", "tujuan_armada", "Tujuan Armada", "TUJUAN"]) || "Unknown").trim(),
                    time: String(find(["Jam", "jam", "JAM", "Waktu"]) || "00:00").trim(),
                    price: parseInt(String(find(["Harga", "harga", "HARGA", "Price"]) || '0').replace(/[^0-9]/g, '')) || 0,
                    capacity: parseInt(find(["Kapasitas", "Seat", "seat", "kapasitas", "KAPASITAS"])) || 40,
                    isActive: find(["is_active", "isActive"]) !== false, // Defaults to true if undefined
                    tipeArmada: String(find(["tipe_armada", "tipeArmada", "tipe", "Tipe"]) || "Bus Besar").trim(),
                    denahId: find(["denah_id", "denahId", "id_denah"]) || null,
                    bookingCount: parseInt(find(["booking_count", "bookingCount", "total_booking"])) || 0
                };
            });
            localStorage.setItem("app_armadas", JSON.stringify(cachedArmadas));
        }

        if (hData && Array.isArray(hData)) {
            cachedHargaKhusus = hData;
            localStorage.setItem("app_harga_khusus", JSON.stringify(cachedHargaKhusus));
        }

        if (bData && Array.isArray(bData)) {
            hydrateBookingsAndLaporan(bData);
        }

        if (eData && Array.isArray(eData)) {
            cachedEkstraBookings = eData;
            localStorage.setItem("app_ekstra", JSON.stringify(cachedEkstraBookings));
        }

        isDataLoaded = true;
        return true;
    } catch (error) {
        console.error("Critical error in initData:", error);
        
        // Fallback to localStorage if fetch fails
        const localA = localStorage.getItem("app_armadas");
        const localH = localStorage.getItem("app_harga_khusus");
        const localD = localStorage.getItem("app_denah");
        const localB = localStorage.getItem("app_bookings");
        const localL = localStorage.getItem("app_laporan");
        const localE = localStorage.getItem("app_ekstra");
        const localP = localStorage.getItem("app_po_profiles");
        if (localA) cachedArmadas = JSON.parse(localA);
        if (localH) cachedHargaKhusus = JSON.parse(localH);
        if (localD) cachedDenah = JSON.parse(localD);
        if (localB) cachedBookings = JSON.parse(localB);
        if (localL) cachedLaporan = JSON.parse(localL);
        if (localE) cachedEkstraBookings = JSON.parse(localE);
        if (localP) cachedPoProfiles = JSON.parse(localP);
        
        isDataLoaded = true;
        return false;
    }
}

// ==========================================
// 4. GETTERS
// ==========================================
function getPoProfiles() {
    return cachedPoProfiles || {};
}

function getPoProfile(poName) {
    if (!poName) return null;
    const clean = String(poName).trim().toUpperCase();
    const profiles = cachedPoProfiles || {};
    let key = Object.keys(profiles).find(k => k.toUpperCase() === clean);
    if (!key) {
        key = Object.keys(profiles)
            .sort((a, b) => b.length - a.length)
            .find(k => {
                const ku = k.toUpperCase().trim();
                return ku && (clean.startsWith(ku + ' ') || ku.startsWith(clean + ' '));
            });
    }
    if (key && profiles[key]) {
        return {
            name: key,
            image: profiles[key].image || 'damri.webp',
            logo: profiles[key].logo || (clean.includes('DAMRI') ? 'logo.png' : ''),
            tagline: profiles[key].tagline || 'Eksekutif & Nyaman',
            description: profiles[key].description || `Layanan perjalanan terbaik dari ${poName}.`,
            facilities: Array.isArray(profiles[key].facilities) ? profiles[key].facilities : ["Full AC", "Reclining Seat", "Bagasi Luas"],
            komisiTipe: profiles[key].komisiTipe === 'nominal' ? 'nominal' : 'persen',
            komisiNilai: (profiles[key].komisiNilai !== undefined && !isNaN(Number(profiles[key].komisiNilai))) ? Number(profiles[key].komisiNilai) : 10
        };
    }
    // Fallback preset
    let defaultImg = 'damri.webp';
    if (clean.includes('77')) defaultImg = '77trans.webp';
    else if (clean.includes('BEST')) defaultImg = 'bestpremium.webp';
    else if (clean.includes('JOGJA')) defaultImg = 'busjogja.webp';
    else if (clean.includes('EFISIENSI')) defaultImg = 'efisiensi.webp';
    else if (clean.includes('ESTU')) defaultImg = 'estutrans.webp';
    else if (clean.includes('QYTA')) defaultImg = 'qyta.webp';
    else if (clean.includes('RIYAN') || clean.includes('ARDY')) defaultImg = 'riyan.webp';

    return {
        name: poName,
        image: defaultImg,
        logo: clean.includes('DAMRI') ? 'logo.png' : '',
        tagline: 'Aman & Nyaman',
        description: `Layanan transportasi perjalanan terpercaya dari ${poName}.`,
        facilities: ["Full AC", "Reclining Seat", "Bagasi Luas", "USB Charger"],
        komisiTipe: 'persen',
        komisiNilai: 10
    };
}

function computePoCommission(poName, unitPrice, qty = 1, totalPrice = 0) {
    const prof = getPoProfile(poName);
    const pnp = Math.max(1, parseInt(qty, 10) || 1);
    const unit = Math.max(0, parseInt(unitPrice, 10) || 0);
    const tot = Math.max(0, parseInt(totalPrice, 10) || 0);

    if (prof && prof.komisiTipe === 'nominal') {
        const perSeat = Math.max(0, Math.round(Number(prof.komisiNilai) || 0));
        return {
            komisiTipe: 'nominal',
            komisiNilai: perSeat,
            komisi: perSeat,
            totalKomisi: perSeat * pnp
        };
    }

    const pct = Math.max(0, Math.min(100, (prof && prof.komisiNilai !== undefined) ? Number(prof.komisiNilai) : 10));
    const baseTotal = unit > 0 ? (unit * pnp) : tot;
    return {
        komisiTipe: 'persen',
        komisiNilai: pct,
        komisi: unit > 0 ? Math.round(unit * (pct / 100)) : Math.round((tot / pnp) * (pct / 100)),
        totalKomisi: Math.round(baseTotal * (pct / 100))
    };
}

function formatPoCommissionBadgeText(poName) {
    const prof = getPoProfile(poName);
    if (prof && prof.komisiTipe === 'nominal') {
        const nom = Math.max(0, Math.round(Number(prof.komisiNilai) || 0));
        if (nom >= 1000 && nom % 1000 === 0) {
            return `Rp ${nom / 1000}rb/kursi`;
        }
        return `Rp ${nom.toLocaleString('id-ID')}/kursi`;
    }
    const pct = (prof && prof.komisiNilai !== undefined) ? Number(prof.komisiNilai) : 10;
    const pctStr = Number.isInteger(pct) ? String(pct) : String(pct).replace('.', ',');
    return `${pctStr}%`;
}
window.computePoCommission = computePoCommission;
window.formatPoCommissionBadgeText = formatPoCommissionBadgeText;

function getArmadas() {
    return cachedArmadas;
}

function getTipeArmadaList() {
    return cachedTipeArmada;
}

function getDenahList() {
    return cachedDenah;
}

function getDenah(id) {
    return cachedDenah.find(d => d.id === id);
}

function getHargaKhususList() {
    return cachedHargaKhusus;
}

function getEkstraBookings() {
    return cachedEkstraBookings;
}

function getBookings() {
    return cachedBookings;
}

function getArmada(id) {
    return cachedArmadas.find(a => a.id === id);
}

function getBooking(id) {
    return cachedBookings.find(b => b.bookingId === id);
}

function getLaporan() {
    return cachedLaporan;
}

function getSiteConfig() {
    if (!cachedSiteConfig) {
        try {
            const raw = localStorage.getItem('app_site_config');
            if (raw) cachedSiteConfig = JSON.parse(raw);
        } catch(e) {}
    }
    return cachedSiteConfig;
}

// ==========================================
// 5. UTILITIES (Formatting)
// ==========================================
function formatRupiah(number) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(number).replace(/[\u00A0\u202F]/g, ' ');
}

function generateBookingId() {
    const prefix = "DMR";
    const rnd = Math.floor(1000 + Math.random() * 9000);
    return prefix + Date.now().toString().slice(-4) + rnd;
}

// ==========================================
// 6. UI HELPERS (Toast, Alert)
// ==========================================
function showMessage(msg, isError = false) {
    const alertBox = document.getElementById('customAlert');
    const alertText = document.getElementById('alertText');
    if (alertBox && alertText) {
        alertText.innerText = msg;
        alertBox.style.display = 'flex';
        alertBox.style.backgroundColor = isError ? '#ef4444' : '#10b981';
        setTimeout(() => alertBox.style.display = 'none', 3000);
    } else {
        alert(msg);
    }
}

// ==========================================
// 7. REAL-TIME SYNC (SOCKET.IO)
// ==========================================
if (typeof io !== 'undefined') {
    const socket = io();
    socket.on('data_updated', async () => {
        isDataLoaded = false;
        await initData();
        // Cek jika sedang di halaman admin
        if (typeof renderAll === 'function') {
            renderAll();
        } else if (typeof window.reloadPublicUI === 'function') {
            window.reloadPublicUI();
        }
    });

    socket.on('site_config_updated', (newConfig) => {
        cachedSiteConfig = newConfig;
        try {
            localStorage.setItem('app_site_config', JSON.stringify(newConfig));
        } catch(e) {}
        if (typeof applySiteConfig === 'function') {
            applySiteConfig(newConfig);
        }
        if (typeof renderKontrol === 'function' && typeof currentMenu !== 'undefined' && currentMenu === 'kontrol') {
            renderKontrol();
        }
    });
}

// ==========================================
// 8. SHARED VISUAL ARMADA PICKER (ADMIN & PELANGGAN)
// ==========================================
const ARMADA_THUMB_MAP = {
    'damri.webp': 'thumbs/damri.webp',
    'efisiensi.webp': 'thumbs/efisiensi.webp',
    'bestpremium.webp': 'thumbs/bestpremium.webp',
    'estutrans.webp': 'thumbs/estutrans.webp',
    '77trans.webp': 'thumbs/77trans.webp',
    'riyan.webp': 'thumbs/riyan.webp',
    'qyta.webp': 'thumbs/qyta.webp',
    'logo.png': 'thumbs/logo.webp'
};

function resolveArmadaThumbSrc(src) {
    const clean = String(src || '').trim().replace(/^\/+/, '');
    if (!clean) return '';
    return ARMADA_THUMB_MAP[clean.toLowerCase()] || src;
}

function ensureArmadaVisualPickerStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('armadaVisualPickerStyles')) return;
    const style = document.createElement('style');
    style.id = 'armadaVisualPickerStyles';
    style.textContent = `
        .armada-visual-card {
            contain: layout style;
            border: 1.5px solid #E5D7C6;
            background: #FFFFFF;
            box-shadow: 0 2px 6px rgba(88, 24, 32, 0.06);
            transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
        }
        .armada-visual-card:hover {
            border-color: #C5A46D;
            box-shadow: 0 6px 14px -4px rgba(88, 24, 32, 0.12);
        }
        .armada-visual-card:active {
            transform: scale(0.97);
        }
        .armada-visual-card.is-selected {
            border: 2px solid #8E2635;
            background: #FBF7F0;
            box-shadow: 0 8px 18px -4px rgba(142, 38, 53, 0.25), 0 0 0 2px rgba(197, 164, 109, 0.35);
        }
        .armada-visual-card .armada-check-badge {
            background: rgba(88, 24, 32, 0.72);
            border: 1.5px solid rgba(255, 255, 255, 0.78);
            color: transparent;
            transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .armada-visual-card.is-selected .armada-check-badge {
            background: #C5A46D;
            border-color: #FFFFFF;
            color: #171717;
            box-shadow: 0 2px 6px rgba(197, 164, 109, 0.45);
        }
        .armada-visual-card .armada-card-footer {
            background: #FFFFFF;
        }
        .armada-visual-card.is-selected .armada-card-footer {
            background: linear-gradient(90deg, #F3E9DC 0%, #FFFFFF 100%);
        }
        .armada-visual-card .armada-card-title {
            color: #171717;
        }
        .armada-visual-card.is-selected .armada-card-title {
            color: #581820;
        }
        .armada-visual-card .armada-card-arrow {
            color: #D4C2AE;
        }
        .armada-visual-card.is-selected .armada-card-arrow {
            color: #8E2635;
        }
        .booking-modal-scroll {
            -webkit-overflow-scrolling: touch;
            overscroll-behavior: contain;
        }
    `;
    document.head.appendChild(style);
}

function escapeArmadaHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function updateArmadaVisualPickerSelection(containerId, selectId, badgeId, selectedValue) {
    const container = document.getElementById(containerId);
    const select = selectId ? document.getElementById(selectId) : null;
    const badge = badgeId ? document.getElementById(badgeId) : null;
    const val = selectedValue !== undefined && selectedValue !== null
        ? String(selectedValue)
        : (select ? String(select.value || '') : '');

    if (container) {
        if (val) {
            container.classList.remove('ring-2', 'ring-red-400', 'rounded-2xl', 'p-1');
        }
        const cards = container.querySelectorAll('.armada-visual-card');
        cards.forEach(card => {
            const cardVal = card.getAttribute('data-armada-value') || '';
            const isSelected = Boolean(val) && cardVal === val;
            if (card.classList.contains('is-selected') !== isSelected) {
                card.classList.toggle('is-selected', isSelected);
                card.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
                const arrow = card.querySelector('.armada-card-arrow');
                if (arrow) {
                    arrow.classList.toggle('fa-check-circle', isSelected);
                    arrow.classList.toggle('fa-chevron-right', !isSelected);
                }
            }
        });
    }

    if (badge) {
        if (val) {
            badge.className = 'inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full text-[10px] font-black shadow-sm max-w-[60%] truncate';
            badge.innerHTML = `<i class="fas fa-check-circle text-amber-600 shrink-0"></i><span class="truncate">${escapeArmadaHtml(val)}</span>`;
        } else {
            badge.className = 'inline-flex items-center gap-1 bg-slate-100 text-slate-500 border border-slate-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold';
            badge.innerHTML = `<i class="fas fa-hand-pointer text-[9px] text-amber-500"></i><span>Ketuk Foto Armada</span>`;
        }
    }
}

function renderArmadaVisualPicker(config) {
    ensureArmadaVisualPickerStyles();
    const {
        containerId,
        selectId,
        badgeId,
        items = [],
        selectedValue,
        onSelect
    } = config || {};

    const container = document.getElementById(containerId);
    const select = selectId ? document.getElementById(selectId) : null;
    if (!container) return;

    const currentVal = selectedValue !== undefined && selectedValue !== null
        ? String(selectedValue)
        : (select ? String(select.value || '') : '');

    if (!items || items.length === 0) {
        if (container.dataset) container.dataset.armadaPickerSig = '';
        container.innerHTML = `
            <div class="col-span-full py-6 px-4 text-center bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs font-bold">
                <i class="fas fa-bus text-slate-300 text-lg mb-1.5 block"></i>
                Belum ada armada aktif tersedia
            </div>
        `;
        updateArmadaVisualPickerSelection(containerId, selectId, badgeId, '');
        return;
    }

    const resolvedItems = items.map(item => {
        const name = String(item.name || '').trim();
        const profile = getPoProfile(name);
        const origImg = item.image || (profile && profile.image) || 'damri.webp';
        const origLogo = item.logo !== undefined ? item.logo : (profile && profile.logo ? profile.logo : '');
        return {
            name,
            origImg,
            poImg: resolveArmadaThumbSrc(origImg),
            origLogo,
            poLogo: resolveArmadaThumbSrc(origLogo),
            subLabel: item.subLabel || ''
        };
    });

    const sig = resolvedItems.map(i => `${i.name}|${i.poImg}|${i.poLogo}|${i.subLabel}`).join('||');
    if (!container.dataset || container.dataset.armadaPickerSig !== sig || !container.querySelector('.armada-visual-card')) {
        if (container.dataset) container.dataset.armadaPickerSig = sig;
        container.innerHTML = resolvedItems.map(item => `
            <button type="button"
                data-armada-value="${escapeArmadaHtml(item.name)}"
                aria-pressed="false"
                class="armada-visual-card group relative flex flex-col text-left rounded-2xl overflow-hidden focus:outline-none min-w-0 w-full">
                <div class="relative w-full aspect-[16/9] sm:aspect-[16/10] bg-slate-900 overflow-hidden shrink-0">
                    <img src="${escapeArmadaHtml(item.poImg)}"
                        alt="${escapeArmadaHtml(item.name)}"
                        loading="eager"
                        decoding="async"
                        class="w-full h-full object-cover object-center"
                        onerror="this.onerror=null; this.src='${escapeArmadaHtml(item.origImg || 'damri.webp')}';">
                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-black/15 pointer-events-none"></div>

                    ${item.poLogo ? `
                    <div class="armada-logo-chip absolute top-1.5 left-1.5 sm:top-2 sm:left-2 bg-white/95 px-1.5 py-0.5 rounded-md shadow-xs border border-white/60 max-w-[54px] pointer-events-none">
                        <img src="${escapeArmadaHtml(item.poLogo)}" alt="" loading="eager" decoding="async" class="h-3 sm:h-3.5 w-auto object-contain" onerror="this.onerror=null; this.src='${escapeArmadaHtml(item.origLogo)}';">
                    </div>` : ''}

                    <div class="armada-check-badge absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center pointer-events-none">
                        <i class="fas fa-check text-[9px] sm:text-[10px] font-black"></i>
                    </div>

                    ${item.subLabel ? `
                    <div class="absolute bottom-1.5 left-2 right-2 flex items-center pointer-events-none">
                        <span class="inline-flex items-center gap-1 text-[8.5px] sm:text-[9px] font-extrabold uppercase tracking-wider text-amber-300 truncate">
                            <i class="fas fa-bus text-[8px]"></i> ${escapeArmadaHtml(item.subLabel)}
                        </span>
                    </div>` : ''}
                </div>

                <div class="armada-card-footer w-full px-2.5 py-2 sm:px-3 sm:py-2.5 flex items-center justify-between gap-1.5 flex-1 min-h-[38px] sm:min-h-[44px]">
                    <span class="armada-card-title font-black text-[11px] sm:text-xs uppercase tracking-tight leading-tight line-clamp-2">${escapeArmadaHtml(item.name)}</span>
                    <i class="armada-card-arrow fas fa-chevron-right text-[10px] shrink-0"></i>
                </div>
            </button>
        `).join('');
    }

    container.onclick = (e) => {
        const btn = e.target.closest('.armada-visual-card');
        if (!btn || !container.contains(btn)) return;
        const val = btn.getAttribute('data-armada-value') || '';
        updateArmadaVisualPickerSelection(containerId, selectId, badgeId, val);
        if (select) {
            select.value = val;
            if (typeof onSelect === 'function') {
                onSelect(val);
            } else {
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }
        } else if (typeof onSelect === 'function') {
            onSelect(val);
        }
    };

    updateArmadaVisualPickerSelection(containerId, selectId, badgeId, currentVal);
}

if (typeof window !== 'undefined') {
    window.getPoProfiles = getPoProfiles;
    window.getPoProfile = getPoProfile;
    window.getSiteConfig = getSiteConfig;
    window.renderArmadaVisualPicker = renderArmadaVisualPicker;
    window.updateArmadaVisualPickerSelection = updateArmadaVisualPickerSelection;
}
