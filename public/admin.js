    // ========================================
    // AUTH CHECK
    // ========================================
    if (localStorage.getItem('isAdminLoggedIn') !== 'true' || !localStorage.getItem('adminToken')) {
        localStorage.removeItem('isAdminLoggedIn');
        window.location.href = 'login.html';
    }

    function logout() {
        localStorage.removeItem('isAdminLoggedIn');
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminProfile');
        window.location.href = 'login.html';
    }

    // ========================================
    // STATE
    // ========================================
    let currentMenu = 'dashboard';
    let currentFilter = 'all';
    let currentManifestCheckInFilter = 'all';
    let currentPesananSubtab = 'tiket';
    let chartOmsetInstance = null;
    let chartArmadaInstance = null;
    let chartPenumpangInstance = null;

    // ========================================
    // INIT
    // ========================================
    window.addEventListener('DOMContentLoaded', async () => {
        const today = new Date();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const yyyy = today.getFullYear();
        if(document.getElementById('laporanBulanInput')) {
            document.getElementById('laporanBulanInput').value = `${yyyy}-${mm}`;
        }
        hydrateProfileBadgesFromStorage();
        fetchAndSyncMyProfile(true);
        await loadAllData();
    });

    const SKELETON_HTML = `
        <tr class="animate-pulse border-b border-slate-50"><td colspan="6" class="p-4"><div class="flex items-center gap-4"><div class="w-10 h-10 bg-slate-200 rounded-xl flex-shrink-0"></div><div class="flex-1 space-y-2"><div class="h-4 bg-slate-200 rounded w-1/3"></div><div class="h-3 bg-slate-100 rounded w-1/4"></div></div><div class="w-16 h-6 bg-slate-200 rounded-lg flex-shrink-0"></div></div></td></tr>
        <tr class="animate-pulse border-b border-slate-50"><td colspan="6" class="p-4"><div class="flex items-center gap-4"><div class="w-10 h-10 bg-slate-200 rounded-xl flex-shrink-0"></div><div class="flex-1 space-y-2"><div class="h-4 bg-slate-200 rounded w-1/2"></div><div class="h-3 bg-slate-100 rounded w-1/3"></div></div><div class="w-16 h-6 bg-slate-200 rounded-lg flex-shrink-0"></div></div></td></tr>
        <tr class="animate-pulse border-b border-slate-50"><td colspan="6" class="p-4"><div class="flex items-center gap-4"><div class="w-10 h-10 bg-slate-200 rounded-xl flex-shrink-0"></div><div class="flex-1 space-y-2"><div class="h-4 bg-slate-200 rounded w-2/5"></div><div class="h-3 bg-slate-100 rounded w-1/5"></div></div><div class="w-16 h-6 bg-slate-200 rounded-lg flex-shrink-0"></div></div></td></tr>
    `;

    async function loadAllData() {
        if (typeof cachedBookings !== 'undefined' && cachedBookings && cachedBookings.length > 0) {
            renderAll();
        } else {
            // Tampilkan skeleton sebelum fetch data jika cache kosong
            ['todayTableBody', 'pesananTableBody', 'armadaTableBody'].forEach(id => {
                if(document.getElementById(id)) document.getElementById(id).innerHTML = SKELETON_HTML;
            });
        }

        isDataLoaded = false;
        await initData();
        if (typeof populateTipeArmadaDropdowns === 'function') populateTipeArmadaDropdowns();
        
        // Populate static & visual armada dropdowns globally
        populateAdminBookingArmadaPicker(true);
        if (typeof recalcAdminBooking === 'function') recalcAdminBooking();

        renderAll();
        document.getElementById('loadingOverlay').classList.add('hidden');
    }

    function populateAdminBookingArmadaPicker(resetDependentSelects = false) {
        const armadas = typeof getArmadas === 'function' ? getArmadas() : [];
        const activeArmadas = armadas.filter(a => a.isActive !== false);
        const armadaNameSelect = document.getElementById('adminBookingArmadaName');
        if (!armadaNameSelect) return;

        const prevSelected = resetDependentSelects ? '' : armadaNameSelect.value;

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
        const getRank = (name) => {
            const up = String(name || '').trim().toUpperCase();
            const idx = POPULAR_RANKS.findIndex(p => up === p || up.includes(p) || p.includes(up));
            return idx === -1 ? 999 : idx;
        };

        const bookings = typeof getBookings === 'function' ? getBookings() : [];
        const uniqueNames = [...new Set(activeArmadas.map(a => a.name))].sort((a, b) => {
            const countA = bookings.filter(bk => String(bk.jenisKendaraan || '').trim().toUpperCase() === a.trim().toUpperCase()).length;
            const countB = bookings.filter(bk => String(bk.jenisKendaraan || '').trim().toUpperCase() === b.trim().toUpperCase()).length;
            if (countB !== countA) return countB - countA;

            const rankDiff = getRank(a) - getRank(b);
            if (rankDiff !== 0) return rankDiff;

            return a.localeCompare(b);
        });

        armadaNameSelect.innerHTML = '<option value="">-- Pilih Armada --</option>' + uniqueNames.map(n => `<option value="${n}">${n}</option>`).join('');
        if (prevSelected && uniqueNames.includes(prevSelected)) {
            armadaNameSelect.value = prevSelected;
        }

        if (resetDependentSelects) {
            const timeSelect = document.getElementById('adminBookingTime');
            if (timeSelect) timeSelect.innerHTML = '<option value="">-- Pilih Jam --</option>';

            const ruteSelect = document.getElementById('adminBookingArmada');
            if (ruteSelect) ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>';
        }

        if (typeof renderArmadaVisualPicker === 'function') {
            const items = uniqueNames.map(n => {
                const sample = activeArmadas.find(a => a.name === n);
                return {
                    name: n,
                    subLabel: sample?.tipeArmada || 'Bus'
                };
            });
            renderArmadaVisualPicker({
                containerId: 'adminBookingArmadaVisualGrid',
                selectId: 'adminBookingArmadaName',
                badgeId: 'adminBookingArmadaSelectedBadge',
                items: items,
                selectedValue: armadaNameSelect.value
            });
        }
    }

    // ========================================
    // SIDEBAR & MOBILE BOTTOM NAVIGATION
    // ========================================
    const MOBILE_MORE_MENUS = ['pesanan', 'armada', 'laporan', 'iklan', 'kontrol', 'akun'];

    function toggleSidebar() {
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebarOverlay');
        if (sb) sb.classList.toggle('open');
        if (ov) ov.classList.toggle('show');
    }

    function closeSidebar() {
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebarOverlay');
        if (sb) sb.classList.remove('open');
        if (ov) ov.classList.remove('show');
    }
    window.closeSidebar = closeSidebar;

    function syncMobileBottomNav(menu) {
        const activeMenu = menu || currentMenu || 'dashboard';
        const isMoreActive = MOBILE_MORE_MENUS.includes(activeMenu);

        document.querySelectorAll('#mobileBottomNav .mobile-nav-item[data-mobile-menu]').forEach(el => {
            const key = el.dataset.mobileMenu;
            const shouldActivate = key === 'more' ? isMoreActive : key === activeMenu;
            el.classList.toggle('active', shouldActivate);
        });

        document.querySelectorAll('#mobileMoreMenuSheet .mobile-more-tile[data-more-menu]').forEach(tile => {
            tile.classList.toggle('active', tile.dataset.moreMenu === activeMenu);
        });
    }

    function openMobileMoreMenu() {
        const ov = document.getElementById('mobileMoreMenuOverlay');
        const sheet = document.getElementById('mobileMoreMenuSheet');
        if (ov) ov.classList.add('show');
        if (sheet) {
            sheet.classList.add('show');
            sheet.setAttribute('aria-hidden', 'false');
        }
        const moreTab = document.getElementById('mobileNavMore');
        if (moreTab) moreTab.classList.add('active');
    }

    function closeMobileMoreMenu() {
        const ov = document.getElementById('mobileMoreMenuOverlay');
        const sheet = document.getElementById('mobileMoreMenuSheet');
        if (ov) ov.classList.remove('show');
        if (sheet) {
            sheet.classList.remove('show');
            sheet.setAttribute('aria-hidden', 'true');
        }
        syncMobileBottomNav(currentMenu);
    }

    function toggleMobileMoreMenu() {
        const sheet = document.getElementById('mobileMoreMenuSheet');
        if (sheet && sheet.classList.contains('show')) {
            closeMobileMoreMenu();
        } else {
            openMobileMoreMenu();
        }
    }

    function selectMobileMoreMenu(menu) {
        closeMobileMoreMenu();
        switchMenu(menu);
    }

    window.openMobileMoreMenu = openMobileMoreMenu;
    window.closeMobileMoreMenu = closeMobileMoreMenu;
    window.toggleMobileMoreMenu = toggleMobileMoreMenu;
    window.selectMobileMoreMenu = selectMobileMoreMenu;

    // ========================================
    // MENU SWITCHING
    // ========================================
    function updateFloatingBookingBtn(menu) {
        const btn = document.getElementById('floatingBookingBtn');
        if (!btn) return;
        if (window.innerWidth < 1024) {
            btn.classList.add('hidden');
            btn.style.display = 'none';
            return;
        }
        const targetMenu = menu || currentMenu;
        const allowed = ['dashboard', 'today', 'pesanan'];
        if (allowed.includes(targetMenu)) {
            btn.classList.remove('hidden');
            btn.style.display = '';
        } else {
            btn.classList.add('hidden');
            btn.style.display = 'none';
        }
    }
    window.updateFloatingBookingBtn = updateFloatingBookingBtn;
    window.addEventListener('resize', () => updateFloatingBookingBtn(currentMenu));

    function switchMenu(menu) {
        if (menu === 'pelanggan') {
            menu = 'pesanan';
            currentPesananSubtab = 'pelanggan';
        }
        currentMenu = menu;

        // Update desktop sidebar nav items
        document.querySelectorAll('.nav-item[data-menu]').forEach(el => {
            el.classList.toggle('active', el.dataset.menu === menu);
        });

        // Sync mobile bottom navigation & close drawer if open
        syncMobileBottomNav(menu);
        const sheet = document.getElementById('mobileMoreMenuSheet');
        if (sheet && sheet.classList.contains('show')) {
            closeMobileMoreMenu();
        }

        // Update content sections
        document.querySelectorAll('.content-section').forEach(sec => sec.classList.remove('active'));
        const target = document.getElementById('sec-' + menu);
        if (target) target.classList.add('active');

        // Close sidebar on mobile & scroll cleanly to top
        if (window.innerWidth < 1024) {
            closeSidebar();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        updateFloatingBookingBtn(currentMenu);
        renderAll();
    }

    // ========================================
    // FILTER
    // ========================================
    async function setFilter(f) {
        currentFilter = f;
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.filter === f);
        });
        if (f === 'all' && window.__currentBookingScope === 'active' && typeof window.fetchServerBookingsRange === 'function') {
            renderDashboard();
            await window.fetchServerBookingsRange({ scope: 'all' });
            syncServerScopeUi('all');
        }
        renderDashboard();
    }

    // ========================================
    // DATE HELPERS
    // ========================================
    const INDO_MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    const INDO_DAYS = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

    function getLocalYYYYMMDD(dObj) {
        if (!dObj) dObj = new Date();
        const yyyy = dObj.getFullYear();
        const mm = String(dObj.getMonth() + 1).padStart(2, '0');
        const dd = String(dObj.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    function parseIndoDate(str) {
        if (!str) return null;
        str = String(str).trim();

        // 1. If it's an ISO string from database (e.g. 2026-07-16T17:00:00.000Z), 
        // letting new Date() parse it will correctly convert it to the local timezone.
        if (str.includes('T')) {
            const d = new Date(str);
            if (!isNaN(d.getTime())) return d;
        }

        // 2. Remove day name if present (e.g. "Minggu, ")
        str = str.replace(/^[A-Za-z]+,\s*/, '');

        // 3. Parse format: "26 April 2026"
        const parts = str.split(/\s+/);
        if (parts.length >= 3) {
            const day = parseInt(parts[0]);
            const monthIdx = INDO_MONTHS.findIndex(m => m.toLowerCase() === parts[1].toLowerCase());
            const year = parseInt(parts[2]);
            if (!isNaN(day) && monthIdx !== -1 && !isNaN(year)) {
                return new Date(year, monthIdx, day);
            }
        }

        // 4. Parse format: "DD/MM/YYYY" or "DD-MM-YYYY"
        const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
        if (dmyMatch) {
            return new Date(parseInt(dmyMatch[3]), parseInt(dmyMatch[2]) - 1, parseInt(dmyMatch[1]));
        }

        // 5. Try standard parsing as fallback
        const dFallback = new Date(str);
        return isNaN(dFallback.getTime()) ? null : dFallback;
    }

    function parseLocalDateInput(rawDate) {
        if (!rawDate) return null;
        const parts = String(rawDate).split('T')[0].split('-');
        if (parts.length !== 3) return null;
        const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
        if (!y || !m || !d) return null;
        return new Date(y, m - 1, d);
    }

    function getActiveHargaKhususRule(armada, dateObj) {
        if (!armada || !dateObj || typeof fetchAllHargaKhusus !== 'function') return null;
        const hkList = typeof cachedHargaKhusus !== 'undefined' ? cachedHargaKhusus : [];
        if (!hkList || !hkList.length) return null;
        const selectedDate = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
        const allArmadas = getArmadas();
        const activeMatches = allArmadas.filter(arm => arm.isActive !== false && arm.name === armada.name && arm.destination === armada.destination);
        const matchingArmadaIds = (activeMatches.length > 0
            ? activeMatches
            : allArmadas.filter(arm => arm.name === armada.name && arm.destination === armada.destination)
        ).map(arm => arm.id);

        return hkList.find(hk => {
            if (!matchingArmadaIds.includes(hk.idArmada)) return false;
            const [sY, sM, sD] = String(hk.tanggalAwal).split('T')[0].split('-');
            const [eY, eM, eD] = String(hk.tanggalAkhir).split('T')[0].split('-');
            const start = new Date(parseInt(sY, 10), parseInt(sM, 10) - 1, parseInt(sD, 10)).getTime();
            const end = new Date(parseInt(eY, 10), parseInt(eM, 10) - 1, parseInt(eD, 10)).getTime();
            return selectedDate >= start && selectedDate <= end;
        }) || null;
    }

    function getEffectiveHarga(armada, dateObj) {
        if (!armada) return 0;
        const activeHk = getActiveHargaKhususRule(armada, dateObj);
        if (activeHk) {
            return parseInt(activeHk.hargaBaru, 10) || armada.price;
        }
        return armada.price;
    }

    function toDateKey(d) {
        if (!d) return '';
        return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
    }

    function getTodayKey() {
        return toDateKey(new Date());
    }

    function isToday(dateStr) {
        const d = parseIndoDate(dateStr);
        return d ? toDateKey(d) === getTodayKey() : false;
    }

    function isInPeriod(dateStr) {
        const d = parseIndoDate(dateStr);
        if (!d) return false;
        const today = new Date();
        today.setHours(0,0,0,0);

        if (currentFilter === 'today') {
            return toDateKey(d) === toDateKey(today);
        } else if (currentFilter === 'month') {
            return d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
        } else if (currentFilter === 'year') {
            return d.getFullYear() === today.getFullYear();
        } else if (currentFilter === 'range') {
            const from = document.getElementById('filterFrom').value;
            const to = document.getElementById('filterTo').value;
            const dk = toDateKey(d);
            if (from && to) return dk >= from && dk <= to;
            if (from) return dk >= from;
            if (to) return dk <= to;
            return true;
        }
        // 'all'
        return true;
    }

    function isTodayOrFuture(dateStr) {
        const d = parseIndoDate(dateStr);
        if (!d) return false;
        const today = new Date();
        today.setHours(0,0,0,0);
        return d >= today;
    }

    // ========================================
    // RENDER ALL
    // ========================================
    function renderAll() {
        updateNotifications();
        updateFloatingBookingBtn(currentMenu);
        if (typeof populateAdminBookingArmadaPicker === 'function') populateAdminBookingArmadaPicker(false);
        if (currentMenu === 'dashboard') renderDashboard();
        else if (currentMenu === 'today') renderTodayTable();
        else if (currentMenu === 'pesanan') {
            if (currentPesananSubtab === 'pelanggan') {
                renderPelanggan();
            } else {
                renderPesanan();
            }
        }
        else if (currentMenu === 'armada') renderArmada();
        else if (currentMenu === 'ekstra') renderEkstra();
        else if (currentMenu === 'laporan') renderLaporan();
        else if (currentMenu === 'akun') renderAkun();
        else if (currentMenu === 'iklan') renderIklan();
        else if (currentMenu === 'kontrol') renderKontrol();
    }

    // ========================================
    // DASHBOARD (DENGAN KONTROL PRIVASI NOMINAL)
    // ========================================
    let rawTotalPendapatan = 0;
    let rawTotalOmset = 0;
    let isPendapatanVisible = localStorage.getItem('show_dashboard_pendapatan') === 'true';
    let isOmsetVisibility = localStorage.getItem('show_dashboard_omset') === 'true';

    function updateDashboardPendapatanDisplay() {
        const el = document.getElementById('cardTotalPendapatan');
        const eye = document.getElementById('eyeIconPendapatan');
        const btn = document.getElementById('btnEyePendapatan');
        if (!el) return;

        if (isPendapatanVisible) {
            el.textContent = formatRupiah(rawTotalPendapatan);
            el.classList.remove('tracking-widest', 'text-slate-400');
            if (eye) eye.className = 'fas fa-eye text-amber-400';
            if (btn) btn.title = 'Sembunyikan Total Pendapatan';
        } else {
            el.textContent = 'Rp ••••••••';
            el.classList.add('tracking-widest', 'text-slate-400');
            if (eye) eye.className = 'fas fa-eye-slash text-slate-400';
            if (btn) btn.title = 'Tampilkan Total Pendapatan';
        }
    }

    function updateDashboardOmsetDisplay() {
        const el = document.getElementById('cardTotalOmset');
        const eye = document.getElementById('eyeIconOmset');
        const btn = document.getElementById('btnEyeOmset');
        if (!el) return;

        if (isOmsetVisibility) {
            el.textContent = formatRupiah(rawTotalOmset);
            el.classList.remove('tracking-widest');
            if (eye) eye.className = 'fas fa-eye text-amber-400';
            if (btn) btn.title = 'Sembunyikan Total Omset';
        } else {
            el.textContent = 'Rp ••••••••';
            el.classList.add('tracking-widest');
            if (eye) eye.className = 'fas fa-eye-slash text-slate-400';
            if (btn) btn.title = 'Tampilkan Total Omset';
        }
    }

    function toggleDashboardNominal(type) {
        if (type === 'pendapatan') {
            isPendapatanVisible = !isPendapatanVisible;
            localStorage.setItem('show_dashboard_pendapatan', isPendapatanVisible ? 'true' : 'false');
            updateDashboardPendapatanDisplay();
        } else if (type === 'omset') {
            isOmsetVisibility = !isOmsetVisibility;
            localStorage.setItem('show_dashboard_omset', isOmsetVisibility ? 'true' : 'false');
            updateDashboardOmsetDisplay();
        }
    }
    window.toggleDashboardNominal = toggleDashboardNominal;

    function renderDashboard() {
        const laporan = getLaporan();
        const today = new Date();

        // Filter data by period
        const periodData = laporan.filter(l => isInPeriod(l.tanggal));
        const todayData = laporan.filter(l => isToday(l.tanggal));
        const futureData = laporan.filter(l => isTodayOrFuture(l.tanggal));

        // Filter Ekstra data by period
        const ekstra = getEkstraBookings() || [];
        const ekstraPeriod = ekstra.filter(e => {
            const d = new Date(e.tanggalBerangkat);
            if(isNaN(d)) return false;
            d.setHours(0,0,0,0);
            return isInPeriod(d);
        });

        // Card 1: Total Booking (period)
        document.getElementById('cardTotalBooking').textContent = periodData.length + ekstraPeriod.length;


        // Card 3: Total Omset (period)
        const totalOmsetBus = periodData.reduce((s, l) => s + l.totalHarga, 0);
        const totalOmsetEkstra = ekstraPeriod.reduce((s, e) => s + e.totalHarga, 0);
        rawTotalOmset = totalOmsetBus + totalOmsetEkstra;
        updateDashboardOmsetDisplay();

        // Card 4 is removed (was Setoran Hari Ini, but dashboard only has Total Setoran now)
        // const setoranToday = todayData.reduce((s, l) => s + l.totalHarga, 0) - todayData.reduce((s, l) => s + l.totalKomisi, 0);

        // Card 5: Total Setoran (today + future) (no ekstra)
        const totalSetoran = futureData.reduce((s, l) => s + l.totalHarga, 0) - futureData.reduce((s, l) => s + l.totalKomisi, 0);
        document.getElementById('cardTotalSetoran').textContent = formatRupiah(totalSetoran);

        // Card 7: Total Pendapatan (period)
        const totalPendapatanBus = periodData.reduce((s, l) => s + l.totalKomisi, 0);
        const totalPendapatanEkstra = ekstraPeriod.reduce((s, e) => s + e.komisi, 0);
        rawTotalPendapatan = totalPendapatanBus + totalPendapatanEkstra;
        updateDashboardPendapatanDisplay();

        // Charts
        renderCharts(periodData);
    }

    function renderCharts(data) {
        // Group data by date for 16-day window (8 before, today, 7 after)
        const byDate = {};
        const today = new Date();
        today.setHours(0,0,0,0);
        
        const dates16 = [];
        for(let i = -8; i <= 7; i++) {
            const d = new Date(today);
            d.setDate(today.getDate() + i);
            dates16.push(toDateKey(d));
        }
        
        dates16.forEach(k => { byDate[k] = { omset: 0, pnp: 0 }; });

        const allLaporan = getLaporan();
        allLaporan.forEach(l => {
            const d = parseIndoDate(l.tanggal);
            if (!d) return;
            const key = toDateKey(d);
            if (byDate[key] !== undefined) {
                byDate[key].omset += l.totalHarga;
                byDate[key].pnp += (parseInt(l.jumlahPnp) || 1);
            }
        });

        const labels = dates16.map(k => {
            const d = new Date(k + 'T00:00:00');
            return d.getDate() + '/' + (d.getMonth()+1);
        });
        const omsetValues = dates16.map(k => byDate[k].omset);
        const pnpValues = dates16.map(k => byDate[k].pnp);

        // Bar Chart: Omset
        if (chartOmsetInstance) chartOmsetInstance.destroy();
        const ctxBar = document.getElementById('chartOmset');
        if (ctxBar) {
            chartOmsetInstance = new Chart(ctxBar, {
                type: 'bar',
                data: {
                    labels: labels,
                    datasets: [{
                        label: 'Omset (Rp)',
                        data: omsetValues,
                        backgroundColor: 'rgba(142, 38, 53, 0.85)',
                        borderColor: '#581820',
                        borderWidth: 1,
                        borderRadius: 6,
                        borderSkipped: false
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: { callbacks: { label: ctx => formatRupiah(ctx.parsed.y) } }
                    },
                    scales: {
                        y: { beginAtZero: true, ticks: { callback: v => 'Rp ' + (v/1000) + 'rb', font: { size: 10, weight: 'bold' } }, grid: { color: '#F3E9DC' } },
                        x: { ticks: { font: { size: 10, weight: 'bold' } }, grid: { display: false } }
                    }
                }
            });
        }

        // Donut Chart: Distribusi Armada
        const byArmada = {};
        data.forEach(l => {
            const name = l.jenisKendaraan || 'Lainnya';
            byArmada[name] = (byArmada[name] || 0) + 1;
        });
        const armadaLabels = Object.keys(byArmada);
        const armadaValues = Object.values(byArmada);
        const armadaColors = ['#581820','#8E2635','#C5A46D','#A8844A','#6E1D29','#D8BC86','#380D13','#B05562','#8C6B37','#171717'];

        if (chartArmadaInstance) chartArmadaInstance.destroy();
        const ctxDonut = document.getElementById('chartArmada');
        if (ctxDonut) {
            chartArmadaInstance = new Chart(ctxDonut, {
                type: 'doughnut',
                data: {
                    labels: armadaLabels,
                    datasets: [{ data: armadaValues, backgroundColor: armadaColors.slice(0, armadaLabels.length), borderWidth: 2, borderColor: '#fff' }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: 'bottom', labels: { padding: 12, usePointStyle: true, pointStyle: 'circle', font: { size: 10, weight: 'bold' } } } },
                    cutout: '60%'
                }
            });
        }

        // Line Chart: Tren Penumpang
        if (chartPenumpangInstance) chartPenumpangInstance.destroy();
        const ctxLine = document.getElementById('chartPenumpang');
        if (ctxLine) {
            chartPenumpangInstance = new Chart(ctxLine, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [{
                        label: 'Jumlah Penumpang',
                        data: pnpValues,
                        borderColor: '#C5A46D',
                        backgroundColor: 'rgba(197, 164, 109, 0.18)',
                        borderWidth: 2.5,
                        fill: true,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: '#C5A46D',
                        pointBorderColor: '#fff',
                        pointBorderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                        y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 10, weight: 'bold' } }, grid: { color: '#F3E9DC' } },
                        x: { ticks: { font: { size: 10, weight: 'bold' } }, grid: { display: false } }
                    }
                }
            });
        }
    }

    window.resetDashboardDateFilter = function() {
        const fromEl = document.getElementById('filterFrom');
        const toEl = document.getElementById('filterTo');
        if (fromEl) fromEl.value = '';
        if (toEl) toEl.value = '';
        setFilter('all');
    }

    window.resetManifestFilter = function() {
        const el = document.getElementById('manifestFilterDate');
        if(el) el.value = '';
        const searchEl = document.getElementById('manifestSearchInput');
        if(searchEl) searchEl.value = '';
        currentManifestCheckInFilter = 'all';
        document.querySelectorAll('#manifestCheckInFilterBar .checkin-filter-chip').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.checkinFilter === 'all');
        });
        renderTodayTable();
    };

    window.setManifestCheckInFilter = function(mode) {
        currentManifestCheckInFilter = mode || 'all';
        document.querySelectorAll('#manifestCheckInFilterBar .checkin-filter-chip').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.checkinFilter === currentManifestCheckInFilter);
        });
        renderTodayTable();
    };

    function formatCheckInWibShort(isoStr) {
        if (!isoStr) return '';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return '';
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return `${hh}:${mm}`;
    }

    function getBookingEffectiveCommission(b) {
        if (!b) return { komisi: 0, totalKomisi: 0 };
        const armada = b.armadaId && b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
        const poName = armada ? armada.name : (b.kendaraan || b['JENIS KENDARAAN'] || '');
        const qty = Math.max(1, parseInt(b.qty || b['JUMLAH PNP'], 10) || 1);
        const unitPrice = parseInt(b.unitPrice || b['Harga'], 10) || (armada ? parseInt(armada.price, 10) || 0 : 0);
        const totalPrice = parseInt(b.totalPrice || b['Total Harga'], 10) || (unitPrice * qty);
        if (typeof computePoCommission === 'function') {
            return computePoCommission(poName, unitPrice, qty, totalPrice);
        }
        const savedTot = Number(b.totalKomisi);
        if (savedTot > 0) return { komisi: Math.round(savedTot / qty), totalKomisi: savedTot };
        return { komisi: Math.round(unitPrice * 0.1), totalKomisi: Math.round(totalPrice * 0.1) };
    }

    window.togglePassengerCheckIn = async function(bookingId, ev) {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        if (!bookingId) return;

        const allBookings = getBookings();
        const target = allBookings.find(x => String(x.bookingId) === String(bookingId) || String(x.id) === String(bookingId));
        if (!target) return;

        const prevStatus = target.checkInStatus === 'HADIR' ? 'HADIR' : 'BELUM';
        const prevAt = target.checkInAt || null;
        const nextStatus = prevStatus === 'HADIR' ? 'BELUM' : 'HADIR';
        const nextAt = nextStatus === 'HADIR' ? new Date().toISOString() : null;

        // Optimistic 0ms UI update
        target.checkInStatus = nextStatus;
        target.checkInAt = nextAt;
        try { localStorage.setItem('app_bookings', JSON.stringify(allBookings)); } catch (_) {}

        renderTodayTable();
        const detailModal = document.getElementById('bookingDetailModal');
        if (detailModal && !detailModal.classList.contains('hidden')) {
            window.openBookingDetailModal(bookingId);
        }

        if (typeof window.showAdminToast === 'function') {
            window.showAdminToast(
                nextStatus === 'HADIR'
                    ? `${target.name || 'Penumpang'} ditandai Hadir di Ruang Tunggu`
                    : `Status ${target.name || 'Penumpang'} diubah ke Belum Tiba`
            );
        }

        const res = await postToSheets('toggleCheckIn', { id_tiket: bookingId, status: nextStatus });
        if (!res || res.status !== 'success') {
            target.checkInStatus = prevStatus;
            target.checkInAt = prevAt;
            renderTodayTable();
            if (typeof window.showAdminToast === 'function') {
                window.showAdminToast('Gagal menyimpan status ruang tunggu', false);
            }
        }
    };

    // Helper to render seat number badges with rounded/circular styling
    function renderKursiBadges(kursiStr) {
        if (!kursiStr || kursiStr === '-' || kursiStr === 'null' || kursiStr === 'undefined') {
            return '<span class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[9px] font-bold border border-slate-200">No Seat</span>';
        }
        const cleanStr = String(kursiStr).replace(/^kursi\s*:?\s*/i, '').trim();
        if (!cleanStr || cleanStr === '-') {
            return '<span class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[9px] font-bold border border-slate-200">No Seat</span>';
        }
        const seats = cleanStr.split(/[,;\s]+/).filter(Boolean);
        if (seats.length === 0) {
            return '<span class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[9px] font-bold border border-slate-200">No Seat</span>';
        }
        return seats.map(s => `
            <span class="inline-flex items-center justify-center min-w-[20px] h-[20px] sm:min-w-[22px] sm:h-[22px] px-1 sm:px-1.5 rounded-full bg-amber-500 text-slate-950 font-black text-[9px] sm:text-[10px] shadow-2xs border border-amber-400 leading-none shrink-0" title="Nomor Kursi ${s}">
                ${s}
            </span>
        `).join(' ');
    }

    let manifestWaBlastGroups = {};

    function renderTodayTable() {
        // Record open manifests before re-render
        const openManifestIds = [];
        const currentRows = document.querySelectorAll('tr[id^="manifest-"]:not(.hidden)');
        if (currentRows) {
            currentRows.forEach(row => openManifestIds.push(row.id));
        }

        const tbody = document.getElementById('todayTableBody');
        if (!tbody) return;

        const filterDateEl = document.getElementById('manifestFilterDate');
        const filterDate = filterDateEl ? filterDateEl.value : '';
        let targetIndoDate = '';
        if (filterDate) {
            const [yyyy, mm, dd] = filterDate.split('-');
            const dObj = new Date(parseInt(yyyy), parseInt(mm)-1, parseInt(dd));
            targetIndoDate = INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();
        }
        
        const searchInputEl = document.getElementById('manifestSearchInput');
        const searchTerm = searchInputEl ? searchInputEl.value.toLowerCase() : '';

        const allBookings = getBookings();
        // filter today and future AND confirmed (ACC/LUNAS)
        const manifestBookings = allBookings.filter(b => {
            const isConfirmed = b.status === "paid" || 
                                b.pembayaran === "LUNAS" || 
                                b.pembayaran === "ACC" || 
                                String(b.pembayaran).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "LUNAS" ||
                                String(b.status).toUpperCase() === "PAID" ||
                                String(b.status).toUpperCase() === "BELUM LUNAS" ||
                                String(b.pembayaran).toUpperCase() === "BELUM LUNAS";
                                
            const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
            const armadaName = armada ? armada.name.toLowerCase() : String(b.kendaraan || '').toLowerCase();
            const tgl = b.dateTravel ? b.dateTravel.toLowerCase() : '';
            const name = b.name ? b.name.toLowerCase() : '';
            const ticketId = String(b.bookingId || b.id || '').toLowerCase();
            const kursiStr = String(b.kursi || '').toLowerCase();
            const tj = b.tujuan ? b.tujuan.toLowerCase() : '';
            const tk = b.titikKumpul ? b.titikKumpul.toLowerCase() : '';
            const p = b.penumpangList ? b.penumpangList.toLowerCase() : '';
            
            const matchSearch = searchTerm === '' || 
                                armadaName.includes(searchTerm) || 
                                name.includes(searchTerm) || 
                                ticketId.includes(searchTerm) || 
                                kursiStr.includes(searchTerm) ||
                                tj.includes(searchTerm) || 
                                tk.includes(searchTerm) ||
                                p.includes(searchTerm) ||
                                tgl.includes(searchTerm);
                                
            if (!matchSearch) return false;

            if (targetIndoDate) {
                return b.dateTravel === targetIndoDate && isConfirmed;
            }
            return isTodayOrFuture(b.dateTravel) && isConfirmed;
        });

        // --- Summary Cards & Ruang Tunggu Counters (before check-in subfilter) ---
        const todayOnlyBookings = targetIndoDate ? manifestBookings : manifestBookings.filter(b => isToday(b.dateTravel));
        const todayPnp = todayOnlyBookings.reduce((sum, b) => sum + (parseInt(b.qty) || 1), 0);
        
        // Count Check-In passenger totals across current manifest scope (Today if no date picked, else selected date)
        const loungeScopeBookings = manifestBookings;
        let pnpAllCount = 0, pnpHadirCount = 0, pnpBelumCount = 0;
        loungeScopeBookings.forEach(b => {
            const q = parseInt(b.qty) || 1;
            pnpAllCount += q;
            if (b.checkInStatus === 'HADIR') pnpHadirCount += q;
            else pnpBelumCount += q;
        });
        const elCntAll = document.getElementById('checkInCountAll');
        const elCntBelum = document.getElementById('checkInCountBelum');
        const elCntHadir = document.getElementById('checkInCountHadir');
        if (elCntAll) elCntAll.textContent = pnpAllCount;
        if (elCntBelum) elCntBelum.textContent = pnpBelumCount;
        if (elCntHadir) elCntHadir.textContent = pnpHadirCount;

        // Apply Ruang Tunggu status filter if active
        const visibleManifestBookings = currentManifestCheckInFilter === 'all'
            ? manifestBookings
            : manifestBookings.filter(b => {
                const st = b.checkInStatus === 'HADIR' ? 'HADIR' : 'BELUM';
                return st === currentManifestCheckInFilter;
            });

        // Count unique armada berangkat hari ini
        const todayArmadaSet = new Set();
        todayOnlyBookings.forEach(b => {
            const waktu = b.waktu || '-';
            const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
            const armadaName = armada ? armada.name : (b.kendaraan || '-');
            todayArmadaSet.add(waktu + '___' + armadaName);
        });
        
        const todayOmset = todayOnlyBookings.reduce((sum, b) => sum + (parseInt(b.totalPrice) || 0), 0);
        // Accurate PO Commission (% or Nominal Rp/seat per PO)
        const todayPendapatan = todayOnlyBookings.reduce((sum, b) => sum + getBookingEffectiveCommission(b).totalKomisi, 0);
        const todaySetoran = Math.max(0, todayOmset - todayPendapatan);
        
        const elPnp = document.getElementById('manifestTotalPnpToday');
        const elArmada = document.getElementById('manifestTotalArmada');
        const elPendapatan = document.getElementById('manifestPendapatanToday');
        const elSetoran = document.getElementById('manifestSetoranToday');
        const labelEl = document.getElementById('todayDateLabel');
        
        if (elPnp) elPnp.textContent = todayPnp + ' Orang';
        if (elArmada) elArmada.textContent = todayArmadaSet.size + ' Armada';
        if (elPendapatan) elPendapatan.textContent = formatRupiah(todayPendapatan);
        if (elSetoran) elSetoran.textContent = formatRupiah(todaySetoran);
        if (labelEl) labelEl.textContent = targetIndoDate ? targetIndoDate : 'Hari Ini & Mendatang';

        if (visibleManifestBookings.length === 0) {
            const emptyMsg = currentManifestCheckInFilter === 'BELUM'
                ? 'Semua penumpang sudah hadir di ruang tunggu'
                : (currentManifestCheckInFilter === 'HADIR' ? 'Belum ada penumpang yang ditandai hadir' : 'Tidak ada jadwal keberangkatan');
            tbody.innerHTML = `<tr><td class="text-center text-sm text-slate-400 font-bold py-8 italic uppercase tracking-widest">${emptyMsg}</td></tr>`;
            return;
        }

        // Group by Date ONLY
        const groups = {};
        visibleManifestBookings.forEach(b => {
            const dateStr = b.dateTravel || 'UNKNOWN_DATE';
            const key = dateStr;
            if(!groups[key]) {
                groups[key] = {
                    dateTravel: dateStr,
                    bookings: []
                };
            }
            groups[key].bookings.push(b);
        });

        const sortedGroups = Object.values(groups).sort((a,b) => {
            const dA = parseIndoDate(a.dateTravel);
            const dB = parseIndoDate(b.dateTravel);
            if(dA && dB && dA.getTime() !== dB.getTime()) return dA - dB;
            return 0;
        });

        manifestWaBlastGroups = {};
        let manifestWaBlastCounter = 0;

        let html = '';
        sortedGroups.forEach((g) => {
            const totalPnp = g.bookings.reduce((sum, b) => sum + (parseInt(b.qty) || 1), 0);

            let formattedDate = g.dateTravel;
            if (isToday(g.dateTravel)) {
                formattedDate = "HARI INI";
            } else {
                const dObj = parseIndoDate(g.dateTravel);
                if (dObj) {
                    formattedDate = INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();
                }
            }
            
            // Sort inner bookings by time (jam pemberangkatan)
            g.bookings.sort((a, b) => (a.waktu || '').localeCompare(b.waktu || ''));

            const safeIdStr = (g.dateTravel || 'unknown').replace(/[^a-zA-Z0-9]/g, '_');
            const safeId = 'manifest-' + safeIdStr;
            const isOpen = openManifestIds.includes(safeId) || sortedGroups.length === 1;
            const rowClass = isOpen ? 'bg-white' : 'hidden bg-white';
            const iconTransform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';

            // Header Row (Clickable, Mobile Optimized)
            html += `
                <tr class="cursor-pointer group" onclick="toggleManifest('${safeId}')">
                    <td class="p-1 sm:p-3 border-b-3 sm:border-b-6 border-transparent">
                        <div class="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 text-slate-800 shadow-md sm:shadow-xl shadow-slate-200/50 border-2 border-amber-400 transition-all group-hover:-translate-y-0.5 sm:group-hover:-translate-y-1 group-hover:shadow-lg sm:group-hover:shadow-2xl group-hover:shadow-amber-200/50 flex items-center justify-between gap-2.5 sm:gap-4">
                            <!-- Left: Date info -->
                            <div class="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
                                <div class="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 flex items-center justify-center text-white shadow-sm shrink-0">
                                    <i class="fas fa-calendar-alt text-sm sm:text-xl"></i>
                                </div>
                                <div class="min-w-0 flex-1">
                                    <p class="text-[8px] sm:text-[10px] font-black text-amber-600 uppercase tracking-widest leading-none mb-0.5 sm:mb-1">Keberangkatan</p>
                                    <p class="font-black text-xs sm:text-base text-slate-900 uppercase truncate">${formattedDate}</p>
                                </div>
                            </div>
                            <!-- Right: Total PNP & Arrow -->
                            <div class="flex items-center gap-2 sm:gap-3 shrink-0">
                                <div class="text-right">
                                    <p class="font-black text-sm sm:text-xl text-transparent bg-clip-text bg-gradient-to-r from-amber-500 to-amber-600 leading-tight">${totalPnp} PNP</p>
                                    <p class="text-[8px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider">${g.bookings.length} Pesanan</p>
                                </div>
                                <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 group-hover:bg-amber-500 group-hover:text-white transition-colors shrink-0">
                                    <i class="fas fa-chevron-down text-[10px] sm:text-xs transition-transform duration-300" id="icon-${safeId}" style="transform: ${iconTransform}"></i>
                                </div>
                            </div>
                        </div>
                    </td>
                </tr>
            `;

            // Expanded Row (Hidden by default unless previously open)
            html += `
                <tr id="${safeId}" class="${rowClass}">
                    <td class="p-0">
                        <div class="px-2 py-3 bg-slate-50 border-t border-slate-100 flex flex-col gap-3">
            `;

            // Group inner bookings by Waktu & Armada
            const innerGroups = {};
            g.bookings.forEach(b => {
                const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
                const armadaName = armada ? armada.name : (b.kendaraan || b['JENIS KENDARAAN'] || '-');
                const tujuan = armada ? armada.destination : (b.tujuan || b['Tujuan'] || '-');
                const waktu = b.waktu || b['WAKTU'] || '-';
                
                const key = waktu + '___' + armadaName;
                if(!innerGroups[key]) {
                    innerGroups[key] = {
                        waktu: waktu,
                        armadaName: armadaName,
                        tujuans: new Set(),
                        bookings: []
                    };
                }
                innerGroups[key].tujuans.add(tujuan);
                innerGroups[key].bookings.push(b);
            });

            // Sort keys by time
            const sortedInnerKeys = Object.keys(innerGroups).sort();

            sortedInnerKeys.forEach(key => {
                const ig = innerGroups[key];
                const innerTotalPnp = ig.bookings.reduce((sum, b) => sum + (parseInt(b.qty || b['JUMLAH PNP']) || 1), 0);
                const innerHadirPnp = ig.bookings.reduce((sum, b) => sum + (b.checkInStatus === 'HADIR' ? (parseInt(b.qty || b['JUMLAH PNP']) || 1) : 0), 0);
                const allHadirInArmada = innerTotalPnp > 0 && innerHadirPnp === innerTotalPnp;
                const loungeBadgeClass = allHadirInArmada ? 'armada-lounge-badge is-complete' : 'armada-lounge-badge';
                const loungeBadgeHtml = `<span class="${loungeBadgeClass}" title="Status kehadiran ruang tunggu armada ini"><i class="fas ${allHadirInArmada ? 'fa-check-circle' : 'fa-couch'} text-[8.5px]"></i><span>${innerHadirPnp}/${innerTotalPnp} Hadir</span></span>`;

                const combinedTujuan = Array.from(ig.tujuans).join(', ');
                const blastId = 'wablast_' + (++manifestWaBlastCounter);
                manifestWaBlastGroups[blastId] = {
                    blastId,
                    dateTravel: g.dateTravel,
                    formattedDate,
                    waktu: ig.waktu,
                    armadaName: ig.armadaName,
                    combinedTujuan,
                    bookings: ig.bookings
                };
                const blastStats = getManifestArmadaWaBlastStats(manifestWaBlastGroups[blastId]);
                let blastBtnClass = 'wa-blast-armada-btn';
                let blastBtnIcon = 'fab fa-whatsapp';
                let blastBtnLabel = 'Blast WA';
                if (blastStats.validCount > 0 && blastStats.sentCount === blastStats.validCount) {
                    blastBtnClass = 'wa-blast-armada-btn is-done';
                    blastBtnIcon = 'fas fa-check-circle';
                    blastBtnLabel = 'WA ' + blastStats.sentCount + '/' + blastStats.validCount;
                } else if (blastStats.sentCount > 0) {
                    blastBtnClass = 'wa-blast-armada-btn is-partial';
                    blastBtnLabel = 'Blast ' + blastStats.sentCount + '/' + blastStats.validCount;
                }
                
                html += `
                            <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                <div class="manifest-armada-header bg-slate-200/80 border-b-2 border-slate-300 px-2.5 sm:px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
                                    <div class="flex items-center justify-between sm:justify-start gap-2 min-w-0 flex-1">
                                        <div class="flex items-center gap-2 min-w-0">
                                            <div class="bg-blue-600 text-white font-black text-[10px] sm:text-xs px-2 py-1 rounded shadow-sm leading-none shrink-0">${ig.waktu}</div>
                                            <p class="font-black text-xs sm:text-sm text-slate-700 uppercase tracking-wide truncate">${ig.armadaName}</p>
                                        </div>
                                        <span class="sm:hidden inline-block bg-white text-orange-600 border border-orange-200 px-2 py-0.5 rounded text-[9px] font-black uppercase shadow-2xs whitespace-nowrap shrink-0">${innerTotalPnp} PNP</span>
                                    </div>
                                    <div class="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                                        ${loungeBadgeHtml}
                                        <button type="button" onclick="event.stopPropagation(); openManifestWaBlastModal('${blastId}')" class="${blastBtnClass}" title="Blast Info WhatsApp Armada">
                                            <i class="${blastBtnIcon} text-[10px]"></i>
                                            <span>${blastBtnLabel}</span>
                                        </button>
                                        <span class="hidden sm:inline-block bg-white text-orange-600 border border-orange-200 px-2 py-1 rounded text-[10px] font-black uppercase shadow-sm whitespace-nowrap shrink-0">${innerTotalPnp} PNP</span>
                                    </div>
                                </div>
                                <!-- Group List -->
                                <div class="flex flex-col">
                `;

                ig.bookings.forEach(b => {
                    const isPaid = (b.status === 'paid' || String(b.status).toUpperCase() === 'LUNAS' || String(b.status).toUpperCase() === 'ACC');
                    const badgeClass = isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700';
                    const badgeText = isPaid ? 'LUNAS' : 'BELUM LUNAS';
                    const ket = b.keterangan || b['Keterangan'] || b['KETERANGAN'] || '';
                    
                    const bId = b.bookingId || b.id || '-';
                    const bTujuan = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).destination : (b.tujuan || b['Tujuan'] || '-');
                    const bName = b.name || b['NAMA'] || '-';
                    const bHp = b.hp || b['NOMOR HP'] || '-';
                    const bQty = b.qty || b['JUMLAH PNP'] || 1;
                    const bKursi = b.kursi || '-';
                    
                    // --- Cek Harga Khusus Mismatch ---
                    let warningHtml = '';
                    if (b.dateTravel && b.armadaId !== 'UNKNOWN') {
                        const bDate = parseIndoDate(b.dateTravel);
                        const allHk = getHargaKhususList();
                        
                        if (bDate && allHk && allHk.length > 0) {
                            const bTime = bDate.getTime();
                            
                            // Cari aturan HK yang aktif untuk armada & tanggal ini
                            const bArmada = getArmada(b.armadaId);
                            let matchingArmadaIds = [];
                            if (bArmada) {
                                matchingArmadaIds = getArmadas()
                                    .filter(a => a.name === bArmada.name && a.destination === bArmada.destination)
                                    .map(a => a.id);
                            }

                            const matchingRule = allHk.find(h => {
                                if (!matchingArmadaIds.includes(h.idArmada)) return false;
                                
                                const [sY, sM, sD] = String(h.tanggalAwal).split('T')[0].split('-');
                                const [eY, eM, eD] = String(h.tanggalAkhir).split('T')[0].split('-');
                                const start = new Date(sY, parseInt(sM)-1, sD).getTime();
                                const end = new Date(eY, parseInt(eM)-1, eD).getTime();
                                
                                return bTime >= start && bTime <= end;
                            });

                            if (matchingRule) {
                                // Bandingkan harga pesanan (hargaSatuan) dengan hargaBaru
                                const currentPrice = Math.floor((parseInt(b.totalPrice) || 0) / (parseInt(b.qty) || 1));
                                const hkPrice = parseInt(matchingRule.hargaBaru);
                                
                                if (currentPrice !== hkPrice && currentPrice > 0) {
                                    warningHtml = `
                                        <div class="mt-1 flex items-center gap-1 text-[9px] font-bold text-orange-600 bg-orange-50 px-2 py-1 rounded w-fit border border-orange-100" title="Pesanan ini belum menggunakan Harga Khusus. Harga aturan saat ini adalah Rp ${formatRupiah(hkPrice)}. Silakan konfirmasi dan edit.">
                                            <i class="fas fa-exclamation-triangle"></i> Harga belum update
                                        </div>
                                    `;
                                }
                            }
                        }
                    }
                    const waNumber = String(bHp).replace(/\D/g, '').replace(/^0/, '62');
                    const isHadir = b.checkInStatus === 'HADIR';
                    const hadirTime = isHadir ? formatCheckInWibShort(b.checkInAt) : '';
                    const safeBidAttr = String(bId).replace(/'/g, "\\'");
                    const checkInBtnHtml = isHadir
                        ? `<button type="button" onclick="togglePassengerCheckIn('${safeBidAttr}', event)" class="checkin-toggle-btn is-hadir" title="Klik untuk batalkan status hadir"><i class="fas fa-check text-[8px]"></i><span>Hadir${hadirTime ? ' ' + hadirTime : ''}</span></button>`
                        : `<button type="button" onclick="togglePassengerCheckIn('${safeBidAttr}', event)" class="checkin-toggle-btn is-belum" title="Klik untuk tandai penumpang sudah tiba di ruang tunggu"><i class="far fa-circle text-[8px]"></i><span>Belum Tiba</span></button>`;

                    html += `
                                    <div onclick="openBookingDetailModal('${safeBidAttr}')" class="manifest-pnp-card ${isHadir ? 'is-hadir' : ''} group flex flex-col justify-center p-2.5 sm:p-3 border-b border-slate-100 last:border-0 hover:bg-blue-50/70 active:bg-blue-100/60 cursor-pointer transition-all w-full overflow-hidden select-none" title="Klik untuk lihat Detail Data Pesanan">
                                        <!-- Baris 1: Kode Booking & Rute (Kiri) | Check-In Ruang Tunggu & Status Bayar (Kanan) -->
                                        <div class="flex items-center justify-between gap-1.5">
                                            <div class="flex items-center gap-1.5 min-w-0 flex-1">
                                                <span class="text-[10px] sm:text-[11px] font-black text-blue-600 uppercase tracking-wider truncate">${bId} • ${bTujuan}</span>
                                            </div>
                                            <div class="flex items-center gap-1 sm:gap-1.5 shrink-0">
                                                ${checkInBtnHtml}
                                                <span class="inline-block px-2 py-0.5 rounded-full text-[8px] sm:text-[9px] font-black uppercase tracking-wider shadow-2xs ${badgeClass}">${badgeText}</span>
                                                <div class="w-5 h-5 rounded-full bg-slate-100 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center text-slate-400 transition-all shadow-2xs">
                                                    <i class="fas fa-chevron-right text-[8px] transform group-hover:translate-x-0.5 transition-transform"></i>
                                                </div>
                                            </div>
                                        </div>

                                        <!-- Baris 2: Nama Penumpang (Kiri) | Jumlah PNP & No Kursi (Kanan, tepat dibawah status pembayaran) -->
                                        <div class="flex items-center justify-between gap-2 mt-1">
                                            <div class="min-w-0 flex-1 pr-2">
                                                <span class="font-black text-xs sm:text-sm text-slate-800 uppercase tracking-tight truncate block group-hover:text-blue-700 transition-colors">${bName}</span>
                                            </div>
                                            <div class="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end">
                                                <span class="text-[10px] sm:text-[11px] font-bold text-slate-500 whitespace-nowrap flex items-center gap-1">
                                                    <i class="fas fa-users text-slate-400 text-[9px]"></i> ${bQty} PNP
                                                </span>
                                                <div class="flex items-center gap-1 flex-wrap justify-end">
                                                    ${renderKursiBadges(bKursi)}
                                                </div>
                                            </div>
                                        </div>

                                        <!-- Keterangan & Warning jika ada -->
                                        ${(ket || warningHtml) ? `
                                            <div class="mt-1 pt-1 border-t border-slate-100/70 flex items-center gap-2 flex-wrap">
                                                ${ket ? `<span class="text-[9px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-100 max-w-full truncate inline-block"><i class="fas fa-info-circle mr-1"></i>${ket}</span>` : ''}
                                                ${warningHtml ? warningHtml : ''}
                                            </div>
                                        ` : ''}
                                    </div>
                    `;
                });

                html += `
                                </div>
                            </div>
                `;
            });

            html += `
                        </div>
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    // Add global toggleManifest function
    window.toggleManifest = function(id) {
        const el = document.getElementById(id);
        const icon = document.getElementById('icon-' + id);
        if (el) {
            el.classList.toggle('hidden');
            if (icon) {
                icon.style.transform = el.classList.contains('hidden') ? 'rotate(0deg)' : 'rotate(180deg)';
            }
        }
    };

    // =========================================================================
    // MANIFEST WHATSAPP BLAST PER ARMADA (OPSI 1: GUIDED ANTI-SPAM QUEUE)
    // =========================================================================
    const WA_BLAST_SENT_STORAGE_KEY = 'damri_manifest_wa_sent_v1';
    const WA_BLAST_CUSTOM_TPL_KEY = 'damri_manifest_wa_custom_tpl_v1';
    const WA_BLAST_COOLDOWN_MS = 4000;

    const WA_BLAST_PRESET_TEMPLATES = {
        pengingat: `{sapaan}\nKami dari *Agen Bus Damri Kawunganten* menginformasikan pengingat keberangkatan Anda:\n\n🚌 Armada: *{armada}*\n📍 Tujuan: *{tujuan}*\n🗓️ Tanggal: *{tanggal}*\n⏰ Jam: *{jam} WIB*\n💺 Kursi: *{kursi}* ({jumlah_pnp} Penumpang)\n🎫 Kode Tiket: *{id_tiket}*{catatan_tambahan}\n\nMohon hadir di titik keberangkatan *30 menit sebelum jadwal*. Balas *OK* jika info ini sudah diterima. Terima kasih 🙏`,
        tiba: `{sapaan}\nInformasi dari *Agen Bus Damri Kawunganten*, armada keberangkatan Anda *segera tiba / siap diberangkatkan*:\n\n🚌 Armada: *{armada}* ({jam} WIB)\n📍 Tujuan: *{tujuan}*\n💺 Kursi: *{kursi}* • Tiket: *{id_tiket}*{catatan_tambahan}\n\nMohon segera bersiap di lokasi penjemputan/agen. Balas *SIAP* jika sudah di lokasi. Terima kasih 🙏`,
        terlambat: `{sapaan}\nMohon maaf atas ketidaknyamanannya. Kami dari *Agen Bus Damri Kawunganten* menginformasikan bahwa armada *{armada}* tujuan *{tujuan}* jadwal *{jam} WIB* (Tiket *{id_tiket}*, Kursi *{kursi}*) mengalami sedikit penyesuaian waktu keberangkatan karena kondisi lalu lintas.{catatan_tambahan}\n\nKami akan mengabari begitu armada mendekat. Mohon balas *OK* bila pesan ini sudah diterima. Terima kasih atas pengertiannya 🙏`,
        kustom: `{sapaan}\nInformasi keberangkatan *Agen Bus Damri Kawunganten*:\nArmada *{armada}* tujuan *{tujuan}* pukul *{jam} WIB* (Kursi *{kursi}*, Kode *{id_tiket}*).{catatan_tambahan}\n\nMohon balas *OK* jika informasi sudah diterima. Terima kasih 🙏`
    };

    let activeWaBlastId = null;
    let activeWaBlastPreset = 'pengingat';
    let waBlastCooldownUntil = 0;
    let waBlastCooldownTimer = null;

    function escapeWaHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeIndoWaNumber(rawHp) {
        let digits = String(rawHp || '').replace(/\D/g, '');
        if (!digits) return '';
        if (digits.startsWith('0062')) digits = '62' + digits.slice(4);
        else if (digits.startsWith('0')) digits = '62' + digits.slice(1);
        else if (digits.startsWith('8')) digits = '62' + digits;
        if (!digits.startsWith('62') || digits.length < 10 || digits.length > 16) return '';
        return digits;
    }

    function loadWaBlastSentStore() {
        try {
            const raw = localStorage.getItem(WA_BLAST_SENT_STORAGE_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return {};
            const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
            let pruned = false;
            Object.keys(parsed).forEach(k => {
                if (!parsed[k] || parsed[k] < cutoff) {
                    delete parsed[k];
                    pruned = true;
                }
            });
            if (pruned) localStorage.setItem(WA_BLAST_SENT_STORAGE_KEY, JSON.stringify(parsed));
            return parsed;
        } catch (e) {
            return {};
        }
    }

    function saveWaBlastSentStore(store) {
        try {
            localStorage.setItem(WA_BLAST_SENT_STORAGE_KEY, JSON.stringify(store));
        } catch (e) {}
    }

    function makeWaBlastSentKey(group, waNumber) {
        return `${group.dateTravel || '-'}||${group.waktu || '-'}||${group.armadaName || '-'}||${waNumber}`;
    }

    function buildWaBlastRecipients(group) {
        if (!group || !Array.isArray(group.bookings)) {
            return { recipients: [], validCount: 0, mergedDuplicates: 0 };
        }
        const byPhone = new Map();
        const invalidRows = [];
        let validBookingRows = 0;

        group.bookings.forEach((b) => {
            const bId = String(b.bookingId || b.id || '-').trim();
            const bArmadaObj = b.armadaId && b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
            const bTujuan = bArmadaObj ? bArmadaObj.destination : String(b.tujuan || b['Tujuan'] || group.combinedTujuan || '-').trim();
            const bName = String(b.name || b['NAMA'] || 'Penumpang').trim();
            const bHp = String(b.hp || b['NOMOR HP'] || '').trim();
            const bQty = parseInt(b.qty || b['JUMLAH PNP']) || 1;
            const rawSeat = String(b.kursi || b['NOMOR KURSI'] || '').trim();
            const isPaid = b.status === 'paid'
                || String(b.status).toUpperCase() === 'LUNAS'
                || String(b.status).toUpperCase() === 'ACC'
                || String(b.pembayaran).toUpperCase() === 'LUNAS'
                || String(b.pembayaran).toUpperCase() === 'ACC';
            const waNumber = normalizeIndoWaNumber(bHp);

            if (!waNumber) {
                invalidRows.push({
                    waNumber: '',
                    rawHpDisplay: bHp || '-',
                    name: bName,
                    bookingIds: bId,
                    kursi: (rawSeat && rawSeat !== '-') ? rawSeat : 'Menyesuaikan',
                    qty: bQty,
                    tujuan: bTujuan,
                    isAllPaid: isPaid,
                    isValidPhone: false
                });
                return;
            }

            validBookingRows++;
            if (!byPhone.has(waNumber)) {
                byPhone.set(waNumber, {
                    waNumber,
                    rawHpDisplay: bHp,
                    namesSet: new Set([bName]),
                    idsSet: new Set([bId]),
                    seatsList: (rawSeat && rawSeat !== '-') ? rawSeat.split(',').map(s => s.trim()).filter(Boolean) : [],
                    tujuanSet: new Set([bTujuan]),
                    qty: bQty,
                    isAllPaid: isPaid
                });
            } else {
                const entry = byPhone.get(waNumber);
                entry.namesSet.add(bName);
                entry.idsSet.add(bId);
                if (rawSeat && rawSeat !== '-') {
                    rawSeat.split(',').map(s => s.trim()).filter(Boolean).forEach(s => {
                        if (!entry.seatsList.includes(s)) entry.seatsList.push(s);
                    });
                }
                entry.tujuanSet.add(bTujuan);
                entry.qty += bQty;
                if (!isPaid) entry.isAllPaid = false;
            }
        });

        const validRecipients = Array.from(byPhone.values()).map(entry => ({
            waNumber: entry.waNumber,
            rawHpDisplay: entry.rawHpDisplay,
            name: Array.from(entry.namesSet).join(', '),
            bookingIds: Array.from(entry.idsSet).join(', '),
            kursi: entry.seatsList.length > 0 ? entry.seatsList.join(', ') : 'Menyesuaikan',
            qty: entry.qty,
            tujuan: Array.from(entry.tujuanSet).join(', '),
            isAllPaid: entry.isAllPaid,
            isValidPhone: true
        }));

        const mergedDuplicates = Math.max(0, validBookingRows - validRecipients.length);
        return {
            recipients: [...validRecipients, ...invalidRows],
            validCount: validRecipients.length,
            mergedDuplicates
        };
    }

    function getManifestArmadaWaBlastStats(group) {
        const { recipients, validCount } = buildWaBlastRecipients(group);
        if (validCount === 0) return { validCount: 0, sentCount: 0 };
        const store = loadWaBlastSentStore();
        let sentCount = 0;
        recipients.forEach(r => {
            if (r.isValidPhone && store[makeWaBlastSentKey(group, r.waNumber)]) {
                sentCount++;
            }
        });
        return { validCount, sentCount };
    }

    function getGreetingTimeWord() {
        const hr = new Date().getHours();
        if (hr >= 4 && hr < 11) return 'pagi';
        if (hr >= 11 && hr < 15) return 'siang';
        if (hr >= 15 && hr < 18) return 'sore';
        return 'malam';
    }

    function buildPersonalizedWaMessage(group, recipient, idx = 0) {
        const useSpintax = document.getElementById('waBlastSpintaxToggle')?.checked !== false;
        const extraNote = (document.getElementById('waBlastExtraNote')?.value || '').trim();
        const customText = document.getElementById('waBlastCustomTemplate')?.value || WA_BLAST_PRESET_TEMPLATES.kustom;
        const rawTpl = activeWaBlastPreset === 'kustom'
            ? customText
            : (WA_BLAST_PRESET_TEMPLATES[activeWaBlastPreset] || WA_BLAST_PRESET_TEMPLATES.pengingat);

        const pName = recipient ? recipient.name : 'Penumpang';
        const sapaWaktu = getGreetingTimeWord();
        const greetings = [
            `Halo Bpk/Ibu *${pName}*,`,
            `Selamat ${sapaWaktu} Kak *${pName}*,`,
            `Yth. Penumpang *${pName}*,`,
            `Info Keberangkatan untuk *${pName}*,`
        ];
        const sapaan = useSpintax ? greetings[idx % greetings.length] : greetings[0];
        const catatanBlock = extraNote ? `\n📌 Info Tambahan: *${extraNote}*` : '';

        return rawTpl
            .replace(/\{sapaan\}/g, sapaan)
            .replace(/\{nama\}/g, pName)
            .replace(/\{armada\}/g, group.armadaName || '-')
            .replace(/\{tujuan\}/g, (recipient && recipient.tujuan) || group.combinedTujuan || '-')
            .replace(/\{tanggal\}/g, group.dateTravel || '-')
            .replace(/\{jam\}/g, group.waktu || '-')
            .replace(/\{kursi\}/g, (recipient && recipient.kursi) || 'Menyesuaikan')
            .replace(/\{jumlah_pnp\}/g, String((recipient && recipient.qty) || 1))
            .replace(/\{id_tiket\}/g, (recipient && recipient.bookingIds) || '-')
            .replace(/\{catatan_tambahan\}/g, catatanBlock);
    }

    function toggleWaBlastPreview(forceExpanded = null) {
        const col = document.getElementById('waBlastPreviewCollapse');
        const btn = document.getElementById('waBlastPreviewToggleBtn');
        if (!col) return;
        const shouldExpand = (typeof forceExpanded === 'boolean') ? forceExpanded : !col.classList.contains('expanded');
        col.classList.toggle('expanded', shouldExpand);
        if (btn) {
            btn.classList.toggle('is-expanded', shouldExpand);
            btn.setAttribute('aria-expanded', shouldExpand ? 'true' : 'false');
        }
    }
    window.toggleWaBlastPreview = toggleWaBlastPreview;

    function setWaBlastPreset(preset) {
        activeWaBlastPreset = WA_BLAST_PRESET_TEMPLATES[preset] ? preset : 'pengingat';
        ['pengingat', 'tiba', 'terlambat', 'kustom'].forEach(k => {
            const btn = document.getElementById('waPresetBtn_' + k);
            if (btn) btn.classList.toggle('active', k === activeWaBlastPreset);
        });
        const customWrap = document.getElementById('waBlastCustomEditorWrap');
        if (customWrap) customWrap.classList.toggle('hidden', activeWaBlastPreset !== 'kustom');
        if (activeWaBlastPreset === 'kustom') {
            toggleWaBlastPreview(true);
        }
        renderManifestWaBlastModalBody();
    }
    window.setWaBlastPreset = setWaBlastPreset;

    function insertWaBlastVar(token) {
        const ta = document.getElementById('waBlastCustomTemplate');
        if (!ta) return;
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = start + token.length;
        onWaBlastConfigChange();
    }
    window.insertWaBlastVar = insertWaBlastVar;

    function onWaBlastConfigChange() {
        const ta = document.getElementById('waBlastCustomTemplate');
        if (activeWaBlastPreset === 'kustom' && ta) {
            try { localStorage.setItem(WA_BLAST_CUSTOM_TPL_KEY, ta.value); } catch (e) {}
        }
        renderManifestWaBlastModalBody();
    }
    window.onWaBlastConfigChange = onWaBlastConfigChange;

    function startWaBlastCooldown() {
        waBlastCooldownUntil = Date.now() + WA_BLAST_COOLDOWN_MS;
        if (waBlastCooldownTimer) clearInterval(waBlastCooldownTimer);
        updateWaBlastFooterBtnState();
        waBlastCooldownTimer = setInterval(() => {
            if (Date.now() >= waBlastCooldownUntil) {
                clearInterval(waBlastCooldownTimer);
                waBlastCooldownTimer = null;
            }
            updateWaBlastFooterBtnState();
        }, 250);
    }

    function updateWaBlastFooterBtnState() {
        const group = activeWaBlastId ? manifestWaBlastGroups[activeWaBlastId] : null;
        const btn = document.getElementById('waBlastNextActionBtn');
        const lbl = document.getElementById('waBlastNextActionLabel');
        if (!group || !btn || !lbl) return;

        const { recipients, validCount } = buildWaBlastRecipients(group);
        const store = loadWaBlastSentStore();
        const validList = recipients.filter(r => r.isValidPhone);
        const nextIdx = validList.findIndex(r => !store[makeWaBlastSentKey(group, r.waNumber)]);

        if (validCount === 0) {
            btn.disabled = true;
            btn.className = 'w-full py-3 px-4 rounded-2xl bg-slate-300 text-slate-500 font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-not-allowed';
            lbl.textContent = 'Tidak Ada Nomor WhatsApp Valid';
            return;
        }

        if (nextIdx === -1) {
            btn.disabled = false;
            btn.className = 'w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#8E2635] to-[#581820] text-[#FBF7F0] border border-[#C5A46D] font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer';
            lbl.textContent = `Semua Terkirim (${validCount}/${validCount}) • Tutup`;
            return;
        }

        const remainingSec = Math.ceil((waBlastCooldownUntil - Date.now()) / 1000);
        if (remainingSec > 0) {
            btn.disabled = true;
            btn.className = 'w-full py-3 px-4 rounded-2xl bg-amber-500/90 text-slate-900 font-black text-xs sm:text-sm uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-wait opacity-90';
            lbl.textContent = `Jeda Aman Anti-Spam (${remainingSec} dtk)...`;
            return;
        }

        const nextRec = validList[nextIdx];
        const shortName = nextRec.name.length > 18 ? nextRec.name.slice(0, 18) + '…' : nextRec.name;
        btn.disabled = false;
        btn.className = 'w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 active:scale-[0.99] text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer';
        lbl.textContent = `Kirim ke ${shortName} (${nextIdx + 1}/${validCount})`;
    }

    function renderManifestWaBlastModalBody() {
        const group = activeWaBlastId ? manifestWaBlastGroups[activeWaBlastId] : null;
        if (!group) return;

        const { recipients, validCount, mergedDuplicates } = buildWaBlastRecipients(group);
        const store = loadWaBlastSentStore();

        let sentCount = 0;
        let firstUnsentValidPhone = '';
        recipients.forEach(r => {
            if (!r.isValidPhone) return;
            const isSent = Boolean(store[makeWaBlastSentKey(group, r.waNumber)]);
            if (isSent) sentCount++;
            else if (!firstUnsentValidPhone) firstUnsentValidPhone = r.waNumber;
        });

        // Update Progress Bar & Dedup Badge
        const progLabel = document.getElementById('waBlastProgressLabel');
        const progBar = document.getElementById('waBlastProgressBar');
        const dedupBadge = document.getElementById('waBlastDedupBadge');

        if (progLabel) {
            progLabel.innerHTML = `<i class="fas fa-shield-alt text-emerald-600"></i><span>Progres Aman: ${sentCount} / ${validCount} Nomor Terkirim</span>`;
        }
        if (progBar) {
            const pct = validCount > 0 ? Math.round((sentCount / validCount) * 100) : 0;
            progBar.style.width = pct + '%';
        }
        if (dedupBadge) {
            if (mergedDuplicates > 0) {
                dedupBadge.textContent = `${mergedDuplicates} duplikat digabung`;
                dedupBadge.classList.remove('hidden');
            } else {
                dedupBadge.classList.add('hidden');
            }
        }

        // Live Message Preview (based on next unsent recipient, or first recipient)
        const previewEl = document.getElementById('waBlastLivePreview');
        if (previewEl) {
            const sampleIdx = Math.max(0, recipients.findIndex(r => r.isValidPhone && r.waNumber === firstUnsentValidPhone));
            const sampleRec = recipients[sampleIdx] || recipients[0] || null;
            previewEl.textContent = buildPersonalizedWaMessage(group, sampleRec, sampleIdx);
        }

        // Render Recipient Queue List
        const listEl = document.getElementById('waBlastRecipientList');
        if (listEl) {
            if (recipients.length === 0) {
                listEl.innerHTML = '<div class="text-center text-xs font-bold text-slate-400 py-6">Tidak ada penumpang pada armada ini.</div>';
            } else {
                listEl.innerHTML = recipients.map((rec, idx) => {
                    if (!rec.isValidPhone) {
                        return `
                            <div class="wa-blast-recipient-card opacity-75 flex items-center justify-between gap-2 min-w-0">
                                <div class="flex items-center gap-2.5 min-w-0 flex-1">
                                    <div class="w-7 h-7 rounded-full bg-rose-100 text-rose-600 font-black text-[10px] flex items-center justify-center shrink-0">
                                        <i class="fas fa-exclamation"></i>
                                    </div>
                                    <div class="min-w-0 flex-1">
                                        <p class="font-black text-xs text-slate-700 uppercase truncate">${escapeWaHtml(rec.name)}</p>
                                        <p class="text-[10px] font-bold text-rose-500 truncate">No HP tidak valid (${escapeWaHtml(rec.rawHpDisplay)}) • Kursi ${escapeWaHtml(rec.kursi)}</p>
                                    </div>
                                </div>
                                <span class="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 text-[9px] font-black uppercase shrink-0">Lewati</span>
                            </div>
                        `;
                    }

                    const isSent = Boolean(store[makeWaBlastSentKey(group, rec.waNumber)]);
                    const isNext = !isSent && rec.waNumber === firstUnsentValidPhone;
                    const cardCls = isSent
                        ? 'wa-blast-recipient-card is-sent'
                        : (isNext ? 'wa-blast-recipient-card is-next' : 'wa-blast-recipient-card');

                    return `
                        <div class="${cardCls} flex items-center justify-between gap-2 min-w-0">
                            <div class="flex items-center gap-2.5 min-w-0 flex-1">
                                <button type="button" onclick="toggleWaBlastSentByIndex(${idx})"
                                    class="w-7 h-7 rounded-full ${isSent ? 'bg-emerald-500 text-white' : (isNext ? 'bg-emerald-100 text-emerald-700 ring-2 ring-emerald-500/40' : 'bg-slate-100 text-slate-600')} font-black text-[10px] flex items-center justify-center shrink-0 cursor-pointer transition-all"
                                    title="${isSent ? 'Klik untuk tandai belum dikirim' : 'Klik untuk tandai sudah dikirim manual'}">
                                    ${isSent ? '<i class="fas fa-check text-[10px]"></i>' : (idx + 1)}
                                </button>
                                <div class="min-w-0 flex-1">
                                    <div class="flex items-center gap-1.5 min-w-0">
                                        <span class="font-black text-xs text-slate-800 uppercase truncate">${escapeWaHtml(rec.name)}</span>
                                        ${!rec.isAllPaid ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[8px] font-black uppercase shrink-0">Belum Lunas</span>' : ''}
                                    </div>
                                    <p class="text-[10px] font-bold text-slate-400 truncate mt-0.5">
                                        Kursi <b class="text-slate-600">${escapeWaHtml(rec.kursi)}</b> (${rec.qty} Pnp) • ${escapeWaHtml(rec.rawHpDisplay)}
                                    </p>
                                </div>
                            </div>
                            <button type="button" onclick="sendWaBlastRecipientByIndex(${idx})"
                                class="shrink-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all active:scale-95 cursor-pointer ${isSent ? 'wa-blast-resend-btn' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'}">
                                <i class="fab fa-whatsapp text-xs"></i>
                                <span>${isSent ? 'Ulang' : 'Kirim'}</span>
                            </button>
                        </div>
                    `;
                }).join('');
            }
        }

        updateWaBlastFooterBtnState();
    }

    function openManifestWaBlastModal(blastId) {
        const group = manifestWaBlastGroups[blastId];
        if (!group) {
            if (typeof showMessage === 'function') showMessage('Data manifest armada tidak ditemukan, silakan muat ulang.', 'warning');
            return;
        }
        activeWaBlastId = blastId;

        const timeBadge = document.getElementById('waBlastTimeBadge');
        const subtitle = document.getElementById('waBlastSubtitle');
        const extraInput = document.getElementById('waBlastExtraNote');
        const customTa = document.getElementById('waBlastCustomTemplate');

        if (timeBadge) timeBadge.textContent = group.waktu || '-';
        if (subtitle) subtitle.textContent = `${group.armadaName || '-'} • ${group.formattedDate || group.dateTravel || '-'}`;
        if (extraInput) extraInput.value = '';
        if (customTa && !customTa.value) {
            try {
                customTa.value = localStorage.getItem(WA_BLAST_CUSTOM_TPL_KEY) || WA_BLAST_PRESET_TEMPLATES.kustom;
            } catch (e) {
                customTa.value = WA_BLAST_PRESET_TEMPLATES.kustom;
            }
        }

        toggleWaBlastPreview(false);
        setWaBlastPreset(activeWaBlastPreset || 'pengingat');

        const modal = document.getElementById('manifestWaBlastModal');
        const inner = document.getElementById('manifestWaBlastModalInner');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => {
                if (inner) {
                    inner.classList.remove('translate-y-6', 'sm:scale-95', 'opacity-0');
                    inner.classList.add('translate-y-0', 'sm:scale-100', 'opacity-100');
                }
            }, 15);
        }
    }
    window.openManifestWaBlastModal = openManifestWaBlastModal;

    function closeManifestWaBlastModal() {
        const modal = document.getElementById('manifestWaBlastModal');
        const inner = document.getElementById('manifestWaBlastModalInner');
        if (waBlastCooldownTimer) {
            clearInterval(waBlastCooldownTimer);
            waBlastCooldownTimer = null;
        }
        if (inner) {
            inner.classList.remove('translate-y-0', 'sm:scale-100', 'opacity-100');
            inner.classList.add('translate-y-6', 'sm:scale-95', 'opacity-0');
        }
        setTimeout(() => {
            if (modal) {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        }, 200);
    }
    window.closeManifestWaBlastModal = closeManifestWaBlastModal;

    function sendWaBlastRecipientByIndex(idx) {
        const group = activeWaBlastId ? manifestWaBlastGroups[activeWaBlastId] : null;
        if (!group) return;
        const { recipients } = buildWaBlastRecipients(group);
        const rec = recipients[idx];
        if (!rec || !rec.isValidPhone) return;

        const msg = buildPersonalizedWaMessage(group, rec, idx);
        const waUrl = `https://wa.me/${rec.waNumber}?text=${encodeURIComponent(msg)}`;
        window.open(waUrl, '_blank', 'noopener,noreferrer');

        const store = loadWaBlastSentStore();
        store[makeWaBlastSentKey(group, rec.waNumber)] = Date.now();
        saveWaBlastSentStore(store);

        startWaBlastCooldown();
        renderTodayTable();
        // Re-bind activeWaBlastId in case renderTodayTable rebuilt group keys in the same order
        const updatedEntry = Object.values(manifestWaBlastGroups).find(
            g => g.dateTravel === group.dateTravel && g.waktu === group.waktu && g.armadaName === group.armadaName
        );
        if (updatedEntry) activeWaBlastId = updatedEntry.blastId;
        renderManifestWaBlastModalBody();
    }
    window.sendWaBlastRecipientByIndex = sendWaBlastRecipientByIndex;

    function toggleWaBlastSentByIndex(idx) {
        const group = activeWaBlastId ? manifestWaBlastGroups[activeWaBlastId] : null;
        if (!group) return;
        const { recipients } = buildWaBlastRecipients(group);
        const rec = recipients[idx];
        if (!rec || !rec.isValidPhone) return;

        const store = loadWaBlastSentStore();
        const key = makeWaBlastSentKey(group, rec.waNumber);
        if (store[key]) delete store[key];
        else store[key] = Date.now();
        saveWaBlastSentStore(store);

        renderTodayTable();
        const updatedEntry = Object.values(manifestWaBlastGroups).find(
            g => g.dateTravel === group.dateTravel && g.waktu === group.waktu && g.armadaName === group.armadaName
        );
        if (updatedEntry) activeWaBlastId = updatedEntry.blastId;
        renderManifestWaBlastModalBody();
    }
    window.toggleWaBlastSentByIndex = toggleWaBlastSentByIndex;

    function sendNextWaBlastRecipient() {
        if (Date.now() < waBlastCooldownUntil) return;
        const group = activeWaBlastId ? manifestWaBlastGroups[activeWaBlastId] : null;
        if (!group) return;
        const { recipients } = buildWaBlastRecipients(group);
        const store = loadWaBlastSentStore();
        const nextIdx = recipients.findIndex(r => r.isValidPhone && !store[makeWaBlastSentKey(group, r.waNumber)]);
        if (nextIdx === -1) {
            closeManifestWaBlastModal();
            return;
        }
        sendWaBlastRecipientByIndex(nextIdx);
    }
    window.sendNextWaBlastRecipient = sendNextWaBlastRecipient;

    function resetCurrentArmadaWaBlastStatus() {
        const group = activeWaBlastId ? manifestWaBlastGroups[activeWaBlastId] : null;
        if (!group) return;
        const { recipients } = buildWaBlastRecipients(group);
        const store = loadWaBlastSentStore();
        recipients.forEach(r => {
            if (r.isValidPhone) delete store[makeWaBlastSentKey(group, r.waNumber)];
        });
        saveWaBlastSentStore(store);
        waBlastCooldownUntil = 0;

        renderTodayTable();
        const updatedEntry = Object.values(manifestWaBlastGroups).find(
            g => g.dateTravel === group.dateTravel && g.waktu === group.waktu && g.armadaName === group.armadaName
        );
        if (updatedEntry) activeWaBlastId = updatedEntry.blastId;
        renderManifestWaBlastModalBody();
    }
    window.resetCurrentArmadaWaBlastStatus = resetCurrentArmadaWaBlastStatus;

    // ========================================
    // REQUEST PESANAN
    // ========================================
    // ========================================
    // NOTIFICATIONS SYSTEM (REQUEST PESANAN BARU)
    // ========================================
    function updateNotifications() {
        const allBookings = getBookings().slice();
        const requests = allBookings.filter(b => b.status === 'waiting_payment' || b.status === 'Belum ACC' || b.status === 'BELUM ACC' || b.status === 'WAITING');
        
        const badgeMobile = document.getElementById('notifBadgeMobile');
        const badgeDesktop = document.getElementById('notifBadgeDesktop');
        const modalBadge = document.getElementById('notifModalCountBadge');
        const listContainer = document.getElementById('notifListContainer');
        
        // Update Badges
        if (requests.length > 0) {
            if (badgeMobile) { badgeMobile.innerText = requests.length; badgeMobile.classList.remove('hidden'); }
            if (badgeDesktop) { badgeDesktop.innerText = requests.length; badgeDesktop.classList.remove('hidden'); }
            if (modalBadge) { modalBadge.innerText = `${requests.length} Request`; modalBadge.classList.remove('hidden'); }
        } else {
            if (badgeMobile) badgeMobile.classList.add('hidden');
            if (badgeDesktop) badgeDesktop.classList.add('hidden');
            if (modalBadge) modalBadge.classList.add('hidden');
        }

        // Update Modal Content
        if (!listContainer) return;
        
        if (requests.length === 0) {
            listContainer.innerHTML = `
                <div class="py-12 sm:py-16 px-4 flex flex-col items-center justify-center text-center">
                    <div class="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-500 text-2xl sm:text-3xl mb-4 shadow-sm shadow-amber-500/10">
                        <i class="fas fa-clipboard-check"></i>
                    </div>
                    <h3 class="text-slate-800 font-black text-base uppercase tracking-tight mb-1">Semua Pesanan Bersih!</h3>
                    <p class="text-slate-400 text-xs font-semibold max-w-xs leading-relaxed">
                        Saat ini tidak ada request pesanan tiket baru yang butuh persetujuan. Pesanan baru dari pelanggan akan otomatis muncul di sini.
                    </p>
                    <div class="mt-5 inline-flex items-center gap-2 bg-emerald-50 text-emerald-700 text-[11px] font-black px-3.5 py-1.5 rounded-full border border-emerald-200/70">
                        <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block"></span>
                        <span>Sistem Monitoring Realtime Aktif</span>
                    </div>
                </div>
            `;
            return;
        }

        listContainer.innerHTML = requests.map(b => {
            const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
            const armadaName = armada ? armada.name : (b.jenisKendaraan || '-');
            const tujuan = armada ? armada.destination : (b.tujuan || '-');
            const totalNominal = parseInt(b.totalPrice) || parseInt(b.totalHarga) || 0;
            const rawHp = String(b.hp || b.nomorHp || '');
            const cleanHp = rawHp.replace(/[^0-9]/g, '').replace(/^0/, '62');
            const paymentName = b.pembayaran || b.metodeBayar || 'Transfer';
            
            return `
            <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-md transition-all p-4 sm:p-5 flex flex-col gap-3.5 relative overflow-hidden group">
                <!-- Accent Line -->
                <div class="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600"></div>

                <!-- Header: Status, Booking ID, Date -->
                <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="bg-amber-100 text-amber-900 text-[10px] font-black px-2.5 py-0.5 rounded-md uppercase tracking-wider flex items-center gap-1">
                            <i class="fas fa-clock text-amber-600 text-[9px]"></i> MENUNGGU ACC
                        </span>
                        <span class="text-xs font-black text-slate-800 font-mono tracking-wider bg-slate-100 px-2.5 py-0.5 rounded-md">
                            ${b.bookingId}
                        </span>
                    </div>
                    <span class="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <i class="far fa-calendar-alt"></i> ${b.dateTravel || b.tanggalPemberangkatan || '-'}
                    </span>
                </div>

                <!-- Passenger & Travel Info -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                    <!-- Pemesan -->
                    <div class="space-y-1">
                        <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Data Pemesan</span>
                        <h4 class="font-black text-slate-900 text-sm uppercase tracking-tight">${b.name}</h4>
                        <div class="flex items-center gap-1.5 pt-0.5">
                            ${cleanHp ? `
                                <a href="https://wa.me/${cleanHp}" target="_blank" class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-md transition-colors" title="Chat WhatsApp Pemesan">
                                    <i class="fab fa-whatsapp"></i> ${rawHp}
                                </a>
                            ` : `<span class="text-xs text-slate-400">-</span>`}
                        </div>
                        ${(b.alamat && b.alamat !== '-') ? `
                            <p class="text-[10px] text-slate-500 font-semibold truncate flex items-center gap-1 pt-0.5">
                                <i class="fas fa-map-marker-alt text-slate-400 text-[9px]"></i> ${b.alamat}
                            </p>
                        ` : ''}
                    </div>

                    <!-- Armada & Rute -->
                    <div class="space-y-1 sm:text-right">
                        <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Armada &amp; Rute</span>
                        <div class="font-black text-slate-900 text-sm uppercase flex items-center sm:justify-end gap-1.5">
                            <i class="fas fa-bus text-amber-500 text-xs"></i> <span>${armadaName}</span>
                        </div>
                        <p class="text-xs font-bold text-blue-900">
                            Ke: <span class="uppercase tracking-wide">${tujuan}</span>
                        </p>
                        <p class="text-[10px] font-bold text-slate-500">
                            ${b.waktu || '-'} • <span class="text-slate-800 font-black">${b.qty || b.jumlahPnp || 1} Penumpang</span>
                        </p>
                    </div>
                </div>

                <!-- Payment Details -->
                <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 flex items-center justify-between gap-3">
                    <div>
                        <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Pembayaran</span>
                        <span class="text-xs font-black text-slate-700 uppercase flex items-center gap-1 mt-0.5">
                            <i class="fas fa-wallet text-amber-500 text-[10px]"></i> ${paymentName}
                        </span>
                    </div>
                    <div class="text-right">
                        <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Total Tagihan</span>
                        <span class="text-sm sm:text-base font-black text-slate-900 tracking-tight text-emerald-600">
                            ${formatRupiah(totalNominal)}
                        </span>
                    </div>
                </div>

                <!-- Action Buttons -->
                <div class="flex items-center gap-2 pt-1">
                    <button onclick="openConfirmModal('${b.bookingId}')" class="flex-1 py-2.5 px-4 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 hover:to-emerald-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md shadow-emerald-600/20 hover:shadow-lg transition-all flex items-center justify-center gap-2 active:scale-95">
                        <i class="fas fa-check-circle"></i> <span>ACC Pesanan</span>
                    </button>
                    <button onclick="openDeleteModal('${b.bookingId}')" class="py-2.5 px-4 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-black text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-1.5 active:scale-95 border border-slate-200 hover:border-rose-200">
                        <i class="fas fa-times-circle"></i> <span>Tolak</span>
                    </button>
                </div>
            </div>`;
        }).join('');
    }

    function openNotifModal() {
        const modal = document.getElementById('notifModal');
        const inner = document.getElementById('notifModalInner');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    }

    function closeNotifModal() {
        const modal = document.getElementById('notifModal');
        const inner = document.getElementById('notifModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300);
    }

    // ========================================
    // DAFTAR PESANAN (with search and pagination)
    // ========================================
    let currentPagePesanan = 1;
    const itemsPerPagePesanan = 10;
    let filteredPesanan = [];

    function syncServerScopeUi(activeKey, labelHtml = '') {
        document.querySelectorAll('[data-server-scope]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.serverScope === activeKey);
        });
        const badge = document.getElementById('pesananServerScopeBadge');
        if (badge && labelHtml) badge.innerHTML = labelHtml;
    }

    window.applyServerBookingScope = async function(mode) {
        if (typeof window.fetchServerBookingsRange !== 'function') return;
        const fromInput = document.getElementById('pesananServerFrom');
        const toInput = document.getElementById('pesananServerTo');
        const today = new Date();
        let opts = {};
        let badgeHtml = '';

        if (mode === 'month') {
            const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
            const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
            const fStr = getLocalYYYYMMDD(firstDay);
            const tStr = getLocalYYYYMMDD(lastDay);
            if (fromInput) fromInput.value = fStr;
            if (toInput) toInput.value = tStr;
            opts = { from: fStr, to: tStr };
            badgeHtml = '<i class="fas fa-calendar-check text-amber-600 mr-1"></i>Bulan Ini';
        } else if (mode === '30d') {
            const d30 = new Date(today);
            d30.setDate(today.getDate() - 30);
            const fStr = getLocalYYYYMMDD(d30);
            const tStr = getLocalYYYYMMDD(today);
            if (fromInput) fromInput.value = fStr;
            if (toInput) toInput.value = tStr;
            opts = { from: fStr, to: tStr };
            badgeHtml = '<i class="fas fa-clock text-amber-600 mr-1"></i>30 Hari Terakhir';
        } else if (mode === 'all') {
            if (fromInput) fromInput.value = '';
            if (toInput) toInput.value = '';
            opts = { scope: 'all' };
            badgeHtml = '<i class="fas fa-archive text-amber-600 mr-1"></i>Semua Arsip Database';
        } else {
            if (fromInput) fromInput.value = '';
            if (toInput) toInput.value = '';
            opts = { scope: 'active' };
            badgeHtml = '<i class="fas fa-bolt text-amber-600 mr-1"></i>Data Aktif &amp; Tahun Ini';
        }

        syncServerScopeUi(mode, '<i class="fas fa-spinner fa-spin mr-1"></i>Memuat Server...');
        await window.fetchServerBookingsRange(opts);
        syncServerScopeUi(mode, badgeHtml);
        renderAll();
    };

    window.applyCustomServerBookingRange = async function() {
        if (typeof window.fetchServerBookingsRange !== 'function') return;
        const fromVal = document.getElementById('pesananServerFrom')?.value || '';
        const toVal = document.getElementById('pesananServerTo')?.value || '';
        if (!fromVal && !toVal) {
            return window.applyServerBookingScope('active');
        }
        syncServerScopeUi('custom', '<i class="fas fa-spinner fa-spin mr-1"></i>Memfilter Server...');
        await window.fetchServerBookingsRange({ from: fromVal, to: toVal });
        const label = `${fromVal || '...'} s/d ${toVal || '...'}`;
        syncServerScopeUi('custom', `<i class="fas fa-filter text-amber-600 mr-1"></i>${label}`);
        renderPesanan(true);
    };

    window.resetPesananFilters = async function() {
        const sEl = document.getElementById('pesananSearch');
        if (sEl) sEl.value = '';
        if (window.__currentBookingScope !== 'active' || window.__currentBookingRange?.from || window.__currentBookingRange?.to) {
            await window.applyServerBookingScope('active');
        } else {
            renderPesanan(true);
        }
    };

    function renderPesanan(resetPage = false) {
        if (resetPage) currentPagePesanan = 1;

        const query = (document.getElementById('pesananSearch')?.value || '').toLowerCase().trim();
        let allBookings = getBookings().filter(b => (b.status === 'paid' || String(b.status).toUpperCase() === 'LUNAS' || String(b.status).toUpperCase() === 'ACC' || String(b.status).toUpperCase() === 'BELUM LUNAS'));

        if (query) {
            allBookings = allBookings.filter(b => {
                return String(b.bookingId || '').toLowerCase().includes(query) ||
                       String(b.name || '').toLowerCase().includes(query) ||
                       String(b.alamat || '').toLowerCase().includes(query) ||
                       String(b.dateTravel || '').toLowerCase().includes(query);
            });
        }

        filteredPesanan = allBookings;

        const totalPages = Math.ceil(allBookings.length / itemsPerPagePesanan) || 1;
        if (currentPagePesanan > totalPages) currentPagePesanan = totalPages;

        const startIndex = (currentPagePesanan - 1) * itemsPerPagePesanan;
        const paginatedBookings = allBookings.slice(startIndex, startIndex + itemsPerPagePesanan);

        const tbody = document.getElementById('pesananTableBody');
        if (!tbody) return;

        tbody.innerHTML = paginatedBookings.length ? paginatedBookings.map(b => buildBookingRow(b, false)).join('') :
            '<tr><td colspan="4" class="text-center text-xs font-bold text-slate-400 py-12 uppercase tracking-widest"><i class="fas fa-inbox text-3xl text-slate-300 block mb-2"></i>Tidak ada data pesanan</td></tr>';

        // Update Pagination UI
        const pageInfo = document.getElementById('pesananPageInfo');
        const btnPrev = document.getElementById('btnPrevPesanan');
        const btnNext = document.getElementById('btnNextPesanan');

        if (pageInfo) pageInfo.textContent = `Halaman ${currentPagePesanan} dari ${totalPages} (${allBookings.length} Total)`;
        if (btnPrev) btnPrev.disabled = currentPagePesanan === 1;
        if (btnNext) btnNext.disabled = currentPagePesanan === totalPages;
    }

    function changePagePesanan(delta) {
        currentPagePesanan += delta;
        renderPesanan(false);
    }

    // ========================================
    // BOOKING ROW BUILDER (HANYA ID TIKET, NAMA & ALAMAT - PRIORITAS HP)
    // ========================================
    function buildBookingRow(b, showAccBtn) {
        // Gunakan ID saja untuk onclick agar terhindar dari error parsing string
        const safeId = String(b.bookingId || b.id || '').replace(/'/g, "\\'");
        const rawName = String(b.name || b['Nama'] || b['NAMA'] || '-').trim();
        const rawAlamat = String(b.alamat || b['Alamat'] || b['ALAMAT'] || b.titikKumpul || '-').trim();
        const displayAlamat = (rawAlamat && rawAlamat !== '-') ? rawAlamat : '-';

        return `
        <tr class="border-b border-slate-100 hover:bg-amber-50/70 active:bg-amber-100/60 transition-colors cursor-pointer group" onclick="openBookingDetailModal('${safeId}', ${showAccBtn})">
            <td class="w-[32%] sm:w-[26%] py-3.5 px-3 sm:px-5 font-black text-xs sm:text-sm text-blue-900 font-mono tracking-tight whitespace-nowrap">
                <span class="inline-block bg-blue-50/90 text-blue-900 px-2 py-0.5 rounded-lg border border-blue-200/70 font-black shadow-2xs">
                    ${b.bookingId}
                </span>
            </td>
            <td class="w-[36%] sm:w-[36%] py-3.5 px-2 sm:px-4 font-black text-xs sm:text-sm text-slate-800 uppercase truncate" title="${rawName}">
                <span class="truncate block">${rawName}</span>
            </td>
            <td class="w-[24%] sm:w-[32%] py-3.5 px-2 sm:px-4 font-bold text-[11px] sm:text-xs text-slate-500 truncate" title="${displayAlamat}">
                <span class="truncate block ${displayAlamat === '-' ? 'text-slate-300' : 'text-slate-600'}">
                    ${displayAlamat}
                </span>
            </td>
            <td class="w-[8%] sm:w-[6%] py-3.5 px-1 sm:px-2 text-center text-slate-300 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all">
                <i class="fas fa-chevron-right text-[10px] sm:text-xs"></i>
            </td>
        </tr>`;
    }

    // ========================================
    // TOAST NOTIFIKASI & SALIN CLIPBOARD
    // ========================================
    window.showAdminToast = function(message, isSuccess = true) {
        const toast = document.getElementById('toast');
        const toastMessage = document.getElementById('toastMessage');
        const toastIcon = document.getElementById('toastIcon');
        if (!toast || !toastMessage) return;

        toastMessage.textContent = message;
        if (toastIcon) {
            toastIcon.innerHTML = isSuccess 
                ? '<i class="fas fa-check text-emerald-400"></i>' 
                : '<i class="fas fa-exclamation-triangle text-amber-400"></i>';
            toastIcon.className = isSuccess
                ? 'w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0'
                : 'w-8 h-8 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0';
        }

        toast.classList.remove('translate-y-24', 'opacity-0');
        toast.classList.add('translate-y-0', 'opacity-100');

        clearTimeout(window.__adminToastTimeout);
        window.__adminToastTimeout = setTimeout(() => {
            toast.classList.remove('translate-y-0', 'opacity-100');
            toast.classList.add('translate-y-24', 'opacity-0');
        }, 2200);
    };

    window.copyToClipboard = function(text, label = 'Teks', btnElement = null) {
        if (!text || text === '-' || text === 'undefined' || text === 'null') {
            window.showAdminToast(`${label} tidak tersedia`, false);
            return;
        }
        const cleanText = String(text).trim();

        const onSuccess = () => {
            window.showAdminToast(`${label} berhasil disalin!`);
            if (btnElement) {
                const originalHtml = btnElement.innerHTML;
                btnElement.innerHTML = '<i class="fas fa-check text-emerald-600"></i>';
                btnElement.classList.add('!bg-emerald-50', '!border-emerald-300');
                setTimeout(() => {
                    btnElement.innerHTML = originalHtml;
                    btnElement.classList.remove('!bg-emerald-50', '!border-emerald-300');
                }, 1400);
            }
        };

        const fallbackCopy = (str) => {
            try {
                const el = document.createElement('textarea');
                el.value = str;
                el.setAttribute('readonly', '');
                el.style.position = 'fixed';
                el.style.top = '0';
                el.style.left = '0';
                el.style.opacity = '0';
                document.body.appendChild(el);
                el.focus();
                el.select();
                const successful = document.execCommand('copy');
                document.body.removeChild(el);
                if (successful) {
                    onSuccess();
                } else {
                    throw new Error('execCommand returned false');
                }
            } catch (err) {
                console.warn('Fallback copy failed, prompt user:', err);
                window.prompt(`Salin ${label} secara manual:`, str);
            }
        };

        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(cleanText)
                .then(onSuccess)
                .catch(() => fallbackCopy(cleanText));
        } else {
            fallbackCopy(cleanText);
        }
    };

    // ========================================
    // BOOKING DETAIL MODAL & ON-CLICK ACTIONS
    // ========================================
    window.openBookingDetailModal = function(id, showAccBtn) {
        const allBookings = getBookings();
        const b = allBookings.find(x => String(x.bookingId) === String(id) || String(x.id) === String(id));
        if (!b) {
            console.error("Booking data not found for ID:", id);
            return;
        }
        const modal = document.getElementById('bookingDetailModal');
        const inner = document.getElementById('bookingDetailModalInner');
        const content = document.getElementById('bookingDetailContent');
        const actions = document.getElementById('bookingDetailActions');

        const isPaid = (b.status === 'paid' || String(b.status).toUpperCase() === 'LUNAS' || String(b.status).toUpperCase() === 'ACC');
        const badgeClass = isPaid ? 'bg-emerald-100 text-emerald-700 border border-emerald-300' : 'bg-amber-100 text-amber-700 border border-amber-300';
        const badgeText = isPaid ? 'LUNAS' : 'BELUM LUNAS';

        const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
        const armadaName = armada ? armada.name : (b.kendaraan || b['JENIS KENDARAAN'] || '-');
        const tujuan = armada ? armada.destination : (b.tujuan || '-');
        
        let rawKet = String(b.keterangan || b['Keterangan'] || b['KETERANGAN'] || '-');
        const mKet = rawKet.match(/Biaya Tambahan: (.*?) \((Rp[ \d.,]+)\)/);
        let ketTambahan = '';
        let nominalBiayaTambahan = 0;
        if (mKet) {
            ketTambahan = mKet[1].trim();
            nominalBiayaTambahan = parseInt(mKet[2].replace(/[^\d]/g, '')) || 0;
            rawKet = rawKet.replace(/,?\s*Biaya Tambahan:.*?$/, '').trim();
            if (!rawKet) rawKet = '-';
        }
        
        const savedTotal = parseInt(b.totalPrice) || 0;
        const expectedTotal = armada ? parseInt(armada.price) * (parseInt(b.qty) || 1) : 0;
        const total = savedTotal > 0 ? savedTotal : (expectedTotal + nominalBiayaTambahan);

        const bTicketId = b.bookingId || b.id || id;
        const bAlamat = b.alamat || b['ALAMAT'] || b['Alamat'] || b.titikKumpul || b['TITIK KUMPUL'] || '-';
        const bKursi = b.kursi || '-';
        const bQty = b.qty || b['JUMLAH PNP'] || 1;

        const formatHp = String(b.hp || b['NOMOR HP'] || "").replace(/[^0-9]/g, '').replace(/^0/, '62');
        const waLink = formatHp ? `https://wa.me/${formatHp}` : '';
        
        let biayaTambahanHtml = '';
        if (nominalBiayaTambahan > 0) {
            biayaTambahanHtml = `
                <div class="col-span-2 bg-amber-50 p-3 rounded-xl border border-amber-200 mt-1">
                    <p class="text-[10px] font-bold text-amber-600 uppercase tracking-widest mb-1">Biaya Tambahan</p>
                    <p class="font-bold text-amber-800 text-xs">${formatRupiah(nominalBiayaTambahan)} <span class="font-normal text-amber-600">(${ketTambahan})</span></p>
                </div>
            `;
        }

        content.innerHTML = `
            <div class="flex flex-col gap-2.5 sm:gap-3">
                <!-- Boarding Ticket Header Card -->
                <div class="bg-gradient-to-r from-blue-50 to-indigo-50/70 p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-blue-100/90 flex items-center justify-between gap-2 shadow-xs">
                    <div class="min-w-0 flex-1">
                        <p class="text-[9px] font-black text-blue-500 uppercase tracking-widest leading-none mb-1">KODE BOOKING / TIKET</p>
                        <div class="flex items-center gap-2 mt-0.5">
                            <span class="font-black text-blue-900 text-base sm:text-xl tracking-tight leading-none truncate select-all">${bTicketId}</span>
                            <button type="button" onclick="copyToClipboard('${bTicketId}', 'Kode Booking', this)" class="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-blue-100 text-blue-700 hover:text-blue-900 border border-blue-200/90 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all shadow-2xs active:scale-95 shrink-0 cursor-pointer" title="Salin Kode Booking">
                                <i class="far fa-copy text-xs"></i>
                                <span>Copy</span>
                            </button>
                        </div>
                    </div>
                    <span class="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-black uppercase tracking-wider shrink-0 ${badgeClass}">${badgeText}</span>
                </div>

                <!-- 2-Column Grid Info -->
                <div class="grid grid-cols-2 gap-2 sm:gap-3 text-xs">
                    <!-- Nama Penumpang -->
                    <div class="col-span-2 sm:col-span-1 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Nama Penumpang</p>
                        <p class="font-bold text-slate-800 uppercase text-xs sm:text-sm truncate select-all">${b.name || '-'}</p>
                    </div>

                    <!-- Nomor HP -->
                    <div class="col-span-2 sm:col-span-1 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Nomor HP</p>
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-bold text-slate-800 text-xs sm:text-sm truncate select-all">${b.hp || '-'}</span>
                            <div class="flex items-center gap-1.5 shrink-0">
                                ${b.hp && b.hp !== '-' ? `
                                <button type="button" onclick="copyToClipboard('${b.hp}', 'Nomor HP', this)" class="w-8 h-8 rounded-lg bg-white hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200/90 flex items-center justify-center text-xs shadow-2xs transition-all active:scale-95 cursor-pointer" title="Salin Nomor HP">
                                    <i class="far fa-copy"></i>
                                </button>
                                ` : ''}
                                ${formatHp ? `<a href="${waLink}" target="_blank" class="w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center text-base shadow-sm shadow-emerald-500/20 transition-all shrink-0" title="Chat WhatsApp"><i class="fab fa-whatsapp"></i></a>` : ''}
                            </div>
                        </div>
                    </div>

                    <!-- Alamat / Titik Jemput -->
                    <div class="col-span-2 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Alamat / Titik Jemput</p>
                        <p class="font-bold text-slate-700 text-xs sm:text-sm leading-snug">${bAlamat}</p>
                    </div>

                    <!-- Armada & Tujuan -->
                    <div class="col-span-2 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Armada & Rute Tujuan</p>
                        <p class="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-1.5 flex-wrap">
                            <span>${armadaName}</span>
                            <i class="fas fa-arrow-right text-[9px] text-blue-500"></i>
                            <span class="text-blue-600 font-extrabold uppercase">${tujuan}</span>
                        </p>
                    </div>

                    <!-- Tanggal & Jam -->
                    <div class="col-span-1 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Jadwal Berangkat</p>
                        <p class="font-bold text-slate-800 text-xs sm:text-sm truncate">${b.dateTravel || '-'}</p>
                        <p class="text-blue-600 font-black text-xs mt-0.5">${b.waktu || '-'}</p>
                    </div>

                    <!-- Kursi & Penumpang -->
                    <div class="col-span-1 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Kursi / PNP</p>
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-xs font-bold text-slate-500">Kursi:</span>
                            <div class="flex items-center gap-1 flex-wrap">
                                ${renderKursiBadges(bKursi)}
                            </div>
                        </div>
                        <p class="text-slate-600 font-bold text-[11px] mt-1"><i class="fas fa-users text-slate-400 text-[10px] mr-1"></i>${bQty} Orang</p>
                    </div>

                    <!-- Total Bayar -->
                    <div class="col-span-1 bg-amber-50/70 p-2.5 sm:p-3 rounded-xl border border-amber-200/80">
                        <p class="text-[9px] font-bold text-amber-600 uppercase tracking-widest mb-0.5">Total Bayar</p>
                        <p class="font-black text-orange-600 text-xs sm:text-base">${formatRupiah(total)}</p>
                    </div>

                    <!-- Metode Bayar -->
                    <div class="col-span-1 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Metode Bayar</p>
                        <p class="font-bold text-slate-800 text-xs sm:text-sm uppercase truncate">${b.pembayaran || '-'}</p>
                    </div>

                    <!-- Ruang Tunggu Check-In Card -->
                    <div class="col-span-2 ${b.checkInStatus === 'HADIR' ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50/60 border-amber-200'} p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <p class="text-[9px] font-black ${b.checkInStatus === 'HADIR' ? 'text-emerald-700' : 'text-amber-700'} uppercase tracking-widest">Status Ruang Tunggu</p>
                            <p class="font-extrabold text-xs text-slate-800 mt-0.5">
                                ${b.checkInStatus === 'HADIR'
                                    ? `<i class="fas fa-check-circle text-emerald-600 mr-1"></i>Sudah Tiba di Agen${formatCheckInWibShort(b.checkInAt) ? ' (' + formatCheckInWibShort(b.checkInAt) + ' WIB)' : ''}`
                                    : '<i class="fas fa-clock text-amber-600 mr-1"></i>Belum Tiba di Ruang Tunggu'}
                            </p>
                        </div>
                        <button type="button" onclick="togglePassengerCheckIn('${String(bTicketId).replace(/'/g, "\\'")}', event)"
                            class="px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 transition-all active:scale-95 cursor-pointer ${b.checkInStatus === 'HADIR' ? 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'}">
                            ${b.checkInStatus === 'HADIR' ? 'Batalkan' : 'Tandai Hadir'}
                        </button>
                    </div>

                    <!-- Keterangan jika ada -->
                    ${rawKet !== '-' ? `
                    <div class="col-span-2 bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-100">
                        <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-0.5">Keterangan</p>
                        <p class="font-bold text-slate-600 text-xs leading-snug">${rawKet}</p>
                    </div>` : ''}

                    ${biayaTambahanHtml}
                </div>
            </div>
        `;

        actions.innerHTML = `
            <div class="w-full flex flex-col gap-2.5">
                <div class="grid grid-cols-2 gap-2.5 w-full">
                    <!-- 1. E-TICKET -->
                    <button type="button" onclick="closeBookingDetailModal(); openETicket('${bTicketId}')" class="flex items-center justify-center gap-2 py-3 px-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl shadow-xs transition-all text-center min-h-[44px] select-none font-black text-xs uppercase tracking-wider">
                        <i class="fas fa-ticket-alt text-base text-indigo-200"></i>
                        <span>E-Ticket</span>
                    </button>

                    <!-- 2. EDIT -->
                    <button type="button" onclick="closeBookingDetailModal(); openEditBookingModal('${bTicketId}')" class="flex items-center justify-center gap-2 py-3 px-3 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-900 rounded-xl shadow-xs transition-all text-center min-h-[44px] select-none font-black text-xs uppercase tracking-wider">
                        <i class="fas fa-edit text-base text-amber-900"></i>
                        <span>Edit Pesanan</span>
                    </button>
                </div>

                <div class="flex justify-between items-center pt-2 border-t border-slate-200/70">
                    <button type="button" onclick="closeBookingDetailModal(); openDeleteModal('${bTicketId}')" class="text-red-500 hover:text-red-700 hover:bg-red-50 active:bg-red-100 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5">
                        <i class="fas fa-trash text-xs"></i> <span>Hapus</span>
                    </button>
                    <button type="button" onclick="closeBookingDetailModal()" class="bg-slate-200 hover:bg-slate-300 active:bg-slate-400 text-slate-700 px-4 py-1.5 rounded-lg text-xs font-bold transition-colors">
                        Tutup
                    </button>
                </div>
            </div>
        `;

        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    };

    window.closeBookingDetailModal = function() {
        const modal = document.getElementById('bookingDetailModal');
        const inner = document.getElementById('bookingDetailModalInner');
        if (!modal || !inner) return;
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300);
    };

    // Toggle Payment Status directly from Detail Pesanan
    window.toggleBookingPaymentStatus = async function(id) {
        const allBookings = getBookings();
        const b = allBookings.find(x => String(x.bookingId) === String(id) || String(x.id) === String(id));
        if (!b) {
            alert("Data pesanan tidak ditemukan.");
            return;
        }

        const isPaid = (b.status === 'paid' || String(b.status).toUpperCase() === 'LUNAS' || String(b.status).toUpperCase() === 'ACC');
        const newStatus = isPaid ? 'BELUM LUNAS' : 'LUNAS';

        if (typeof Swal !== 'undefined') {
            const result = await Swal.fire({
                title: isPaid ? 'Ubah ke Belum Lunas?' : 'Tandai Sebagai Lunas?',
                text: `Pesanan ${b.bookingId || b.id} (${b.name}) akan diubah statusnya menjadi ${newStatus}.`,
                icon: isPaid ? 'warning' : 'question',
                showCancelButton: true,
                confirmButtonColor: isPaid ? '#d97706' : '#10b981',
                cancelButtonColor: '#64748b',
                confirmButtonText: isPaid ? 'Ya, Jadikan Belum Lunas' : 'Ya, Tandai Lunas',
                cancelButtonText: 'Batal'
            });
            if (!result.isConfirmed) return;
        } else {
            if (!confirm(`Ubah status pembayaran pesanan ${b.bookingId || b.id} menjadi ${newStatus}?`)) return;
        }

        const overlay = document.getElementById('loadingOverlay');
        if (overlay) overlay.classList.remove('hidden');

        try {
            const payload = { 
                id_tiket: b.bookingId || b.id, 
                status: newStatus, 
                pembayaran: newStatus 
            };
            const res = await postToSheets('updateStatus', payload);

            if (res && res.status === "success") {
                const bIndex = cachedBookings.findIndex(x => String(x.bookingId) === String(b.bookingId || b.id) || String(x.id) === String(b.bookingId || b.id));
                if (bIndex !== -1) {
                    cachedBookings[bIndex].status = (newStatus === 'LUNAS' ? 'paid' : 'BELUM LUNAS');
                    cachedBookings[bIndex].pembayaran = newStatus;
                    localStorage.setItem("app_bookings", JSON.stringify(cachedBookings));
                }
                if (typeof showMessage === 'function') {
                    showMessage(`Status berhasil diubah menjadi ${newStatus}!`);
                }
                
                // Refresh modal if open
                const detailModal = document.getElementById('bookingDetailModal');
                if (detailModal && !detailModal.classList.contains('hidden')) {
                    openBookingDetailModal(b.bookingId || b.id);
                }
                
                // Re-render views
                if (typeof renderTodayTable === 'function') renderTodayTable();
                if (typeof renderPesanan === 'function') renderPesanan();
                if (typeof updateNotifications === 'function') updateNotifications();
            } else {
                alert('Gagal update status: ' + (res ? res.message : 'Unknown error'));
            }
        } catch (e) {
            console.error(e);
            alert('Terjadi kesalahan koneksi saat update status.');
        } finally {
            if (overlay) overlay.classList.add('hidden');
        }
    };


    let activeDeleteId = null;

    function openDeleteModal(id) {
        activeDeleteId = id;
        
        let displayName = id;
        try {
            const allB = getBookings();
            const b = allB.find(x => String(x.bookingId) === String(id) || String(x.id) === String(id));
            if (b) {
                const pName = b.name || b.NAMA || 'Tanpa Nama';
                const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
                const aName = armada ? armada.name : (b.kendaraan || b['JENIS KENDARAAN'] || '-');
                displayName = pName.toUpperCase() + ' (' + aName.toUpperCase() + ')';
            }
        } catch(e) {}
        
        document.getElementById('deleteId').textContent = displayName;
        
        const modal = document.getElementById('deleteModal');
        const inner = document.getElementById('deleteModalInner');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    }

    function closeDeleteModal() {
        const modal = document.getElementById('deleteModal');
        const inner = document.getElementById('deleteModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            activeDeleteId = null;
        }, 300);
    }

    async function executeDelete() {
        if (!activeDeleteId) return;
        const btn = document.getElementById('btnExecuteDelete');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> PROSES...'; btn.disabled = true;

        try {
            const res = await postToSheets('deleteBooking', { id_tiket: activeDeleteId });
            if (res.status === 'success') {
                showMessage('Pesanan ' + activeDeleteId + ' berhasil dihapus.');
                refreshData();
                closeDeleteModal();
            } else {
                showMessage('Gagal menghapus pesanan!', true);
            }
        } catch (e) {
            console.error(e);
            showMessage('Terjadi kesalahan jaringan.', true);
        }
        
        btn.innerText = 'HAPUS'; btn.disabled = false;
    }

    // ========================================
    // DAFTAR ARMADA
    // ========================================
    window.toggleArmada = function(index) {
        const rows = document.querySelectorAll('.armada-group-' + index);
        rows.forEach(row => row.classList.toggle('hidden'));
        
        const isHidden = rows.length > 0 && rows[0].classList.contains('hidden');
        const icon = document.getElementById('icon-armada-' + index);
        if (icon) {
            icon.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
        }
        const iconMob = document.getElementById('icon-armada-mob-' + index);
        if (iconMob) {
            iconMob.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
        }
    };

    window.handleSearchArmadaInput = function() {
        const input = document.getElementById('searchArmadaInput');
        const clearBtn = document.getElementById('clearSearchArmadaBtn');
        if (clearBtn && input) {
            if (input.value.trim().length > 0) {
                clearBtn.classList.remove('hidden');
            } else {
                clearBtn.classList.add('hidden');
            }
        }
        renderArmada();
    };

    function renderArmada() {
        let armadas = getArmadas();
        
        // Filter by Search
        const searchInput = document.getElementById('searchArmadaInput');
        const clearBtn = document.getElementById('clearSearchArmadaBtn');
        let isSearching = false;
        if (searchInput && searchInput.value.trim() !== '') {
            isSearching = true;
            if (clearBtn) clearBtn.classList.remove('hidden');
            const query = searchInput.value.toLowerCase().trim();
            armadas = armadas.filter(a => 
                (a.name && a.name.toLowerCase().includes(query)) || 
                (a.destination && a.destination.toLowerCase().includes(query)) ||
                (a.id && a.id.toLowerCase().includes(query)) ||
                (a.tipeArmada && a.tipeArmada.toLowerCase().includes(query))
            );
        } else {
            if (clearBtn) clearBtn.classList.add('hidden');
        }

        const tbody = document.getElementById('armadaTableBody');
        const mobileContainer = document.getElementById('armadaMobileContainer');

        if (!armadas.length) {
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" class="text-center text-sm text-slate-400 font-bold py-8 italic uppercase tracking-widest">Belum ada data armada</td></tr>';
            }
            if (mobileContainer) {
                mobileContainer.innerHTML = `
                    <div class="bg-white rounded-2xl border border-slate-200/90 p-8 text-center shadow-xs">
                        <div class="w-12 h-12 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3 text-lg">
                            <i class="fas fa-bus"></i>
                        </div>
                        <h4 class="font-black text-sm text-slate-700 uppercase tracking-wider">Tidak Ada Armada</h4>
                        <p class="text-xs text-slate-400 mt-1">${isSearching ? 'Tidak ditemukan data yang cocok dengan kata kunci pencarian.' : 'Belum ada data armada yang tersimpan.'}</p>
                    </div>
                `;
            }
            return;
        }

        const groups = {};
        armadas.forEach(a => {
            const key = (a.name || 'UNKNOWN').toUpperCase();
            if (!groups[key]) groups[key] = [];
            groups[key].push(a);
        });

        const sortedKeys = Object.keys(groups).sort();
        let tableHtml = '';
        let mobileHtml = '';

        sortedKeys.forEach((key, index) => {
            // If searching, automatically expand the results
            const hiddenClass = isSearching ? '' : 'hidden';
            const iconRotate = isSearching ? 'rotate(180deg)' : 'rotate(0deg)';

            const rutes = groups[key];
            const firstA = rutes[0] || {};
            const poTipe = firstA.tipeArmada || 'Bus Besar';
            const poDenah = firstA.denahId && typeof getDenah === 'function' ? getDenah(firstA.denahId) : null;
            const poSeat = poDenah?.totalKursi || firstA.capacity || 40;
            const poProf = typeof getPoProfile === 'function' ? getPoProfile(key) : null;
            const poImg = poProf?.image || 'damri.webp';
            const poKomisiBadgeText = typeof formatPoCommissionBadgeText === 'function' ? formatPoCommissionBadgeText(key) : '10%';
            const poTagline = poProf?.tagline ? `<span class="hidden md:inline-block text-[10px] font-bold text-slate-500 italic bg-white/80 px-2 py-0.5 rounded-md border border-slate-200">${poProf.tagline}</span>` : '';

            // --- 1. Desktop Table Row HTML ---
            tableHtml += `
                <tr class="cursor-pointer bg-blue-50/80 hover:bg-blue-100/90 transition-colors border-b border-blue-200" onclick="toggleArmada('${index}')">
                    <td colspan="5" class="px-3 sm:px-4 py-3">
                        <div class="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                            <div class="flex items-center gap-2.5 flex-wrap">
                                <img src="${poImg}" alt="${key}" class="w-9 h-9 rounded-xl object-cover border border-amber-300 shadow-2xs shrink-0" onerror="this.src='damri.webp'">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <span class="font-black text-sm sm:text-base text-blue-900 uppercase">${key}</span>
                                    <span class="text-[10px] font-extrabold text-amber-800 bg-amber-100/80 border border-amber-300 px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-2xs">
                                        <i class="fas fa-shuttle-van text-[9px] text-amber-600"></i> ${poTipe} • ${poSeat} Kursi
                                    </span>
                                    <span class="text-[10px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-2xs" title="Aturan Komisi Agen untuk PO ${key}">
                                        <i class="fas fa-coins text-[9px] text-emerald-600"></i> Komisi: ${poKomisiBadgeText}
                                    </span>
                                    <span class="text-[10px] font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded-md">${rutes.length} Rute</span>
                                    ${poTagline}
                                </div>
                            </div>
                            <div class="flex items-center gap-2 shrink-0">
                                <button type="button" onclick="event.stopPropagation(); openEditPoModal('${key}')" class="px-2.5 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-900 text-[10px] font-black rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95" title="Kelola informasi PO, komisi, foto armada & tipe bus ${key}">
                                    <i class="fas fa-sliders-h"></i> Kelola PO &amp; Komisi
                                </button>
                                <i class="fas fa-chevron-down text-blue-600 text-xs transition-transform duration-300 ml-1" id="icon-armada-${index}" style="transform: ${iconRotate};"></i>
                            </div>
                        </div>
                    </td>
                </tr>
            `;

            // --- 2. Mobile Card Items for this PO ---
            let mobileRoutesHtml = '';

            groups[key].forEach(a => {
                const isAct = a.isActive !== false;

                // Desktop Route Row
                tableHtml += `
                    <tr class="armada-group-${index} ${hiddenClass} hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0">
                        <td class="pl-8"><span class="font-black text-[10px] text-slate-400">${a.id}</span></td>
                        <td>
                            <div class="font-bold text-sm text-slate-800 uppercase">${a.name}</div>
                            <div class="flex items-center gap-1.5 mt-0.5">
                                <span class="text-[9px] bg-slate-100 text-slate-600 font-extrabold px-1.5 py-0.5 rounded">${a.tipeArmada || 'Bus Besar'}</span>
                                <span class="text-[9px] bg-amber-50 text-amber-700 font-extrabold px-1.5 py-0.5 rounded">${a.capacity} Kursi</span>
                            </div>
                        </td>
                        <td><span class="font-bold text-sm text-slate-800 uppercase">${a.destination}</span></td>
                        <td class="text-right"><p class="font-black text-sm text-slate-800">${formatRupiah(a.price)}</p><p class="text-[11px] text-blue-500 font-bold mt-1"><i class="far fa-clock mr-1"></i>${a.time}</p></td>
                        <td class="text-center">
                            <div class="flex gap-1 justify-center">
                                <button onclick="toggleArmadaStatusAPI('${a.id}', ${!isAct})" class="${isAct ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-slate-400 hover:bg-slate-500'} text-white w-7 h-7 flex items-center justify-center rounded-lg text-xs shadow-sm transition-all mx-auto" title="${isAct ? 'Nonaktifkan Armada' : 'Aktifkan Armada'}"><i class="fas ${isAct ? 'fa-check' : 'fa-times'}"></i></button>
                                <button onclick="openEditArmadaModal('${a.id}')" class="bg-amber-500 hover:bg-amber-600 text-white w-7 h-7 flex items-center justify-center rounded-lg text-xs shadow-sm transition-all mx-auto" title="Edit Armada"><i class="fas fa-edit"></i></button>
                                <button onclick="openDeleteArmadaModal('${a.id}')" class="bg-red-500 hover:bg-red-600 text-white w-7 h-7 flex items-center justify-center rounded-lg text-xs shadow-sm transition-all mx-auto" title="Hapus Armada"><i class="fas fa-trash"></i></button>
                            </div>
                        </td>
                    </tr>
                `;

                // Mobile Route Card
                mobileRoutesHtml += `
                    <div class="bg-white rounded-xl p-3 border border-slate-200/90 shadow-2xs hover:border-amber-300 transition-all">
                        <div class="flex items-start justify-between gap-2">
                            <div class="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                                <span class="font-mono text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/80">#${a.id}</span>
                                <span class="font-black text-xs text-slate-800 uppercase tracking-tight truncate">${a.destination}</span>
                            </div>
                            <span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${isAct ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'}">
                                <span class="w-1.5 h-1.5 rounded-full ${isAct ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}"></span>
                                ${isAct ? 'Aktif' : 'Nonaktif'}
                            </span>
                        </div>

                        <div class="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <div>
                                <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Tarif Tiket</span>
                                <span class="font-black text-sm text-slate-900">${formatRupiah(a.price)}</span>
                            </div>
                            <div class="text-right">
                                <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Jam Berangkat</span>
                                <span class="text-xs font-bold text-blue-600 inline-flex items-center gap-1">
                                    <i class="far fa-clock text-[10px]"></i> ${a.time || '-'}
                                </span>
                            </div>
                        </div>

                        <div class="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5">
                            <button type="button" onclick="toggleArmadaStatusAPI('${a.id}', ${!isAct})" class="flex-1 py-1.5 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${isAct ? 'bg-slate-100 hover:bg-slate-200 text-slate-600' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'} active:scale-95">
                                <i class="fas ${isAct ? 'fa-pause' : 'fa-play'} text-[9px]"></i>
                                <span>${isAct ? 'Nonaktifkan' : 'Aktifkan'}</span>
                            </button>
                            <button type="button" onclick="openEditArmadaModal('${a.id}')" class="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all active:scale-95" title="Edit Rute">
                                <i class="fas fa-edit text-[10px]"></i>
                                <span>Edit</span>
                            </button>
                            <button type="button" onclick="openDeleteArmadaModal('${a.id}')" class="w-8 h-7 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg text-xs flex items-center justify-center transition-all shrink-0 active:scale-95" title="Hapus Rute">
                                <i class="fas fa-trash text-[10px]"></i>
                            </button>
                        </div>
                    </div>
                `;
            });

            // Mobile PO Card Container
            mobileHtml += `
                <div class="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden transition-all">
                    <!-- PO Header (Clickable Accordion) -->
                    <div class="p-3.5 bg-gradient-to-r from-blue-50/70 to-indigo-50/40 cursor-pointer select-none" onclick="toggleArmada('${index}')">
                        <div class="flex items-start gap-3">
                            <img src="${poImg}" alt="${key}" class="w-12 h-12 rounded-xl object-cover border border-amber-300 shadow-2xs shrink-0 mt-0.5" onerror="this.src='damri.webp'">
                            <div class="flex-1 min-w-0">
                                <div class="flex items-center justify-between gap-1.5">
                                    <h3 class="font-black text-sm text-slate-900 uppercase tracking-tight truncate">${key}</h3>
                                    <span class="inline-flex items-center text-[10px] font-black text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-full shrink-0">
                                        ${rutes.length} Rute
                                    </span>
                                </div>
                                <div class="flex items-center gap-1.5 flex-wrap mt-1">
                                    <span class="text-[10px] font-bold text-slate-600 bg-white/90 border border-slate-200/70 px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-2xs">
                                        <i class="fas fa-bus text-[9px] text-amber-500"></i> ${poTipe}
                                    </span>
                                    <span class="text-[10px] font-bold text-slate-600 bg-white/90 border border-slate-200/70 px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-2xs">
                                        <i class="fas fa-chair text-[9px] text-slate-400"></i> ${poSeat} Kursi
                                    </span>
                                    <span class="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg flex items-center gap-1 shadow-2xs">
                                        <i class="fas fa-coins text-[9px] text-emerald-600"></i> ${poKomisiBadgeText}
                                    </span>
                                </div>
                                ${poProf?.tagline ? `<p class="text-[10px] font-medium text-slate-400 italic mt-1 line-clamp-1">${poProf.tagline}</p>` : ''}
                            </div>
                        </div>

                        <!-- Action & Toggle Indicator -->
                        <div class="mt-3 pt-2.5 border-t border-blue-100/80 flex items-center justify-between gap-2">
                            <button type="button" onclick="event.stopPropagation(); openEditPoModal('${key}')" class="px-2.5 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 text-slate-950 text-[10px] font-black uppercase tracking-wider rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95">
                                <i class="fas fa-sliders-h text-[10px]"></i> Kelola PO &amp; Komisi
                            </button>
                            <div class="flex items-center gap-1.5 text-xs font-black text-blue-600 bg-white/90 border border-blue-200/80 px-2.5 py-1.5 rounded-xl shadow-2xs">
                                <span class="text-[10px] uppercase tracking-wider">Rute</span>
                                <i class="fas fa-chevron-down text-[10px] transition-transform duration-300" id="icon-armada-mob-${index}" style="transform: ${iconRotate};"></i>
                            </div>
                        </div>
                    </div>

                    <!-- Collapsible Routes -->
                    <div class="armada-group-${index} ${hiddenClass} bg-slate-50/60 p-2.5 border-t border-slate-100 space-y-2">
                        ${mobileRoutesHtml}
                    </div>
                </div>
            `;
        });

        if (tbody) tbody.innerHTML = tableHtml;
        if (mobileContainer) mobileContainer.innerHTML = mobileHtml;
    }

    // ========================================
    // LAPORAN & EXPORT
    // ========================================
    
    let activeDeleteArmadaId = null;

    function openDeleteArmadaModal(id) {
        activeDeleteArmadaId = id;
        document.getElementById('deleteArmadaId').textContent = id;
        const modal = document.getElementById('deleteArmadaModal');
        const inner = document.getElementById('deleteArmadaModalInner');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    }

    // ========================================
    // HARGA KHUSUS
    // ========================================
    
    window.openHargaKhususModal = function() {
        const armadas = getArmadas();
        const names = [...new Set(armadas.map(a => a.name))].sort();
        
        const sel = document.getElementById('hkPilihArmada');
        sel.innerHTML = '<option value="">-- Pilih Armada --</option>';
        names.forEach(n => {
            sel.innerHTML += `<option value="${n}">${n}</option>`;
        });
        
        document.getElementById('hkRuteContainer').innerHTML = '<p class="text-xs text-slate-400 font-bold italic text-center py-2">Silakan pilih armada terlebih dahulu</p>';
        document.getElementById('hkTanggalAwal').value = '';
        document.getElementById('hkTanggalAkhir').value = '';
        document.getElementById('hkHargaBaru').value = '';
        
        renderHargaKhususTable();
        
        const modal = document.getElementById('hargaKhususModal');
        const inner = document.getElementById('hargaKhususModalInner');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    };

    window.closeHargaKhususModal = function() {
        const modal = document.getElementById('hargaKhususModal');
        const inner = document.getElementById('hargaKhususModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.remove('flex');
            modal.classList.add('hidden');
        }, 300);
    };

    window.hkOnArmadaChange = function() {
        const armadaName = document.getElementById('hkPilihArmada').value;
        const container = document.getElementById('hkRuteContainer');
        if (!armadaName) {
            container.innerHTML = '<p class="text-xs text-slate-400 font-bold italic text-center py-2">Silakan pilih armada terlebih dahulu</p>';
            return;
        }
        
        const armadas = getArmadas();
        const dests = [...new Set(armadas.filter(a => a.name === armadaName).map(a => a.destination))].sort();
        
        if (dests.length === 0) {
            container.innerHTML = '<p class="text-xs text-slate-400 font-bold italic text-center py-2">Tidak ada rute ditemukan</p>';
            return;
        }
        
        let html = `
            <div class="flex items-center mb-2 pb-2 border-b border-slate-100">
                <input type="checkbox" id="hkCheckAll" class="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500" onchange="hkToggleAllRute(this.checked)">
                <label for="hkCheckAll" class="ml-2 text-xs font-black text-slate-700 uppercase cursor-pointer">Pilih Semua Rute</label>
            </div>
            <div class="space-y-2 pl-1">
        `;
        dests.forEach((d, idx) => {
            html += `
                <div class="flex items-center">
                    <input type="checkbox" id="hkRute_${idx}" value="${d}" class="hk-rute-checkbox w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500" onchange="hkCheckRuteState()">
                    <label for="hkRute_${idx}" class="ml-2 text-[10px] font-bold text-slate-600 uppercase cursor-pointer">${d}</label>
                </div>
            `;
        });
        html += `</div>`;
        container.innerHTML = html;
    };

    window.hkToggleAllRute = function(isChecked) {
        const checkboxes = document.querySelectorAll('.hk-rute-checkbox');
        checkboxes.forEach(cb => cb.checked = isChecked);
    };

    window.hkCheckRuteState = function() {
        const checkboxes = document.querySelectorAll('.hk-rute-checkbox');
        const allChecked = Array.from(checkboxes).every(cb => cb.checked);
        document.getElementById('hkCheckAll').checked = allChecked;
    };

    async function fetchAllHargaKhusus() {
        try {
            const res = await fetch('/api?action=getHargaKhusus', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('adminToken')}` }
            });
            const data = await res.json();
            if (data.status === 'success') {
                return data.data;
            }
        } catch(e) {}
        return [];
    }

    window.toggleHkGroup = function(index) {
        const rows = document.querySelectorAll(`.hk-group-${index}`);
        const icon = document.getElementById(`icon-hk-${index}`);
        if(rows.length === 0) return;
        
        let isHidden = rows[0].classList.contains('hidden');
        rows.forEach(r => {
            if(isHidden) r.classList.remove('hidden');
            else r.classList.add('hidden');
        });
        if(isHidden) icon.style.transform = 'rotate(180deg)';
        else icon.style.transform = 'rotate(0deg)';
    };

    window.hkToggleGroupCheckbox = function(groupKey, isChecked) {
        const checkboxes = document.querySelectorAll(`.hk-del-cb[data-group="${groupKey}"]`);
        checkboxes.forEach(cb => cb.checked = isChecked);
    };

    window.hkCheckGroupState = function(groupKey) {
        const checkboxes = document.querySelectorAll(`.hk-del-cb[data-group="${groupKey}"]`);
        const allChecked = Array.from(checkboxes).every(cb => cb.checked);
        const groupCb = document.getElementById(`hkGroupCb_${groupKey}`);
        if(groupCb) groupCb.checked = allChecked;
    };

    async function renderHargaKhususTable() {
        const container = document.getElementById('hkAturanAktifContainer');
        if(!container) return;
        container.innerHTML = '<p class="text-center py-4 text-xs italic text-slate-400">Loading...</p>';
        
        const hkList = await fetchAllHargaKhusus();
        
        if (hkList.length === 0) {
            container.innerHTML = '<p class="text-center py-4 text-xs italic text-slate-400">Belum ada harga khusus aktif</p>';
            return;
        }
        
        const armadas = getArmadas();
        
        // Group by Armada Name
        const groups = {};
        hkList.forEach(h => {
            const armadaInfo = armadas.find(a => String(a.id) === String(h.idArmada)) || { name: 'UNKNOWN', destination: 'UNKNOWN' };
            const key = armadaInfo.name;
            if(!groups[key]) groups[key] = [];
            groups[key].push({ ...h, armadaInfo });
        });
        
        let html = '';
        const sortedKeys = Object.keys(groups).sort();
        
        sortedKeys.forEach((key, index) => {
            const groupKey = key.replace(/\s+/g, '_');
            html += `
                <div class="border border-slate-200 rounded-xl overflow-hidden bg-white mb-3">
                    <!-- Header Group -->
                    <div class="bg-slate-50 px-4 py-3 flex items-center justify-between border-b border-slate-200">
                        <div class="flex items-center gap-3">
                            <input type="checkbox" id="hkGroupCb_${groupKey}" class="w-4 h-4 text-red-600 bg-white border-gray-300 rounded focus:ring-red-500" onchange="hkToggleGroupCheckbox('${groupKey}', this.checked)">
                            <div class="cursor-pointer flex items-center gap-2" onclick="toggleHkGroup('${index}')">
                                <i class="fas fa-bus text-blue-600"></i>
                                <span class="font-black text-[11px] text-blue-900 uppercase">${key}</span>
                                <span class="text-[9px] font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded-md">${groups[key].length} Aturan</span>
                            </div>
                        </div>
                        <div class="flex items-center gap-3">
                            <button onclick="deleteHargaKhususMassal('${groupKey}')" class="text-[9px] font-black uppercase tracking-widest text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 px-2 py-1 rounded transition-colors flex items-center gap-1">
                                <i class="fas fa-trash"></i> Hapus Terpilih
                            </button>
                            <i class="fas fa-chevron-down text-blue-600 transition-transform duration-300 cursor-pointer" id="icon-hk-${index}" onclick="toggleHkGroup('${index}')"></i>
                        </div>
                    </div>
                    <!-- Body Group -->
                    <table class="w-full text-left border-collapse">
                        <tbody class="divide-y divide-slate-100">
            `;
            groups[key].forEach(h => {
                const isSatuHari = h.tanggalAwal === h.tanggalAkhir;
                const periodeStr = isSatuHari ? h.tanggalAwal : `${h.tanggalAwal} <br/>s/d<br/> ${h.tanggalAkhir}`;
                html += `
                            <tr class="hk-group-${index} hidden hover:bg-slate-50 transition-colors">
                                <td class="py-2 px-4 w-10 text-center">
                                    <input type="checkbox" value="${h.id}" data-group="${groupKey}" class="hk-del-cb w-3.5 h-3.5 text-red-600 bg-gray-100 border-gray-300 rounded focus:ring-red-500" onchange="hkCheckGroupState('${groupKey}')">
                                </td>
                                <td class="py-2 px-2">
                                    <span class="block text-[9px] font-black text-slate-700 uppercase">${h.armadaInfo.destination}</span>
                                </td>
                                <td class="py-2 px-2 text-[9px] font-bold text-slate-500 leading-tight">${periodeStr}</td>
                                <td class="py-2 px-3 text-[10px] font-black text-emerald-600 text-right">${formatRupiah(parseInt(h.hargaBaru))}</td>
                            </tr>
                `;
            });
            html += `
                        </tbody>
                    </table>
                </div>
            `;
        });
        
        container.innerHTML = html;
    }

    window.saveHargaKhusus = async function() {
        const armadaName = document.getElementById('hkPilihArmada').value;
        const tglAwal = document.getElementById('hkTanggalAwal').value;
        const tglAkhir = document.getElementById('hkTanggalAkhir').value;
        const hargaBaru = document.getElementById('hkHargaBaru').value.replace(/\D/g, '');
        
        if (!armadaName) return showMessage('Silakan pilih armada', true);
        if (!tglAwal || !tglAkhir || !hargaBaru) return showMessage('Lengkapi rentang tanggal & harga baru', true);
        if (new Date(tglAwal) > new Date(tglAkhir)) return showMessage('Tanggal awal tidak boleh lebih besar dari akhir', true);
        
        const checkboxes = document.querySelectorAll('.hk-rute-checkbox:checked');
        if (checkboxes.length === 0) return showMessage('Silakan pilih minimal satu rute/tujuan', true);
        
        const ruteTerpilih = Array.from(checkboxes).map(cb => cb.value);
        
        // Find one representative idArmada for each chosen route
        const armadas = getArmadas();
        const idArmadaList = [];
        ruteTerpilih.forEach(r => {
            const match = armadas.find(a => a.name === armadaName && a.destination === r);
            if (match) idArmadaList.push(match.id);
        });
        
        const btn = document.getElementById('btnSaveHargaKhusus');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; btn.disabled = true;
        
        try {
            const res = await fetch('/api', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('adminToken')}` },
                body: JSON.stringify({
                    action: 'addHargaKhususMassal',
                    payload: { idArmadaList, tanggalAwal: tglAwal, tanggalAkhir: tglAkhir, hargaBaru: parseInt(hargaBaru) }
                })
            });
            const data = await res.json();
            if (data.status === 'success') {
                showMessage('Harga khusus massal berhasil disimpan');
                document.getElementById('hkTanggalAwal').value = '';
                document.getElementById('hkTanggalAkhir').value = '';
                document.getElementById('hkHargaBaru').value = '';
                hkToggleAllRute(false);
                renderHargaKhususTable();
            } else {
                showMessage(data.message || 'Gagal menyimpan', true);
            }
        } catch (error) { showMessage('Terjadi kesalahan server', true); }
        
        btn.innerHTML = 'SIMPAN HARGA';
        btn.disabled = false;
    };

    window.deleteHargaKhusus = async function(id) {
        if(!confirm('Yakin ingin menghapus aturan harga khusus ini?')) return;
        try {
            const res = await fetch('/api', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('adminToken')}` },
                body: JSON.stringify({ action: 'deleteHargaKhusus', payload: { id } })
            });
            const data = await res.json();
            if (data.status === 'success') {
                showMessage('Harga khusus dihapus');
                renderHargaKhususTable();
            } else {
                showMessage('Gagal menghapus', true);
            }
        } catch (error) {
            showMessage('Kesalahan server', true);
        }
    };

    window.deleteHargaKhususMassal = async function(groupKey) {
        const checkboxes = document.querySelectorAll(`.hk-del-cb[data-group="${groupKey}"]:checked`);
        if(checkboxes.length === 0) return showMessage('Silakan pilih minimal satu aturan untuk dihapus', true);
        
        if(!confirm(`Yakin ingin menghapus ${checkboxes.length} aturan terpilih?`)) return;
        
        const ids = Array.from(checkboxes).map(cb => cb.value);
        
        try {
            const res = await fetch('/api', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('adminToken')}` },
                body: JSON.stringify({ action: 'deleteHargaKhususMassal', payload: { ids } })
            });
            const data = await res.json();
            if (data.status === 'success') {
                showMessage(`Berhasil menghapus ${checkboxes.length} harga khusus`);
                renderHargaKhususTable();
            } else {
                showMessage('Gagal menghapus', true);
            }
        } catch (error) {
            showMessage('Kesalahan server', true);
        }
    };

    function closeDeleteArmadaModal() {
        const modal = document.getElementById('deleteArmadaModal');
        const inner = document.getElementById('deleteArmadaModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            activeDeleteArmadaId = null;
        }, 300);
    }

    async function executeDeleteArmada() {
        if (!activeDeleteArmadaId) return;
        const btn = document.getElementById('btnExecuteDeleteArmada');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> PROSES...'; btn.disabled = true;

        try {
            const res = await postToSheets('deleteArmada', { id_armada: activeDeleteArmadaId });
            if (res.status === 'success') {
                showMessage('Armada berhasil dihapus');
                refreshData();
                closeDeleteArmadaModal();
            } else {
                showMessage('Gagal menghapus armada', true);
            }
        } catch(e) {
            showMessage('Kesalahan jaringan', true);
        }
        
        btn.innerText = 'HAPUS'; btn.disabled = false;
    }

    async function toggleArmadaStatusAPI(id_armada, is_active) {
        try {
            const res = await postToSheets('toggleArmadaStatus', { id_armada, is_active });
            if (res.status === 'success') {
                showMessage(res.message || 'Status armada berhasil diubah');
                refreshData();
            } else {
                showMessage('Gagal mengubah status armada', true);
            }
        } catch(e) {
            showMessage('Kesalahan jaringan saat mengubah status', true);
        }
    }

    function renderLaporan() {
        if (currentReportSubtab === 'manifest' && typeof populateCustomManifestFilters === 'function') {
            populateCustomManifestFilters();
        }
    }

    // ============================================
    // CUSTOM MANIFEST REPORT LOGIC
    // ============================================
    
    function toggleCustomManifestDate() {
        const type = document.getElementById('customManifestDateType').value;
        const dateInput = document.getElementById('customManifestDateVal');
        if (type === 'custom') {
            dateInput.classList.remove('hidden');
        } else {
            dateInput.classList.add('hidden');
        }
        populateCustomManifestFilters();
    }

    window.toggleCustomManifestDate = toggleCustomManifestDate;

    function populateCustomManifestFilters() {
        const dateType = document.getElementById('customManifestDateType').value;
        let selectedDate = '';
        
        if (dateType === 'today') {
            selectedDate = getTodayKey(); // YYYY-MM-DD
        } else {
            selectedDate = document.getElementById('customManifestDateVal').value;
        }

        const armadaContainer = document.getElementById('customManifestArmadaContainer');
        const timeContainer = document.getElementById('customManifestTimeContainer');

        if (!selectedDate) {
            armadaContainer.innerHTML = '<p class="text-[10px] text-slate-400 font-bold p-2 text-center uppercase tracking-widest">Pilih tanggal dahulu</p>';
            timeContainer.innerHTML = '<p class="text-[10px] text-slate-400 font-bold p-2 text-center uppercase tracking-widest">Pilih tanggal dahulu</p>';
            return;
        }

        // Get bookings for the selected date
        const allBookings = getBookings();
        const dateBookings = allBookings.filter(b => {
            const isConfirmed = b.status === "paid" || 
                                b.pembayaran === "LUNAS" || 
                                b.pembayaran === "ACC" || 
                                String(b.pembayaran).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "LUNAS" ||
                                String(b.status).toUpperCase() === "PAID";
            
            let bDateKey = '';
            const bd = parseIndoDate(b.dateTravel);
            if(bd) bDateKey = toDateKey(bd);
            
            let selDateKey = '';
            const sd = parseIndoDate(selectedDate);
            if(sd) selDateKey = toDateKey(sd);

            return bDateKey === selDateKey && isConfirmed;
        });

        if (dateBookings.length === 0) {
            armadaContainer.innerHTML = '<p class="text-[10px] text-slate-400 font-bold p-2 text-center uppercase tracking-widest">Tidak ada data (Lunas/ACC) di tanggal ini</p>';
            timeContainer.innerHTML = '<p class="text-[10px] text-slate-400 font-bold p-2 text-center uppercase tracking-widest">Tidak ada data (Lunas/ACC) di tanggal ini</p>';
            return;
        }

        const armadas = new Set();
        const times = new Set();

        dateBookings.forEach(b => {
            const armadaName = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).name : (b.kendaraan || b['JENIS KENDARAAN'] || 'UNKNOWN');
            const waktu = b.waktu || b['WAKTU'] || 'UNKNOWN';
            armadas.add(armadaName);
            times.add(waktu);
        });

        // Render Armada Checkboxes
        let armadaHtml = '';
        Array.from(armadas).sort().forEach(a => {
            armadaHtml += `
                <label class="flex items-center gap-2.5 px-3 py-2 bg-slate-50 hover:bg-amber-50/70 rounded-xl cursor-pointer transition-colors border border-slate-200/60 hover:border-amber-300">
                    <input type="checkbox" name="customManifestArmada" value="${a}" class="w-4 h-4 text-amber-500 rounded border-slate-300 focus:ring-amber-400" onchange="updateCustomManifestTimes()">
                    <span class="text-xs font-black text-slate-700 uppercase tracking-tight">${a}</span>
                </label>
            `;
        });
        armadaContainer.innerHTML = armadaHtml;

        updateCustomManifestTimes();
    }

    window.populateCustomManifestFilters = populateCustomManifestFilters;

    function updateCustomManifestTimes() {
        const dateType = document.getElementById('customManifestDateType').value;
        let selectedDate = '';
        if (dateType === 'today') {
            selectedDate = getTodayKey();
        } else {
            selectedDate = document.getElementById('customManifestDateVal').value;
        }

        if (!selectedDate) return;

        const allBookings = getBookings();
        const dateBookings = allBookings.filter(b => {
            const isConfirmed = b.status === "paid" || 
                                b.pembayaran === "LUNAS" || 
                                b.pembayaran === "ACC" || 
                                String(b.pembayaran).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "LUNAS" ||
                                String(b.status).toUpperCase() === "PAID";
            let bDateKey = '';
            const bd = parseIndoDate(b.dateTravel);
            if(bd) bDateKey = toDateKey(bd);
            
            let selDateKey = '';
            const sd = parseIndoDate(selectedDate);
            if(sd) selDateKey = toDateKey(sd);

            return bDateKey === selDateKey && isConfirmed;
        });

        const armadaCheckboxes = document.querySelectorAll('input[name="customManifestArmada"]:checked');
        const selectedArmadas = Array.from(armadaCheckboxes).map(cb => cb.value);

        const times = new Set();
        dateBookings.forEach(b => {
            const armadaName = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).name : (b.kendaraan || b['JENIS KENDARAAN'] || 'UNKNOWN');
            const waktu = b.waktu || b['WAKTU'] || 'UNKNOWN';
            
            if (selectedArmadas.length === 0 || selectedArmadas.includes(armadaName)) {
                times.add(waktu);
            }
        });

        const timeContainer = document.getElementById('customManifestTimeContainer');
        if (times.size === 0) {
             timeContainer.innerHTML = '<p class="text-[10px] text-slate-400 font-bold p-2 text-center uppercase tracking-widest">Tidak ada jam</p>';
             return;
        }

        let timeHtml = '';
        Array.from(times).sort().forEach(t => {
            timeHtml += `
                <label class="flex items-center gap-2.5 px-3 py-2 bg-slate-50 hover:bg-blue-50/70 rounded-xl cursor-pointer transition-colors border border-slate-200/60 hover:border-blue-300">
                    <input type="checkbox" name="customManifestTime" value="${t}" class="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500">
                    <span class="text-xs font-black text-slate-700 uppercase">${t}</span>
                </label>
            `;
        });
        timeContainer.innerHTML = timeHtml;
    }

    window.updateCustomManifestTimes = updateCustomManifestTimes;

    function downloadCustomManifest(format) {
        const dateType = document.getElementById('customManifestDateType').value;
        let selectedDate = '';
        let displayDate = '';
        
        if (dateType === 'today') {
            const today = new Date();
            selectedDate = getTodayKey();
            displayDate = INDO_DAYS[today.getDay()] + ', ' + today.getDate() + ' ' + INDO_MONTHS[today.getMonth()] + ' ' + today.getFullYear();
        } else {
            selectedDate = document.getElementById('customManifestDateVal').value;
            if(!selectedDate) {
                showMessage("Silakan pilih tanggal custom terlebih dahulu!");
                return;
            }
            const parts = selectedDate.split('-');
            if (parts.length === 3) {
                const d = new Date(parts[0], parseInt(parts[1]) - 1, parts[2]);
                displayDate = INDO_DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + INDO_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
            } else {
                displayDate = selectedDate;
            }
        }

        // Get selected armadas
        const armadaCheckboxes = document.querySelectorAll('input[name="customManifestArmada"]:checked');
        const selectedArmadas = Array.from(armadaCheckboxes).map(cb => cb.value);

        // Get selected times
        const timeCheckboxes = document.querySelectorAll('input[name="customManifestTime"]:checked');
        const selectedTimes = Array.from(timeCheckboxes).map(cb => cb.value);

        if (selectedArmadas.length === 0 && selectedTimes.length === 0) {
            showMessage("Pilih setidaknya satu armada atau satu jam keberangkatan!");
            return;
        }

        const allBookings = getBookings();
        let filteredBookings = allBookings.filter(b => {
            const isConfirmed = b.status === "paid" || 
                                b.pembayaran === "LUNAS" || 
                                b.pembayaran === "ACC" || 
                                String(b.pembayaran).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "ACC" ||
                                String(b.status).toUpperCase() === "LUNAS" ||
                                String(b.status).toUpperCase() === "PAID";
            
            let bDateKey = '';
            const bd = parseIndoDate(b.dateTravel);
            if(bd) bDateKey = toDateKey(bd);
            
            let selDateKey = '';
            const sd = parseIndoDate(selectedDate);
            if(sd) selDateKey = toDateKey(sd);

            return bDateKey === selDateKey && isConfirmed;
        });

        if (selectedArmadas.length > 0) {
            filteredBookings = filteredBookings.filter(b => {
                const armadaName = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).name : (b.kendaraan || b['JENIS KENDARAAN'] || 'UNKNOWN');
                return selectedArmadas.includes(armadaName);
            });
        }

        if (selectedTimes.length > 0) {
            filteredBookings = filteredBookings.filter(b => {
                const waktu = b.waktu || b['WAKTU'] || 'UNKNOWN';
                return selectedTimes.includes(waktu);
            });
        }

        if (filteredBookings.length === 0) {
            showMessage("Tidak ada data penumpang yang cocok dengan filter yang dipilih.");
            return;
        }

        // Sort by Time, then Armada
        filteredBookings.sort((a, b) => {
            const timeA = a.waktu || a['WAKTU'] || '';
            const timeB = b.waktu || b['WAKTU'] || '';
            if (timeA !== timeB) return timeA.localeCompare(timeB);
            
            const armadaA = a.armadaId !== 'UNKNOWN' && getArmada(a.armadaId) ? getArmada(a.armadaId).name : (a.kendaraan || a['JENIS KENDARAAN'] || '');
            const armadaB = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).name : (b.kendaraan || b['JENIS KENDARAAN'] || '');
            return armadaA.localeCompare(armadaB);
        });

            // Group bookings by time for both CSV and PDF
        const groupedBookings = {};
        filteredBookings.forEach(b => {
            const waktu = b.waktu || b['WAKTU'] || '-';
            if (!groupedBookings[waktu]) groupedBookings[waktu] = [];
            groupedBookings[waktu].push(b);
        });
        const sortedTimes = Object.keys(groupedBookings).sort();

        if (format === 'csv') {
            let csv = 'ID Tiket,Armada,Tujuan,Nama Penumpang,Jml,Kursi,Status,Ket\n';
            
            sortedTimes.forEach(time => {
                const groupData = groupedBookings[time];
                groupData.forEach(b => {
                    const armadaName = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).name : (b.kendaraan || b['JENIS KENDARAAN'] || '-');
                    const tujuan = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).destination : (b.tujuan || b['Tujuan'] || '-');
                    const id = b.bookingId || b.id || '-';
                    const nama = b.name || b['NAMA'] || '-';

                    const jml = b.qty || b['JUMLAH PNP'] || 1;
                    const kursi = b.kursi || '-';
                    const status = b.status || '-';
                    const ket = b.keterangan || b['Keterangan'] || b['KETERANGAN'] || '';
                    
                    csv += `"${id}","${armadaName}","${tujuan}","${nama}","${jml}","${kursi}","${status}","${ket}"\n`;
                });
                
                const groupTotalPnp = groupData.reduce((sum, b) => sum + (parseInt(b.qty || b['JUMLAH PNP']) || 1), 0);
                csv += `,,,"TOTAL PENUMPANG JAM ${time}","${groupTotalPnp}",,,\n\n`;
            });

            const blob = new Blob([csv], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.setAttribute('hidden', '');
            a.setAttribute('href', url);
            a.setAttribute('download', `Manifest_${selectedDate}.csv`);
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            return;
        }

        if (format === 'pdf') {
            if (typeof window.jspdf === 'undefined' || typeof window.jspdf.jsPDF === 'undefined') {
                showMessage("Library PDF belum termuat, mohon tunggu beberapa saat.");
                return;
            }

            const generateManifestPdf = async () => {
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF('p', 'mm', 'a4'); // Portrait A4
                
                let titleX = 14;
                try {
                    const img = new Image();
                    img.src = '/logo.png';
                    await new Promise((resolve, reject) => {
                        img.onload = () => resolve(img);
                        img.onerror = reject;
                    });
                    doc.addImage(img, 'PNG', 14, 12, 18, 18);
                    titleX = 36;
                } catch(e) {
                    console.log("Logo error", e);
                }
                
                doc.setFontSize(22);
                doc.setFont("helvetica", "bold");
                doc.text("AGEN DAMRI KAWUNGANTEN", titleX, 22);
                
                doc.setFontSize(12);
                doc.setFont("helvetica", "normal");
                doc.text(`Data Penumpang (${displayDate})`, titleX, 30);
                
                let filterText = [];
                if(selectedArmadas.length > 0) filterText.push(`Armada: ${selectedArmadas.join(', ')}`);
                if(selectedTimes.length > 0) filterText.push(`Jam: ${selectedTimes.join(', ')}`);
                doc.setFontSize(10);
                doc.setFont("helvetica", "italic");
                doc.text(filterText.join(' | '), titleX, 36);

                doc.setLineWidth(0.5);
                doc.setDrawColor(200, 200, 200);
                doc.line(14, 40, 196, 40);
            
                let currentY = 45;

                sortedTimes.forEach((time, groupIndex) => {
                    const groupData = groupedBookings[time];
                    const tableData = groupData.map((b, i) => {
                        const armadaName = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).name : (b.kendaraan || b['JENIS KENDARAAN'] || '-');
                        const tujuan = b.armadaId !== 'UNKNOWN' && getArmada(b.armadaId) ? getArmada(b.armadaId).destination : (b.tujuan || b['Tujuan'] || '-');
                        const nama = b.name || b['NAMA'] || '-';
                        const jml = b.qty || b['JUMLAH PNP'] || 1;
                        const kursi = b.kursi || '-';
                        const ket = b.keterangan || b['Keterangan'] || b['KETERANGAN'] || '';
                        
                        return [
                            i + 1,
                            armadaName,
                            tujuan,
                            nama,
                            jml,
                            kursi,
                            ket
                        ];
                    });

                    doc.autoTable({
                        startY: currentY,
                        head: [['No', 'Armada', 'Tujuan', 'Nama Penumpang', 'Jml', 'Kursi', 'Ket']],
                        body: tableData,
                        theme: 'grid',
                        headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
                        styles: { fontSize: 9, cellPadding: 3 },
                        columnStyles: {
                            0: { cellWidth: 10, halign: 'center' },
                            1: { cellWidth: 35 },
                            2: { cellWidth: 35 },
                            3: { cellWidth: 45 },
                            4: { cellWidth: 10, halign: 'center' },
                            5: { cellWidth: 15, halign: 'center' },
                            6: { cellWidth: 'auto' }
                        },
                        margin: { bottom: 20 }
                    });
                    
                    const groupTotalPnp = groupData.reduce((sum, b) => sum + (parseInt(b.qty || b['JUMLAH PNP']) || 1), 0);
                    doc.setFontSize(11);
                    doc.setFont("helvetica", "bold");
                    doc.setTextColor(0, 0, 0);
                    currentY = doc.lastAutoTable.finalY + 8;
                    doc.text(`Total Penumpang Jam ${time}: ${groupTotalPnp} Orang`, 14, currentY);
                    
                    currentY += 12; // Extra spacing for the next table
                });

                doc.save(`Manifest_${selectedDate}.pdf`);
            };
            generateManifestPdf();
        }
    }

    window.downloadCustomManifest = downloadCustomManifest;

    function downloadReport(type, format) {
        let allLaporan = getLaporan() || [];
        const ekstra = getEkstraBookings() || [];
        
        const formatTanggal = (dStr) => {
            const d = new Date(dStr);
            if(isNaN(d)) return dStr;
            return INDO_DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + INDO_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
        };
        
        const ekstraFormatted = ekstra.map(e => ({
            tanggal: formatTanggal(e.tanggalBerangkat),
            jenisKendaraan: (e.vendor || e.tipe || 'Ekstra') + (e.rute ? ' ' + e.rute : ''),
            jumlahPnp: (e.hargaTiket && e.totalHarga) ? Math.round(e.totalHarga / e.hargaTiket) : 1,
            totalHarga: Number(e.totalHarga) || 0,
            totalKomisi: Number(e.komisi) || 0
        }));
        
        allLaporan = [...allLaporan, ...ekstraFormatted];

        const today = new Date();
        let filteredData = [];
        let title = '';
        
        if (type === 'bulanan') {
            let targetMonth = today.getMonth();
            let targetYear = today.getFullYear();
            const bulanInput = document.getElementById('laporanBulanInput');
            if (bulanInput && bulanInput.value) {
                const parts = bulanInput.value.split('-');
                if (parts.length === 2) {
                    targetYear = parseInt(parts[0]);
                    targetMonth = parseInt(parts[1]) - 1;
                }
            }
            
            filteredData = allLaporan.filter(l => {
                const d = parseIndoDate(l.tanggal);
                return d && d.getMonth() === targetMonth && d.getFullYear() === targetYear;
            });
            title = 'Laporan Penghasilan Bulanan (' + INDO_MONTHS[targetMonth] + ' ' + targetYear + ')';
        } else if (type === 'tahunan') {
            filteredData = allLaporan.filter(l => {
                const d = parseIndoDate(l.tanggal);
                return d && d.getFullYear() === today.getFullYear();
            });
            title = 'Laporan Penghasilan Tahunan (' + today.getFullYear() + ')';
        } else if (type === 'pajak') {
            filteredData = allLaporan.filter(l => {
                const d = parseIndoDate(l.tanggal);
                return d && d.getFullYear() === today.getFullYear();
            });
            title = 'Laporan Pajak Tahunan (' + today.getFullYear() + ')';
        }

        // Group by Date
        const groupedData = {};
        filteredData.forEach(l => {
            if (!groupedData[l.tanggal]) {
                groupedData[l.tanggal] = {
                    tanggal: l.tanggal,
                    totalHarga: 0,
                    totalKomisi: 0,
                    details: {}
                };
            }
            groupedData[l.tanggal].totalHarga += (Number(l.totalHarga) || 0);
            groupedData[l.tanggal].totalKomisi += (Number(l.totalKomisi) || 0);

            const vkName = (l.jenisKendaraan || 'Lainnya').trim();
            if(!groupedData[l.tanggal].details[vkName]) {
                groupedData[l.tanggal].details[vkName] = { pnp: 0, omset: 0, komisi: 0 };
            }
            groupedData[l.tanggal].details[vkName].pnp += (Number(l.jumlahPnp) || 1);
            groupedData[l.tanggal].details[vkName].omset += (Number(l.totalHarga) || 0);
            groupedData[l.tanggal].details[vkName].komisi += (Number(l.totalKomisi) || 0);
        });
        filteredData = Object.values(groupedData);

        // Sort from oldest to newest
        filteredData.sort((a, b) => {
            const dateA = parseIndoDate(a.tanggal);
            const dateB = parseIndoDate(b.tanggal);
            return (dateA ? dateA.getTime() : 0) - (dateB ? dateB.getTime() : 0);
        });
        
        if (format === 'csv') {
            let csv = 'Tanggal / Rincian,Total Omset,Komisi (Pendapatan Kotor)\n';
            filteredData.forEach(l => {
                csv += `"${l.tanggal}",${l.totalHarga},${l.totalKomisi}\n`;
                for(const vk in l.details) {
                    const detail = l.details[vk];
                    csv += `"   - ${vk} (${detail.pnp})",${detail.omset},${detail.komisi}\n`;
                }
            });
            let totalOmset = filteredData.reduce((s,l) => s + l.totalHarga, 0);
            let totalPendapatan = filteredData.reduce((s,l) => s + l.totalKomisi, 0);
            csv += `TOTAL,${totalOmset},${totalPendapatan}\n`;

            if (type === 'pajak') {
                let pajak = totalOmset * 0.005; // 0.5% UMKM Final Tax
                csv += `ESTIMASI PAJAK (0.5%),,${pajak}\n`;
            }
            
            const blob = new Blob([csv], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.setAttribute('hidden', '');
            a.setAttribute('href', url);
            a.setAttribute('download', title + '.csv');
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            return;
        }

        if (format === 'pdf') {
            if (typeof window.jspdf === 'undefined') {
                showMessage("Library PDF belum termuat, mohon tunggu beberapa saat.");
                return;
            }

            const generateReportPdf = async () => {
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF();
                
                let titleX = 14;
                try {
                    const img = new Image();
                    img.src = '/logo.png';
                    await new Promise((resolve, reject) => {
                        img.onload = () => resolve(img);
                        img.onerror = reject;
                    });
                    // Posisi pojok kanan (A4 width 210 - 14 margin - 22 width = 174)
                    doc.addImage(img, 'PNG', 174, 15, 22, 22);
                } catch(e) {
                    console.log("Logo error", e);
                }
                
                doc.setFontSize(22);
                doc.setFont("helvetica", "bold");
                doc.text("AGEN DAMRI KAWUNGANTEN", titleX, 22);
                
                doc.setFontSize(10);
                doc.setFont("helvetica", "normal");
                doc.text("Pemilik: ISNU FADKHUL ROIS", titleX, 30);
                doc.text("NIK: 3301092802990006", titleX, 35);
                doc.text("No HP: 0821-3360-7759", titleX, 40);
                
                doc.setLineWidth(0.5);
                doc.setDrawColor(200, 200, 200);
                doc.line(14, 45, 196, 45);

                doc.setFontSize(14);
                doc.setFont("helvetica", "bold");
                doc.text(title, 14, 55);
            
            let totalOmset = filteredData.reduce((s,l) => s + l.totalHarga, 0);
            let totalPendapatan = filteredData.reduce((s,l) => s + l.totalKomisi, 0);
            
            let tableData = [];
            filteredData.forEach(l => {
                tableData.push([
                    l.tanggal, 
                    formatRupiah(l.totalHarga), 
                    formatRupiah(l.totalKomisi)
                ]);
                for(const vk in l.details) {
                    const detail = l.details[vk];
                    tableData.push([
                        `   - ${vk} (${detail.pnp})`, 
                        formatRupiah(detail.omset), 
                        formatRupiah(detail.komisi)
                    ]);
                }
            });
            
            tableData.push([
                "TOTAL", 
                formatRupiah(totalOmset), 
                formatRupiah(totalPendapatan)
            ]);

            if (type === 'pajak') {
                let pajak = totalOmset * 0.005;
                tableData.push(["ESTIMASI PAJAK (0.5% OMSET)", "", formatRupiah(pajak)]);
            }

            doc.autoTable({
                startY: 60,
                head: [['Tanggal / Rincian', 'Total Omset', 'Komisi (Pendapatan Kotor)']],
                body: tableData,
                theme: 'striped',
                headStyles: { fillColor: [37, 99, 235] },
                styles: { fontSize: 9 },
                columnStyles: {
                    1: { halign: 'right' },
                    2: { halign: 'right' }
                },
                didParseCell: function (data) {
                    if (data.row.index >= tableData.length - (type==='pajak'?2:1)) {
                        data.cell.styles.fontStyle = 'bold';
                        if(data.column.index === 0) data.cell.styles.textColor = [220, 38, 38];
                    } else if (data.column.index === 0) {
                        const cellText = data.cell.text[0];
                        if (cellText && cellText.startsWith('   - ')) {
                            data.cell.styles.fontStyle = 'normal';
                            data.cell.styles.textColor = [80, 80, 80];
                        } else {
                            data.cell.styles.fontStyle = 'bold';
                        }
                    }
                }
            });

            let finalY = doc.lastAutoTable.finalY || 60;
            finalY += 20;
            
            // Check if it fits on the page, if not add new page
            if (finalY > 260) {
                doc.addPage();
                finalY = 30;
            }

            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text("Kawunganten, .............................", 140, finalY);
            doc.text("Pemilik Usaha", 140, finalY + 6);
            
            doc.setFont("helvetica", "bold");
            doc.text("ISNU FADKHUL ROIS", 140, finalY + 30);

            doc.save(title + '.pdf');
            };
            generateReportPdf();
        }
    }

    // ========================================
    // ACC MODAL
    // ========================================
    let activeAccId = null;

    function openConfirmModal(id) {
        activeAccId = id;
        document.getElementById('confirmId').innerText = id;
        const modal = document.getElementById('confirmModal');
        const inner = document.getElementById('confirmModalInner');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    }

    function closeConfirmModal() {
        const modal = document.getElementById('confirmModal');
        const inner = document.getElementById('confirmModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            activeAccId = null;
        }, 300);
    }

    // ========================================
    // E-TICKET MODAL
    // ========================================
    // ========================================
    // THERMAL TICKET BUILDER & BIAYA TAMBAHAN HELPERS (SINGLE SOURCE)
    // ========================================
    const INDO_SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    function escapeTicketHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function parseBiayaTambahanData(rawKeterangan, qtyValue) {
        const qty = Math.max(1, parseInt(qtyValue, 10) || 1);
        let rawKet = String(rawKeterangan || '-');
        const mKet = rawKet.match(/Biaya Tambahan: (.*?) \((Rp[ \d.,]+)\)/);
        let ketTambahan = '';
        let totalBiayaTambahan = 0;
        let perTiketBiayaTambahan = 0;

        if (mKet) {
            const fullLabel = mKet[1].trim();
            totalBiayaTambahan = parseInt(mKet[2].replace(/[^\d]/g, ''), 10) || 0;
            const mPer = fullLabel.match(/@Rp\s*([\d.,]+)\s*x\s*(\d+)/i);
            if (mPer) {
                perTiketBiayaTambahan = parseInt(mPer[1].replace(/[^\d]/g, ''), 10) || Math.round(totalBiayaTambahan / qty);
                ketTambahan = fullLabel.replace(/\s*@Rp\s*[\d.,]+\s*x\s*\d+/i, '').trim();
            } else {
                perTiketBiayaTambahan = qty > 0 ? Math.round(totalBiayaTambahan / qty) : totalBiayaTambahan;
                ketTambahan = fullLabel;
            }
            if (ketTambahan === 'Tambahan') ketTambahan = '';
            rawKet = rawKet.replace(/,?\s*Biaya Tambahan:.*?$/, '').trim();
            if (!rawKet) rawKet = '-';
        }

        return {
            cleanKet: rawKet || '-',
            ketTambahan,
            totalBiayaTambahan,
            perTiketBiayaTambahan,
            hasBiayaTambahan: totalBiayaTambahan > 0
        };
    }

    function formatBiayaTambahanNote(ket, perTiket, qtyValue) {
        const qty = Math.max(1, parseInt(qtyValue, 10) || 1);
        const total = Math.max(0, parseInt(perTiket, 10) || 0) * qty;
        if (total <= 0) return '';
        const baseKet = String(ket || '').trim() || 'Tambahan';
        const label = qty > 1 ? `${baseKet} @${formatRupiah(perTiket)} x${qty}` : baseKet;
        return `Biaya Tambahan: ${label} (${formatRupiah(total)})`;
    }

    function updateBiayaTambahanHint(hintId, nominalPerTiket, qtyValue) {
        const hintEl = document.getElementById(hintId);
        if (!hintEl) return;
        const perTiket = Math.max(0, parseInt(nominalPerTiket, 10) || 0);
        const qty = Math.max(1, parseInt(qtyValue, 10) || 1);
        if (perTiket > 0) {
            const total = perTiket * qty;
            hintEl.innerText = `Total biaya tambahan: ${qty} × ${formatRupiah(perTiket)} = ${formatRupiah(total)}`;
            hintEl.classList.remove('hidden');
        } else {
            hintEl.innerText = '';
            hintEl.classList.add('hidden');
        }
    }

    function getCityCodeFromRoute(text) {
        const s = String(text || '').toUpperCase().trim();
        if (!s || s === '-') return '---';
        if (s.includes('KAWUNGANTEN')) return 'KWT';
        if (s.includes('JAKARTA') || s.includes('KEMAYORAN') || s.includes('PULOGEBANG') || s.includes('RAMBUTAN') || s.includes('KALIDERES') || s.includes('GROGOL') || s.includes('TANJUNG PRIOK')) return 'JKT';
        if (s.includes('BANDUNG') || s.includes('CICAHEUM') || s.includes('LEUWIPANJANG')) return 'BDG';
        if (s.includes('YOGYA') || s.includes('JOGJA') || s.includes('GIWANGAN')) return 'YOG';
        if (s.includes('SEMARANG') || s.includes('KRAPYAK') || s.includes('TERBOYO')) return 'SMG';
        if (s.includes('SURABAYA') || s.includes('PURABAYA') || s.includes('BUNGURASIH')) return 'SBY';
        if (s.includes('LAMPUNG') || s.includes('RAJABASA')) return 'LPG';
        if (s.includes('PALEMBANG')) return 'PLM';
        if (s.includes('BEKASI')) return 'BKS';
        if (s.includes('TANGERANG') || s.includes('PORIS')) return 'TNG';
        if (s.includes('BOGOR')) return 'BGR';
        if (s.includes('CILACAP')) return 'CLP';
        if (s.includes('SOLO') || s.includes('SURAKARTA')) return 'SLO';
        if (s.includes('MALANG')) return 'MLG';
        if (s.includes('MERAK')) return 'MRK';
        return s.replace(/[^A-Z]/g, '').substring(0, 3) || '---';
    }

    function formatShortIndoDate(dateText) {
        const dObj = (typeof parseIndoDate === 'function') ? parseIndoDate(dateText) : null;
        if (dObj && !isNaN(dObj.getTime())) {
            return `${dObj.getDate()} ${INDO_SHORT_MONTHS[dObj.getMonth()]} ${dObj.getFullYear()}`;
        }
        return String(dateText || '-').replace(/^(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu),\s*/i, '');
    }

    function formatStubIndoDate(dateText) {
        const dObj = (typeof parseIndoDate === 'function') ? parseIndoDate(dateText) : null;
        if (dObj && !isNaN(dObj.getTime())) {
            return `${dObj.getDate()} ${INDO_SHORT_MONTHS[dObj.getMonth()]}`;
        }
        return formatShortIndoDate(dateText).replace(/\s+\d{4}$/, '');
    }

    function formatTicketTglBeli(dateInput) {
        const d = dateInput ? new Date(dateInput) : new Date();
        const safe = isNaN(d.getTime()) ? new Date() : d;
        const hh = String(safe.getHours()).padStart(2, '0');
        const mm = String(safe.getMinutes()).padStart(2, '0');
        return `${safe.getDate()} ${INDO_SHORT_MONTHS[safe.getMonth()]} ${safe.getFullYear()} • ${hh}:${mm} WIB`;
    }

    function formatTicketTglBeliCompact(dateInput) {
        const d = dateInput ? new Date(dateInput) : new Date();
        const safe = isNaN(d.getTime()) ? new Date() : d;
        const dd = String(safe.getDate()).padStart(2, '0');
        const mo = String(safe.getMonth() + 1).padStart(2, '0');
        const hh = String(safe.getHours()).padStart(2, '0');
        const mm = String(safe.getMinutes()).padStart(2, '0');
        return `${dd}/${mo} ${hh}:${mm}`;
    }

    function formatShortRupiahUnit(amount) {
        const n = parseInt(amount, 10) || 0;
        if (n >= 1000 && n % 1000 === 0) return `${n / 1000}rb`;
        return formatRupiah(n);
    }

    function getThermalQrMatrix(payload) {
        const text = String(payload || 'AGEN-DAMRI-KAWUNGANTEN');
        try {
            if (typeof window !== 'undefined' && typeof window.qrcode === 'function') {
                const qr = window.qrcode(0, 'L');
                qr.addData(text);
                qr.make();
                const count = qr.getModuleCount();
                const matrix = [];
                for (let r = 0; r < count; r++) {
                    const row = [];
                    for (let c = 0; c < count; c++) row.push(qr.isDark(r, c));
                    matrix.push(row);
                }
                return matrix;
            }
        } catch (err) {
            console.warn('QR matrix fallback:', err);
        }
        // Deterministic minimal QR-like fallback pattern if offline without qrcode lib
        const size = 21;
        const m = Array.from({ length: size }, () => Array(size).fill(false));
        const drawFinder = (oy, ox) => {
            for (let r = 0; r < 7; r++) {
                for (let c = 0; c < 7; c++) {
                    m[oy + r][ox + c] = (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
                }
            }
        };
        drawFinder(0, 0); drawFinder(0, size - 7); drawFinder(size - 7, 0);
        let hash = 2166136261;
        for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                if ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)) continue;
                hash = Math.imul(hash ^ (r * 31 + c), 16777619);
                m[r][c] = (hash & 1) === 1;
            }
        }
        return m;
    }

    function renderThermalQrSvg(payload, sizePx = 80) {
        const matrix = getThermalQrMatrix(payload);
        const n = matrix.length;
        const finalPx = sizePx > 0 ? sizePx : (n * Math.max(2, Math.floor(82 / n)));
        let paths = '';
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                if (matrix[r][c]) paths += `M${c} ${r}h1v1h-1z`;
            }
        }
        return `<svg viewBox="0 0 ${n} ${n}" width="${finalPx}" height="${finalPx}" style="display:block;flex-shrink:0;shape-rendering:crispEdges;" aria-label="QR Kode Booking"><rect x="0" y="0" width="${n}" height="${n}" fill="#fff"/><path d="${paths}" fill="#000"/></svg>`;
    }

    function buildThermalTicketData(src) {
        const qty = Math.max(1, parseInt(src.qty, 10) || 1);
        const armadaName = String(src.armadaName || '-').trim().toUpperCase();
        const rawTujuan = String(src.rawTujuan || src.tujuan || '-').trim();
        const isPulang = rawTujuan.startsWith('[PULANG] ');
        const asalFull = isPulang ? rawTujuan.replace('[PULANG] ', '').trim() : 'Kawunganten';
        const tujuanFull = isPulang ? 'KAWUNGANTEN' : rawTujuan;
        const titikNaik = isPulang ? asalFull : 'Agen Damri Kawunganten';

        const asalCode = getCityCodeFromRoute(asalFull);
        const tujuanCode = getCityCodeFromRoute(tujuanFull);
        const formattedDate = src.dateTravel || '-';
        const tglBerangkatShort = formatShortIndoDate(formattedDate);
        const tglBerangkatStub = formatStubIndoDate(formattedDate);
        const tglBeli = formatTicketTglBeli(src.createdAt);
        const tglBeliShort = formatTicketTglBeliCompact(src.createdAt);

        const hargaSatuan = Math.max(0, parseInt(src.hargaSatuan, 10) || 0);
        const subtotalTiket = hargaSatuan * qty;
        const extra = src.extraParsed || parseBiayaTambahanData(src.keterangan, qty);
        const expectedTotal = subtotalTiket + extra.totalBiayaTambahan;
        const parsedTotalRaw = parseInt(String(src.totalHarga || 0).replace(/[^0-9]/g, ''), 10) || 0;
        const total = Math.max(parsedTotalRaw, expectedTotal);

        const kursi = String(src.kursi || '-').trim() || '-';
        const jam = String(src.jam || '-').trim() || '-';
        const nama = String(src.nama || '-').trim() || '-';
        const idTiket = String(src.idTiket || '-').trim().toUpperCase();

        return {
            idTiket,
            tglBeli,
            tglBeliShort,
            armada: armadaName,
            asalFull: asalFull.toUpperCase(),
            tujuanFull: tujuanFull.toUpperCase(),
            asalText: asalFull,
            tujuan: tujuanFull,
            asalCode,
            tujuanCode,
            tglBerangkat: formattedDate,
            tglBerangkatShort,
            tglBerangkatStub,
            jam,
            qty,
            jumlahPnp: `${qty} Orang`,
            kursi,
            nama,
            titikNaik,
            hp: src.hp || '',
            keterangan: extra.cleanKet || '-',
            hargaSatuanNum: hargaSatuan,
            hargaSatuan: formatRupiah(hargaSatuan),
            subtotalTiket: formatRupiah(subtotalTiket),
            biayaTambahan: extra.totalBiayaTambahan,
            biayaTambahanPerTiket: extra.perTiketBiayaTambahan,
            biayaTambahanPerTiketShort: formatShortRupiahUnit(extra.perTiketBiayaTambahan),
            biayaTambahanFormatted: formatRupiah(extra.totalBiayaTambahan),
            biayaTambahanKet: extra.ketTambahan,
            hasBiayaTambahan: extra.hasBiayaTambahan,
            totalHarga: formatRupiah(total),
            status: src.status || 'LUNAS',
            qrPayload: `DAMRI|${idTiket}|${asalCode}-${tujuanCode}|${kursi.substring(0, 8)}`
        };
    }

    function buildThermalTicketHtml(t) {
        const hargaShort = formatShortRupiahUnit(t.hargaSatuanNum);
        const extraLabel = (t.hasBiayaTambahan && t.qty > 1)
            ? `Biaya Tmb (${t.qty}&times;${escapeTicketHtml(t.biayaTambahanPerTiketShort)})`
            : 'Biaya Tmb';
        const extraValue = t.hasBiayaTambahan ? escapeTicketHtml(t.biayaTambahanFormatted) : '-';
        const ketCombined = (t.hasBiayaTambahan && t.biayaTambahanKet)
            ? ((t.keterangan && t.keterangan !== '-') ? `${t.keterangan} • ${t.biayaTambahanKet}` : t.biayaTambahanKet)
            : (t.keterangan || '-');

        const seatLen = String(t.kursi || '').length;
        const mainSeatFont = seatLen > 13 ? '10.5px' : (seatLen > 8 ? '13px' : '16.5px');
        const stubSeatFont = seatLen > 13 ? '10.5px' : (seatLen > 8 ? '12.5px' : '15px');
        const armLen = String(t.armada || '').length;
        const armadaMainFont = armLen > 20 ? '12.5px' : (armLen > 15 ? '14px' : '15.5px');
        const armadaStubFont = armLen > 16 ? '10px' : '11.5px';

        return `
            <div class="tt-land-sheet">
                <!-- Left Framed Ticket (446px x 172px — Exact Pilihan 2, Crisp Low-DPI Thermal Fonts) -->
                <div style="border:1.5px solid #000;display:flex;flex-direction:column;height:172px;overflow:hidden;">
                    <!-- Row 1: Header Bar (30px) -->
                    <div style="height:30px;padding:0 8px;border-bottom:1.5px solid #000;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-shrink:0;">
                        <div style="display:flex;align-items:baseline;gap:6px;min-width:0;overflow:hidden;">
                            <span class="tt-head-font" style="font-size:${armadaMainFont};font-weight:700;letter-spacing:0.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeTicketHtml(t.armada)}</span>
                            <span class="tt-head-font" style="font-size:7.8px;font-weight:400;letter-spacing:0.06em;white-space:nowrap;flex-shrink:0;">AGEN DAMRI KAWUNGANTEN</span>
                        </div>
                        <div style="display:flex;align-items:baseline;gap:4px;flex-shrink:0;white-space:nowrap;">
                            <span class="tt-head-font" style="font-size:8.6px;font-weight:400;letter-spacing:0.04em;">KODE:</span>
                            <strong class="tt-mono" style="font-size:13.5px;font-weight:700;letter-spacing:0.06em;">${escapeTicketHtml(t.idTiket)}</strong>
                        </div>
                    </div>

                    <!-- Row 2+3: Merged Core Grid (345px) + QR Cell (98px) = 443px -->
                    <div style="height:120px;display:grid;grid-template-columns:345px 98px;flex-shrink:0;">
                        <!-- Left Sub-Grid -->
                        <div style="border-right:1.2px solid #000;display:grid;grid-template-rows:56px 64px;">
                            <!-- Sub-Row A: 3 Cells (142 + 112 + 90 = 344px) -->
                            <div style="display:grid;grid-template-columns:142px 112px 90px;border-bottom:1px dashed #000;">
                                <!-- Cell A1: Rute -->
                                <div style="padding:3px 7px;border-right:1px dashed #000;display:flex;flex-direction:column;justify-content:center;overflow:hidden;">
                                    <div class="tt-lbl">RUTE PERJALANAN</div>
                                    <div class="tt-head-font" style="font-size:16px;font-weight:700;letter-spacing:0.03em;line-height:1.12;margin-top:1px;white-space:nowrap;">${escapeTicketHtml(t.asalCode)} &#8594; ${escapeTicketHtml(t.tujuanCode)}</div>
                                    <div class="tt-head-font" style="font-size:7.8px;font-weight:400;letter-spacing:0.01em;line-height:1.16;margin-top:1px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeTicketHtml(t.asalText)} - ${escapeTicketHtml(t.tujuan)}</div>
                                </div>
                                <!-- Cell A2: Keberangkatan -->
                                <div style="padding:3px 7px;border-right:1px dashed #000;display:flex;flex-direction:column;justify-content:center;overflow:hidden;">
                                    <div class="tt-lbl">KEBERANGKATAN</div>
                                    <div class="tt-head-font" style="font-size:10.8px;font-weight:700;letter-spacing:0.03em;line-height:1.22;margin-top:2px;white-space:nowrap;">${escapeTicketHtml(t.tglBerangkatShort)}</div>
                                    <div class="tt-num" style="font-size:10.8px;font-weight:700;letter-spacing:0.03em;line-height:1.22;white-space:nowrap;">${escapeTicketHtml(t.jam)} WIB</div>
                                </div>
                                <!-- Cell A3: Kursi -->
                                <div style="padding:3px 4px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;overflow:hidden;">
                                    <div class="tt-lbl" style="white-space:nowrap;">KURSI (${t.qty} ORG)</div>
                                    <div class="tt-num" style="font-size:${mainSeatFont};font-weight:700;letter-spacing:0.03em;line-height:1.15;margin-top:2px;word-break:break-word;">${escapeTicketHtml(t.kursi)}</div>
                                </div>
                            </div>

                            <!-- Sub-Row B: 2 Cells (185 + 159 = 344px) -->
                            <div style="display:grid;grid-template-columns:185px 159px;">
                                <!-- Cell B1: Passenger Info -->
                                <div style="padding:4px 7px;border-right:1px dashed #000;display:flex;flex-direction:column;justify-content:center;gap:2px;font-size:8.8px;font-weight:400;line-height:1.32;overflow:hidden;">
                                    <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Penumpang: <strong style="font-size:10px;font-weight:700;letter-spacing:0.02em;">${escapeTicketHtml(t.nama)}</strong></div>
                                    <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Naik: <span style="font-weight:400;">${escapeTicketHtml(t.titikNaik)}</span></div>
                                    <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Ket: <span style="font-weight:400;">${escapeTicketHtml(ketCombined)}</span></div>
                                </div>
                                <!-- Cell B2: Fare & Total -->
                                <div style="padding:4px 7px;display:flex;flex-direction:column;justify-content:center;gap:1.5px;overflow:hidden;">
                                    <div class="tt-row"><span>Tiket ${t.qty}&times;${escapeTicketHtml(hargaShort)}</span><strong>${escapeTicketHtml(t.subtotalTiket)}</strong></div>
                                    <div class="tt-row"><span>${extraLabel}</span><strong>${extraValue}</strong></div>
                                    <div style="border-top:1.3px solid #000;margin-top:2px;padding-top:2px;display:flex;justify-content:space-between;align-items:baseline;gap:4px;">
                                        <span class="tt-head-font" style="font-size:10.5px;font-weight:700;letter-spacing:0.04em;">TOTAL</span>
                                        <strong class="tt-num" style="font-size:10.8px;font-weight:700;letter-spacing:0.03em;white-space:nowrap;">${escapeTicketHtml(t.totalHarga)}</strong>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- QR Cell (98px x 120px) -->
                        <div style="padding:4px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;">
                            ${renderThermalQrSvg(t.qrPayload, 82)}
                            <span class="tt-head-font" style="font-size:7.4px;font-weight:400;letter-spacing:0.08em;white-space:nowrap;">E-TIKET RESMI</span>
                        </div>
                    </div>

                    <!-- Row 4: Footer Strip (19px) -->
                    <div class="tt-head-font" style="height:19px;padding:0 7px;border-top:1.2px solid #000;display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:7.8px;font-weight:400;letter-spacing:0.015em;white-space:nowrap;flex-shrink:0;">
                        <span>Hadir 30 mnt sblm jadwal &bull; Cancel maks H-1 (1&times;24 jam)</span>
                        <span>WA: 0821-3360-7759 &bull; Beli: ${escapeTicketHtml(t.tglBeliShort)}</span>
                    </div>
                </div>

                <!-- Center Vertical Tear Line (18px) -->
                <div class="tt-v-cut"><span>&#9986; POTONG</span></div>

                <!-- Right Framed Stub: Arsip Agen / Kru (164px x 172px, NO PRICE!) -->
                <div style="border:1.5px solid #000;height:172px;padding:5px 7px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">
                    <div style="border-bottom:1.2px solid #000;padding-bottom:3px;flex-shrink:0;">
                        <div class="tt-lbl" style="letter-spacing:0.08em;">ARSIP AGEN / KRU</div>
                        <div class="tt-head-font" style="font-size:${armadaStubFont};font-weight:700;letter-spacing:0.02em;line-height:1.18;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeTicketHtml(t.armada)}</div>
                    </div>

                    <div style="font-size:8.6px;font-weight:400;line-height:1.42;display:flex;flex-direction:column;justify-content:center;gap:1px;overflow:hidden;">
                        <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Kode: <strong class="tt-mono" style="font-size:10.2px;font-weight:700;letter-spacing:0.04em;">${escapeTicketHtml(t.idTiket)}</strong></div>
                        <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Nama: <strong style="font-size:9px;font-weight:700;letter-spacing:0.01em;">${escapeTicketHtml(t.nama)} (${t.qty} Org)</strong></div>
                        <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Rute: <strong class="tt-head-font" style="font-size:9.5px;font-weight:700;letter-spacing:0.03em;">${escapeTicketHtml(t.asalCode)} &#8594; ${escapeTicketHtml(t.tujuanCode)}</strong></div>
                        <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Jadwal: <strong class="tt-num" style="font-size:8.8px;font-weight:700;letter-spacing:0.02em;">${escapeTicketHtml(t.tglBerangkatStub)} &bull; ${escapeTicketHtml(t.jam)}</strong></div>
                    </div>

                    <div style="border-top:1.2px solid #000;padding-top:3px;display:flex;justify-content:space-between;align-items:baseline;gap:4px;flex-shrink:0;">
                        <span class="tt-lbl">NO. KURSI</span>
                        <strong class="tt-num" style="font-size:${stubSeatFont};font-weight:700;letter-spacing:0.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeTicketHtml(t.kursi)}</strong>
                    </div>
                </div>
            </div>
        `;
    }

    function syncTicketDisplayScale() {
        const stage = document.getElementById('ticketDisplayStage');
        const receipt = document.getElementById('ticketDisplayReceipt');
        if (!stage || !receipt) return;
        const cw = stage.clientWidth;
        if (cw <= 0) return;
        const scale = Math.min(1.185, cw / 640);
        receipt.style.transform = `scale(${scale.toFixed(4)})`;
        stage.style.height = `${Math.ceil(180 * scale)}px`;
    }
    window.addEventListener('resize', syncTicketDisplayScale);

    function renderAndShowThermalTicket(src) {
        const t = buildThermalTicketData(src);
        const ticketHtml = buildThermalTicketHtml(t);

        const displayEl = document.getElementById('ticketDisplayReceipt');
        if (displayEl) displayEl.innerHTML = ticketHtml;

        const printEl = document.getElementById('thermalReceipt');
        if (printEl) printEl.innerHTML = ticketHtml;

        currentTicketDataForBT = t;

        const waNum = String(t.hp || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
        const textWa = `AGEN DAMRI KAWUNGANTEN\n${t.armada}\nE-TIKET (TIKET RESMI)\nTgl Beli: ${t.tglBeli}\n\n` +
            `Kode Boking (Ketuk untuk salin):\n` +
            `\`${t.idTiket}\`\n\n` +
            `Rute: ${t.asalFull} -> ${t.tujuanFull}\n` +
            `Tanggal: ${t.tglBerangkat}\n` +
            `Jam: ${t.jam} WIB\n` +
            `Jumlah Penumpang: ${t.jumlahPnp}\n` +
            `Nomor Kursi: ${t.kursi}\n` +
            `Nama: ${t.nama}\n` +
            `Titik Naik: ${t.titikNaik}\n` +
            (t.keterangan && t.keterangan !== '-' ? `Keterangan: ${t.keterangan}\n` : '') +
            `Harga Tiket (${t.qty} x ${t.hargaSatuan}): ${t.subtotalTiket}\n` +
            `Biaya Tambahan/Tiket: ${t.hasBiayaTambahan ? `${t.biayaTambahanFormatted}${t.biayaTambahanKet ? ' (' + t.biayaTambahanKet + ')' : ''}` : '-'}\n` +
            `TOTAL BAYAR: ${t.totalHarga}\n\n` +
            `HADIR 30 MENIT SEBELUM PEMBERANGKATAN\n` +
            `TIKET TIDAK BISA DICANCEL MENDADAK (MAX 1x24jam)\n\n` +
            `Info: 082133607759\n` +
            `Website: agendamrikawunganten.net`;
        currentTicketWaText = waNum ? `https://wa.me/${waNum}?text=${encodeURIComponent(textWa)}` : '';

        openEticketModal();
    }

    function openETicket(id) {
        const b = getBooking(id);
        if (!b) return;

        const armada = b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
        const armadaName = armada ? armada.name : (b.armadaName || '-');
        const rawTujuan = b.tujuan || b['Tujuan'] || (armada ? armada.destination : '-');
        const dObj = parseIndoDate(b.dateTravel || '-');
        const formattedDate = dObj
            ? `${INDO_DAYS[dObj.getDay()]}, ${dObj.getDate()} ${INDO_MONTHS[dObj.getMonth()]} ${dObj.getFullYear()}`
            : (b.dateTravel || '-');
        const qty = parseInt(b.qty, 10) || 1;
        const extraParsedForTicket = parseBiayaTambahanData(b.keterangan || b.ket || '', qty);
        const rawTotalForTicket = (b.totalHarga !== undefined && b.totalHarga !== null)
            ? parseInt(String(b.totalHarga).replace(/[^0-9]/g, ''), 10)
            : (b.total !== undefined && b.total !== null ? parseInt(String(b.total).replace(/[^0-9]/g, ''), 10) : 0);
        const derivedTicketUnit = rawTotalForTicket > 0
            ? Math.max(0, Math.round((rawTotalForTicket - extraParsedForTicket.totalBiayaTambahan) / qty))
            : 0;
        const storedUnitHarga = (parseInt(b.unitPrice, 10) || 0) || derivedTicketUnit;
        const harga = storedUnitHarga > 0 ? storedUnitHarga : getEffectiveHarga(armada, dObj);
        const totalHargaData = rawTotalForTicket > 0 ? rawTotalForTicket : ((harga * qty) + extraParsedForTicket.totalBiayaTambahan);
        const isPaid = (b.status === 'paid' || b.status === 'Lunas' || b.status === 'ACC' || b.status === 'LUNAS');

        renderAndShowThermalTicket({
            idTiket: b.bookingId,
            createdAt: b.createdAt,
            armadaName,
            rawTujuan,
            dateTravel: formattedDate,
            jam: b.waktu || '-',
            qty,
            kursi: b.kursi || '-',
            nama: b.name || '-',
            hp: b.hp || '',
            keterangan: b.keterangan || b.ket || '-',
            hargaSatuan: harga,
            totalHarga: totalHargaData,
            status: isPaid ? 'LUNAS' : 'BELUM LUNAS'
        });
    }

    function closeETicket() {
        const modal = document.getElementById('ticketModal');
        const inner = document.getElementById('ticketModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300);
    }

    function printETicket() {
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        if (isMobile) {
            printRawBT();
        } else {
            window.print();
        }
    }

    function kirimWaTicket() {
        if(typeof currentTicketWaText !== 'undefined' && currentTicketWaText) {
            window.open(currentTicketWaText, '_blank');
        } else {
            alert('Link WhatsApp belum tersedia.');
        }
    }

    async function executeAcc() {
        if (!activeAccId) return;
        const id = activeAccId;
        closeConfirmModal();
        document.getElementById('loadingOverlay').classList.remove('hidden');

        try {
            const payload = { id_tiket: id, status: "LUNAS", pembayaran: "LUNAS" };
            const res = await postToSheets('updateStatus', payload);

            if (res && res.status === "success") {
                const bIndex = cachedBookings.findIndex(b => b.bookingId === id);
                if (bIndex !== -1) {
                    cachedBookings[bIndex].status = 'paid';
                    cachedBookings[bIndex].pembayaran = 'LUNAS';
                    localStorage.setItem("app_bookings", JSON.stringify(cachedBookings));
                }
                showMessage("Berhasil! Data di database sudah di-ACC.");
                
                // Tutup modal notifikasi jika terbuka
                if (typeof closeNotifModal === 'function') closeNotifModal();
                // Tutup modal detail booking jika terbuka
                if (typeof closeBookingDetailModal === 'function') closeBookingDetailModal();
                
                // Lempar ke menu manifest (today)
                if (typeof switchMenu === 'function') switchMenu('today');
            } else {
                showMessage("Gagal ACC: " + (res.message || "Unknown error"));
            }
        } catch (e) {
            console.error(e);
            showMessage("Gagal terhubung ke database!");
        }

        document.getElementById('loadingOverlay').classList.add('hidden');
        renderAll();
    }

    // ========================================
    // REFRESH & MESSAGES
    // ========================================
    async function refreshData() {
        await loadAllData();
        showMessage("Data berhasil disinkronisasi!");
    }

    function showMessage(msg, isError = false) {
        const alertBox = document.getElementById('customAlert');
        document.getElementById('alertText').innerText = msg;
        alertBox.style.backgroundColor = isError ? '#ef4444' : '#10b981';
        alertBox.style.display = 'flex';
        setTimeout(() => alertBox.style.display = 'none', 3000);
    }

    // ========================================
    // AP3 DAMRI LOGIC
    // ========================================
    let ap3RowCount = 0;

    function openAp3Modal() {
        const modal = document.getElementById('ap3Modal');
        const inner = document.getElementById('ap3ModalInner');
        
        document.getElementById('ap3BusCode').value = '';
        document.getElementById('ap3Crew').value = '';
        document.getElementById('ap3Tbody').innerHTML = '';
        ap3RowCount = 0;
        
        addAp3Row();

        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
        }, 10);
    }

    function closeAp3Modal() {
        const modal = document.getElementById('ap3Modal');
        const inner = document.getElementById('ap3ModalInner');
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300);
    }

    function addAp3Row() {
        ap3RowCount++;
        const tbody = document.getElementById('ap3Tbody');
        const row = document.createElement('div');
        row.id = 'ap3row-' + ap3RowCount;
        row.className = 'bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col md:flex-row gap-2 relative ap3-item-row';
        row.innerHTML = `
            <div class="absolute -top-2 -left-2 w-6 h-6 bg-amber-500 text-white rounded-full flex items-center justify-center text-[10px] font-black border-2 border-white shadow-sm z-10">${ap3RowCount}</div>
            
            <div class="grid grid-cols-2 md:grid-cols-4 gap-2 flex-1">
                <div>
                    <label class="block md:hidden text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Dari</label>
                    <input type="text" class="ap3-dari w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-500 font-bold text-slate-800" placeholder="Dari">
                </div>
                <div>
                    <label class="block md:hidden text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Ke</label>
                    <input type="text" class="ap3-ke w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-500 font-bold text-slate-800" placeholder="Ke">
                </div>
                <div>
                    <label class="block md:hidden text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Jumlah PNP</label>
                    <input type="number" class="ap3-pnp w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-500 font-bold text-slate-800" placeholder="PNP" min="1">
                </div>
                <div>
                    <label class="block md:hidden text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Tarif (Rp)</label>
                    <input type="number" class="ap3-tarif w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-500 font-bold text-slate-800" placeholder="Tarif (Rp)" min="0">
                </div>
            </div>
            
            <button onclick="document.getElementById('ap3row-${ap3RowCount}').remove()" class="w-full md:w-10 h-10 md:h-auto shrink-0 flex items-center justify-center text-red-500 hover:text-white bg-red-50 hover:bg-red-500 rounded-lg transition-colors border border-red-100 hover:border-red-500 mt-2 md:mt-0">
                <i class="fas fa-trash"></i>
            </button>
        `;
        tbody.appendChild(row);
    }

    function calculateAp3() {
        const busCode = document.getElementById('ap3BusCode').value || '-';
        const crewName = document.getElementById('ap3Crew').value || '-';
        
        const rows = [];
        let totalPnp = 0;
        let totalJumlah = 0;
        
        document.querySelectorAll('#ap3Tbody .ap3-item-row').forEach(row => {
            const dari = row.querySelector('.ap3-dari').value || '';
            const ke = row.querySelector('.ap3-ke').value || '';
            const pnp = parseInt(row.querySelector('.ap3-pnp').value) || 0;
            const tarif = parseInt(row.querySelector('.ap3-tarif').value) || 0;
            
            if(dari || ke || pnp || tarif) {
                const jumlah = pnp * tarif;
                totalPnp += pnp;
                totalJumlah += jumlah;
                rows.push({ dari, ke, pnp, tarif, jumlah });
            }
        });

        if (rows.length === 0) {
            showMessage("Silakan isi minimal satu baris data penumpang.", true);
            return;
        }

        const komisi = Math.round(totalJumlah * 0.098);
        const pendapatanBersih = totalJumlah - komisi;
        
        const htmlContent = `
            <div class="text-left bg-slate-50 p-4 rounded-xl text-sm space-y-2 border border-slate-200">
                <div class="flex justify-between border-b border-slate-200 pb-2"><span class="font-bold text-slate-500">Bus Code:</span> <span class="font-black">${busCode}</span></div>
                <div class="flex justify-between border-b border-slate-200 pb-2"><span class="font-bold text-slate-500">Crew Name:</span> <span class="font-black">${crewName}</span></div>
                <div class="flex justify-between border-b border-slate-200 pb-2"><span class="font-bold text-slate-500">Total Penumpang:</span> <span class="font-black text-blue-600">${totalPnp} Orang</span></div>
                <div class="flex justify-between border-b border-slate-200 pb-2"><span class="font-bold text-slate-500">Pendapatan Angkutan:</span> <span class="font-black">${formatRupiah(totalJumlah)}</span></div>
                <div class="flex justify-between border-b border-slate-200 pb-2"><span class="font-bold text-slate-500">Komisi Agen (9,8%):</span> <span class="font-black text-red-500">- ${formatRupiah(komisi)}</span></div>
                <div class="flex justify-between pt-2 mt-2"><span class="font-black text-slate-700">Pendapatan Bersih (Disetorkan):</span> <span class="font-black text-green-600 text-lg">${formatRupiah(pendapatanBersih)}</span></div>
            </div>
        `;

        Swal.fire({
            title: 'Hasil Kalkulasi AP/3',
            html: htmlContent,
            icon: 'info',
            confirmButtonText: 'Tutup & Kembali',
            confirmButtonColor: '#8E2635',
            customClass: {
                popup: 'rounded-3xl',
                title: 'text-xl font-black text-slate-800',
                htmlContainer: 'mx-0',
                container: 'z-[9999]'
            }
        });
    }

    // ========================================
    // EDIT MODAL LOGIC
    // ========================================
    function getEditSelectableArmadas(fallbackArmada = null) {
        const all = getArmadas();
        const active = all.filter(a => a.isActive !== false);
        const list = active.length > 0 ? [...active] : [...all];
        if (fallbackArmada && !list.some(a => a.id === fallbackArmada.id)) {
            list.push(fallbackArmada);
        }
        return list;
    }

    function openEditBookingModal(id) {
        const b = getBooking(id);
        if(!b) return;
        
        document.getElementById('editBookingId').value = b.bookingId;
        document.getElementById('editBookingIdDisplay').innerText = b.bookingId;
        document.getElementById('editBookingNama').value = b.name;
        document.getElementById('editBookingHp').value = b.hp;
        document.getElementById('editBookingAlamat').value = b.alamat && b.alamat !== '-' ? b.alamat : '';
        
        const parsedEditBiaya = parseBiayaTambahanData(b.keterangan || b.ket || '', b.qty);
        let rawKet = parsedEditBiaya.cleanKet === '-' ? '' : parsedEditBiaya.cleanKet;
        if (parsedEditBiaya.hasBiayaTambahan) {
            document.getElementById('editBookingBiayaTambahanKet').value = parsedEditBiaya.ketTambahan;
            document.getElementById('editBookingBiayaTambahanNominal').value = parsedEditBiaya.perTiketBiayaTambahan;
            document.querySelector('input[name="editBookingHasBiayaTambahan"][value="yes"]').checked = true;
        } else {
            document.getElementById('editBookingBiayaTambahanKet').value = '';
            document.getElementById('editBookingBiayaTambahanNominal').value = 0;
            document.querySelector('input[name="editBookingHasBiayaTambahan"][value="no"]').checked = true;
        }
        if(document.getElementById('editBookingKeterangan')) document.getElementById('editBookingKeterangan').value = rawKet;

        const formEl = document.getElementById('formEditBooking');
        if (formEl) {
            formEl.dataset.isPulang = String(b.tujuan || '').startsWith('[PULANG] ') ? '1' : '0';
        }

        toggleEditBiayaTambahan();
        document.getElementById('editBookingPnp').value = b.qty;
        const prefillKursi = (b.kursi && b.kursi !== '-') ? b.kursi.split(',').map(s=>s.trim()).filter(Boolean) : [];
        editBookingSelectedSeats = new Set(prefillKursi);
        updateEditBookingSeatDisplay();
        const currentArmadaForEdit = b.armadaId && b.armadaId !== 'UNKNOWN' ? getArmada(b.armadaId) : null;
        const statusSelect = document.getElementById('editBookingStatus');
        if (statusSelect) {
            statusSelect.value = (b.status === 'BELUM LUNAS') ? 'BELUM LUNAS' : 'LUNAS';
        }

        const dObj = parseIndoDate(b.dateTravel);
        if(dObj) {
            document.getElementById('editBookingDate').value = getLocalYYYYMMDD(dObj);
        } else {
            document.getElementById('editBookingDate').value = '';
        }

        const selectableArmadas = getEditSelectableArmadas(currentArmadaForEdit);
        const uniqueNames = [...new Set(selectableArmadas.map(a => a.name))];
        const nameSelect = document.getElementById('editBookingArmadaName');
        nameSelect.innerHTML = '<option value="">-- Pilih Armada --</option>' + uniqueNames.map(n => `<option value="${n}">${n}</option>`).join('');
        document.getElementById('editBookingArmadaRute').innerHTML = '';
        document.getElementById('editBookingArmadaJam').innerHTML = '';
        document.getElementById('editBookingArmada').value = '';
        
        if (currentArmadaForEdit) {
            nameSelect.value = currentArmadaForEdit.name;
            updateEditBookingRute();
            document.getElementById('editBookingArmadaRute').value = currentArmadaForEdit.destination;
            updateEditBookingJam();
            
            // Fix: Prioritaskan waktu dari data booking jika ada dan valid
            const bWaktu = b.waktu || b['WAKTU'];
            const jamSelect = document.getElementById('editBookingArmadaJam');
            const jamOptions = Array.from(jamSelect.options).map(o => o.value);
            const waktuToSelect = (bWaktu && jamOptions.includes(bWaktu)) ? bWaktu : currentArmadaForEdit.time;
            jamSelect.value = waktuToSelect;
            
            updateEditBookingArmadaId(true);
        }

        const editSeatCollapse = document.getElementById('editBookingSeatCollapse');
        if (editSeatCollapse) editSeatCollapse.dataset.dirty = '1';
        const resolvedSeatArmada = getArmada(document.getElementById('editBookingArmada').value) || currentArmadaForEdit;
        if (typeof toggleSeatPickerSection === 'function') {
            toggleSeatPickerSection('editBooking', !isMobileSeatViewport());
        } else if (typeof loadEditBookingSeatMap === 'function') {
            loadEditBookingSeatMap(b.bookingId, resolvedSeatArmada, b.dateTravel, prefillKursi);
        }

        // Preserve existing booked unit price so editing date doesn't silently revert to an older price
        const qtyNum = Math.max(1, parseInt(b.qty, 10) || 1);
        const derivedFromTotal = (parseInt(b.totalPrice, 10) > 0)
            ? Math.max(0, Math.round((parseInt(b.totalPrice, 10) - parsedEditBiaya.totalBiayaTambahan) / qtyNum))
            : 0;
        const resolvedArmada = getArmada(document.getElementById('editBookingArmada').value) || currentArmadaForEdit;
        const savedUnitHarga = (parseInt(b.unitPrice, 10) || 0) || derivedFromTotal;
        const initialHarga = savedUnitHarga > 0 ? savedUnitHarga : getEffectiveHarga(resolvedArmada, dObj);
        const hargaInput = document.getElementById('editBookingHargaSatuan');
        if (hargaInput) {
            hargaInput.value = initialHarga > 0 ? initialHarga : 0;
        }

        recalcEditBooking();

        const m = document.getElementById('modalEditBooking');
        const c = document.getElementById('modalEditBookingContent');
        m.classList.remove('hidden');
        m.classList.add('flex');
        setTimeout(() => { 
            m.classList.remove('opacity-0'); 
            c.classList.remove('scale-95');
            if (window.innerWidth < 768) {
                c.style.transform = 'scale(0.9)';
            }
        }, 10);
    }

    function closeEditBookingModal() {
        const m = document.getElementById('modalEditBooking');
        const c = document.getElementById('modalEditBookingContent');
        m.classList.add('opacity-0'); c.classList.add('scale-95');
        c.style.transform = '';
        setTimeout(() => { m.classList.add('hidden'); m.classList.remove('flex'); }, 300);
    }

    function updateEditBookingRute() {
        const id = document.getElementById('editBookingId')?.value;
        const b = id ? getBooking(id) : null;
        const fallbackArmada = b && b.armadaId ? getArmada(b.armadaId) : null;
        const armadas = getEditSelectableArmadas(fallbackArmada);
        const name = document.getElementById('editBookingArmadaName').value;
        const ruteSelect = document.getElementById('editBookingArmadaRute');
        
        const filtered = armadas.filter(a => a.name === name);
        const uniqueRute = [...new Set(filtered.map(a => a.destination))];
        ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>' + uniqueRute.map(r => `<option value="${r}">${r}</option>`).join('');
        
        document.getElementById('editBookingArmadaJam').innerHTML = '';
        document.getElementById('editBookingArmada').value = '';
        recalcEditBooking();
    }

    function updateEditBookingJam() {
        const id = document.getElementById('editBookingId')?.value;
        const b = id ? getBooking(id) : null;
        const fallbackArmada = b && b.armadaId ? getArmada(b.armadaId) : null;
        const armadas = getEditSelectableArmadas(fallbackArmada);
        const name = document.getElementById('editBookingArmadaName').value;
        const rute = document.getElementById('editBookingArmadaRute').value;
        const jamSelect = document.getElementById('editBookingArmadaJam');
        
        const filtered = armadas.filter(a => a.name === name && a.destination === rute);
        const uniqueJam = [...new Set(filtered.map(a => a.time))];
        jamSelect.innerHTML = '<option value="">-- Pilih Jam --</option>' + uniqueJam.map(j => `<option value="${j}">${j}</option>`).join('');
        
        document.getElementById('editBookingArmada').value = '';
        recalcEditBooking();
    }

    function updateEditBookingArmadaId(keepExistingPrice = false) {
        const armadas = getArmadas();
        const name = document.getElementById('editBookingArmadaName').value;
        const rute = document.getElementById('editBookingArmadaRute').value;
        const jam = document.getElementById('editBookingArmadaJam').value;
        
        const activeMatch = armadas.find(a => a.isActive !== false && a.name === name && a.destination === rute && a.time === jam);
        const armada = activeMatch || armadas.find(a => a.name === name && a.destination === rute && a.time === jam);
        if (armada) {
            document.getElementById('editBookingArmada').value = armada.id;
            if (!keepExistingPrice) {
                const rawDate = document.getElementById('editBookingDate')?.value;
                const dObjForHarga = parseLocalDateInput(rawDate);
                const hargaInput = document.getElementById('editBookingHargaSatuan');
                if (hargaInput) {
                    hargaInput.value = getEffectiveHarga(armada, dObjForHarga);
                }
                const editSeatCollapse = document.getElementById('editBookingSeatCollapse');
                if (editSeatCollapse) editSeatCollapse.dataset.dirty = '1';
                if (typeof isSeatPickerExpanded === 'function' && isSeatPickerExpanded('editBooking') && typeof loadEditBookingSeatMap === 'function') {
                    const id = document.getElementById('editBookingId')?.value;
                    loadEditBookingSeatMap(id, armada, formatIndoDateFromInput(rawDate));
                }
            }
        } else {
            document.getElementById('editBookingArmada').value = '';
        }
        recalcEditBooking();
    }

    function onEditBookingDateChange() {
        const armadaId = document.getElementById('editBookingArmada')?.value;
        const armada = getArmada(armadaId);
        const rawDate = document.getElementById('editBookingDate')?.value;
        const dObjForHarga = parseLocalDateInput(rawDate);
        const hargaInput = document.getElementById('editBookingHargaSatuan');

        // Only update price on date change when an active Harga Khusus rule matches the new date;
        // otherwise preserve the booking's existing ticket price.
        if (armada && dObjForHarga && hargaInput) {
            const activeHk = getActiveHargaKhususRule(armada, dObjForHarga);
            if (activeHk && parseInt(activeHk.hargaBaru, 10) > 0) {
                hargaInput.value = parseInt(activeHk.hargaBaru, 10);
            }
        }

        recalcEditBooking();

        const editSeatCollapse = document.getElementById('editBookingSeatCollapse');
        if (editSeatCollapse) editSeatCollapse.dataset.dirty = '1';
        if (typeof isSeatPickerExpanded === 'function' && isSeatPickerExpanded('editBooking') && typeof loadEditBookingSeatMap === 'function' && rawDate) {
            const id = document.getElementById('editBookingId')?.value;
            loadEditBookingSeatMap(id, armada, formatIndoDateFromInput(rawDate));
            if (editSeatCollapse) editSeatCollapse.dataset.dirty = '0';
        }
    }

    let editLastPnp = 0;
    function renderEditBookingKursi(prefill = null) {
        const qty = parseInt(document.getElementById('editBookingPnp').value) || 1;
        if (!prefill && qty === editLastPnp) return;
        
        const existing = [];
        if (prefill) {
            existing.push(...prefill);
        } else {
            for (let i = 1; i <= editLastPnp; i++) {
                const el = document.getElementById('editBookingKursi_' + i);
                if (el) existing.push(el.value);
            }
        }
        
        editLastPnp = qty;
        const container = document.getElementById('editBookingKursiContainer');
        if (!container) return;
        container.innerHTML = '';
        
        const label = document.createElement('label');
        label.className = 'block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2';
        label.innerText = 'Nomor Kursi (Opsional, Wajib terisi semua jika diisi)';
        container.appendChild(label);
        
        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-2 gap-2';
        
        for (let i = 1; i <= qty; i++) {
            const input = document.createElement('input');
            input.type = 'text';
            input.id = 'editBookingKursi_' + i;
            input.placeholder = 'Kursi ' + i;
            if (existing[i-1]) input.value = existing[i-1].trim();
            input.className = 'w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200 transition-all text-center';
            grid.appendChild(input);
        }
        container.appendChild(grid);
    }

    function toggleEditBiayaTambahan() {
        const hasBiayaTambahan = document.querySelector('input[name="editBookingHasBiayaTambahan"]:checked').value === 'yes';
        const container = document.getElementById('editBookingBiayaTambahanContainer');
        if (hasBiayaTambahan) {
            container.classList.remove('hidden');
        } else {
            container.classList.add('hidden');
            document.getElementById('editBookingBiayaTambahanNominal').value = 0;
        }
        recalcEditBooking();
    }

    function recalcEditBooking() {
        renderEditBookingKursi();
        if (typeof updateEditBookingSeatDisplay === 'function') updateEditBookingSeatDisplay();
        const armadaId = document.getElementById('editBookingArmada').value;
        const qty = parseInt(document.getElementById('editBookingPnp').value) || 1;
        const armada = getArmada(armadaId);
        
        const hasBiayaTambahan = document.querySelector('input[name="editBookingHasBiayaTambahan"]:checked').value === 'yes';
        const nominalBiayaPerTiket = hasBiayaTambahan ? (parseInt(document.getElementById('editBookingBiayaTambahanNominal').value) || 0) : 0;
        const totalBiayaTambahan = nominalBiayaPerTiket * qty;
        updateBiayaTambahanHint('editBookingBiayaTambahanTotalHint', nominalBiayaPerTiket, qty);
        
        const rawDate = document.getElementById('editBookingDate').value;
        let dObjForHarga = parseLocalDateInput(rawDate);
        if (!dObjForHarga) {
            const id = document.getElementById('editBookingId').value;
            const b = cachedBookings.find(bk => bk.bookingId === id);
            if (b) dObjForHarga = parseIndoDate(b.dateTravel);
        }
        
        const hargaInput = document.getElementById('editBookingHargaSatuan');
        const inputVal = hargaInput ? parseInt(hargaInput.value, 10) : NaN;
        const unitHarga = (!isNaN(inputVal) && inputVal > 0)
            ? inputVal
            : (armada ? getEffectiveHarga(armada, dObjForHarga) : 0);

        if (unitHarga > 0 || totalBiayaTambahan > 0) {
            const total = (unitHarga * qty) + totalBiayaTambahan;
            document.getElementById('editBookingTotalDisplay').innerText = formatRupiah(total);
        } else {
            document.getElementById('editBookingTotalDisplay').innerText = 'Rp 0';
        }
    }

    async function submitEditBooking(e) {
        e.preventDefault();
        const btn = document.getElementById('btnSubmitEditBooking');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> MENYIMPAN...';
        btn.disabled = true;

        const id = document.getElementById('editBookingId').value;
        const armadaId = document.getElementById('editBookingArmada').value;
        const armada = getArmada(armadaId);
        
        const rawDate = document.getElementById('editBookingDate').value;
        let formattedDate = "";
        if(rawDate) {
            const [yyyy, mm, dd] = rawDate.split('-');
            const dObj = new Date(parseInt(yyyy), parseInt(mm)-1, parseInt(dd));
            formattedDate = INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();
        } else {
            // fallback if rawDate is empty
            const b = cachedBookings.find(bk => bk.bookingId === id);
            formattedDate = b ? b.dateTravel : '';
        }

        const qty = parseInt(document.getElementById('editBookingPnp').value) || 1;
        
        const kursiString = editBookingSelectedSeats.size > 0 ? [...editBookingSelectedSeats].join(', ') : '';

        const dObjForHarga = parseIndoDate(formattedDate);
        const hargaInputVal = parseInt(document.getElementById('editBookingHargaSatuan')?.value || '0', 10) || 0;
        const hargaEff = hargaInputVal > 0 ? hargaInputVal : getEffectiveHarga(armada, dObjForHarga);
        const isPulang = document.getElementById('formEditBooking')?.dataset?.isPulang === '1';
        const baseDest = armada ? armada.destination : '';
        const finalTujuan = (isPulang && baseDest && !baseDest.startsWith('[PULANG] ')) ? ('[PULANG] ' + baseDest) : baseDest;
        
        let finalKet = document.getElementById('editBookingKeterangan') ? document.getElementById('editBookingKeterangan').value.trim() : '';
        const hasBiayaTambahan = document.querySelector('input[name="editBookingHasBiayaTambahan"]:checked').value === 'yes';
        const nominalBiayaPerTiket = hasBiayaTambahan ? (parseInt(document.getElementById('editBookingBiayaTambahanNominal').value) || 0) : 0;
        const ketBiayaTambahan = hasBiayaTambahan ? document.getElementById('editBookingBiayaTambahanKet').value : '';
        const totalBiayaTambahan = nominalBiayaPerTiket * qty;
        
        if (hasBiayaTambahan && totalBiayaTambahan > 0) {
            const ketTambahanText = formatBiayaTambahanNote(ketBiayaTambahan, nominalBiayaPerTiket, qty);
            finalKet = finalKet ? `${finalKet}, ${ketTambahanText}` : ketTambahanText;
        }

        const payload = {
            id_tiket: id,
            nama: document.getElementById('editBookingNama').value,
            hp: document.getElementById('editBookingHp').value,
            alamat: document.getElementById('editBookingAlamat').value,
            keterangan: finalKet,
            tanggalPemberangkatan: formattedDate,
            jenisKendaraan: armada ? armada.name : '',
            tujuan: finalTujuan,
            jumlahPnp: qty,
            nomorKursi: kursiString,
            harga: hargaEff,
            totalHarga: (hargaEff * qty) + totalBiayaTambahan,
            waktu: armada ? armada.time : ''
        };
        const statusSelect = document.getElementById('editBookingStatus');
        if (statusSelect) payload.status = statusSelect.value;

        try {
            const res = await postToSheets('editBookingData', payload);
            if(res.status === 'success') {
                showMessage('Data pesanan berhasil diperbarui!');
                closeEditBookingModal();
                await refreshData();
            } else {
                showMessage('Gagal menyimpan pesanan', true);
            }
        } catch(err) {
            showMessage('Kesalahan jaringan', true);
        }
        
        btn.innerText = 'Simpan Perubahan';
        btn.disabled = false;
    }

    function openEditArmadaModal(id) {
        try {
            const a = getArmada(id);
            if (!a) return;

            document.getElementById('editArmadaId').value = a.id;
            document.getElementById('editArmadaIdDisplay').innerText = a.id;
            document.getElementById('editArmadaNama').value = a.name;
            document.getElementById('editArmadaTujuan').value = a.destination;
            document.getElementById('editArmadaJam').value = a.time;
            document.getElementById('editArmadaHarga').value = a.price;

            const seatEl = document.getElementById('editArmadaSeat');
            if (seatEl) seatEl.value = a.capacity;

            const targetTipe = a.tipeArmada || 'Bus Besar';
            const tipeEl = document.getElementById('editArmadaTipe');
            if (tipeEl) {
                if (![...tipeEl.options].some(o => o.value === targetTipe)) {
                    const opt = document.createElement('option');
                    opt.value = targetTipe;
                    opt.textContent = targetTipe;
                    tipeEl.appendChild(opt);
                }
                tipeEl.value = targetTipe;
            }

            const formEl = document.getElementById('formEditArmada');
            if (formEl) {
                formEl.dataset.origCapacity = String(a.capacity || '');
                formEl.dataset.origTipe = targetTipe;
            }

            if (typeof populateDenahDropdown === 'function') populateDenahDropdown('editArmadaDenah', a.denahId, targetTipe);

            const m = document.getElementById('modalEditArmada');
            const c = document.getElementById('modalEditArmadaContent');

            if (m) document.body.appendChild(m); // Safety append

            m.classList.remove('hidden');
            m.classList.add('flex');
            setTimeout(() => {
                if (c) {
                    c.classList.remove('scale-95', 'opacity-0');
                    c.classList.add('scale-100', 'opacity-100');
                }
            }, 10);
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'Error openEdit', text: e.message, confirmButtonColor: '#8E2635' });
        }
    }

    function closeEditArmadaModal() {
        const m = document.getElementById('modalEditArmada');
        const c = document.getElementById('modalEditArmadaContent');
        if (c) {
            c.classList.remove('scale-100', 'opacity-100');
            c.classList.add('scale-95', 'opacity-0');
        }
        setTimeout(() => {
            if (m) {
                m.classList.remove('flex');
                m.classList.add('hidden');
            }
        }, 300);
    }

    async function submitEditArmada(e) {
        e.preventDefault();
        const btn = document.getElementById('btnSubmitEditArmada');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> MENYIMPAN...'; btn.disabled = true;

        const tipeVal = document.getElementById('editArmadaTipe')?.value || 'Bus Besar';
        const denahVal = document.getElementById('editArmadaDenah')?.value || null;
        const formEl = document.getElementById('formEditArmada');
        const origCapacity = parseInt(formEl?.dataset?.origCapacity || '0', 10);
        const origTipe = formEl?.dataset?.origTipe || '';

        let calculatedSeat = 0;
        if (denahVal && typeof getDenah === 'function') {
            const dObj = getDenah(denahVal);
            if (dObj && dObj.totalKursi) calculatedSeat = dObj.totalKursi;
        }
        if (!calculatedSeat && !denahVal && origCapacity > 0 && tipeVal === origTipe) {
            calculatedSeat = origCapacity;
        }
        if (!calculatedSeat) {
            const defaultSeatsByType = { 'Hiace': 14, 'Bus Besar': 40, 'Long Elf': 19, 'Medium Bus': 31, 'Elf Short': 12, 'Innova / MPV': 7, 'Innova/MPV': 7 };
            calculatedSeat = defaultSeatsByType[tipeVal] || 40;
        }

        const payload = {
            id_armada: document.getElementById('editArmadaId').value,
            nama_armada: document.getElementById('editArmadaNama').value,
            tujuan_armada: document.getElementById('editArmadaTujuan').value,
            jam: document.getElementById('editArmadaJam').value,
            harga: document.getElementById('editArmadaHarga').value,
            seat: calculatedSeat,
            tipe_armada: tipeVal,
            denah_id: denahVal
        };

        try {
            const res = await postToSheets('editArmadaData', payload);
            if(res.status === 'success') {
                showMessage('Data armada berhasil diperbarui!');
                closeEditArmadaModal();
                refreshData();
            } else {
                showMessage('Gagal menyimpan armada', true);
            }
        } catch(err) {
            showMessage('Kesalahan jaringan', true);
        }
        
        btn.innerText = 'Simpan Perubahan';
        btn.disabled = false;
    }

    // ========================================
    // TAMBAH ARMADA
    // ========================================
    function toggleAddArmadaTujuanInput() {
        const select = document.getElementById('addArmadaTujuanSelect');
        const inputContainer = document.getElementById('addArmadaTujuanInputContainer');
        const input = document.getElementById('addArmadaTujuan');
        if (!select || !inputContainer || !input) return;
        if (select.value === 'LAIN') {
            inputContainer.classList.remove('hidden');
            input.required = true;
            input.value = '';
        } else {
            inputContainer.classList.add('hidden');
            input.required = false;
        }
    }

    function toggleAddArmadaNamaInput() {
        const select = document.getElementById('addArmadaNamaSelect');
        const inputContainer = document.getElementById('addArmadaNamaInputContainer');
        const input = document.getElementById('addArmadaNama');
        const tujuanSelect = document.getElementById('addArmadaTujuanSelect');
        
        if (!select || !inputContainer || !input) return;
        
        if (select.value === 'BARU') {
            inputContainer.classList.remove('hidden');
            input.required = true;
            input.value = '';
            
            // If new armada, populate tujuan with all unique destinations or just empty
            if (tujuanSelect) {
                tujuanSelect.innerHTML = '<option value="">Pilih Tujuan...</option><option value="LAIN">+ Tujuan Lain</option>';
                tujuanSelect.value = 'LAIN';
                toggleAddArmadaTujuanInput();
            }
        } else {
            inputContainer.classList.add('hidden');
            input.required = false;
            
            // Auto-populate Tujuan dropdown based on selected Armada Name
            if (tujuanSelect && select.value !== '') {
                const armadas = getArmadas();
                const relatedArmadas = armadas.filter(a => a.name.toUpperCase() === select.value.toUpperCase());
                const uniqueDestinations = [...new Set(relatedArmadas.map(a => a.destination))].sort();
                
                let html = '<option value="">Pilih Tujuan...</option>';
                uniqueDestinations.forEach(dest => {
                    html += `<option value="${dest}">${dest}</option>`;
                });
                html += '<option value="LAIN">+ Tujuan Lain</option>';
                tujuanSelect.innerHTML = html;
                
                // Auto select the first destination if available
                if (uniqueDestinations.length > 0) {
                    tujuanSelect.value = uniqueDestinations[0];
                    const match = relatedArmadas.find(a => a.destination === uniqueDestinations[0]);
                    if (match) {
                        document.getElementById('addArmadaHarga').value = match.price;
                    }
                } else {
                    tujuanSelect.value = 'LAIN';
                }
                toggleAddArmadaTujuanInput();

                // Auto-sync Tipe Armada and Denah to match the selected PO!
                if (relatedArmadas.length > 0) {
                    const poArmada = relatedArmadas[0];
                    const poTipe = poArmada.tipeArmada || 'Bus Besar';
                    const poDenah = poArmada.denahId && typeof getDenah === 'function' ? getDenah(poArmada.denahId) : null;
                    const poSeat = poDenah?.totalKursi || poArmada.capacity || 40;

                    const tipeSelect = document.getElementById('addArmadaTipe');
                    if (tipeSelect) tipeSelect.value = poTipe;

                    const denahSelect = document.getElementById('addArmadaDenah');
                    if (denahSelect && poArmada.denahId) denahSelect.value = poArmada.denahId;

                    const hintEl = document.getElementById('addArmadaPoHint');
                    if (hintEl) {
                        hintEl.classList.remove('hidden');
                        hintEl.innerHTML = `<i class="fas fa-check-circle text-emerald-600 mr-1"></i> PO <b>${select.value}</b>: Tipe <b>${poTipe}</b> (${poSeat} Kursi) — Otomatis mengikuti PO.`;
                    }
                }
            } else if (tujuanSelect) {
                tujuanSelect.innerHTML = '<option value="">Pilih Tujuan...</option><option value="LAIN">+ Tujuan Lain</option>';
                tujuanSelect.value = '';
                toggleAddArmadaTujuanInput();
            }
        }
    }

    function openAddArmadaModal() {
        try {
            document.getElementById('formAddArmada').reset();
            
            const armadas = getArmadas();
            const uniqueNames = [...new Set(armadas.map(a => a.name.toUpperCase()))].sort();
            const select = document.getElementById('addArmadaNamaSelect');
            const tujuanSelect = document.getElementById('addArmadaTujuanSelect');

            if (select) {
                let html = '<option value="">Pilih Armada...</option>';
                uniqueNames.forEach(name => {
                    html += `<option value="${name}">${name}</option>`;
                });
                html += '<option value="BARU">+ Tambah Armada Baru</option>';
                select.innerHTML = html;
            }
            
            if (tujuanSelect) {
                tujuanSelect.innerHTML = '<option value="">Pilih Tujuan...</option><option value="LAIN">+ Tujuan Lain</option>';
            }
            
            toggleAddArmadaNamaInput();
            toggleAddArmadaTujuanInput();
            if (typeof populateDenahDropdown === 'function') populateDenahDropdown('addArmadaDenah');
            if (document.getElementById('addArmadaTipe')) document.getElementById('addArmadaTipe').value = 'Bus Besar';

            const m = document.getElementById('modalAddArmada');
            const c = document.getElementById('modalAddArmadaContent');
            
            if (m) document.body.appendChild(m); // Safety append
            
            m.classList.remove('hidden');
            m.classList.add('flex');
            setTimeout(() => {
                if (c) {
                    c.classList.remove('scale-95', 'opacity-0');
                    c.classList.add('scale-100', 'opacity-100');
                }
            }, 10);
        } catch (e) {
            Swal.fire('Error openAdd', e.message, 'error');
        }
    }

    function closeAddArmadaModal() {
        const m = document.getElementById('modalAddArmada');
        const c = document.getElementById('modalAddArmadaContent');
        if (c) {
            c.classList.remove('scale-100', 'opacity-100');
            c.classList.add('scale-95', 'opacity-0');
        }
        setTimeout(() => {
            if (m) {
                m.classList.remove('flex');
                m.classList.add('hidden');
            }
        }, 300);
    }

    async function submitAddArmada(e) {
        e.preventDefault();
        
        let armadaName = '';
        const select = document.getElementById('addArmadaNamaSelect');
        if (select && select.value) {
            if (select.value === 'BARU') {
                armadaName = document.getElementById('addArmadaNama').value;
            } else {
                armadaName = select.value;
            }
        } else {
            armadaName = document.getElementById('addArmadaNama').value;
        }
        
        let armadaTujuan = '';
        const tujuanSelect = document.getElementById('addArmadaTujuanSelect');
        if (tujuanSelect && tujuanSelect.value) {
            if (tujuanSelect.value === 'LAIN') {
                armadaTujuan = document.getElementById('addArmadaTujuan').value;
            } else {
                armadaTujuan = tujuanSelect.value;
            }
        } else {
            armadaTujuan = document.getElementById('addArmadaTujuan').value;
        }
        
        if (!armadaName || armadaName.trim() === '') {
            showMessage('Nama armada tidak boleh kosong', true);
            return;
        }
        
        if (!armadaTujuan || armadaTujuan.trim() === '') {
            showMessage('Tujuan armada tidak boleh kosong', true);
            return;
        }

        const btn = document.getElementById('btnSubmitAddArmada');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> MENYIMPAN...'; btn.disabled = true;

        const tipeVal = document.getElementById('addArmadaTipe')?.value || 'Bus Besar';
        const denahVal = document.getElementById('addArmadaDenah')?.value || null;
        
        let calculatedSeat = 0;
        if (denahVal && typeof getDenah === 'function') {
            const dObj = getDenah(denahVal);
            if (dObj && dObj.totalKursi) calculatedSeat = dObj.totalKursi;
        }
        if (!calculatedSeat) {
            const defaultSeatsByType = { 'Hiace': 14, 'Bus Besar': 40, 'Long Elf': 19, 'Medium Bus': 31, 'Elf Short': 12, 'Innova / MPV': 7 };
            calculatedSeat = defaultSeatsByType[tipeVal] || 40;
        }

        const payload = {
            nama_armada: armadaName,
            tujuan_armada: armadaTujuan,
            jam: document.getElementById('addArmadaJam').value,
            harga: document.getElementById('addArmadaHarga').value,
            seat: calculatedSeat,
            tipe_armada: tipeVal,
            denah_id: denahVal
        };

        try {
            const res = await postToSheets('addArmada', payload);
            if(res.status === 'success') {
                showMessage('Armada baru berhasil ditambahkan!');
                closeAddArmadaModal();
                refreshData();
            } else {
                showMessage('Gagal menambahkan armada', true);
            }
        } catch(err) {
            showMessage('Kesalahan jaringan', true);
        }
        
        btn.innerText = 'Tambah Armada'; btn.disabled = false;
    }

    // ========================================
    // ADMIN BOOKING & THERMAL E-TICKETING
    // ========================================
    let currentTicketWaText = "";
    let currentTicketDataForBT = null;

    async function submitAdminBooking(e) {
        e.preventDefault();
        const btn = document.getElementById('btnSubmitAdminBooking');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> MEMPROSES...'; btn.disabled = true;

        const armadaId = document.getElementById('adminBookingArmada').value;
        const armada = getArmada(armadaId);
        const rawDate = document.getElementById('adminBookingDate').value;

        if (!armada || !rawDate) {
            alert('Data armada atau tanggal keberangkatan belum lengkap!');
            btn.innerHTML = '<i class="fas fa-check-double"></i> <span>BOOKING</span>';
            btn.disabled = false;
            return;
        }
        
        const [yyyy, mm, dd] = rawDate.split('-');
        const dObj = new Date(parseInt(yyyy), parseInt(mm)-1, parseInt(dd));
        const formattedDate = INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();
        
        const qty = parseInt(document.getElementById('adminBookingPnp').value) || 1;
        const statusPay = document.querySelector('input[name="adminBookingStatus"]:checked').value;
        const hp = document.getElementById('adminBookingHp').value;
        const name = document.getElementById('adminBookingNama').value;
        const ket = document.getElementById('adminBookingKeterangan').value;
        const alamat = document.getElementById('adminBookingAlamat').value;
        const rawKet = ket ? ket.trim() : '';
        
        const hasBiayaTambahan = document.querySelector('input[name="adminBookingHasBiayaTambahan"]:checked').value === 'yes';
        const nominalBiayaPerTiket = hasBiayaTambahan ? (parseInt(document.getElementById('adminBookingBiayaTambahanNominal').value) || 0) : 0;
        const ketBiayaTambahan = hasBiayaTambahan ? document.getElementById('adminBookingBiayaTambahanKet').value : '';
        const nominalBiayaTambahan = nominalBiayaPerTiket * qty;
        
        let finalKet = rawKet;
        if (hasBiayaTambahan && nominalBiayaTambahan > 0) {
            const ketTambahanText = formatBiayaTambahanNote(ketBiayaTambahan, nominalBiayaPerTiket, qty);
            finalKet = finalKet ? `${finalKet}, ${ketTambahanText}` : ketTambahanText;
        }

        let finalHargaSatuan = getEffectiveHarga(armada, dObj);
        
        const total = armada ? (finalHargaSatuan * qty) + nominalBiayaTambahan : 0;
        
        const kursiString = adminBookingSelectedSeats.size > 0 ? [...adminBookingSelectedSeats].join(', ') : '';
        
        const generateId = () => {
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
            let result = '';
            for (let i = 0; i < 8; i++) {
                result += chars.charAt(Math.floor(Math.random() * chars.length));
            }
            return result;
        };
        const idTiket = generateId();

        const tipePerjalanan = document.querySelector('input[name="adminTipePerjalanan"]:checked').value;
        let finalTujuan = armada ? armada.destination : '';
        if (tipePerjalanan === 'Pulang' && finalTujuan) {
            finalTujuan = '[PULANG] ' + finalTujuan;
        }

        const payload = {
            'Timestamp': new Date().toISOString(),
            'TANGGAL PEMBERANGKATAN': formattedDate,
            'ID_TIKET': idTiket,
            'JENIS KENDARAAN': armada ? armada.name : '',
            'Tujuan': finalTujuan,
            'Harga': armada ? formatRupiah(finalHargaSatuan) : '0',
            'NAMA': name,
            'NOMOR HP': hp,
            'JUMLAH PNP': qty,
            'WAKTU': armada ? armada.time : '',
            'PEMBAYARAN': 'CASH',
            'Status': statusPay,
            'Keterangan': finalKet,
            'ALAMAT': alamat,
            'Biaya Tambahan': nominalBiayaTambahan,
            'NOMOR KURSI': kursiString,
            'Total Harga': total
        };

        try {
            const res = await postToSheets('addBooking', payload);
            if(res && res.status === 'success') {
                showMessage('Booking berhasil dibuat!');
                try {
                    await refreshData(); // Tunggu data baru masuk
                } catch(refErr) {
                    console.warn('refreshData warning:', refErr);
                }
                resetAdminBooking();
                closeBookingModal();

                // Pindah ke menu manifest dan filter sesuai tanggal
                if (typeof switchMenu === 'function') switchMenu('today');
                const filterEl = document.getElementById('manifestFilterDate');
                if (filterEl) {
                    filterEl.value = rawDate; // yyyy-mm-dd format
                    if (typeof renderTodayTable === 'function') renderTodayTable();
                }

                renderAndShowThermalTicket({
                    idTiket,
                    createdAt: new Date().toISOString(),
                    armadaName: payload['JENIS KENDARAAN'] || '-',
                    rawTujuan: payload['Tujuan'] || '-',
                    dateTravel: formattedDate,
                    jam: payload['WAKTU'] || '-',
                    qty,
                    kursi: kursiString || '-',
                    nama: payload['NAMA'] || '-',
                    hp,
                    keterangan: rawKet || '-',
                    extraParsed: {
                        cleanKet: rawKet || '-',
                        ketTambahan: ketBiayaTambahan.trim(),
                        totalBiayaTambahan: nominalBiayaTambahan,
                        perTiketBiayaTambahan: nominalBiayaPerTiket,
                        hasBiayaTambahan: hasBiayaTambahan && nominalBiayaTambahan > 0
                    },
                    hargaSatuan: finalHargaSatuan,
                    totalHarga: total,
                    status: statusPay
                });
            } else {
                showMessage(res && res.message ? res.message : 'Gagal booking', true);
            }
        } catch(err) {
            console.error('Error in submitAdminBooking:', err);
            showMessage('Terjadi kendala jaringan: ' + (err.message || ''), true);
        }
        
        btn.innerHTML = '<i class="fas fa-check-double"></i> <span>BOOKING</span>'; btn.disabled = false;
    }

    function updateAdminTime() {
        const selectedName = document.getElementById('adminBookingArmadaName').value;
        const timeSelect = document.getElementById('adminBookingTime');
        const ruteSelect = document.getElementById('adminBookingArmada');
        
        if (!selectedName) {
            timeSelect.innerHTML = '<option value="">-- Pilih Jam --</option>';
            ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>';
        } else {
            const armadas = getArmadas();
            const activeArmadas = armadas.filter(a => a.isActive !== false);
            const filteredByName = activeArmadas.filter(a => a.name === selectedName);
            const uniqueTimes = [...new Set(filteredByName.map(a => a.time))].sort();
            
            timeSelect.innerHTML = '<option value="">-- Pilih Jam --</option>' + uniqueTimes.map(t => `<option value="${t}">${t}</option>`).join('');
            ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>';
        }
        if (typeof updateArmadaVisualPickerSelection === 'function') {
            updateArmadaVisualPickerSelection('adminBookingArmadaVisualGrid', 'adminBookingArmadaName', 'adminBookingArmadaSelectedBadge', selectedName);
        }
        recalcAdminBooking();
    }

    function updateAdminRute() {
        const selectedName = document.getElementById('adminBookingArmadaName').value;
        const selectedTime = document.getElementById('adminBookingTime').value;
        const ruteSelect = document.getElementById('adminBookingArmada');
        
        if (!selectedName || !selectedTime) {
            ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>';
        } else {
            const armadas = getArmadas();
            const activeArmadas = armadas.filter(a => a.isActive !== false);
            const filtered = activeArmadas.filter(a => a.name === selectedName && a.time === selectedTime);
            ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>' + filtered.map(a => `<option value="${a.id}">${a.destination}</option>`).join('');
        }
        recalcAdminBooking();
    }

    let adminLastPnp = 0;
    function renderAdminBookingKursi() {
        const qty = parseInt(document.getElementById('adminBookingPnp').value) || 1;
        if (qty === adminLastPnp) return;
        
        const existing = [];
        for (let i = 1; i <= adminLastPnp; i++) {
            const el = document.getElementById('adminBookingKursi_' + i);
            if (el) existing.push(el.value);
        }
        
        adminLastPnp = qty;
        const container = document.getElementById('adminBookingKursiContainer');
        if (!container) return;
        container.innerHTML = '';
        
        const label = document.createElement('label');
        label.className = 'block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2';
        label.innerText = 'Nomor Kursi (Opsional, Wajib terisi semua jika diisi)';
        container.appendChild(label);
        
        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-2 md:grid-cols-4 gap-2';
        
        for (let i = 1; i <= qty; i++) {
            const input = document.createElement('input');
            input.type = 'text';
            input.id = 'adminBookingKursi_' + i;
            input.placeholder = 'Kursi ' + i;
            if (existing[i-1]) input.value = existing[i-1];
            input.className = 'w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-center';
            grid.appendChild(input);
        }
        container.appendChild(grid);
    }

    function recalcAdminBooking() {
        renderAdminBookingKursi();
        const armadaId = document.getElementById('adminBookingArmada').value;
        const d = document.getElementById('adminBookingDate').value;
        const qty = parseInt(document.getElementById('adminBookingPnp').value) || 1;
        const armada = getArmada(armadaId);
        
        const hasBiayaTambahan = document.querySelector('input[name="adminBookingHasBiayaTambahan"]:checked').value === 'yes';
        const nominalBiayaPerTiket = hasBiayaTambahan ? (parseInt(document.getElementById('adminBookingBiayaTambahanNominal').value) || 0) : 0;
        const totalBiayaTambahan = nominalBiayaPerTiket * qty;
        updateBiayaTambahanHint('adminBookingBiayaTambahanTotalHint', nominalBiayaPerTiket, qty);

        if(armada) {
            const dObj = d ? new Date(d) : null;
            const finalHarga = getEffectiveHarga(armada, dObj);
            
            document.getElementById('adminBookingTotalDisplay').innerText = formatRupiah((finalHarga * qty) + totalBiayaTambahan);
        } else {
            document.getElementById('adminBookingTotalDisplay').innerText = 'Rp0';
        }
    }

    function toggleAdminBiayaTambahan() {
        const hasBiayaTambahan = document.querySelector('input[name="adminBookingHasBiayaTambahan"]:checked').value === 'yes';
        const container = document.getElementById('adminBookingBiayaTambahanContainer');
        if (hasBiayaTambahan) {
            container.classList.remove('hidden');
        } else {
            container.classList.add('hidden');
            const nom = document.getElementById('adminBookingBiayaTambahanNominal');
            if (nom) nom.value = 0;
        }
        recalcAdminBooking();
    }

    function openBookingModal() {
        if (typeof populateAdminBookingArmadaPicker === 'function') populateAdminBookingArmadaPicker(true);
        if (typeof resetAdminBooking === 'function') resetAdminBooking();
        const dateInput = document.getElementById('adminBookingDate');
        if (dateInput && !dateInput.value) {
            dateInput.value = (typeof getLocalYYYYMMDD === 'function') ? getLocalYYYYMMDD(new Date()) : new Date().toISOString().split('T')[0];
        }
        const modal = document.getElementById('bookingModal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        if (typeof onAdminBookingTripChange === 'function') onAdminBookingTripChange();
        if (typeof toggleSeatPickerSection === 'function') {
            toggleSeatPickerSection('adminBooking', !isMobileSeatViewport());
        }
    }

    function closeBookingModal() {
        const modal = document.getElementById('bookingModal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    function openEticketModal() {
        const modal = document.getElementById('ticketModal');
        const inner = document.getElementById('ticketModalInner');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        syncTicketDisplayScale();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => syncTicketDisplayScale());
        }
        setTimeout(() => {
            inner.classList.remove('scale-95', 'opacity-0');
            inner.classList.add('scale-100', 'opacity-100');
            syncTicketDisplayScale();
        }, 15);
    }
    function buildRawBtCanvasBitmapBytes(t, returnDebugCanvas = false) {
        if (typeof document === 'undefined') return null;

        // 1:1 Physical & Proportional Match with .tt-land-sheet (640x180 CSS px = 169mm x 48mm = Pilihan 2)
        // Drawn at native 203 DPI square-pixel resolution (1352 x 384 dots), rotated 90° CW to 384 x 1352,
        // and emitted via ESC/POS GS v 0 m=2 (Double-Height: 384 x 676 rows = 32,448 bytes < 38.6 KB RPP210A buffer ceiling).
        const LW = 1352;
        const LH = 384;
        const W = 384;
        const FULL_H = 1352;
        const RASTER_H = 676; // 676 * 2 dot-steps = 1,352 physical dot-steps (169mm full boarding-pass length)

        const land = document.createElement('canvas');
        land.width = LW;
        land.height = LH;
        const x = land.getContext('2d');
        if (!x) return null;
        x.imageSmoothingEnabled = false;
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, LW, LH);
        x.fillStyle = '#000000';
        x.textBaseline = 'top';

        const drawBox = (bx, by, bw, bh, thick = 3) => {
            x.fillRect(bx, by, bw, thick);
            x.fillRect(bx, by + bh - thick, bw, thick);
            x.fillRect(bx, by, thick, bh);
            x.fillRect(bx + bw - thick, by, thick, bh);
        };
        const drawHLine = (x0, x1, py, thick = 3) => {
            x.fillRect(x0, py, x1 - x0, thick);
        };
        const drawVLine = (px, y0, y1, thick = 3) => {
            x.fillRect(px, y0, thick, y1 - y0);
        };
        const drawHDash = (x0, x1, py, thick = 2) => {
            for (let px = x0; px < x1; px += 11) {
                x.fillRect(px, py, Math.min(6, x1 - px), thick);
            }
        };
        const drawVDash = (px, y0, y1, thick = 2) => {
            for (let py = y0; py < y1; py += 11) {
                x.fillRect(px, py, thick, Math.min(6, y1 - py));
            }
        };
        const F_BODY = 'Verdana, Tahoma, Arial, sans-serif';
        const F_HEAD = 'Tahoma, Verdana, Arial, sans-serif';
        const F_MONO = 'Consolas, "Lucida Console", "Courier New", monospace';

        const fitTextSingle = (text, px, py, maxW, baseSize, weight = '700', family = F_HEAD, align = 'left', minSize = 14) => {
            const str = String(text || '-');
            let sz = baseSize;
            while (sz > minSize) {
                x.font = `${weight} ${sz}px ${family}`;
                if (x.measureText(str).width <= maxW) break;
                sz -= 0.5;
            }
            x.font = `${weight} ${sz}px ${family}`;
            let outStr = str;
            if (x.measureText(outStr).width > maxW) {
                while (outStr.length > 1 && x.measureText(outStr + '…').width > maxW) {
                    outStr = outStr.slice(0, -1);
                }
                outStr += '…';
            }
            x.textAlign = align;
            x.fillText(outStr, px, py);
            return { width: x.measureText(outStr).width, size: sz };
        };
        const drawInlineField = (labelStr, valStr, px, py, maxW, lblSize = 18.5, valSize = 19.5, valWeight = '700', valFamily = F_BODY) => {
            x.textAlign = 'left';
            x.font = `400 ${lblSize}px ${F_BODY}`;
            const lw = x.measureText(labelStr).width;
            x.fillText(labelStr, px, py);
            fitTextSingle(valStr, px + lw, py - Math.round((valSize - lblSize) * 0.4), Math.max(50, maxW - lw), valSize, valWeight, valFamily, 'left', 14);
        };

        // =================================================================
        // 1. LEFT FRAMED TICKET (x: 12..954 -> 942w, y: 8..376 -> 368h)
        //    Exact 2.1125x scale of HTML (446px x 172px) with Open-Counter Thermal Fonts
        // =================================================================
        drawBox(12, 8, 942, 368, 3);

        // Row 1: Header Bar (y: 8..72 -> 64px)
        drawHLine(12, 954, 72, 3);
        x.font = `700 28.5px ${F_MONO}`;
        const idW = x.measureText(t.idTiket).width;
        x.textAlign = 'right';
        x.fillText(t.idTiket, 935, 24);
        x.font = `400 18.5px ${F_HEAD}`;
        const kodeLbl = 'KODE: ';
        const kodeLblW = x.measureText(kodeLbl).width;
        x.fillText(kodeLbl, 935 - idW, 30);

        const agenSubLbl = 'AGEN DAMRI KAWUNGANTEN';
        x.font = `400 16.5px ${F_HEAD}`;
        const agenSubW = x.measureText(agenSubLbl).width;
        const maxArmW = Math.max(180, 935 - idW - kodeLblW - 32 - agenSubW - 14);
        const armRes = fitTextSingle(t.armada, 31, 22, maxArmW, 32.5, '700', F_HEAD, 'left', 22);
        x.textAlign = 'left';
        x.font = `400 16.5px ${F_HEAD}`;
        x.fillText(agenSubLbl, 31 + armRes.width + 14, 33);

        // Row 2+3: Merged Core Grid (x: 15..744) + QR Cell (x: 747..951), y: 72..332 (260px)
        drawVLine(744, 72, 332, 3);
        drawHDash(15, 744, 193, 2);

        // Sub-Row A: 3 Cells (y: 72..193 -> dividers at 314 & 552)
        drawVDash(314, 72, 193, 2);
        drawVDash(552, 72, 193, 2);

        // Cell A1: Rute Perjalanan (x: 15..314)
        x.textAlign = 'left';
        x.font = `400 16.5px ${F_HEAD}`;
        x.fillText('RUTE PERJALANAN', 29, 85);
        fitTextSingle(`${t.asalCode} \u2192 ${t.tujuanCode}`, 29, 108, 272, 33.5, '700', F_HEAD, 'left', 24);
        fitTextSingle(`${t.asalText} - ${t.tujuan}`, 29, 154, 272, 16.5, '400', F_HEAD, 'left', 13.5);

        // Cell A2: Keberangkatan (x: 314..552)
        x.textAlign = 'left';
        x.font = `400 16.5px ${F_HEAD}`;
        x.fillText('KEBERANGKATAN', 330, 85);
        fitTextSingle(t.tglBerangkatShort, 330, 113, 208, 22.5, '700', F_HEAD, 'left', 17);
        fitTextSingle(`${t.jam} WIB`, 330, 145, 208, 22.5, '700', F_BODY, 'left', 17);

        // Cell A3: Kursi (x: 552..744, center = 648)
        x.textAlign = 'center';
        x.font = `400 16.5px ${F_HEAD}`;
        x.fillText(`KURSI (${t.qty} ORG)`, 648, 85);
        const seatLen = String(t.kursi || '').length;
        const seatSz = seatLen > 13 ? 21 : (seatLen > 8 ? 26 : 33);
        fitTextSingle(t.kursi, 648, 118, 176, seatSz, '700', F_BODY, 'center', 18);

        // Sub-Row B: 2 Cells (y: 193..332 -> divider at 405)
        drawVDash(405, 193, 332, 2);

        // Cell B1: Passenger Info (x: 15..405)
        const ketCombined = (t.hasBiayaTambahan && t.biayaTambahanKet)
            ? ((t.keterangan && t.keterangan !== '-') ? `${t.keterangan} • ${t.biayaTambahanKet}` : t.biayaTambahanKet)
            : (t.keterangan || '-');
        drawInlineField('Penumpang: ', t.nama, 29, 208, 362, 18.5, 21, '700', F_BODY);
        drawInlineField('Naik: ', t.titikNaik, 29, 245, 362, 18.5, 18.5, '400', F_BODY);
        drawInlineField('Ket: ', ketCombined, 29, 281, 362, 18.5, 18.5, '400', F_BODY);

        // Cell B2: Fare & Total (x: 405..744)
        const hargaShort = formatShortRupiahUnit(t.hargaSatuanNum);
        const extraLabel = (t.hasBiayaTambahan && t.qty > 1)
            ? `Biaya Tmb (${t.qty}\u00D7${t.biayaTambahanPerTiketShort})`
            : 'Biaya Tmb';
        const extraVal = t.hasBiayaTambahan ? t.biayaTambahanFormatted : '-';

        x.textAlign = 'left';
        x.font = `400 18.5px ${F_BODY}`;
        x.fillText(`Tiket ${t.qty}\u00D7${hargaShort}`, 420, 209);
        fitTextSingle(t.subtotalTiket, 728, 208, 172, 19.5, '700', F_BODY, 'right', 15);

        x.textAlign = 'left';
        fitTextSingle(extraLabel, 420, 241, 182, 18.5, '400', F_BODY, 'left', 14.5);
        fitTextSingle(extraVal, 728, 240, 155, 19.5, '700', F_BODY, 'right', 15);

        drawHLine(420, 728, 274, 3);
        x.textAlign = 'left';
        x.font = `700 22px ${F_HEAD}`;
        x.fillText('TOTAL', 420, 287);
        fitTextSingle(t.totalHarga, 728, 286, 212, 23, '700', F_BODY, 'right', 17);

        // QR Cell (x: 747..951, y: 72..332 -> centerX = 849)
        const qrMatrix = getThermalQrMatrix(t.qrPayload);
        const qMod = qrMatrix.length;
        const rawMod = Math.max(4, Math.floor(176 / qMod));
        const modPx = rawMod % 2 === 0 ? rawMod : (rawMod - 1 >= 4 ? rawMod - 1 : rawMod + 1);
        const qrSize = qMod * modPx;
        const qx = Math.round(849 - qrSize / 2);
        const qy = 72 + Math.round((260 - (qrSize + 24)) / 2);
        for (let r = 0; r < qMod; r++) {
            for (let col = 0; col < qMod; col++) {
                if (qrMatrix[r][col]) {
                    x.fillRect(qx + col * modPx, qy + r * modPx, modPx, modPx);
                }
            }
        }
        x.textAlign = 'center';
        x.font = `400 15.5px ${F_HEAD}`;
        x.fillText('E-TIKET RESMI', 849, qy + qrSize + 8);

        // Row 4: Footer Strip (y: 332..376 -> 44px)
        drawHLine(12, 954, 332, 3);
        x.textAlign = 'left';
        x.font = `400 16.5px ${F_HEAD}`;
        x.fillText('Hadir 30 mnt sblm jadwal \u2022 Cancel maks H-1 (1\u00D724 jam)', 27, 345);
        fitTextSingle(`WA: 0821-3360-7759 \u2022 Beli: ${t.tglBeliShort || t.tglBeli}`, 936, 345, 425, 16.5, '400', F_HEAD, 'right', 14);

        // =================================================================
        // 2. CENTER VERTICAL TEAR LINE (x: 954..992, center = 973)
        // =================================================================
        drawVDash(972, 10, 134, 2);
        drawVDash(972, 250, 374, 2);
        x.save();
        x.translate(973, 192);
        x.rotate(-Math.PI / 2);
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.font = `700 16px ${F_HEAD}`;
        x.fillText('\u2702 POTONG', 0, 0);
        x.restore();
        x.textBaseline = 'top';

        // =================================================================
        // 3. RIGHT FRAMED STUB: ARSIP AGEN / KRU (x: 992..1340 -> 348w x 368h)
        // =================================================================
        drawBox(992, 8, 348, 368, 3);
        drawHLine(1008, 1324, 80, 2);

        x.textAlign = 'left';
        x.font = `400 16px ${F_HEAD}`;
        x.fillText('ARSIP AGEN / KRU', 1008, 20);
        fitTextSingle(t.armada, 1008, 42, 316, 24, '700', F_HEAD, 'left', 18);

        drawInlineField('Kode: ', t.idTiket, 1008, 102, 316, 18, 21.5, '700', F_MONO);
        drawInlineField('Nama: ', `${t.nama} (${t.qty} Org)`, 1008, 142, 316, 18, 19, '700', F_BODY);
        drawInlineField('Rute: ', `${t.asalCode} \u2192 ${t.tujuanCode}`, 1008, 182, 316, 18, 20, '700', F_HEAD);
        drawInlineField('Jadwal: ', `${t.tglBerangkatStub || t.tglBerangkatShort} \u2022 ${t.jam}`, 1008, 222, 316, 18, 18.5, '700', F_BODY);

        // Stub Bottom Seat Bar (y: 306..376)
        drawHLine(1008, 1324, 306, 2);
        x.textAlign = 'left';
        x.font = `400 16.5px ${F_HEAD}`;
        x.fillText('NO. KURSI', 1008, 331);
        fitTextSingle(t.kursi, 1324, 321, 208, 31, '700', F_BODY, 'right', 20);

        // =================================================================
        // 4. ROTATE 90° CW TO 384x1352 & EMIT GS v 0 m=2 (384x676 = 32.5 KB)
        //    Preserve thin 400-weight vertical stems while keeping open counters clean
        // =================================================================
        const LUM_CUTOFF = 150;

        if (returnDebugCanvas === 'landscape') {
            const ldbg = document.createElement('canvas');
            ldbg.width = LW;
            ldbg.height = LH;
            const ldctx = ldbg.getContext('2d');
            const lRaw = x.getImageData(0, 0, LW, LH).data;
            const lOut = ldctx.createImageData(LW, LH);
            for (let i = 0; i < lRaw.length; i += 4) {
                const lum = lRaw[i] * 0.299 + lRaw[i + 1] * 0.587 + lRaw[i + 2] * 0.114;
                const v = (lum < LUM_CUTOFF) ? 0 : 255;
                lOut.data[i] = v; lOut.data[i + 1] = v; lOut.data[i + 2] = v; lOut.data[i + 3] = 255;
            }
            ldctx.putImageData(lOut, 0, 0);
            return ldbg.toDataURL('image/png');
        }

        const rotCanvas = document.createElement('canvas');
        rotCanvas.width = W;
        rotCanvas.height = FULL_H;
        const rctx = rotCanvas.getContext('2d');
        rctx.imageSmoothingEnabled = false;
        rctx.fillStyle = '#ffffff';
        rctx.fillRect(0, 0, W, FULL_H);
        rctx.translate(W, 0);
        rctx.rotate(Math.PI / 2);
        rctx.drawImage(land, 0, 0);

        const rawPixels = rctx.getImageData(0, 0, W, FULL_H).data;
        const rowLumSample = (rasterRow, px) => {
            const r0 = rasterRow * 2;
            const r1 = r0 + 1;
            const i0 = (r0 * W + px) * 4;
            const i1 = (r1 * W + px) * 4;
            const l0 = rawPixels[i0] * 0.299 + rawPixels[i0 + 1] * 0.587 + rawPixels[i0 + 2] * 0.114;
            const l1 = rawPixels[i1] * 0.299 + rawPixels[i1 + 1] * 0.587 + rawPixels[i1 + 2] * 0.114;
            // Preserve thin 400-weight stems (l0 or l1 < 95) while keeping open counters crisp
            if (l0 < 95 || l1 < 95) return Math.min(l0, l1) * 0.65 + (l0 + l1) * 0.175;
            return (l0 + l1) * 0.5;
        };

        if (returnDebugCanvas) {
            const dbg = document.createElement('canvas');
            dbg.width = W;
            dbg.height = FULL_H;
            const dctx = dbg.getContext('2d');
            const outImg = dctx.createImageData(W, FULL_H);
            const od = outImg.data;
            for (let rr = 0; rr < RASTER_H; rr++) {
                for (let px = 0; px < W; px++) {
                    const v = (rowLumSample(rr, px) < LUM_CUTOFF) ? 0 : 255;
                    for (let dy = 0; dy < 2; dy++) {
                        const di = ((rr * 2 + dy) * W + px) * 4;
                        od[di] = v; od[di + 1] = v; od[di + 2] = v; od[di + 3] = 255;
                    }
                }
            }
            dctx.putImageData(outImg, 0, 0);
            return dbg.toDataURL('image/png');
        }

        // GS v 0 m=2 (0x02 Double-Height): 384 dots wide (203 DPI) x 676 double-step rows (169mm physical length) = 32,448 bytes
        const widthBytes = W / 8; // 48 bytes per row
        const BAND_H = 120;
        const out = [0x1B, 0x40];
        for (let startRow = 0; startRow < RASTER_H; startRow += BAND_H) {
            const bandRows = Math.min(BAND_H, RASTER_H - startRow);
            const xL = widthBytes & 0xff;
            const xH = (widthBytes >> 8) & 0xff;
            const yL = bandRows & 0xff;
            const yH = (bandRows >> 8) & 0xff;
            out.push(0x1D, 0x76, 0x30, 0x02, xL, xH, yL, yH);
            for (let rr = startRow; rr < startRow + bandRows; rr++) {
                for (let bx = 0; bx < widthBytes; bx++) {
                    let byteVal = 0;
                    for (let bit = 0; bit < 8; bit++) {
                        const px = bx * 8 + bit;
                        if (rowLumSample(rr, px) < LUM_CUTOFF) byteVal |= (0x80 >> bit);
                    }
                    out.push(byteVal);
                }
            }
        }

        out.push(0x0A, 0x0A); // ~6mm tear feed
        return out;
    }

    function buildRawBtEscPosFallback(t) {
        const CMD = {
            INIT: [0x1B, 0x40],
            ALIGN_LEFT: [0x1B, 0x61, 0x00],
            ALIGN_CENTER: [0x1B, 0x61, 0x01],
            BOLD_ON: [0x1B, 0x45, 0x01],
            BOLD_OFF: [0x1B, 0x45, 0x00],
            TEXT_NORMAL: [0x1D, 0x21, 0x00],
            TEXT_DOUBLE_HW: [0x1D, 0x21, 0x11],
            LF: [0x0A]
        };
        const bytes = [];
        const add = (cmd) => bytes.push(...cmd);
        const addStr = (str) => {
            const s = String(str || '');
            for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 0xff);
        };
        const addLine = (str) => { addStr(str); add(CMD.LF); };
        const addLR = (l, r) => {
            const left = String(l || '');
            const right = String(r || '');
            const sp = Math.max(1, 32 - left.length - right.length);
            addLine(left + ' '.repeat(sp) + right);
        };

        add(CMD.INIT);
        add(CMD.ALIGN_CENTER);
        addLine('AGEN DAMRI KAWUNGANTEN');
        add(CMD.BOLD_ON);
        add(CMD.TEXT_DOUBLE_HW);
        addLine(String(t.armada || '').substring(0, 16));
        add(CMD.TEXT_NORMAL);
        addLine('E-TIKET (TIKET RESMI)');
        add(CMD.BOLD_OFF);
        addLine('Tgl Beli: ' + t.tglBeli);
        addLine('--------------------------------');
        add(CMD.ALIGN_LEFT);
        add(CMD.BOLD_ON);
        addLR('KODE BOKING', t.idTiket);
        add(CMD.BOLD_OFF);
        addLine('--------------------------------');
        add(CMD.ALIGN_CENTER);
        add(CMD.BOLD_ON);
        addLine(t.asalCode + ' -> ' + t.tujuanCode);
        add(CMD.BOLD_OFF);
        addLine(t.asalFull + ' -> ' + t.tujuanFull);
        add(CMD.ALIGN_LEFT);
        addLine('--------------------------------');
        addLR('Tgl Berangkat', t.tglBerangkatShort);
        addLR('Jam Berangkat', t.jam + ' WIB');
        add(CMD.BOLD_ON);
        addLR('Jml Penumpang', t.jumlahPnp);
        addLR('Nomor Kursi', t.kursi);
        add(CMD.BOLD_OFF);
        addLine('--------------------------------');
        addLR('Nama', t.nama);
        addLR('Titik Naik', t.titikNaik);
        addLR('Keterangan', t.keterangan || '-');
        addLine('--------------------------------');
        addLR(`Tiket (${t.qty}x)`, t.subtotalTiket);
        addLR('Biaya Tmb/Tiket', t.hasBiayaTambahan ? t.biayaTambahanFormatted : '-');
        add(CMD.BOLD_ON);
        addLR('TOTAL BAYAR', t.totalHarga);
        add(CMD.BOLD_OFF);
        addLine('================================');
        add(CMD.ALIGN_CENTER);
        addLine('Hadir 30 mnt sblm berangkat');
        addLine('Cancel max H-1 (1x24 jam)');
        addLine('Info WA: 0821-3360-7759');
        addLine('------ ARSIP AGEN / KRU -------');
        add(CMD.ALIGN_LEFT);
        addLR(t.armada, t.idTiket);
        addLine(`${t.nama} (${t.qty} Org) - K:${t.kursi}`);
        addLine(`${t.tglBerangkatShort} ${t.jam} ${t.asalCode}->${t.tujuanCode}`);
        add(CMD.LF); add(CMD.LF); add(CMD.LF);
        return bytes;
    }

    function printRawBT() {
        if (typeof currentTicketDataForBT === 'undefined' || !currentTicketDataForBT) {
            alert('Data tiket tidak ditemukan.');
            return;
        }
        const t = currentTicketDataForBT;
        let bytes = null;
        try {
            bytes = buildRawBtCanvasBitmapBytes(t);
        } catch (err) {
            console.warn('RawBT bitmap render fallback to text ESC/POS:', err);
        }
        if (!bytes || bytes.length === 0) {
            bytes = buildRawBtEscPosFallback(t);
        }

        let binStr = '';
        for (let i = 0; i < bytes.length; i++) {
            binStr += String.fromCharCode(bytes[i]);
        }
        const base64 = btoa(binStr);
        const intentUrl = 'intent:base64,' + base64 + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
        window.location.href = intentUrl;
    }

    function closeEticketModal() {
        document.getElementById('eticketModal').classList.add('hidden');
        document.getElementById('eticketModal').classList.remove('flex');
    }
    function sendWaAdmin() {
        if(currentTicketWaText) window.open(currentTicketWaText, '_blank');
    }

    document.addEventListener('DOMContentLoaded', () => {
        if(document.getElementById('adminBookingDate')) {
            document.getElementById('adminBookingDate').value = getLocalYYYYMMDD(new Date());
        }
    });
let adminsData = [];
let currentMyProfile = null;

function computeProfileMonogram(nameStr) {
    const clean = String(nameStr || 'AD').trim();
    if (!clean) return 'AD';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
}

function decodeJwtPayloadSafe(token) {
    try {
        if (!token) return null;
        const parts = token.split('.');
        if (parts.length < 2) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const jsonStr = decodeURIComponent(atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
        return JSON.parse(jsonStr);
    } catch (_) {
        return null;
    }
}

function hydrateProfileBadgesFromStorage() {
    let profile = null;
    try {
        const raw = localStorage.getItem('adminProfile');
        if (raw) profile = JSON.parse(raw);
    } catch (_) {}

    if (!profile) {
        const claims = decodeJwtPayloadSafe(localStorage.getItem('adminToken'));
        if (claims) {
            profile = {
                id: claims.id || '',
                nama: claims.nama || claims.username || 'Administrator',
                username: claims.username || 'admin',
                role: 'Administrator'
            };
        }
    }
    if (profile) {
        syncProfileUiEverywhere(profile, true);
    }
}

function syncProfileUiEverywhere(profile, populateForm = false) {
    if (!profile) return;
    currentMyProfile = {
        id: profile.id || currentMyProfile?.id || '',
        nama: profile.nama || profile.username || 'Administrator',
        username: profile.username || 'admin',
        role: profile.role || 'Administrator'
    };

    const initials = computeProfileMonogram(currentMyProfile.nama || currentMyProfile.username);
    const handle = '@' + currentMyProfile.username;

    const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setTxt('sidebarProfileInitials', initials);
    setTxt('sidebarProfileName', currentMyProfile.nama);
    setTxt('sidebarProfileUsername', handle);

    setTxt('desktopTopbarInitials', initials);
    setTxt('desktopTopbarName', currentMyProfile.nama);
    setTxt('desktopTopbarUsername', handle);

    setTxt('mobileTopbarInitials', initials);

    setTxt('mobileSheetProfileInitials', initials);
    setTxt('mobileSheetProfileName', currentMyProfile.nama);
    setTxt('mobileSheetProfileUsername', handle);

    setTxt('profileHeroInitials', initials);
    setTxt('profileHeroNama', currentMyProfile.nama);
    setTxt('profileHeroUsername', handle);

    const roleEl = document.getElementById('profileHeroRole');
    if (roleEl) {
        roleEl.innerHTML = `<i class="fas fa-crown text-[#D8BC86] text-[9px]"></i> ${escapeHtmlAdmin(currentMyProfile.role)}`;
    }

    if (populateForm) {
        const namaInput = document.getElementById('profileNama');
        const userInput = document.getElementById('profileUsername');
        if (namaInput) namaInput.value = currentMyProfile.nama;
        if (userInput) userInput.value = currentMyProfile.username;
    }
}

function escapeHtmlAdmin(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function fetchAndSyncMyProfile(populateForm = false) {
    const token = localStorage.getItem('adminToken');
    if (!token) return null;
    try {
        const res = await fetch('/api?action=getMyProfile', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const json = await res.json();
        if (json && json.status === 'success' && json.data) {
            localStorage.setItem('adminProfile', JSON.stringify(json.data));
            syncProfileUiEverywhere(json.data, populateForm);
            return json.data;
        }
    } catch (_) {}
    return null;
}

function togglePasswordField(inputId, iconId) {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(iconId);
    if (!input) return;
    const willShow = input.type === 'password';
    input.type = willShow ? 'text' : 'password';
    if (icon) {
        icon.className = willShow
            ? 'fas fa-eye-slash text-xs text-amber-600'
            : 'fas fa-eye text-xs';
    }
    input.focus({ preventScroll: true });
}
window.togglePasswordField = togglePasswordField;

function resetPasswordInputVisibility(inputId, iconId) {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(iconId);
    if (input) input.type = 'password';
    if (icon) icon.className = 'fas fa-eye text-xs';
}

function evaluateProfilePasswordStrength() {
    const newPwd = document.getElementById('profileNewPassword')?.value || '';
    const confirmPwd = document.getElementById('profileConfirmPassword')?.value || '';
    const wrap = document.getElementById('profilePwdStrengthWrap');
    const bar1 = document.getElementById('pwdBar1');
    const bar2 = document.getElementById('pwdBar2');
    const bar3 = document.getElementById('pwdBar3');
    const lbl = document.getElementById('pwdStrengthLabel');
    const matchHint = document.getElementById('profilePwdMatchHint');

    if (wrap && bar1 && bar2 && bar3 && lbl) {
        if (!newPwd) {
            wrap.classList.add('hidden');
        } else {
            wrap.classList.remove('hidden');
            let score = 1;
            if (newPwd.length >= 6) score = 2;
            if (newPwd.length >= 8 && /[A-Za-z]/.test(newPwd) && /\d/.test(newPwd)) score = 3;

            bar1.className = 'rounded-full transition-colors ' + (score === 1 ? 'bg-amber-500' : score === 2 ? 'bg-sky-500' : 'bg-emerald-500');
            bar2.className = 'rounded-full transition-colors ' + (score >= 2 ? (score === 2 ? 'bg-sky-500' : 'bg-emerald-500') : 'bg-slate-200');
            bar3.className = 'rounded-full transition-colors ' + (score >= 3 ? 'bg-emerald-500' : 'bg-slate-200');

            if (newPwd.length < 4) {
                lbl.textContent = 'Terlalu pendek (minimal 4 karakter)';
                lbl.className = 'text-[10px] font-bold text-rose-600 mt-1';
            } else if (score === 1) {
                lbl.textContent = 'Kekuatan: Standar';
                lbl.className = 'text-[10px] font-bold text-amber-600 mt-1';
            } else if (score === 2) {
                lbl.textContent = 'Kekuatan: Kuat';
                lbl.className = 'text-[10px] font-bold text-sky-600 mt-1';
            } else {
                lbl.textContent = 'Kekuatan: Sangat Kuat';
                lbl.className = 'text-[10px] font-bold text-emerald-600 mt-1';
            }
        }
    }

    if (matchHint) {
        if (!confirmPwd && !newPwd) {
            matchHint.classList.add('hidden');
        } else if (!confirmPwd) {
            matchHint.classList.add('hidden');
        } else {
            matchHint.classList.remove('hidden');
            if (newPwd === confirmPwd) {
                matchHint.innerHTML = '<i class="fas fa-check-circle mr-1"></i>Konfirmasi password cocok';
                matchHint.className = 'text-[10px] font-bold text-emerald-600 mt-1.5';
            } else {
                matchHint.innerHTML = '<i class="fas fa-times-circle mr-1"></i>Konfirmasi password belum sama';
                matchHint.className = 'text-[10px] font-bold text-rose-600 mt-1.5';
            }
        }
    }
}
window.evaluateProfilePasswordStrength = evaluateProfilePasswordStrength;

function showProfileFeedback(type, msg) {
    const box = document.getElementById('profileFormFeedback');
    if (!box) return;
    if (!msg) {
        box.classList.add('hidden');
        return;
    }
    if (type === 'success') {
        box.className = 'rounded-xl px-4 py-3 text-xs font-bold flex items-center gap-2.5 border bg-emerald-50 border-emerald-200 text-emerald-800';
        box.innerHTML = `<i class="fas fa-check-circle text-emerald-600 text-sm shrink-0"></i><span>${escapeHtmlAdmin(msg)}</span>`;
    } else {
        box.className = 'rounded-xl px-4 py-3 text-xs font-bold flex items-center gap-2.5 border bg-rose-50 border-rose-200 text-rose-700';
        box.innerHTML = `<i class="fas fa-exclamation-circle text-rose-600 text-sm shrink-0"></i><span>${escapeHtmlAdmin(msg)}</span>`;
    }
}

function resetMyProfileForm() {
    if (currentMyProfile) {
        syncProfileUiEverywhere(currentMyProfile, true);
    }
    ['profileCurrentPassword', 'profileNewPassword', 'profileConfirmPassword'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    resetPasswordInputVisibility('profileCurrentPassword', 'eyeProfileCurrent');
    resetPasswordInputVisibility('profileNewPassword', 'eyeProfileNew');
    resetPasswordInputVisibility('profileConfirmPassword', 'eyeProfileConfirm');
    evaluateProfilePasswordStrength();
    showProfileFeedback('', '');
}
window.resetMyProfileForm = resetMyProfileForm;

async function saveMyProfile(e) {
    e.preventDefault();
    showProfileFeedback('', '');

    const nama = (document.getElementById('profileNama')?.value || '').trim();
    const username = (document.getElementById('profileUsername')?.value || '').trim();
    const currentPassword = document.getElementById('profileCurrentPassword')?.value || '';
    const newPassword = document.getElementById('profileNewPassword')?.value || '';
    const confirmPassword = document.getElementById('profileConfirmPassword')?.value || '';
    const btn = document.getElementById('btnSaveMyProfile');

    if (nama.length < 2) {
        showProfileFeedback('error', 'Nama lengkap / tampilan minimal 2 karakter.');
        document.getElementById('profileNama')?.focus();
        return;
    }
    if (username.length < 3 || /\s/.test(username)) {
        showProfileFeedback('error', 'Username minimal 3 karakter dan tidak boleh mengandung spasi.');
        document.getElementById('profileUsername')?.focus();
        return;
    }

    if (newPassword.length > 0 || confirmPassword.length > 0) {
        if (!currentPassword) {
            showProfileFeedback('error', 'Masukkan password saat ini untuk mengonfirmasi perubahan password.');
            document.getElementById('profileCurrentPassword')?.focus();
            return;
        }
        if (newPassword.length < 4) {
            showProfileFeedback('error', 'Password baru minimal 4 karakter.');
            document.getElementById('profileNewPassword')?.focus();
            return;
        }
        if (newPassword !== confirmPassword) {
            showProfileFeedback('error', 'Konfirmasi password baru belum sama.');
            document.getElementById('profileConfirmPassword')?.focus();
            return;
        }
    }

    if (btn) {
        btn.innerHTML = '<i class="fas fa-circle-notch fa-spin text-[#D8BC86]"></i><span>Menyimpan...</span>';
        btn.disabled = true;
    }

    try {
        const res = await fetch('/api', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + localStorage.getItem('adminToken')
            },
            body: JSON.stringify({
                action: 'updateMyProfile',
                payload: { nama, username, currentPassword, newPassword }
            })
        });
        const json = await res.json();

        if (json.status === 'success') {
            if (json.token) localStorage.setItem('adminToken', json.token);
            if (json.user) {
                localStorage.setItem('adminProfile', JSON.stringify(json.user));
                if (localStorage.getItem('savedAdminUsername')) {
                    localStorage.setItem('savedAdminUsername', json.user.username);
                }
                syncProfileUiEverywhere(json.user, true);
            }
            ['profileCurrentPassword', 'profileNewPassword', 'profileConfirmPassword'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            resetPasswordInputVisibility('profileCurrentPassword', 'eyeProfileCurrent');
            resetPasswordInputVisibility('profileNewPassword', 'eyeProfileNew');
            resetPasswordInputVisibility('profileConfirmPassword', 'eyeProfileConfirm');
            evaluateProfilePasswordStrength();

            showProfileFeedback('success', json.message || 'Profil berhasil diperbarui!');
            showMessage('Berhasil', json.message || 'Profil berhasil diperbarui!');
            await renderAkun(false);
        } else {
            showProfileFeedback('error', json.message || 'Gagal memperbarui profil.');
        }
    } catch (err) {
        showProfileFeedback('error', 'Terjadi kesalahan jaringan saat menghubungi server.');
    } finally {
        if (btn) {
            btn.innerHTML = '<i class="fas fa-save text-[#D8BC86]"></i><span>Simpan Perubahan Profil</span>';
            btn.disabled = false;
        }
    }
}
window.saveMyProfile = saveMyProfile;

async function renderAkun(refreshMyProfile = true) {
    if (refreshMyProfile) {
        fetchAndSyncMyProfile(true);
    }

    const listContainer = document.getElementById('akunListContainer');
    const countBadge = document.getElementById('adminCountBadge');
    if (!listContainer) return;

    listContainer.innerHTML = `
        <div class="animate-pulse p-3.5 rounded-2xl border border-slate-100 flex items-center gap-3">
            <div class="w-10 h-10 bg-slate-200 rounded-xl shrink-0"></div>
            <div class="flex-1 space-y-2">
                <div class="h-3.5 bg-slate-200 rounded w-1/2"></div>
                <div class="h-2.5 bg-slate-100 rounded w-1/3"></div>
            </div>
        </div>
    `;

    try {
        const res = await fetch('/api?action=getAdmin', {
            headers: { 'Authorization': 'Bearer ' + localStorage.getItem('adminToken') }
        });
        const json = await res.json();
        if (json.status === 'success') {
            adminsData = Array.isArray(json.data) ? json.data : [];
            if (countBadge) countBadge.textContent = String(adminsData.length);

            if (adminsData.length === 0) {
                listContainer.innerHTML = '<div class="text-center text-xs text-slate-400 font-bold py-8 uppercase tracking-wider">Belum ada data administrator</div>';
                return;
            }

            listContainer.innerHTML = adminsData.map((a) => {
                const displayNama = a.Nama || a.Username || 'Administrator';
                const initials = computeProfileMonogram(displayNama);
                const isSelf = Boolean(a.isSelf || (currentMyProfile && (currentMyProfile.id === a.id || currentMyProfile.username === a.Username)));
                const canDelete = !isSelf && adminsData.length > 1;

                return `
                    <div class="admin-account-card ${isSelf ? 'is-self' : ''} rounded-2xl p-3.5 flex items-center justify-between gap-3">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="w-10 h-10 rounded-xl ${isSelf ? 'bg-gradient-to-br from-[#8E2635] to-[#581820] text-[#FBF7F0]' : 'bg-slate-200/80 text-slate-700'} font-black text-xs flex items-center justify-center shrink-0 shadow-2xs">
                                ${escapeHtmlAdmin(initials)}
                            </div>
                            <div class="min-w-0">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <p class="text-xs sm:text-sm font-extrabold text-slate-800 truncate">${escapeHtmlAdmin(displayNama)}</p>
                                    ${isSelf ? '<span class="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300/70">Anda</span>' : ''}
                                </div>
                                <p class="text-[11px] font-bold text-slate-500 truncate mt-0.5">@${escapeHtmlAdmin(a.Username)}</p>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" onclick="editAdmin('${a.id}')" title="Edit Akun"
                                class="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-amber-500 hover:text-slate-900 hover:border-amber-500 flex items-center justify-center transition-all cursor-pointer">
                                <i class="fas fa-pen text-[11px]"></i>
                            </button>
                            ${canDelete ? `
                            <button type="button" onclick="confirmDeleteAdmin('${a.id}')" title="Hapus Akun"
                                class="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-600 hover:bg-rose-600 hover:text-white flex items-center justify-center transition-all cursor-pointer">
                                <i class="fas fa-trash-alt text-[11px]"></i>
                            </button>` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }
    } catch (e) {
        listContainer.innerHTML = '<div class="text-center text-xs text-rose-500 font-bold py-6">Gagal memuat daftar akun</div>';
    }
}

function openAddAdminModal() {
    const form = document.getElementById('adminForm');
    if (form) form.reset();
    const idEl = document.getElementById('adminId');
    if (idEl) idEl.value = '';
    const titleEl = document.getElementById('adminModalTitle');
    if (titleEl) titleEl.textContent = 'Tambah Akun Admin';
    const hintEl = document.getElementById('adminPasswordHint');
    if (hintEl) hintEl.textContent = 'Wajib diisi untuk akun admin baru (minimal 4 karakter).';
    const pwdEl = document.getElementById('adminPassword');
    if (pwdEl) pwdEl.placeholder = 'Minimal 4 karakter';
    resetPasswordInputVisibility('adminPassword', 'eyeAdminModalPwd');
    document.getElementById('adminModal')?.classList.remove('hidden');
}
window.openAddAdminModal = openAddAdminModal;

function closeAdminModal() {
    document.getElementById('adminModal')?.classList.add('hidden');
    resetPasswordInputVisibility('adminPassword', 'eyeAdminModalPwd');
}
window.closeAdminModal = closeAdminModal;

function editAdmin(id) {
    const admin = adminsData.find(a => a.id === id);
    if (admin) {
        document.getElementById('adminId').value = admin.id;
        const namaEl = document.getElementById('adminNama');
        if (namaEl) namaEl.value = admin.Nama || admin.Username || '';
        document.getElementById('adminUsername').value = admin.Username || '';
        const pwdEl = document.getElementById('adminPassword');
        if (pwdEl) {
            pwdEl.value = '';
            pwdEl.placeholder = 'Kosongkan jika password tidak diubah';
        }
        const titleEl = document.getElementById('adminModalTitle');
        if (titleEl) titleEl.textContent = 'Edit Akun Admin';
        const hintEl = document.getElementById('adminPasswordHint');
        if (hintEl) hintEl.textContent = 'Kosongkan kolom password jika hanya mengubah nama atau username.';
        resetPasswordInputVisibility('adminPassword', 'eyeAdminModalPwd');
        document.getElementById('adminModal').classList.remove('hidden');
    }
}

async function saveAdmin(e) {
    e.preventDefault();
    const id = document.getElementById('adminId').value;
    const nama = (document.getElementById('adminNama')?.value || '').trim();
    const username = (document.getElementById('adminUsername')?.value || '').trim();
    const password = document.getElementById('adminPassword')?.value || '';

    if (nama.length < 2) {
        alert('Nama lengkap minimal 2 karakter!');
        return;
    }
    if (username.length < 3 || /\s/.test(username)) {
        alert('Username minimal 3 karakter dan tanpa spasi!');
        return;
    }
    if (!id && password.length < 4) {
        alert('Password wajib diisi minimal 4 karakter untuk akun baru!');
        return;
    }

    const btn = document.getElementById('adminSaveBtn');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    btn.disabled = true;

    const action = id ? 'editAdmin' : 'addAdmin';
    const payload = id ? { id, nama, username, password } : { nama, username, password };

    try {
        const res = await fetch('/api', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + localStorage.getItem('adminToken') },
            body: JSON.stringify({ action, payload })
        });
        const json = await res.json();

        if (json.status === 'success') {
            if (json.token) localStorage.setItem('adminToken', json.token);
            if (json.user) {
                localStorage.setItem('adminProfile', JSON.stringify(json.user));
                syncProfileUiEverywhere(json.user, true);
            }
            showMessage('Berhasil', json.message || 'Data akun disimpan');
            closeAdminModal();
            renderAkun(false);
        } else {
            alert(json.message || 'Gagal menyimpan akun');
        }
    } catch (err) {
        alert('Terjadi kesalahan koneksi');
    }

    btn.innerHTML = 'Simpan Akun';
    btn.disabled = false;
}

let deleteAdminId = null;
function confirmDeleteAdmin(id) {
    deleteAdminId = id;
    document.getElementById('deleteAdminModal').classList.remove('hidden');
}

document.getElementById('btnConfirmDeleteAdmin').addEventListener('click', async () => {
    if (!deleteAdminId) return;
    const btn = document.getElementById('btnConfirmDeleteAdmin');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const res = await fetch('/api', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + localStorage.getItem('adminToken') },
            body: JSON.stringify({ action: 'deleteAdmin', payload: { id: deleteAdminId } })
        });
        const json = await res.json();

        if (json.status === 'success') {
            showMessage('Berhasil', json.message || 'Akun admin dihapus');
            document.getElementById('deleteAdminModal').classList.add('hidden');
            renderAkun(false);
        } else {
            alert(json.message || 'Gagal menghapus');
        }
    } catch (err) {
        alert('Terjadi kesalahan koneksi');
    }

    btn.innerHTML = 'Ya, Hapus';
    btn.disabled = false;
});

// ============================================
// DARK MODE TOGGLE  EEnhanced
// ============================================
function toggleDarkMode() {
    const isDark = document.body.classList.toggle('dark-mode');
    localStorage.setItem('adminDarkMode', isDark ? '1' : '0');
    updateDarkModeIcons(isDark);
    updateChartColors(isDark);
}

function updateDarkModeIcons(isDark) {
    document.querySelectorAll('.dark-mode-btn i').forEach(icon => {
        icon.style.transform = isDark ? 'rotate(360deg)' : 'rotate(0deg)';
        if (isDark) {
            icon.classList.replace('fa-moon', 'fa-sun');
        } else {
            icon.classList.replace('fa-sun', 'fa-moon');
        }
    });
    // Update tooltip
    document.querySelectorAll('.dark-mode-btn').forEach(btn => {
        btn.title = isDark ? 'Mode Terang' : 'Mode Gelap';
    });
}

function updateChartColors(isDark) {
    if (typeof Chart === 'undefined') return;
    const textColor = isDark ? '#F3E9DC' : '#581820';
    const gridColor = isDark ? 'rgba(197,164,109,0.15)' : 'rgba(88,24,32,0.08)';

    Chart.defaults.color = textColor;
    Chart.defaults.borderColor = gridColor;

    // Update all existing chart instances
    Object.values(Chart.instances || {}).forEach(chart => {
        if (!chart || !chart.config) return;
        try {
            // Update scales
            if (chart.options.scales) {
                Object.values(chart.options.scales).forEach(scale => {
                    if (scale.ticks) scale.ticks.color = textColor;
                    if (scale.grid) scale.grid.color = gridColor;
                });
            }
            // Update legend
            if (chart.options.plugins && chart.options.plugins.legend && chart.options.plugins.legend.labels) {
                chart.options.plugins.legend.labels.color = textColor;
            }
            chart.update('none');
        } catch(e) { /* skip */ }
    });
}

// Initialize Dark Mode on load (prevents flash)
(function initDarkMode() {
    const saved = localStorage.getItem('adminDarkMode');
    const isDark = saved === '1';
    if (isDark) {
        document.body.classList.add('dark-mode');
    }
    // Defer icon + chart update to after DOM ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            updateDarkModeIcons(isDark);
            updateChartColors(isDark);
        });
    } else {
        updateDarkModeIcons(isDark);
        updateChartColors(isDark);
    }
})();
        function parseEkstraPnp(item) {
            try {
                const parsed = JSON.parse(item.namaPenumpang);
                if (parsed && parsed.pnp && Array.isArray(parsed.pnp)) return parsed.pnp;
                if (Array.isArray(parsed)) return parsed;
            } catch (e) {
                // Legacy
            }
            return [{ nama: item.namaPenumpang, harga: item.hargaTiket }];
        }

        function parseEkstraHp(item) {
            try {
                const parsed = JSON.parse(item.namaPenumpang);
                if (parsed && parsed.hp) return parsed.hp;
            } catch (e) {
                // Legacy
            }
            return '-';
        }

        let airlineShortcutFilter = 'all';
        let airlineShortcutQuery = '';

        function toggleAirlineShortcutsCollapse(forceExpanded = null) {
            const col = document.getElementById('airlineShortcutsCollapse');
            const hdrBar = document.getElementById('airlineShortcutsHeaderBar');
            const btn = document.getElementById('airlineShortcutsToggleBtn');
            const txt = document.getElementById('airlineShortcutsToggleText');
            if (!col) return;

            const shouldExpand = (typeof forceExpanded === 'boolean') ? forceExpanded : !col.classList.contains('expanded');
            col.classList.toggle('expanded', shouldExpand);
            if (hdrBar) {
                hdrBar.classList.toggle('border-b', shouldExpand);
                hdrBar.classList.toggle('border-slate-100/80', shouldExpand);
            }
            if (btn) {
                btn.classList.toggle('is-expanded', shouldExpand);
                btn.setAttribute('aria-expanded', shouldExpand ? 'true' : 'false');
            }
            if (txt) {
                txt.innerText = shouldExpand ? 'Tutup' : 'Buka';
            }
            if (shouldExpand) {
                const grid = document.getElementById('airlineShortcutsGrid');
                if (grid && !grid.querySelector('.airline-shortcut-card') && !grid.querySelector('button')) {
                    renderAirlineShortcuts();
                }
            }
        }
        window.toggleAirlineShortcutsCollapse = toggleAirlineShortcutsCollapse;

        function setAirlineShortcutFilter(group) {
            airlineShortcutFilter = group || 'all';
            renderAirlineShortcuts();
        }
        window.setAirlineShortcutFilter = setAirlineShortcutFilter;

        function onAirlineShortcutSearchInput(val) {
            airlineShortcutQuery = String(val || '');
            const clearBtn = document.getElementById('airlineShortcutSearchClear');
            if (clearBtn) clearBtn.classList.toggle('hidden', !airlineShortcutQuery.trim());
            renderAirlineShortcuts();
        }
        window.onAirlineShortcutSearchInput = onAirlineShortcutSearchInput;

        function clearAirlineShortcutSearch() {
            airlineShortcutQuery = '';
            const inp = document.getElementById('airlineShortcutSearch');
            if (inp) {
                inp.value = '';
                inp.focus();
            }
            const clearBtn = document.getElementById('airlineShortcutSearchClear');
            if (clearBtn) clearBtn.classList.add('hidden');
            renderAirlineShortcuts();
        }
        window.clearAirlineShortcutSearch = clearAirlineShortcutSearch;

        function buildAirlineShortcutCardHtml(item) {
            const hasCheckin = Boolean(item.checkinUrl);
            const primaryBtnLabel = hasCheckin ? 'E-Tiket' : 'Cetak Tiket';
            const checkinLabel = item.checkinLabel || 'Check-In';
            const badgeBg = item.accent || '#8E2635';

            return `
                <div class="airline-shortcut-card" data-airline-id="${item.id}">
                    <a href="${item.url}" target="_blank" rel="noopener noreferrer" class="group block text-left focus:outline-none">
                        <div class="flex items-center justify-between gap-1.5 mb-1.5">
                            <span class="inline-flex items-center justify-center min-w-[28px] h-6 px-1.5 rounded-lg text-white font-black text-[10px] tracking-wider shadow-2xs shrink-0" style="background-color: ${badgeBg};">
                                ${item.code}
                            </span>
                            <span class="inline-flex items-center gap-1 text-[9px] font-extrabold text-slate-400 group-hover:text-[#8E2635] transition-colors shrink-0 uppercase tracking-wider">
                                <span>Portal</span>
                                <i class="fas fa-external-link-alt text-[9px]"></i>
                            </span>
                        </div>
                        <div class="font-black text-xs sm:text-[13px] text-slate-800 group-hover:text-[#8E2635] transition-colors leading-snug truncate" title="${item.name}">
                            ${item.name}
                        </div>
                        <div class="airline-portal-label text-[10px] font-bold truncate mt-0.5" title="${item.portalLabel}">
                            ${item.portalLabel}
                        </div>
                        <div class="text-[9px] font-semibold text-slate-400 truncate mt-0.5" title="Syarat: ${item.requirement}">
                            <i class="fas fa-key text-[8px] text-amber-500 mr-1"></i>${item.requirement}
                        </div>
                    </a>
                    <div class="grid ${hasCheckin ? 'grid-cols-2' : 'grid-cols-1'} items-center gap-1 sm:gap-1.5 pt-1.5 border-t border-slate-100 mt-auto">
                        <a href="${item.url}" target="_blank" rel="noopener noreferrer" class="airline-action-primary min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-1 sm:px-2 rounded-lg text-[9px] sm:text-[10px] font-black uppercase tracking-tight sm:tracking-normal transition-all active:scale-95 whitespace-nowrap">
                            <i class="fas fa-print text-[8px] sm:text-[9px] shrink-0"></i>
                            <span>${primaryBtnLabel}</span>
                        </a>
                        ${hasCheckin ? `
                            <a href="${item.checkinUrl}" target="_blank" rel="noopener noreferrer" class="airline-action-checkin min-w-0 inline-flex items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 sm:px-2 rounded-lg text-[8.5px] sm:text-[10px] font-black uppercase tracking-tight sm:tracking-normal transition-all active:scale-95 whitespace-nowrap" title="Buka ${checkinLabel} ${item.name}">
                                <i class="fas fa-plane-departure text-[8px] sm:text-[9px] shrink-0"></i>
                                <span>${checkinLabel}</span>
                            </a>
                        ` : ''}
                    </div>
                </div>
            `;
        }

        function renderAirlineShortcuts() {
            const grid = document.getElementById('airlineShortcutsGrid');
            const col = document.getElementById('airlineShortcutsCollapse');
            const portals = typeof AIRLINE_PRINT_PORTALS !== 'undefined' ? AIRLINE_PRINT_PORTALS : [];
            if (!grid || portals.length === 0) return;

            const totalBadge = document.getElementById('airlineShortcutsTotalBadge');
            if (totalBadge) totalBadge.innerText = portals.length + ' Maskapai';

            if (col && !col.classList.contains('expanded')) return;

            const q = airlineShortcutQuery.trim().toLowerCase();
            const domCount = portals.filter(a => a.group === 'domestik').length;
            const intlCount = portals.filter(a => a.group === 'internasional').length;

            const countMap = {
                All: portals.length,
                Domestik: domCount,
                Intl: intlCount
            };
            Object.entries(countMap).forEach(([suffix, val]) => {
                const el = document.getElementById('airlineFilterCount' + suffix);
                if (el) el.innerText = String(val);
            });

            const btnMap = {
                all: 'airlineFilterBtnAll',
                domestik: 'airlineFilterBtnDomestik',
                internasional: 'airlineFilterBtnInternasional'
            };
            Object.entries(btnMap).forEach(([key, id]) => {
                const btn = document.getElementById(id);
                if (btn) btn.classList.toggle('active', airlineShortcutFilter === key);
            });

            const filtered = portals.filter(item => {
                const matchGroup = airlineShortcutFilter === 'all' || item.group === airlineShortcutFilter;
                if (!matchGroup) return false;
                if (!q) return true;
                const hay = (item.name + ' ' + item.code + ' ' + (item.portalLabel || '') + ' ' + (item.keywords || '')).toLowerCase();
                return hay.includes(q);
            });

            if (filtered.length === 0) {
                const safeQuery = airlineShortcutQuery
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;');
                grid.innerHTML = `
                    <div class="py-8 px-4 text-center rounded-2xl bg-slate-50/70 border border-dashed border-slate-200">
                        <i class="fas fa-plane-slash text-2xl text-slate-300 mb-2"></i>
                        <p class="text-xs font-extrabold text-slate-500">Maskapai "${safeQuery}" tidak ditemukan</p>
                        <button type="button" onclick="clearAirlineShortcutSearch()" class="mt-2.5 px-3 py-1.5 rounded-xl bg-amber-500 text-slate-900 text-[10px] font-black uppercase tracking-wider hover:bg-amber-600 transition-colors">
                            Reset Pencarian
                        </button>
                    </div>
                `;
                return;
            }

            const domestikItems = filtered.filter(a => a.group === 'domestik');
            const intlItems = filtered.filter(a => a.group === 'internasional');
            const sections = [];

            if (domestikItems.length > 0) {
                sections.push({
                    title: 'Domestik Indonesia',
                    icon: 'fa-plane',
                    items: domestikItems
                });
            }
            if (intlItems.length > 0) {
                sections.push({
                    title: 'Umrah & Internasional',
                    icon: 'fa-globe-asia',
                    items: intlItems
                });
            }

            const showSectionHeader = sections.length > 1 || (airlineShortcutFilter === 'all' && !q);
            grid.innerHTML = sections.map(sec => `
                <div>
                    ${showSectionHeader ? `
                        <div class="flex items-center justify-between gap-2 mb-2 px-0.5">
                            <span class="airline-section-heading inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-widest">
                                <i class="fas ${sec.icon} text-[#C5A46D]"></i>
                                <span>${sec.title}</span>
                            </span>
                            <span class="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">${sec.items.length} Maskapai</span>
                        </div>
                    ` : ''}
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-2.5">
                        ${sec.items.map(buildAirlineShortcutCardHtml).join('')}
                    </div>
                </div>
            `).join('<div class="my-3.5 border-t border-slate-100"></div>');
        }
        window.renderAirlineShortcuts = renderAirlineShortcuts;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', renderAirlineShortcuts);
        } else {
            renderAirlineShortcuts();
        }

        function renderEkstra() {
            if (typeof renderAirlineShortcuts === 'function') renderAirlineShortcuts();
            const mobileList = document.getElementById('ekstraMobileList');
            const tbody = document.getElementById('ekstraTableBody');
            const data = getEkstraBookings() || [];

            if (data.length === 0) {
                if (mobileList) {
                    mobileList.innerHTML = `
                        <div class="ekstra-mobile-card text-center py-8 px-4">
                            <i class="fas fa-ticket-alt text-2xl text-slate-300 mb-2"></i>
                            <p class="text-xs font-extrabold text-slate-400">Belum ada data tiket pesawat / kapal</p>
                        </div>
                    `;
                }
                if (tbody) {
                    tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-400 font-medium">Belum ada data tiket pesawat / kapal</td></tr>';
                }
                return;
            }

            let mobileHtml = '';
            let desktopHtml = '';
            data.forEach((item) => {
                const isPlane = item.tipe === 'PESAWAT';
                const isLunas = item.statusPembayaran === 'LUNAS';
                const statusColor = isLunas ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-amber-100 text-amber-700 border-amber-200';
                const pnpList = parseEkstraPnp(item);
                const icon = isPlane ? 'fa-plane' : 'fa-ship';
                const pnpNamesSummary = pnpList.map(p => p.nama).join(', ') || 'Tanpa Nama';
                const rawHp = parseEkstraHp(item);
                const tipeLabel = isPlane ? 'PESAWAT' : 'KAPAL';

                // Mobile Card: 100% pas lebar layar HP tanpa scroll kanan-kiri
                mobileHtml += `
                    <div onclick="openEkstraDetailModal('${item.id}')" class="ekstra-mobile-card w-full min-w-0 overflow-hidden cursor-pointer transition-all select-none">
                        <!-- Baris 1: Vendor (Kiri) | Status + Panah (Kanan) -->
                        <div class="flex items-center justify-between gap-2 min-w-0">
                            <div class="flex items-center gap-2 min-w-0 flex-1">
                                <div class="w-7 h-7 rounded-xl ${isPlane ? 'bg-blue-100 text-blue-600' : 'bg-teal-100 text-teal-600'} flex items-center justify-center text-xs shrink-0">
                                    <i class="fas ${icon}"></i>
                                </div>
                                <div class="min-w-0 flex-1">
                                    <div class="text-xs font-black text-slate-800 uppercase tracking-tight truncate">${item.vendor}</div>
                                    <div class="text-[9px] font-bold text-slate-400 uppercase tracking-wider leading-none mt-0.5">${tipeLabel}</div>
                                </div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <span class="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-2xs border ${statusColor}">${item.statusPembayaran}</span>
                                <div class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                                    <i class="fas fa-chevron-right text-[9px]"></i>
                                </div>
                            </div>
                        </div>

                        <!-- Baris 2: Rute Penuh (Auto-wrap rapi agar terbaca tanpa scroll horizontal) -->
                        <div class="ekstra-route-strip mt-2 px-2.5 py-1.5 rounded-xl flex items-start gap-1.5 min-w-0">
                            <i class="fas fa-route text-[10px] mt-0.5 shrink-0 ${isPlane ? 'text-blue-600' : 'text-teal-600'}"></i>
                            <span class="text-[11px] font-extrabold leading-snug break-words min-w-0 flex-1 ${isPlane ? 'text-blue-700' : 'text-teal-700'}">${item.rute || '-'}</span>
                        </div>

                        <!-- Baris 3: Nama Penumpang & Jadwal (Kiri) | Total Bayar (Kanan) -->
                        <div class="flex items-end justify-between gap-2 mt-2 pt-2 border-t border-slate-100/80 min-w-0">
                            <div class="min-w-0 flex-1 pr-1">
                                <div class="font-bold text-xs text-slate-700 truncate">
                                    <i class="fas fa-users text-slate-400 text-[10px] mr-1"></i>${pnpNamesSummary} <span class="text-[10px] text-slate-400 font-semibold">(${pnpList.length} Org)</span>
                                </div>
                                <div class="text-[10px] font-bold text-slate-400 truncate mt-0.5">
                                    <i class="far fa-calendar-alt mr-1"></i>${item.tanggalBerangkat || '-'} • ${item.jamBerangkat || '-'}
                                </div>
                            </div>
                            <div class="text-right shrink-0">
                                <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block leading-none mb-0.5">Total Bayar</span>
                                <span class="ekstra-total-price font-black text-sm block leading-tight">${formatRupiah(item.totalHarga)}</span>
                            </div>
                        </div>
                    </div>
                `;

                // Desktop View: Strictly <tr> inside <tbody>
                desktopHtml += `
                    <tr onclick="openEkstraDetailModal('${item.id}')" class="hover:bg-blue-50/70 transition-colors group cursor-pointer border-b border-slate-100 select-none">
                        <td class="p-3.5">
                            <div class="flex items-center gap-3">
                                <div class="w-10 h-10 rounded-xl ${isPlane ? 'bg-blue-50 text-blue-600' : 'bg-teal-50 text-teal-600'} flex items-center justify-center flex-shrink-0">
                                    <i class="fas ${icon} text-base"></i>
                                </div>
                                <div>
                                    <div class="font-black text-slate-800 text-sm group-hover:text-blue-600 transition-colors">${item.vendor}</div>
                                    <div class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">${item.tipe}</div>
                                </div>
                            </div>
                        </td>
                        <td class="p-3.5">
                            <div class="font-bold text-slate-700 text-xs">${item.rute}</div>
                            <div class="text-[11px] text-slate-400 mt-0.5"><i class="far fa-calendar-alt mr-1"></i>${item.tanggalBerangkat} | <i class="far fa-clock mr-1"></i>${item.jamBerangkat}</div>
                        </td>
                        <td class="p-3.5">
                            <div class="font-black text-blue-600 text-xs">${pnpNamesSummary} <span class="text-[10px] text-slate-400 font-bold">(${pnpList.length} Org)</span></div>
                            <div class="text-[10px] font-bold text-slate-400 mt-0.5"><i class="fas fa-phone mr-1"></i> ${rawHp}</div>
                        </td>
                        <td class="p-3.5 text-right font-black text-xs text-slate-800 whitespace-nowrap">
                            ${formatRupiah(item.totalHarga)}
                        </td>
                        <td class="p-3.5 text-center">
                            <span class="inline-flex px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-full border ${statusColor}">
                                ${item.statusPembayaran}
                            </span>
                        </td>
                        <td class="p-3.5 text-right">
                            <div class="flex items-center justify-end gap-1.5 text-slate-400 group-hover:text-blue-600 transition-colors">
                                <span class="text-[10px] font-black uppercase tracking-wider">Detail</span>
                                <i class="fas fa-chevron-right text-[10px] transform group-hover:translate-x-0.5 transition-transform"></i>
                            </div>
                        </td>
                    </tr>
                `;
            });
            if (mobileList) mobileList.innerHTML = mobileHtml;
            if (tbody) tbody.innerHTML = desktopHtml;
        }

                // =========================================================
        // EKSTRA BOOKING (PESAWAT & KAPAL) LOGIC WITH FULL ROUTES
        // =========================================================
        function onEkstraTipeChanged() {
            const tipe = document.getElementById('ekstraTipe')?.value || 'PESAWAT';
            const isPlane = (tipe === 'PESAWAT');

            const badge = document.getElementById('ekstraModalBadge');
            const icon = document.getElementById('ekstraModalIcon');
            const subtitle = document.getElementById('ekstraModalSubtitle');
            const vendorLabel = document.getElementById('ekstraVendorLabel');
            const vendorInput = document.getElementById('ekstraVendor');
            const ruteTitle = document.getElementById('ruteSectionTitle');
            const asalLabel = document.getElementById('asalSelectLabel');
            const tujuanLabel = document.getElementById('tujuanSelectLabel');

            if (badge) {
                badge.className = isPlane 
                    ? 'w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-lg shadow-sm shrink-0 transition-all'
                    : 'w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white flex items-center justify-center text-lg shadow-sm shrink-0 transition-all';
            }
            if (icon) {
                icon.className = isPlane ? 'fas fa-plane' : 'fas fa-ship';
            }
            if (subtitle) {
                subtitle.innerText = isPlane ? 'Booking Tiket Pesawat Komersil Domestik & Internasional' : 'Booking Tiket Kapal Laut & Penyeberangan Ferry';
            }
            if (vendorLabel) {
                vendorLabel.innerText = isPlane ? 'Maskapai Pesawat' : 'Operator / Nama Kapal';
            }
            if (vendorInput) {
                vendorInput.placeholder = isPlane ? 'Cth: Garuda / Citilink / AirAsia' : 'Cth: PELNI / ASDP / DLU';
            }
            if (ruteTitle) {
                ruteTitle.innerHTML = isPlane 
                    ? '<i class="fas fa-plane-departure text-blue-600"></i> Rute Penerbangan (Bandara)' 
                    : '<i class="fas fa-ship text-teal-600"></i> Rute Pelayaran (Pelabuhan)';
            }
            if (asalLabel) {
                asalLabel.innerHTML = isPlane 
                    ? '<i class="fas fa-plane-departure text-blue-600 text-[10px]"></i> Asal Bandara' 
                    : '<i class="fas fa-anchor text-teal-600 text-[10px]"></i> Asal Pelabuhan';
            }
            if (tujuanLabel) {
                tujuanLabel.innerHTML = isPlane 
                    ? '<i class="fas fa-plane-arrival text-emerald-600 text-[10px]"></i> Tujuan Bandara' 
                    : '<i class="fas fa-flag-checkered text-emerald-600 text-[10px]"></i> Tujuan Pelabuhan';
            }

            // Populate dropdowns with comprehensive dataset
            if (typeof populateRouteDropdown === 'function') {
                populateRouteDropdown('ekstraAsal', tipe);
                populateRouteDropdown('ekstraTujuan', tipe);
            }
            if (typeof populateVendorDatalist === 'function') {
                populateVendorDatalist('ekstraVendorList', tipe);
            }

            // Hide manual inputs by default
            const asalManual = document.getElementById('ekstraAsalManual');
            const tujuanManual = document.getElementById('ekstraTujuanManual');
            if (asalManual) asalManual.classList.add('hidden');
            if (tujuanManual) tujuanManual.classList.add('hidden');
        }

        function onRouteSelectChanged(selectId) {
            const selectEl = document.getElementById(selectId);
            const manualEl = document.getElementById(selectId + 'Manual');
            if (!selectEl || !manualEl) return;

            if (selectEl.value === 'MANUAL') {
                manualEl.classList.remove('hidden');
                manualEl.focus();
            } else {
                manualEl.classList.add('hidden');
            }
        }

        function generateEkstraPnpFields(data = null) {
            const countInput = document.getElementById('ekstraJumlahPnp');
            let count = parseInt(countInput.value) || 1;
            if (count < 1) { count = 1; countInput.value = 1; }
            
            const container = document.getElementById('ekstraPnpContainer');
            container.innerHTML = '';
            
            for(let i=1; i<=count; i++) {
                let namaVal = '';
                let hargaVal = '';
                if(data && Array.isArray(data) && data[i-1]) {
                    namaVal = data[i-1].nama || '';
                    hargaVal = data[i-1].harga || '';
                }
                
                container.innerHTML += `
                    <div class="relative p-3 pt-3.5 bg-slate-50/80 border border-slate-200 rounded-xl shadow-2xs">
                        <div class="absolute -top-2 left-3 bg-indigo-600 text-white text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded shadow-2xs">
                            Penumpang ${i}
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-0.5">
                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 mb-0.5 uppercase tracking-wider">Nama Penumpang</label>
                                <input type="text" class="ekstra-nama-input w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500" placeholder="Nama Lengkap" value="${namaVal}" required>
                            </div>
                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 mb-0.5 uppercase tracking-wider">Harga Dasar (Rp)</label>
                                <input type="number" class="ekstra-harga-input w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500" placeholder="Contoh: 1250000" value="${hargaVal}" oninput="calculateEkstraTotal()" required>
                            </div>
                        </div>
                    </div>
                `;
            }
            calculateEkstraTotal();
        }

        function calculateEkstraTotal() {
            const hargaInputs = document.querySelectorAll('.ekstra-harga-input');
            let sumHarga = 0;
            hargaInputs.forEach(input => {
                sumHarga += parseInt(input.value) || 0;
            });
            const count = hargaInputs.length;
            const adminTotal = count * 25000;
            const grandTotal = sumHarga + adminTotal;
            
            document.getElementById('ekstraSumHarga').innerText = formatRupiah(sumHarga);
            document.getElementById('ekstraSumAdmin').innerText = formatRupiah(adminTotal);
            document.getElementById('ekstraGrandTotal').innerText = formatRupiah(grandTotal);
        }

        function openAddEkstraModal() {
            try {
                document.getElementById('ekstraId').value = '';
                document.getElementById('ekstraForm').reset();
                document.getElementById('ekstraTipe').value = 'PESAWAT';
                document.getElementById('ekstraJumlahPnp').value = 1;
                document.getElementById('ekstraHp').value = '';
                const todayStr = (typeof getLocalYYYYMMDD === 'function') ? getLocalYYYYMMDD(new Date()) : new Date().toISOString().split('T')[0];
                const tglEl = document.getElementById('ekstraTanggal');
                if (tglEl) tglEl.value = todayStr;
                
                onEkstraTipeChanged();
                generateEkstraPnpFields();
                document.getElementById('ekstraModalTitle').innerText = 'Tambah Tiket Ekstra';
                
                const modal = document.getElementById('ekstraModal');
                const inner = document.getElementById('ekstraModalInner');
                modal.classList.remove('hidden', 'opacity-0');
                modal.classList.add('flex', 'opacity-100');
                setTimeout(() => {
                    if (inner) {
                        inner.classList.remove('scale-95', 'opacity-0');
                        inner.classList.add('scale-100', 'opacity-100');
                    }
                }, 10);
            } catch (e) {
                alert('Error openAddEkstra: ' + e.message);
            }
        }

        function openEditEkstraModal(item) {
            try {
                document.getElementById('ekstraId').value = item.id;
                document.getElementById('ekstraTipe').value = item.tipe || 'PESAWAT';
                onEkstraTipeChanged();

                document.getElementById('ekstraVendor').value = item.vendor || '';

                const ruteParts = (item.rute || '').split(' - ');
                const ruteAsal = (ruteParts[0] || '').trim();
                const ruteTujuan = (ruteParts.slice(1).join(' - ') || '').trim();

                if (typeof populateRouteDropdown === 'function') {
                    populateRouteDropdown('ekstraAsal', item.tipe || 'PESAWAT', ruteAsal);
                    populateRouteDropdown('ekstraTujuan', item.tipe || 'PESAWAT', ruteTujuan);
                }

                document.getElementById('ekstraTanggal').value = item.tanggalBerangkat || '';
                document.getElementById('ekstraJam').value = item.jamBerangkat || '';
                document.getElementById('ekstraStatus').value = item.statusPembayaran || 'LUNAS';
                document.getElementById('ekstraHp').value = parseEkstraHp(item) !== '-' ? parseEkstraHp(item) : '';

                const pnpList = parseEkstraPnp(item);
                document.getElementById('ekstraJumlahPnp').value = pnpList.length || 1;
                generateEkstraPnpFields(pnpList);

                document.getElementById('ekstraModalTitle').innerText = 'Edit Tiket Ekstra';
                
                const modal = document.getElementById('ekstraModal');
                const inner = document.getElementById('ekstraModalInner');
                modal.classList.remove('hidden', 'opacity-0');
                modal.classList.add('flex', 'opacity-100');
                setTimeout(() => {
                    if (inner) {
                        inner.classList.remove('scale-95', 'opacity-0');
                        inner.classList.add('scale-100', 'opacity-100');
                    }
                }, 10);
            } catch (e) {
                alert('Error openEditEkstra: ' + e.message);
            }
        }

        function closeEkstraModal() {
            const modal = document.getElementById('ekstraModal');
            const inner = document.getElementById('ekstraModalInner');
            if (inner) {
                inner.classList.remove('scale-100', 'opacity-100');
                inner.classList.add('scale-95', 'opacity-0');
            }
            setTimeout(() => {
                if (modal) {
                    modal.classList.add('hidden', 'opacity-0');
                    modal.classList.remove('flex', 'opacity-100');
                }
            }, 300);
        }

        async function submitEkstra(e) {
            e.preventDefault();
            const btn = document.getElementById('ekstraSubmitBtn');
            const originalContent = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
            btn.disabled = true;

            const id = document.getElementById('ekstraId').value;
            const action = id ? 'editEkstraBooking' : 'addEkstraBooking';
            
            const namaInputs = document.querySelectorAll('.ekstra-nama-input');
            const hargaInputs = document.querySelectorAll('.ekstra-harga-input');
            let pnpArray = [];
            for (let i = 0; i < namaInputs.length; i++) {
                pnpArray.push({
                    nama: namaInputs[i].value,
                    harga: parseInt(hargaInputs[i].value) || 0
                });
            }

            // Get Asal (either from dropdown or manual)
            const asalSelect = document.getElementById('ekstraAsal');
            let ruteAsal = (asalSelect?.value || '').trim();
            if (ruteAsal === 'MANUAL') {
                ruteAsal = (document.getElementById('ekstraAsalManual')?.value || '').trim();
            }

            // Get Tujuan (either from dropdown or manual)
            const tujuanSelect = document.getElementById('ekstraTujuan');
            let ruteTujuan = (tujuanSelect?.value || '').trim();
            if (ruteTujuan === 'MANUAL') {
                ruteTujuan = (document.getElementById('ekstraTujuanManual')?.value || '').trim();
            }

            if (!ruteAsal || !ruteTujuan) {
                alert('Silakan pilih atau isi Asal dan Tujuan rute perjalanan');
                btn.innerHTML = originalContent;
                btn.disabled = false;
                return;
            }

            const ruteFinal = ruteAsal + ' - ' + ruteTujuan;

            const payload = {
                id: id,
                tipe: document.getElementById('ekstraTipe').value,
                vendor: document.getElementById('ekstraVendor').value,
                rute: ruteFinal,
                tanggalBerangkat: document.getElementById('ekstraTanggal').value,
                jamBerangkat: document.getElementById('ekstraJam').value,
                namaPenumpang: JSON.stringify({
                    hp: document.getElementById('ekstraHp').value,
                    pnp: pnpArray
                }),
                kodeBooking: '',
                hargaTiket: 0, // calculated backend
                statusPembayaran: document.getElementById('ekstraStatus').value,
            };

            try {
                const res = await fetch('/api', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + localStorage.getItem('adminToken') },
                    body: JSON.stringify({ action: action, payload: payload })
                });
                const result = await res.json();
                if(result.status === 'success') {
                    closeEkstraModal();
                    await refreshData();
                    if (typeof showMessage === 'function') showMessage('Tiket berhasil disimpan!');
                } else {
                    alert('Gagal: ' + result.message);
                }
            } catch (err) {
                console.error(err);
                alert('Terjadi kesalahan jaringan');
            } finally {
                btn.innerHTML = originalContent;
                btn.disabled = false;
            }
        }

        async function deleteEkstra(id) {
            if(!confirm('Apakah Anda yakin ingin menghapus tiket ini?')) return;
            
            try {
                const res = await fetch('/api', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + localStorage.getItem('adminToken') },
                    body: JSON.stringify({ action: 'deleteEkstraBooking', payload: { id: id } })
                });
                const result = await res.json();
                if(result.status === 'success') {
                    await refreshData();
                    if (typeof showMessage === 'function') showMessage('Tiket berhasil dihapus');
                } else {
                    alert('Gagal menghapus: ' + result.message);
                }
            } catch(err) {
                console.error(err);
                alert('Terjadi kesalahan');
            }
        }

        function printStrukEkstra(item) {
            const CMD = {
                INIT: [0x1B, 0x40],
                ALIGN_LEFT: [0x1B, 0x61, 0x00],
                ALIGN_CENTER: [0x1B, 0x61, 0x01],
                ALIGN_RIGHT: [0x1B, 0x61, 0x02],
                BOLD_ON: [0x1B, 0x45, 0x01],
                BOLD_OFF: [0x1B, 0x45, 0x00],
                TEXT_NORMAL: [0x1D, 0x21, 0x00],
                TEXT_DOUBLE_HW: [0x1D, 0x21, 0x11],
                INVERSE_ON: [0x1D, 0x42, 0x01],
                INVERSE_OFF: [0x1D, 0x42, 0x00],
                LF: [0x0A]
            };
    
            let bytes = [];
            
            function strToBytes(str) {
                let arr = [];
                for (let i = 0; i < str.length; i++) {
                    arr.push(str.charCodeAt(i));
                }
                return arr;
            }
    
            function add(cmd) { bytes.push(...cmd); }
            function addStr(str) { bytes.push(...strToBytes(str)); }
            function addLine(str) { addStr(str); add(CMD.LF); }
            function addTwoColumnsLeftRight(leftStr, rightStr, extraSpacing = false) {
                if(!rightStr) rightStr = "";
                let spaces = 32 - leftStr.length - String(rightStr).length;
                if(spaces < 0) spaces = 0;
                addLine(leftStr + " ".repeat(spaces) + rightStr);
                if(extraSpacing) add(CMD.LF);
            }

            // Start Document
            add(CMD.INIT);
            add(CMD.ALIGN_CENTER);
            add(CMD.BOLD_ON);
            addLine("AGEN DAMRI KAWUNGANTEN");
            add(CMD.BOLD_OFF);
            addLine("AGEN TIKET & TRAVEL");
            addLine("================================");
            
            add(CMD.ALIGN_LEFT);
            addTwoColumnsLeftRight("TGL/JAM", item.tanggalBerangkat + " " + item.jamBerangkat, true);
            addLine("--------------------------------");
            addTwoColumnsLeftRight("TIPE", item.tipe, true);
            addTwoColumnsLeftRight("VENDOR", item.vendor, true);
            
            add(CMD.ALIGN_CENTER);
            add(CMD.BOLD_ON);
            addLine(item.rute);
            add(CMD.BOLD_OFF);
            add(CMD.ALIGN_LEFT);
            addLine("--------------------------------");
            
            addTwoColumnsLeftRight("PEMESAN", parseEkstraHp(item), true);
            addLine("--------------------------------");
            
            const pnpList = parseEkstraPnp(item);
            pnpList.forEach((p, idx) => {
                addTwoColumnsLeftRight(`PNP ${idx+1}: ${p.nama}`, formatRupiah(p.harga), false);
            });
            addLine("--------------------------------");
            addTwoColumnsLeftRight("BIAYA ADMIN", formatRupiah(25000 * pnpList.length), true);
            
            let lineTot = "TOTAL BAYAR";
            let rightTot = " " + formatRupiah(item.totalHarga) + " ";
            let spacesTot = 32 - lineTot.length - rightTot.length;
            if(spacesTot < 0) spacesTot = 0;
            add(CMD.BOLD_ON);
            addStr(lineTot);
            addStr(" ".repeat(spacesTot));
            add(CMD.INVERSE_ON);
            addStr(rightTot);
            add(CMD.INVERSE_OFF);
            add(CMD.BOLD_OFF);
            add(CMD.LF);
            
            addTwoColumnsLeftRight("STATUS", item.statusPembayaran, false);
            addLine("================================");
            
            add(CMD.ALIGN_CENTER);
            addLine("Terima Kasih");
            addLine("Simpan struk ini sebagai bukti");
            addLine("pembayaran yang sah.");
            add(CMD.LF);
            addLine("082133607759");
            addLine("JL.Raya Kawunganten");
            addLine("(Depan Koramil Kawunganten)");
            addLine("Website : agendamrikawunganten.net");
            add(CMD.LF);
            add(CMD.LF);
            add(CMD.LF); 
    
            // Convert to binary string
            let binStr = "";
            for (let i = 0; i < bytes.length; i++) {
                binStr += String.fromCharCode(bytes[i]);
            }
            
            // Encode Base64 & call RawBT Intent
            const base64 = btoa(binStr);
            const intentUrl = "intent:base64," + base64 + "#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;";
            window.location.href = intentUrl;
        }

    function promptRefresh() {
        const modal = document.getElementById('modalConfirmRefresh');
        const content = document.getElementById('modalConfirmRefreshContent');
        if(!modal) return;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            modal.classList.remove('opacity-0');
            content.classList.remove('scale-95');
        }, 10);
    }

    function closePromptRefresh() {
        const modal = document.getElementById('modalConfirmRefresh');
        const content = document.getElementById('modalConfirmRefreshContent');
        if(!modal) return;
        modal.classList.add('opacity-0');
        content.classList.add('scale-95');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300);
    }

    async function executeRefresh() {
        const btn = document.getElementById('btnExecuteRefresh');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> SEGARKAN...'; 
        btn.disabled = true;
        
        try {
            if ('serviceWorker' in navigator) {
                const registrations = await navigator.serviceWorker.getRegistrations();
                for (let registration of registrations) {
                    await registration.unregister();
                }
            }
        } catch(e) { console.error(e); }
        
        // Force reload from server with cache busting
        window.location.href = window.location.href.split('?')[0] + '?_t=' + Date.now();
    }
    
    // Export globally
    window.promptRefresh = promptRefresh;
    window.closePromptRefresh = closePromptRefresh;
    window.executeRefresh = executeRefresh;


// ============================================
// TIPE ARMADA & PO MANAGEMENT
// ============================================

function populateTipeArmadaDropdowns() {
    const list = typeof getTipeArmadaList === 'function' ? getTipeArmadaList() : [];
    const tipeNames = list.map(t => t.nama || t);
    
    // 1. Populate addArmadaTipe
    const addSel = document.getElementById('addArmadaTipe');
    if (addSel) {
        const cur = addSel.value;
        addSel.innerHTML = tipeNames.map(n => `<option value="${n}">${n}</option>`).join('');
        if (cur && tipeNames.includes(cur)) addSel.value = cur;
    }

    // 2. Populate editArmadaTipe
    const editSel = document.getElementById('editArmadaTipe');
    if (editSel) {
        const cur = editSel.value;
        editSel.innerHTML = tipeNames.map(n => `<option value="${n}">${n}</option>`).join('');
        if (cur && tipeNames.includes(cur)) editSel.value = cur;
    }

    // 3. Populate editPoTipe
    const poSel = document.getElementById('editPoTipe');
    if (poSel) {
        const cur = poSel.value;
        poSel.innerHTML = tipeNames.map(n => `<option value="${n}">${n}</option>`).join('');
        if (cur && tipeNames.includes(cur)) poSel.value = cur;
    }

    // 4. Populate denahEditorKategori
    const katSel = document.getElementById('denahEditorKategori');
    if (katSel) {
        const cur = katSel.value;
        katSel.innerHTML = tipeNames.map(n => `<option value="${n}">${n}</option>`).join('') + '<option value="CUSTOM">+ Tipe Armada Lainnya...</option>';
        if (cur && (tipeNames.includes(cur) || cur === 'CUSTOM')) katSel.value = cur;
    }

    // 5. Render Filter Pills in subtabArmadaDenah
    const pillsWrap = document.getElementById('denahFilterPills');
    if (pillsWrap) {
        let pillsHtml = `<button onclick="filterDenahKategori('ALL')" class="denah-cat-pill ${currentDenahKategori === 'ALL' ? 'active px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-900 text-amber-400 shadow-sm transition-all' : 'px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-white text-slate-600 border border-slate-200 hover:border-amber-400 shadow-sm transition-all'}" data-cat="ALL">Semua Tipe</button>`;
        tipeNames.forEach(n => {
            const isActive = currentDenahKategori.toLowerCase() === n.toLowerCase();
            pillsHtml += `<button onclick="filterDenahKategori('${n}')" class="denah-cat-pill ${isActive ? 'active px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-900 text-amber-400 shadow-sm transition-all' : 'px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-white text-slate-600 border border-slate-200 hover:border-amber-400 shadow-sm transition-all'}" data-cat="${n}">${n}</button>`;
        });
        pillsWrap.innerHTML = pillsHtml;
    }
}

// Modal Kelola Tipe Armada
function openKelolaTipeModal() {
    renderTipeArmadaList();
    const m = document.getElementById('modalKelolaTipe');
    const c = document.getElementById('modalKelolaTipeContent');
    if (m) {
        m.classList.remove('hidden');
        m.classList.add('flex');
        setTimeout(() => {
            if (c) {
                c.classList.remove('scale-95', 'opacity-0');
                c.classList.add('scale-100', 'opacity-100');
            }
        }, 10);
    }
}

function closeKelolaTipeModal() {
    const m = document.getElementById('modalKelolaTipe');
    const c = document.getElementById('modalKelolaTipeContent');
    if (c) {
        c.classList.remove('scale-100', 'opacity-100');
        c.classList.add('scale-95', 'opacity-0');
    }
    setTimeout(() => {
        if (m) {
            m.classList.remove('flex');
            m.classList.add('hidden');
        }
    }, 300);
}

function renderTipeArmadaList() {
    const container = document.getElementById('tipeArmadaListContainer');
    if (!container) return;

    const list = typeof getTipeArmadaList === 'function' ? getTipeArmadaList() : [];
    const armadas = typeof getArmadas === 'function' ? getArmadas() : [];
    const denahs = typeof getDenahList === 'function' ? getDenahList() : [];

    if (!list.length) {
        container.innerHTML = '<p class="text-xs text-slate-400 italic py-3 text-center">Belum ada tipe armada</p>';
        return;
    }

    let html = '';
    list.forEach(item => {
        const nama = item.nama || item;
        const countArmada = armadas.filter(a => (a.tipeArmada || '').toLowerCase() === nama.toLowerCase()).length;
        const countDenah = denahs.filter(d => (d.kategori || '').toLowerCase() === nama.toLowerCase()).length;

        html += `
            <div class="flex items-center justify-between p-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs hover:border-amber-300 transition-all">
                <div class="flex items-center gap-3 min-w-0 flex-1 pr-2">
                    <div class="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 shrink-0 text-xs">
                        <i class="fas fa-bus"></i>
                    </div>
                    <div class="min-w-0 flex-1">
                        <p class="font-black text-xs sm:text-sm text-slate-800 uppercase truncate">${nama}</p>
                        <p class="text-[10px] font-bold text-slate-400">${countDenah} Denah Kursi • ${countArmada} Rute Armada</p>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" onclick="editTipeArmadaName('${nama}')" class="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-700 rounded-lg text-xs font-bold transition-all flex items-center gap-1" title="Ubah Nama Tipe">
                        <i class="fas fa-edit"></i> <span class="hidden sm:inline">Ubah Nama</span>
                    </button>
                    <button type="button" onclick="deleteTipeArmadaAction('${nama}')" class="w-7 h-7 bg-red-50 hover:bg-red-500 hover:text-white text-red-600 rounded-lg text-xs font-bold transition-all flex items-center justify-center" title="Hapus Tipe">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
}

async function submitAddTipeArmada(e) {
    e.preventDefault();
    const input = document.getElementById('inputNewTipeNama');
    const nama = input?.value.trim();
    if (!nama) return;

    const btn = document.getElementById('btnSubmitAddTipe');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; }

    try {
        const res = await postToSheets('addTipeArmada', { nama });
        if (res && res.status === 'success') {
            if (typeof showMessage === 'function') showMessage(`Tipe armada '${nama}' berhasil ditambahkan!`);
            input.value = '';
            await refreshData();
            renderTipeArmadaList();
            populateTipeArmadaDropdowns();
        } else {
            alert(res?.message || 'Gagal menambahkan tipe armada');
        }
    } catch(err) {
        alert(err.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-plus"></i> Tambah'; }
    }
}

async function editTipeArmadaName(oldName) {
    let newName = '';
    if (typeof Swal !== 'undefined') {
        const { value: formValue } = await Swal.fire({
            title: 'Ubah Nama Tipe Armada',
            input: 'text',
            inputValue: oldName,
            inputLabel: 'Nama tipe baru:',
            inputPlaceholder: 'Ketik nama tipe...',
            showCancelButton: true,
            confirmButtonColor: '#8E2635',
            cancelButtonColor: '#64748b',
            confirmButtonText: 'Simpan',
            cancelButtonText: 'Batal',
            inputValidator: (value) => {
                if (!value || !value.trim()) return 'Nama tipe tidak boleh kosong!';
            }
        });
        if (!formValue) return;
        newName = formValue.trim();
    } else {
        const res = prompt('Ubah nama tipe armada "' + oldName + '" menjadi:', oldName);
        if (res === null) return;
        newName = res.trim();
    }

    if (!newName || newName === oldName) return;

    try {
        const res = await postToSheets('editTipeArmada', { old_nama: oldName, new_nama: newName });
        if (res && res.status === 'success') {
            if (typeof showMessage === 'function') showMessage(`Nama tipe armada berhasil diubah menjadi '${newName}'!`);
            await refreshData();
            renderTipeArmadaList();
            populateTipeArmadaDropdowns();
            renderArmada();
            renderDenahCards();
        } else {
            alert(res?.message || 'Gagal mengubah nama tipe armada');
        }
    } catch(err) {
        alert(err.message);
    }
}

async function deleteTipeArmadaAction(name) {
    if (!confirm(`Yakin ingin menghapus tipe armada '${name}'?`)) return;

    try {
        const res = await postToSheets('deleteTipeArmada', { nama: name });
        if (res && res.status === 'success') {
            if (typeof showMessage === 'function') showMessage(`Tipe armada '${name}' berhasil dihapus`);
            await refreshData();
            renderTipeArmadaList();
            populateTipeArmadaDropdowns();
        } else {
            alert(res?.message || 'Gagal menghapus tipe armada');
        }
    } catch(err) {
        alert(err.message);
    }
}

// ==========================================
// PENGELOLAAN INFORMASI PO & FOTO ARMADA
// ==========================================
const COMMON_PO_FACILITIES = [
    "Full AC",
    "Reclining Seat",
    "USB Charger",
    "Audio Musik",
    "TV / Hiburan",
    "Air Mineral",
    "Snack",
    "Toilet",
    "Bagasi Luas",
    "Bantal & Selimut",
    "Lampu Baca"
];

function renderFacilityChips(activeList = []) {
    const container = document.getElementById('facilityChipsContainer');
    if (!container) return;
    const lowerActives = (activeList || []).map(x => String(x).trim().toLowerCase());

    container.innerHTML = COMMON_PO_FACILITIES.map(fac => {
        const isAct = lowerActives.includes(fac.toLowerCase());
        const cls = isAct
            ? 'bg-amber-500 text-slate-900 border-amber-600 font-black shadow-xs'
            : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200 font-bold';
        const icon = isAct ? '<i class="fas fa-check text-[9px]"></i> ' : '<i class="fas fa-plus text-[9px] text-slate-400"></i> ';
        return `<button type="button" onclick="toggleFacilityChip('${fac}')" class="px-2.5 py-1 text-[10px] rounded-lg border transition-all flex items-center gap-1 ${cls}">${icon}${fac}</button>`;
    }).join('');
}

function toggleFacilityChip(facName) {
    const input = document.getElementById('editPoFacilities');
    if (!input) return;
    let list = input.value.split(',').map(s => s.trim()).filter(Boolean);
    const idx = list.findIndex(x => x.toLowerCase() === facName.toLowerCase());
    if (idx >= 0) {
        list.splice(idx, 1);
    } else {
        list.push(facName);
    }
    input.value = list.join(', ');
    renderFacilityChips(list);
}

function selectPoPresetImage(imgUrl) {
    const urlInput = document.getElementById('editPoImageUrl');
    const preview = document.getElementById('editPoImagePreview');
    const badge = document.getElementById('editPoImageBadge');
    const fileInput = document.getElementById('editPoImageFile');
    if (fileInput) fileInput.value = '';
    if (urlInput) urlInput.value = imgUrl;
    if (preview) preview.src = imgUrl;
    if (badge) badge.innerHTML = `<i class="fas fa-check-circle text-emerald-400"></i> Preset: ${imgUrl}`;
}

function updatePoImagePreviewFromInput(val) {
    const preview = document.getElementById('editPoImagePreview');
    const badge = document.getElementById('editPoImageBadge');
    const clean = val.trim() || 'damri.webp';
    if (preview) preview.src = clean;
    if (badge) badge.innerHTML = `<i class="fas fa-link text-amber-400"></i> Custom URL / Path`;
}

function onPoImageFileSelected(input) {
    if (input.files && input.files[0]) {
        const file = input.files[0];
        const reader = new FileReader();
        reader.onload = (e) => {
            const preview = document.getElementById('editPoImagePreview');
            if (preview) preview.src = e.target.result;
            const badge = document.getElementById('editPoImageBadge');
            if (badge) badge.innerHTML = `<i class="fas fa-file-image text-amber-400"></i> File: ${file.name} (Siap diunggah)`;
        };
        reader.readAsDataURL(file);
    }
}

// LOGO PO HELPERS
function onPoLogoFileSelected(input) {
    if (input.files && input.files[0]) {
        const file = input.files[0];
        const reader = new FileReader();
        reader.onload = (e) => {
            const preview = document.getElementById('editPoLogoPreview');
            const placeholder = document.getElementById('editPoLogoPlaceholder');
            const badge = document.getElementById('editPoLogoBadge');
            if (preview) {
                preview.src = e.target.result;
                preview.style.display = 'block';
            }
            if (placeholder) placeholder.classList.add('hidden');
            if (badge) badge.textContent = `File: ${file.name} (Siap diunggah)`;
        };
        reader.readAsDataURL(file);
    }
}

function updatePoLogoPreviewFromInput(val) {
    const preview = document.getElementById('editPoLogoPreview');
    const placeholder = document.getElementById('editPoLogoPlaceholder');
    const badge = document.getElementById('editPoLogoBadge');
    const clean = (val || '').trim();
    if (clean) {
        if (preview) { preview.src = clean; preview.style.display = 'block'; }
        if (placeholder) placeholder.classList.add('hidden');
        if (badge) badge.textContent = 'Custom URL/Path';
    } else {
        if (preview) preview.style.display = 'none';
        if (placeholder) placeholder.classList.remove('hidden');
        if (badge) badge.textContent = 'Badge Teks Bawaan';
    }
}

function clearPoLogo() {
    const fileInput = document.getElementById('editPoLogoFile');
    const urlInput = document.getElementById('editPoLogoUrl');
    const preview = document.getElementById('editPoLogoPreview');
    const placeholder = document.getElementById('editPoLogoPlaceholder');
    const badge = document.getElementById('editPoLogoBadge');
    if (fileInput) fileInput.value = '';
    if (urlInput) urlInput.value = '';
    if (preview) preview.style.display = 'none';
    if (placeholder) placeholder.classList.remove('hidden');
    if (badge) badge.textContent = 'Badge Teks Bawaan';
}

// Modal Atur Tipe Bus & Informasi PO
function openEditPoModal(poName) {
    const armadas = typeof getArmadas === 'function' ? getArmadas() : [];
    const rutes = armadas.filter(a => a.name.toUpperCase() === poName.toUpperCase());
    if (!rutes.length) {
        alert('Data PO tidak ditemukan');
        return;
    }

    const firstA = rutes[0];
    document.getElementById('editPoNama').value = poName;
    document.getElementById('modalEditPoSubtitle').textContent = `PO: ${poName} (${rutes.length} Rute)`;

    // Ambil profil PO saat ini
    const poProf = typeof getPoProfile === 'function' ? getPoProfile(poName) : null;
    const currentImg = poProf?.image || 'damri.webp';
    const currentTagline = poProf?.tagline || '';
    const currentDesc = poProf?.description || '';
    const currentFacilities = poProf?.facilities || ["Full AC", "Reclining Seat", "Bagasi Luas"];

    // Set nilai form profil
    const urlInput = document.getElementById('editPoImageUrl');
    const preview = document.getElementById('editPoImagePreview');
    const badge = document.getElementById('editPoImageBadge');
    const fileInput = document.getElementById('editPoImageFile');
    const quickPick = document.getElementById('editPoImageQuickPick');
    if (quickPick) quickPick.classList.add('hidden');
    if (fileInput) fileInput.value = '';
    if (urlInput) urlInput.value = currentImg;
    if (preview) preview.src = currentImg;
    if (badge) badge.innerHTML = `<i class="fas fa-image text-amber-400"></i> Foto Saat Ini`;

    // Set nilai Logo PO
    const currentLogo = poProf?.logo || '';
    const logoUrlInput = document.getElementById('editPoLogoUrl');
    const logoPreview = document.getElementById('editPoLogoPreview');
    const logoBadge = document.getElementById('editPoLogoBadge');
    const logoPlaceholder = document.getElementById('editPoLogoPlaceholder');
    const logoFileInput = document.getElementById('editPoLogoFile');
    if (logoFileInput) logoFileInput.value = '';
    if (logoUrlInput) logoUrlInput.value = currentLogo;
    if (logoPreview) {
        if (currentLogo) {
            logoPreview.src = currentLogo;
            logoPreview.style.display = 'block';
            if (logoPlaceholder) logoPlaceholder.classList.add('hidden');
            if (logoBadge) logoBadge.textContent = 'Logo Terpasang';
        } else {
            logoPreview.style.display = 'none';
            if (logoPlaceholder) logoPlaceholder.classList.remove('hidden');
            if (logoBadge) logoBadge.textContent = 'Badge Teks Bawaan';
        }
    }

    const taglineInput = document.getElementById('editPoTagline');
    if (taglineInput) taglineInput.value = currentTagline;

    const descInput = document.getElementById('editPoDesc');
    if (descInput) descInput.value = currentDesc;

    const facInput = document.getElementById('editPoFacilities');
    if (facInput) {
        facInput.value = currentFacilities.join(', ');
        facInput.oninput = () => {
            const list = facInput.value.split(',').map(s => s.trim()).filter(Boolean);
            renderFacilityChips(list);
        };
    }
    renderFacilityChips(currentFacilities);

    populateTipeArmadaDropdowns();
    const tipeSel = document.getElementById('editPoTipe');
    if (tipeSel) tipeSel.value = firstA.tipeArmada || 'Bus Besar';

    populateDenahDropdown('editPoDenah', firstA.denahId);

    // Set Aturan Komisi PO (Persentase vs Besaran Uang)
    const currentKomisiTipe = poProf?.komisiTipe === 'nominal' ? 'nominal' : 'persen';
    const currentKomisiNilai = (poProf?.komisiNilai !== undefined && !isNaN(Number(poProf.komisiNilai))) ? Number(poProf.komisiNilai) : 10;
    window.__editPoSamplePrice = parseInt(firstA.price, 10) || 200000;
    const chkAktif = document.getElementById('editPoTerapkanAktif');
    if (chkAktif) chkAktif.checked = true;
    setEditPoKomisiMode(currentKomisiTipe, currentKomisiNilai);

    const m = document.getElementById('modalEditPo');
    const c = document.getElementById('modalEditPoContent');
    if (m) {
        m.classList.remove('hidden');
        m.classList.add('flex');
        setTimeout(() => {
            if (c) {
                c.classList.remove('scale-95', 'opacity-0');
                c.classList.add('scale-100', 'opacity-100');
            }
        }, 10);
    }
}

function closeEditPoModal() {
    const m = document.getElementById('modalEditPo');
    const c = document.getElementById('modalEditPoContent');
    if (c) {
        c.classList.remove('scale-100', 'opacity-100');
        c.classList.add('scale-95', 'opacity-0');
    }
    setTimeout(() => {
        if (m) {
            m.classList.remove('flex');
            m.classList.add('hidden');
        }
    }, 300);
}

function onEditPoTipeChange() {
    const tipe = document.getElementById('editPoTipe')?.value;
    const denahSelect = document.getElementById('editPoDenah');
    if (!denahSelect || !tipe) return;

    const denahList = typeof getDenahList === 'function' ? getDenahList() : [];
    const bestMatch = denahList.find(d => (d.kategori || '').toLowerCase() === tipe.toLowerCase());
    if (bestMatch) {
        denahSelect.value = bestMatch.id;
    }
}

function setEditPoKomisiMode(mode, explicitVal = null) {
    const cleanMode = mode === 'nominal' ? 'nominal' : 'persen';
    const tipeInput = document.getElementById('editPoKomisiTipe');
    const valInput = document.getElementById('editPoKomisiNilai');
    const btnPersen = document.getElementById('btnKomisiModePersen');
    const btnNominal = document.getElementById('btnKomisiModeNominal');
    const badge = document.getElementById('editPoKomisiModeBadge');
    const lbl = document.getElementById('editPoKomisiInputLabel');
    const prefix = document.getElementById('editPoKomisiPrefix');
    const suffix = document.getElementById('editPoKomisiSuffix');
    const presetsEl = document.getElementById('editPoKomisiPresets');

    if (tipeInput) tipeInput.value = cleanMode;
    if (btnPersen) btnPersen.classList.toggle('active', cleanMode === 'persen');
    if (btnNominal) btnNominal.classList.toggle('active', cleanMode === 'nominal');
    if (badge) badge.textContent = cleanMode === 'nominal' ? 'Nominal Rupiah' : 'Persentase';

    if (cleanMode === 'nominal') {
        if (lbl) lbl.textContent = 'Besaran Komisi per Kursi (Rupiah)';
        if (prefix) prefix.classList.remove('hidden');
        if (suffix) suffix.textContent = '/ Kursi';
        if (valInput) {
            valInput.classList.add('pl-10', 'pr-16');
            valInput.step = '500';
            const curV = explicitVal !== null ? Number(explicitVal) : Number(valInput.value);
            valInput.value = (explicitVal !== null) ? curV : (curV > 100 ? curV : 10000);
        }
        if (presetsEl) {
            const nomPresets = [
                { label: 'Rp 10rb', val: 10000 },
                { label: 'Rp 12rb', val: 12000 },
                { label: 'Rp 15rb', val: 15000 },
                { label: 'Rp 20rb', val: 20000 },
                { label: 'Rp 25rb', val: 25000 },
                { label: 'Rp 30rb', val: 30000 }
            ];
            presetsEl.innerHTML = nomPresets.map(p =>
                `<button type="button" onclick="pickEditPoKomisiPreset(${p.val})" class="komisi-preset-chip" data-preset-val="${p.val}">${p.label}</button>`
            ).join('');
        }
    } else {
        if (lbl) lbl.textContent = 'Besaran Persentase Komisi (%)';
        if (prefix) prefix.classList.add('hidden');
        if (suffix) suffix.textContent = '% / Tiket';
        if (valInput) {
            valInput.classList.remove('pl-10');
            valInput.classList.add('pr-20');
            valInput.step = '0.1';
            const curV = explicitVal !== null ? Number(explicitVal) : Number(valInput.value);
            valInput.value = (explicitVal !== null) ? curV : (curV > 0 && curV <= 100 ? curV : 10);
        }
        if (presetsEl) {
            const pctPresets = [
                { label: '5%', val: 5 },
                { label: '8%', val: 8 },
                { label: '9,8%', val: 9.8 },
                { label: '10%', val: 10 },
                { label: '12%', val: 12 },
                { label: '15%', val: 15 }
            ];
            presetsEl.innerHTML = pctPresets.map(p =>
                `<button type="button" onclick="pickEditPoKomisiPreset(${p.val})" class="komisi-preset-chip" data-preset-val="${p.val}">${p.label}</button>`
            ).join('');
        }
    }
    updateEditPoKomisiSimulasi();
}

function pickEditPoKomisiPreset(val) {
    const valInput = document.getElementById('editPoKomisiNilai');
    if (valInput) valInput.value = val;
    updateEditPoKomisiSimulasi();
}

function updateEditPoKomisiSimulasi() {
    const mode = document.getElementById('editPoKomisiTipe')?.value === 'nominal' ? 'nominal' : 'persen';
    const rawVal = Math.max(0, Number(document.getElementById('editPoKomisiNilai')?.value) || 0);
    const samplePrice = window.__editPoSamplePrice || 200000;
    const simBox = document.getElementById('editPoKomisiSimulasi');

    document.querySelectorAll('#editPoKomisiPresets .komisi-preset-chip').forEach(chip => {
        chip.classList.toggle('active', Number(chip.dataset.presetVal) === rawVal);
    });

    const komisi1 = mode === 'nominal'
        ? Math.round(rawVal)
        : Math.round(samplePrice * (Math.min(100, rawVal) / 100));
    const setoran1 = Math.max(0, samplePrice - komisi1);

    if (simBox) {
        simBox.innerHTML = `
            <span class="font-bold text-slate-600">Contoh Tiket ${formatRupiah(samplePrice)}:</span>
            <span class="font-black text-slate-900">Komisi <span class="text-emerald-700">${formatRupiah(komisi1)}</span> • Setor <span class="text-amber-800">${formatRupiah(setoran1)}</span></span>
        `;
    }
}
window.setEditPoKomisiMode = setEditPoKomisiMode;
window.pickEditPoKomisiPreset = pickEditPoKomisiPreset;
window.updateEditPoKomisiSimulasi = updateEditPoKomisiSimulasi;

async function submitEditPo(e) {
    e.preventDefault();
    const poNama = document.getElementById('editPoNama')?.value;
    const tipe = document.getElementById('editPoTipe')?.value;
    const denahId = document.getElementById('editPoDenah')?.value || null;
    const komisiTipe = document.getElementById('editPoKomisiTipe')?.value === 'nominal' ? 'nominal' : 'persen';
    const komisiNilai = Math.max(0, Number(document.getElementById('editPoKomisiNilai')?.value) || 0);
    const terapkanAktif = document.getElementById('editPoTerapkanAktif')?.checked !== false;
    let imgUrl = document.getElementById('editPoImageUrl')?.value?.trim() || 'damri.webp';
    let logoUrl = document.getElementById('editPoLogoUrl')?.value?.trim() || '';
    const tagline = document.getElementById('editPoTagline')?.value?.trim() || '';
    const desc = document.getElementById('editPoDesc')?.value?.trim() || '';
    const facStr = document.getElementById('editPoFacilities')?.value || '';
    const facilities = facStr.split(',').map(s => s.trim()).filter(Boolean);

    if (!poNama || !tipe) return;

    const btn = document.getElementById('btnSubmitEditPo');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...'; }

    try {
        const token = localStorage.getItem('adminToken');

        // Cek jika ada file foto armada baru yang diunggah
        const fileInput = document.getElementById('editPoImageFile');
        if (fileInput && fileInput.files && fileInput.files[0]) {
            if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mengunggah Foto Armada...';
            const formData = new FormData();
            formData.append('image', fileInput.files[0]);

            const uploadRes = await fetch('/api/upload-armada', {
                method: 'POST',
                headers: token ? { 'Authorization': `Bearer ${token}` } : {},
                body: formData
            });
            const uploadJson = await uploadRes.json();
            if (uploadJson && uploadJson.status === 'success' && uploadJson.url) {
                imgUrl = uploadJson.url;
            } else {
                throw new Error(uploadJson?.message || 'Gagal mengunggah foto armada');
            }
        }

        // Cek jika ada file logo PO baru yang diunggah
        const logoFileInput = document.getElementById('editPoLogoFile');
        if (logoFileInput && logoFileInput.files && logoFileInput.files[0]) {
            if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mengunggah Logo PO...';
            const formDataLogo = new FormData();
            formDataLogo.append('logo', logoFileInput.files[0]);

            const uploadLogoRes = await fetch('/api/upload-logo', {
                method: 'POST',
                headers: token ? { 'Authorization': `Bearer ${token}` } : {},
                body: formDataLogo
            });
            const uploadLogoJson = await uploadLogoRes.json();
            if (uploadLogoJson && uploadLogoJson.status === 'success' && uploadLogoJson.url) {
                logoUrl = uploadLogoJson.url;
            } else {
                throw new Error(uploadLogoJson?.message || 'Gagal mengunggah logo PO');
            }
        }

        if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan Data...';

        const payload = {
            nama_armada: poNama,
            tipe_armada: tipe,
            denah_id: denahId,
            image: imgUrl,
            logo: logoUrl,
            tagline: tagline,
            description: desc,
            facilities: facilities,
            komisi_tipe: komisiTipe,
            komisi_nilai: komisiNilai,
            terapkan_pesanan_aktif: terapkanAktif
        };

        const res = await postToSheets('savePoProfile', payload);
        if (res && res.status === 'success') {
            if (res.data && typeof cachedPoProfiles === 'object' && cachedPoProfiles) {
                cachedPoProfiles[poNama] = res.data;
            }
            if (typeof showMessage === 'function') showMessage(`Informasi, foto, dan aturan komisi PO ${poNama} berhasil disimpan!`);
            closeEditPoModal();
            await refreshData();
            renderArmada();
            renderDenahCards();
        } else {
            alert(res?.message || 'Gagal menyimpan profil PO');
        }
    } catch(err) {
        alert(err.message || 'Terjadi kesalahan');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-check"></i> Simpan Informasi & Foto PO'; }
    }
}


    if (typeof openKelolaTipeModal !== 'undefined') window.openKelolaTipeModal = openKelolaTipeModal;
    if (typeof closeKelolaTipeModal !== 'undefined') window.closeKelolaTipeModal = closeKelolaTipeModal;
    if (typeof submitAddTipeArmada !== 'undefined') window.submitAddTipeArmada = submitAddTipeArmada;
    if (typeof editTipeArmadaName !== 'undefined') window.editTipeArmadaName = editTipeArmadaName;
    if (typeof deleteTipeArmadaAction !== 'undefined') window.deleteTipeArmadaAction = deleteTipeArmadaAction;
    if (typeof openEditPoModal !== 'undefined') window.openEditPoModal = openEditPoModal;
    if (typeof closeEditPoModal !== 'undefined') window.closeEditPoModal = closeEditPoModal;
    if (typeof onEditPoTipeChange !== 'undefined') window.onEditPoTipeChange = onEditPoTipeChange;
    if (typeof submitEditPo !== 'undefined') window.submitEditPo = submitEditPo;
    if (typeof populateTipeArmadaDropdowns !== 'undefined') window.populateTipeArmadaDropdowns = populateTipeArmadaDropdowns;
    if (typeof selectPoPresetImage !== 'undefined') window.selectPoPresetImage = selectPoPresetImage;
    if (typeof updatePoImagePreviewFromInput !== 'undefined') window.updatePoImagePreviewFromInput = updatePoImagePreviewFromInput;
    if (typeof onPoImageFileSelected !== 'undefined') window.onPoImageFileSelected = onPoImageFileSelected;
    if (typeof renderFacilityChips !== 'undefined') window.renderFacilityChips = renderFacilityChips;
    if (typeof toggleFacilityChip !== 'undefined') window.toggleFacilityChip = toggleFacilityChip;
    if (typeof onPoLogoFileSelected !== 'undefined') window.onPoLogoFileSelected = onPoLogoFileSelected;
    if (typeof updatePoLogoPreviewFromInput !== 'undefined') window.updatePoLogoPreviewFromInput = updatePoLogoPreviewFromInput;
    if (typeof clearPoLogo !== 'undefined') window.clearPoLogo = clearPoLogo;

    // Export modals globally to ensure HTML onclick can access them
    if (typeof openETicket !== 'undefined') window.openETicket = openETicket;
    if (typeof closeETicket !== 'undefined') window.closeETicket = closeETicket;
    if (typeof openEticketModal !== 'undefined') window.openEticketModal = openEticketModal;
    if (typeof closeEticketModal !== 'undefined') window.closeEticketModal = closeEticketModal;
    
    if (typeof openEditBookingModal !== 'undefined') window.openEditBookingModal = openEditBookingModal;
    if (typeof closeEditBookingModal !== 'undefined') window.closeEditBookingModal = closeEditBookingModal;
    if (typeof submitEditBooking !== 'undefined') window.submitEditBooking = submitEditBooking;
    if (typeof onEditBookingDateChange !== 'undefined') window.onEditBookingDateChange = onEditBookingDateChange;
    if (typeof recalcEditBooking !== 'undefined') window.recalcEditBooking = recalcEditBooking;
    
    if (typeof openAddArmadaModal !== 'undefined') window.openAddArmadaModal = openAddArmadaModal;
    if (typeof closeAddArmadaModal !== 'undefined') window.closeAddArmadaModal = closeAddArmadaModal;
    if (typeof submitAddArmada !== 'undefined') window.submitAddArmada = submitAddArmada;
    if (typeof toggleAddArmadaNamaInput !== 'undefined') window.toggleAddArmadaNamaInput = toggleAddArmadaNamaInput;

    if (typeof openEditArmadaModal !== 'undefined') window.openEditArmadaModal = openEditArmadaModal;
    if (typeof closeEditArmadaModal !== 'undefined') window.closeEditArmadaModal = closeEditArmadaModal;
    if (typeof submitEditArmada !== 'undefined') window.submitEditArmada = submitEditArmada;

    if (typeof openHargaKhususModal !== 'undefined') window.openHargaKhususModal = openHargaKhususModal;
    if (typeof closeHargaKhususModal !== 'undefined') window.closeHargaKhususModal = closeHargaKhususModal;
    if (typeof toggleHkGroup !== 'undefined') window.toggleHkGroup = toggleHkGroup;
    if (typeof toggleEditBiayaTambahan !== 'undefined') window.toggleEditBiayaTambahan = toggleEditBiayaTambahan;
    
        
        // =========================================================
        // DETAIL PESANAN PESAWAT & KAPAL (ON-CLICK ELEGAN & PREMIUM)
        // =========================================================
        function openEkstraDetailModal(id) {
            const data = getEkstraBookings() || [];
            const item = data.find(x => String(x.id) === String(id));
            if (!item) {
                console.error('Tiket tidak ditemukan:', id);
                return;
            }

            const isPlane = item.tipe === 'PESAWAT';
            const isPaid = item.statusPembayaran === 'LUNAS';
            const statusColor = isPaid ? 'bg-emerald-100 text-emerald-700 border-emerald-300' : 'bg-amber-100 text-amber-700 border-amber-300';
            const pnpList = parseEkstraPnp(item);
            const rawHp = parseEkstraHp(item);
            const formatHp = String(rawHp).replace(/[^0-9]/g, '').replace(/^0/, '62');

            // Header UI update
            const badge = document.getElementById('ekstraDetailBadge');
            const icon = document.getElementById('ekstraDetailIcon');
            const title = document.getElementById('ekstraDetailTitle');
            const subtitle = document.getElementById('ekstraDetailSubtitle');

            if (badge) {
                badge.className = isPlane 
                    ? 'w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-lg shadow-sm shrink-0'
                    : 'w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white flex items-center justify-center text-lg shadow-sm shrink-0';
            }
            if (icon) icon.className = isPlane ? 'fas fa-plane' : 'fas fa-ship';
            if (title) title.innerText = isPlane ? 'Detail Tiket Pesawat' : 'Detail Tiket Kapal Laut';
            if (subtitle) subtitle.innerText = isPlane ? 'Rincian data penerbangan & penumpang' : 'Rincian data pelayaran kapal & penumpang';

            // Calculate fare breakdown
            const totalAdmin = (pnpList.length || 1) * 25000;
            const sumTiket = Math.max(0, (parseInt(item.totalHarga) || 0) - totalAdmin);

            // Origin and Destination parsing
            const ruteParts = (item.rute || '').split(' - ');
            const ruteAsal = ruteParts[0] || item.rute || '-';
            const ruteTujuan = ruteParts.slice(1).join(' - ') || ruteAsal;

            // Empty chat WA Link
            const waLink = formatHp ? `https://wa.me/${formatHp}` : '';
            const matchedAirlinePortal = (isPlane && typeof findAirlinePortalByName === 'function')
                ? findAirlinePortalByName(item.vendor)
                : null;

            // Body Content HTML (Boarding Pass & Maritime Style)
            const contentEl = document.getElementById('ekstraDetailContent');
            if (contentEl) {
                contentEl.innerHTML = `
                    <div class="flex flex-col gap-3">
                        <!-- Boarding Pass / Maritime Voyage Card -->
                        <div class="bg-gradient-to-br ${isPlane ? 'from-blue-50/90 via-indigo-50/60 to-blue-50/40 border-blue-200/90' : 'from-teal-50/90 via-cyan-50/60 to-teal-50/40 border-teal-200/90'} p-3.5 sm:p-4 rounded-2xl border shadow-xs relative overflow-hidden">
                            <!-- Background watermark icon -->
                            <i class="fas ${isPlane ? 'fa-plane' : 'fa-ship'} absolute -right-4 -bottom-4 text-7xl ${isPlane ? 'text-blue-500/10' : 'text-teal-500/10'} pointer-events-none"></i>
                            
                            <!-- Top row: Badge Tipe & Status -->
                            <div class="flex items-center justify-between gap-2 mb-2">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest ${isPlane ? 'bg-blue-600 text-white shadow-2xs' : 'bg-teal-600 text-white shadow-2xs'}">
                                        ${isPlane ? '✈️ TIKET PESAWAT' : '🚢 TIKET KAPAL LAUT'}
                                    </span>
                                    <button type="button" onclick="copyToClipboard('${item.id || item.kodeBooking || ''}', 'Kode Tiket', this)" class="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/90 rounded-lg text-[9px] font-extrabold uppercase tracking-wider transition-all shadow-2xs active:scale-95 shrink-0 cursor-pointer" title="Salin ID Tiket">
                                        <i class="far fa-copy text-[9px]"></i>
                                        <span>Copy ID</span>
                                    </button>
                                </div>
                                <span class="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border shadow-2xs ${statusColor}">
                                    ${item.statusPembayaran}
                                </span>
                            </div>

                            <!-- Vendor Name -->
                            <div class="mt-1">
                                <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wider">${isPlane ? 'Maskapai Pesawat' : 'Operator Kapal'}</p>
                                <h4 class="text-base sm:text-lg font-black text-slate-800 tracking-tight leading-snug">${item.vendor}</h4>
                            </div>

                            <!-- Route Visual: Asal -> Tujuan -->
                            <div class="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-200/70">
                                <div class="min-w-0 flex-1">
                                    <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wider">${isPlane ? 'Bandara Asal' : 'Pelabuhan Asal'}</p>
                                    <p class="text-xs sm:text-sm font-black text-slate-800 truncate" title="${ruteAsal}">${ruteAsal}</p>
                                </div>
                                <div class="flex flex-col items-center px-2 shrink-0">
                                    <i class="fas ${isPlane ? 'fa-plane' : 'fa-ship'} ${isPlane ? 'text-blue-600' : 'text-teal-600'} text-xs"></i>
                                    <div class="w-10 sm:w-14 h-0.5 ${isPlane ? 'bg-blue-300' : 'bg-teal-300'} mt-1 relative">
                                        <div class="w-1.5 h-1.5 ${isPlane ? 'bg-blue-600' : 'bg-teal-600'} rounded-full absolute -top-0.5 right-0"></div>
                                    </div>
                                </div>
                                <div class="min-w-0 flex-1 text-right">
                                    <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wider">${isPlane ? 'Bandara Tujuan' : 'Pelabuhan Tujuan'}</p>
                                    <p class="text-xs sm:text-sm font-black ${isPlane ? 'text-blue-600' : 'text-teal-700'} truncate" title="${ruteTujuan}">${ruteTujuan}</p>
                                </div>
                            </div>

                            <!-- Jadwal Berangkat -->
                            <div class="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-slate-200/70 text-xs">
                                <div class="flex items-center gap-1.5 text-slate-700">
                                    <i class="far fa-calendar-alt text-amber-500 text-xs"></i>
                                    <span class="font-bold text-[11px] truncate">${item.tanggalBerangkat || '-'}</span>
                                </div>
                                <div class="flex items-center gap-1.5 text-slate-700 justify-end">
                                    <i class="far fa-clock text-blue-500 text-xs"></i>
                                    <span class="font-black text-[11px]">${item.jamBerangkat || '-'} WIB</span>
                                </div>
                            </div>

                            ${matchedAirlinePortal ? `
                                <div class="mt-2.5 pt-2.5 border-t border-blue-200/70 flex items-center justify-between gap-2 flex-wrap">
                                    <span class="text-[10px] font-extrabold text-slate-600 flex items-center gap-1.5">
                                        <span class="px-1.5 py-0.5 rounded text-white text-[9px] font-black" style="background-color: ${matchedAirlinePortal.accent};">${matchedAirlinePortal.code}</span>
                                        <span>Portal Cetak Resmi</span>
                                    </span>
                                    <div class="flex items-center gap-1.5">
                                        <a href="${matchedAirlinePortal.url}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black uppercase tracking-wider shadow-2xs transition-all">
                                            <i class="fas fa-print text-[9px]"></i>
                                            <span>${matchedAirlinePortal.checkinUrl ? 'Kelola / Cetak' : 'Cetak E-Tiket'}</span>
                                            <i class="fas fa-external-link-alt text-[8px]"></i>
                                        </a>
                                        ${matchedAirlinePortal.checkinUrl ? `
                                            <a href="${matchedAirlinePortal.checkinUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-black uppercase tracking-wider transition-all">
                                                <span>${matchedAirlinePortal.checkinLabel || 'Check-In'}</span>
                                                <i class="fas fa-external-link-alt text-[8px]"></i>
                                            </a>
                                        ` : ''}
                                    </div>
                                </div>
                            ` : ''}
                        </div>

                        <!-- Data Penumpang -->
                        <div class="bg-slate-50/80 p-3 sm:p-3.5 rounded-2xl border border-slate-100">
                            <div class="flex items-center justify-between mb-2">
                                <span class="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                                    <i class="fas fa-users text-indigo-500"></i> Rincian Penumpang
                                </span>
                                <span class="text-[10px] font-black text-indigo-600 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">${pnpList.length} Orang</span>
                            </div>
                            <div class="space-y-1.5">
                                ${pnpList.map((p, idx) => `
                                    <div class="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200/70 text-xs shadow-2xs">
                                        <div class="flex items-center gap-2 min-w-0 flex-1 pr-2">
                                            <span class="w-5 h-5 rounded-full bg-indigo-50 text-indigo-600 font-black text-[10px] flex items-center justify-center shrink-0">${idx+1}</span>
                                            <span class="font-bold text-slate-800 uppercase truncate">${p.nama || '-'}</span>
                                        </div>
                                        <span class="font-black text-slate-700 shrink-0 text-right">${formatRupiah(p.harga || 0)}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </div>

                        <!-- Kontak Pemesan & WhatsApp -->
                        <div class="bg-slate-50/80 p-3 sm:p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-2">
                            <div>
                                <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Kontak Pemesan</p>
                                <p class="font-bold text-slate-800 text-xs sm:text-sm mt-0.5 select-all">${rawHp || '-'}</p>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                ${rawHp && rawHp !== '-' ? `
                                <button type="button" onclick="copyToClipboard('${rawHp}', 'Nomor HP', this)" class="w-8 h-8 rounded-lg bg-white hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200/90 flex items-center justify-center text-xs shadow-2xs transition-all active:scale-95 cursor-pointer" title="Salin Nomor HP">
                                    <i class="far fa-copy"></i>
                                </button>
                                ` : ''}
                                ${formatHp ? `
                                    <a href="${waLink}" target="_blank" class="w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center text-base shadow-sm shadow-emerald-500/20 transition-all shrink-0" title="Chat WhatsApp">
                                        <i class="fab fa-whatsapp"></i>
                                    </a>
                                ` : ''}
                            </div>
                        </div>

                        <!-- Rincian Biaya -->
                        <div class="bg-gradient-to-br from-indigo-50 to-blue-50/70 p-3.5 rounded-2xl border border-indigo-100/90 shadow-2xs">
                            <div class="flex justify-between items-center mb-1 text-xs">
                                <span class="font-bold text-indigo-500 uppercase tracking-wider text-[10px]">Total Tiket Dasar</span>
                                <span class="font-black text-indigo-900">${formatRupiah(sumTiket)}</span>
                            </div>
                            <div class="flex justify-between items-center mb-1.5 pb-1.5 border-b border-indigo-200/60 text-xs">
                                <span class="font-bold text-indigo-500 uppercase tracking-wider text-[10px]">Biaya Layanan Admin (${formatRupiah(25000)} x ${pnpList.length})</span>
                                <span class="font-black text-indigo-900">${formatRupiah(totalAdmin)}</span>
                            </div>
                            <div class="flex justify-between items-center">
                                <span class="text-xs font-black text-indigo-950 uppercase tracking-widest">TOTAL BAYAR</span>
                                <span class="text-base sm:text-lg font-black text-indigo-700">${formatRupiah(item.totalHarga)}</span>
                            </div>
                        </div>
                    </div>
                `;
            }

            // Footer Actions HTML (All Shortcuts)
            const actionsEl = document.getElementById('ekstraDetailActions');
            if (actionsEl) {
                actionsEl.innerHTML = `
                    <div class="w-full flex flex-col gap-2.5">
                        <!-- Grid 3 Shortcut Utama: WhatsApp, Cetak Tiket, Edit Data -->
                        <div class="grid grid-cols-3 gap-2 w-full">
                            <!-- 1. WHATSAPP -->
                            <a href="${waLink}" target="_blank" class="flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl shadow-xs transition-all text-center min-h-[44px] font-black text-[11px] sm:text-xs uppercase tracking-wider select-none" title="Kirim E-Tiket via WhatsApp">
                                <i class="fab fa-whatsapp text-sm sm:text-base text-emerald-200"></i>
                                <span>WhatsApp</span>
                            </a>

                            <!-- 2. CETAK TIKET -->
                            <button type="button" onclick="printStrukEkstraById('${item.id}')" class="flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-1.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl shadow-xs transition-all text-center min-h-[44px] font-black text-[11px] sm:text-xs uppercase tracking-wider select-none" title="Cetak Struk Thermal">
                                <i class="fas fa-print text-sm sm:text-base text-indigo-200"></i>
                                <span>Cetak</span>
                            </button>

                            <!-- 3. EDIT DATA -->
                            <button type="button" onclick="closeEkstraDetailModal(); openEditEkstraModalById('${item.id}')" class="flex items-center justify-center gap-1.5 py-2.5 sm:py-3 px-1.5 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-900 rounded-xl shadow-xs transition-all text-center min-h-[44px] font-black text-[11px] sm:text-xs uppercase tracking-wider select-none" title="Edit Data Tiket">
                                <i class="fas fa-edit text-sm sm:text-base text-amber-900"></i>
                                <span>Edit</span>
                            </button>
                        </div>

                        <!-- Baris Bawah: Hapus & Tutup -->
                        <div class="flex justify-between items-center pt-2 border-t border-slate-200/70">
                            <button type="button" onclick="closeEkstraDetailModal(); deleteEkstra('${item.id}')" class="text-red-500 hover:text-red-700 hover:bg-red-50 active:bg-red-100 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5">
                                <i class="fas fa-trash text-xs"></i> <span>Hapus Tiket</span>
                            </button>
                            <button type="button" onclick="closeEkstraDetailModal()" class="bg-slate-200 hover:bg-slate-300 text-slate-700 px-5 py-1.5 rounded-lg text-xs font-bold transition-colors">
                                Tutup
                            </button>
                        </div>
                    </div>
                `;
            }

            // Open Modal with smooth transition
            const modal = document.getElementById('ekstraDetailModal');
            const inner = document.getElementById('ekstraDetailModalInner');
            if (modal) {
                modal.classList.remove('hidden');
                modal.classList.add('flex');
                setTimeout(() => {
                    if (inner) {
                        inner.classList.remove('scale-95', 'opacity-0');
                        inner.classList.add('scale-100', 'opacity-100');
                    }
                }, 10);
            }
        }

        function closeEkstraDetailModal() {
            const modal = document.getElementById('ekstraDetailModal');
            const inner = document.getElementById('ekstraDetailModalInner');
            if (inner) {
                inner.classList.remove('scale-100', 'opacity-100');
                inner.classList.add('scale-95', 'opacity-0');
            }
            setTimeout(() => {
                if (modal) {
                    modal.classList.remove('flex');
                    modal.classList.add('hidden');
                }
            }, 300);
        }

        function printStrukEkstraById(id) {
            const data = getEkstraBookings() || [];
            const item = data.find(x => String(x.id) === String(id));
            if (item) printStrukEkstra(item);
        }

        function openEditEkstraModalById(id) {
            const data = getEkstraBookings() || [];
            const item = data.find(x => String(x.id) === String(id));
            if (item) openEditEkstraModal(item);
        }

        if (typeof openEkstraDetailModal !== 'undefined') window.openEkstraDetailModal = openEkstraDetailModal;
    if (typeof closeEkstraDetailModal !== 'undefined') window.closeEkstraDetailModal = closeEkstraDetailModal;
    if (typeof printStrukEkstraById !== 'undefined') window.printStrukEkstraById = printStrukEkstraById;
    if (typeof openEditEkstraModalById !== 'undefined') window.openEditEkstraModalById = openEditEkstraModalById;
    if (typeof onEkstraTipeChanged !== 'undefined') window.onEkstraTipeChanged = onEkstraTipeChanged;
    if (typeof onRouteSelectChanged !== 'undefined') window.onRouteSelectChanged = onRouteSelectChanged;
    if (typeof openAddEkstraModal !== 'undefined') window.openAddEkstraModal = openAddEkstraModal;
    if (typeof openEditEkstraModal !== 'undefined') window.openEditEkstraModal = openEditEkstraModal;
    if (typeof closeEkstraModal !== 'undefined') window.closeEkstraModal = closeEkstraModal;
    if (typeof submitEkstra !== 'undefined') window.submitEkstra = submitEkstra;
    if (typeof deleteEkstra !== 'undefined') window.deleteEkstra = deleteEkstra;

    if (typeof openAp3Modal !== 'undefined') window.openAp3Modal = openAp3Modal;
    if (typeof closeAp3Modal !== 'undefined') window.closeAp3Modal = closeAp3Modal;

    if (typeof submitAdminBooking !== 'undefined') window.submitAdminBooking = submitAdminBooking;
    if (typeof saveAdmin !== 'undefined') window.saveAdmin = saveAdmin;
    if (typeof editAdmin !== 'undefined') window.editAdmin = editAdmin;
    if (typeof deleteAdmin !== 'undefined') window.deleteAdmin = deleteAdmin;
    if (typeof openDeleteAdminModal !== 'undefined') window.openDeleteAdminModal = openDeleteAdminModal;

// Autocomplete logic for Pelanggan
let searchTimeout;
async function searchPelanggan(query, formType, targetField) {
    const dropdownId = formType === 'booking' ? 
        (targetField === 'nama' ? 'autocompleteNamaBooking' : 'autocompleteHpBooking') : 
        (targetField === 'nama' ? 'autocompleteNamaEkstra' : 'autocompleteHpEkstra');
    const dropdown = document.getElementById(dropdownId);
    
    if (!dropdown) return;
    
    if (!query || query.length < 2) {
        dropdown.classList.add('hidden');
        return;
    }
    
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(async () => {
        try {
            const res = await fetch('/api?action=cariPelanggan&q=' + encodeURIComponent(query), { headers: { 'Authorization': 'Bearer ' + localStorage.getItem('adminToken') } });
            const data = await res.json();
            
            if (data.status === 'success' && data.data.length > 0) {
                dropdown.innerHTML = '';
                data.data.forEach(p => {
                    const div = document.createElement('div');
                    div.className = 'p-3 hover:bg-blue-50 cursor-pointer border-b border-slate-100 last:border-b-0 transition-colors flex justify-between items-center';
                    const badgeAlamat = (p.alamat && p.alamat !== '-' && p.alamat !== 'null') ? `<div class="text-[10px] text-blue-600 font-semibold mt-0.5 truncate max-w-[150px]"><i class="fas fa-map-marker-alt"></i> ${p.alamat}</div>` : '';
                    div.innerHTML = `
                        <div>
                            <div class="font-bold text-sm text-slate-800">${p.nama}</div>
                            <div class="text-xs text-slate-500">${p.nomorHp}</div>
                            ${badgeAlamat}
                        </div>
                        <div class="text-[10px] bg-slate-100 px-2 py-1 rounded font-bold text-slate-400">
                            ${p.totalBooking} Booking
                        </div>
                    `;
                    div.onclick = () => {
                        if (formType === 'booking') {
                            document.getElementById('adminBookingNama').value = p.nama;
                            document.getElementById('adminBookingHp').value = p.nomorHp;
                            document.getElementById('adminBookingAlamat').value = (p.alamat && p.alamat !== '-' && p.alamat !== 'null') ? p.alamat : '';
                            document.getElementById('autocompleteNamaBooking').classList.add('hidden');
                            document.getElementById('autocompleteHpBooking').classList.add('hidden');
                        } else {
                            const n = document.getElementById('ekstraNama'); if(n) n.value = p.nama;
                            const h = document.getElementById('ekstraHp'); if(h) h.value = p.nomorHp;
                            const dn = document.getElementById('autocompleteNamaEkstra'); if(dn) dn.classList.add('hidden');
                            const dh = document.getElementById('autocompleteHpEkstra'); if(dh) dh.classList.add('hidden');
                        }
                    };
                    dropdown.appendChild(div);
                });
                dropdown.classList.remove('hidden');
            } else {
                dropdown.innerHTML = '<div class="p-3 text-xs text-slate-400 text-center font-bold">Tidak ada data ditemukan</div>';
                dropdown.classList.remove('hidden');
            }
        } catch (e) {
            console.error('Error searching pelanggan:', e);
        }
    }, 300);
}

// Hide dropdowns when clicking outside
document.addEventListener('click', (e) => {
    const ids = ['autocompleteNamaBooking', 'autocompleteHpBooking', 'autocompleteNamaEkstra', 'autocompleteHpEkstra'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.contains(e.target) && !e.target.id.includes('Nama') && !e.target.id.includes('Hp')) {
            el.classList.add('hidden');
        }
    });
});


// ==========================================
// DATA PELANGGAN LOGIC
// ==========================================
// DATA PELANGGAN & CRM LOGIC (MOBILE-FIRST)
// ==========================================
let pelangganData = [];
let currentPagePelanggan = 1;
const itemsPerPagePelanggan = 25;

async function renderPelanggan(resetPage = false) {
    if (resetPage) currentPagePelanggan = 1;
    const searchInput = document.getElementById('pelangganSearch');
    const search = searchInput ? searchInput.value.trim() : '';
    
    try {
        const res = await fetch(`/api?action=getPelangganTable&search=${encodeURIComponent(search)}&page=${currentPagePelanggan}&limit=${itemsPerPagePelanggan}`);
        const data = await res.json();
        
        const tbody = document.getElementById('pelangganTableBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        
        pelangganData = (data.status === 'success' && Array.isArray(data.data)) ? data.data : [];
        
        if (pelangganData.length > 0) {
            tbody.innerHTML = pelangganData.map(p => {
                const safeName = String(p.nama || 'Tanpa Nama').trim();
                const initial = (safeName.charAt(0) || 'P').toUpperCase();
                const safeHp = String(p.nomorHp || '-').trim();
                const rawAlamat = String(p.alamat || '-').trim();
                const displayAlamat = (rawAlamat && rawAlamat !== '-' && rawAlamat !== 'null') ? rawAlamat : '-';
                const safeHpParam = safeHp.replace(/'/g, "\\'");

                return `
                <tr class="border-b border-slate-100 hover:bg-amber-50/70 active:bg-amber-100/60 transition-colors cursor-pointer group" onclick="openPelangganDetailModal('${safeHpParam}')">
                    <td class="w-[36%] sm:w-[32%] py-3.5 px-3 sm:px-5 font-black text-xs sm:text-sm text-slate-800 tracking-tight whitespace-nowrap truncate">
                        <div class="flex items-center gap-2 min-w-0">
                            <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-100 text-amber-700 font-black text-[11px] sm:text-xs flex items-center justify-center shrink-0 border border-amber-200/60">
                                ${initial}
                            </div>
                            <span class="font-black text-slate-800 text-xs sm:text-sm uppercase truncate block" title="${safeName}">
                                ${safeName}
                            </span>
                        </div>
                    </td>
                    <td class="w-[32%] sm:w-[30%] py-3.5 px-2 sm:px-4 font-bold text-xs sm:text-sm text-slate-600 font-mono tracking-tight truncate" title="${safeHp}">
                        <span class="truncate block text-slate-700 font-semibold">${safeHp}</span>
                    </td>
                    <td class="w-[26%] sm:w-[32%] py-3.5 px-2 sm:px-4 font-bold text-[11px] sm:text-xs text-slate-500 truncate" title="${displayAlamat}">
                        <span class="truncate block ${displayAlamat === '-' ? 'text-slate-300' : 'text-slate-600'}">
                            ${displayAlamat}
                        </span>
                    </td>
                    <td class="w-[6%] py-3.5 px-1 sm:px-2 text-center text-slate-300 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all">
                        <i class="fas fa-chevron-right text-[10px] sm:text-xs"></i>
                    </td>
                </tr>`;
            }).join('');
            
            const pageInfo = document.getElementById('pelangganPageInfo');
            if (pageInfo) pageInfo.textContent = `Halaman ${data.page || 1} dari ${data.totalPages || 1} (${data.totalItems || pelangganData.length} Kontak)`;
            
            const btnPrev = document.getElementById('btnPrevPelanggan');
            const btnNext = document.getElementById('btnNextPelanggan');
            if (btnPrev) btnPrev.disabled = (data.page || 1) <= 1;
            if (btnNext) btnNext.disabled = (data.page || 1) >= (data.totalPages || 1);
            
        } else {
            tbody.innerHTML = `
                <tr>
                    <td colspan="4" class="text-center py-12 px-4 bg-slate-50/50">
                        <div class="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-3 text-lg">
                            <i class="fas fa-users-slash"></i>
                        </div>
                        <p class="text-xs sm:text-sm font-black text-slate-700 uppercase tracking-wider">Tidak ada data pelanggan</p>
                        <p class="text-[11px] text-slate-400 font-medium mt-1">Data kontak pelanggan akan otomatis tersimpan dari pemesanan tiket.</p>
                    </td>
                </tr>
            `;
            const pageInfo = document.getElementById('pelangganPageInfo');
            if (pageInfo) pageInfo.textContent = 'Halaman 1 dari 1';
            const btnPrev = document.getElementById('btnPrevPelanggan');
            const btnNext = document.getElementById('btnNextPelanggan');
            if (btnPrev) btnPrev.disabled = true;
            if (btnNext) btnNext.disabled = true;
        }
    } catch (err) {
        console.error('Error load pelanggan:', err);
    }
}

function changePagePelanggan(delta) {
    currentPagePelanggan += delta;
    if (currentPagePelanggan < 1) currentPagePelanggan = 1;
    renderPelanggan();
}

// ==========================================
// MODAL DETAIL DATA PELANGGAN & CRM
// ==========================================
function openPelangganDetailModal(hp) {
    const p = pelangganData.find(x => String(x.nomorHp).trim() === String(hp).trim());
    if (!p) {
        console.error("Data pelanggan tidak ditemukan:", hp);
        return;
    }

    const modal = document.getElementById('pelangganDetailModal');
    const inner = document.getElementById('pelangganDetailModalInner');
    const content = document.getElementById('pelangganDetailContent');
    const actions = document.getElementById('pelangganDetailActions');
    if (!modal || !content || !actions) return;

    const safeName = String(p.nama || 'Tanpa Nama').trim();
    const initial = (safeName.charAt(0) || 'P').toUpperCase();
    const safeHp = String(p.nomorHp || '-').trim();
    const rawAlamat = String(p.alamat || '-').trim();
    const displayAlamat = (rawAlamat && rawAlamat !== '-' && rawAlamat !== 'null') ? rawAlamat : '-';
    const totalOrder = parseInt(p.totalBooking) || 1;

    // Loyalty Tier
    let tierText = 'PELANGGAN BARU';
    let tierClass = 'bg-amber-100 text-amber-800 border-amber-300';
    if (totalOrder >= 5) {
        tierText = '⭐ PELANGGAN PRIORITAS (VIP)';
        tierClass = 'bg-emerald-100 text-emerald-800 border-emerald-300';
    } else if (totalOrder >= 2) {
        tierText = 'PELANGGAN REGULER';
        tierClass = 'bg-blue-100 text-blue-800 border-blue-300';
    }

    // Tanggal terdaftar
    let tglDaftar = '-';
    if (p.createdAt) {
        try {
            tglDaftar = new Date(p.createdAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            });
        } catch(e) {}
    }

    // WA Link
    const cleanDigits = safeHp.replace(/[^0-9]/g, '');
    const cleanWa = cleanDigits.startsWith('0') ? '62' + cleanDigits.slice(1) : cleanDigits;
    const waLink = cleanWa ? `https://wa.me/${cleanWa}` : '';

    // Riwayat pesanan pelanggan dari memori booking
    const allBookings = (typeof getBookings === 'function') ? getBookings() : [];
    const customerBookings = allBookings.filter(b => {
        const bHp = String(b.hp || b['NOMOR HP'] || b.nomorHp || '').replace(/[^0-9]/g, '');
        return cleanDigits && bHp && (bHp === cleanDigits || (bHp.endsWith(cleanDigits.slice(-9)) && cleanDigits.length >= 9));
    }).slice(0, 4);

    let bookingsHtml = '';
    if (customerBookings.length > 0) {
        bookingsHtml = `
            <div class="bg-slate-50/90 p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/80 space-y-2">
                <div class="flex items-center justify-between">
                    <p class="text-[9px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                        <i class="fas fa-history text-amber-500"></i> Riwayat Tiket Terakhir
                    </p>
                    <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider">${customerBookings.length} Tiket Ditemukan</span>
                </div>
                <div class="space-y-1.5">
                    ${customerBookings.map(b => {
                        const bId = b.bookingId || b.id || '-';
                        const bArmada = b.kendaraan || b['JENIS KENDARAAN'] || 'Bus';
                        const bTujuan = b.tujuan || '-';
                        const bDate = b.dateTravel || b.tanggalPemberangkatan || '-';
                        const isPaid = (b.status === 'paid' || String(b.status).toUpperCase() === 'LUNAS');
                        return `
                        <div class="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200/70 text-xs shadow-2xs">
                            <div class="min-w-0 flex-1 pr-2">
                                <div class="flex items-center gap-1.5">
                                    <span class="font-mono font-black text-blue-900 text-[11px]">${bId}</span>
                                    <span class="text-slate-300">•</span>
                                    <span class="font-bold text-slate-700 truncate text-[11px]">${bArmada} → ${bTujuan}</span>
                                </div>
                                <p class="text-[10px] text-slate-400 font-semibold mt-0.5">${bDate}</p>
                            </div>
                            <span class="text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'} shrink-0">
                                ${isPaid ? 'LUNAS' : 'PENDING'}
                            </span>
                        </div>`;
                    }).join('')}
                </div>
            </div>
        `;
    }

    content.innerHTML = `
        <div class="flex flex-col gap-2.5 sm:gap-3">
            <!-- Profil Utama Card -->
            <div class="bg-gradient-to-r from-amber-50 via-orange-50/50 to-amber-50 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-amber-200/90 flex items-center justify-between gap-3 shadow-xs">
                <div class="flex items-center gap-3 min-w-0 flex-1">
                    <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-600 text-slate-950 font-black text-lg flex items-center justify-center shadow-md shadow-amber-500/25 shrink-0 border border-amber-400">
                        ${initial}
                    </div>
                    <div class="min-w-0 flex-1">
                        <p class="text-[9px] font-black text-amber-700 uppercase tracking-widest leading-none mb-1">DATA PELANGGAN</p>
                        <h4 class="font-black text-slate-900 text-base sm:text-lg tracking-tight leading-snug uppercase truncate select-all" title="${safeName}">${safeName}</h4>
                        <div class="flex items-center gap-2 mt-1">
                            <span class="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${tierClass}">
                                ${tierText}
                            </span>
                        </div>
                    </div>
                </div>
                <div class="text-right shrink-0">
                    <span class="px-3 py-1.5 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider bg-slate-900 text-amber-400 shadow-xs inline-block">
                        ${totalOrder} Order
                    </span>
                    <p class="text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-1">Total Transaksi</p>
                </div>
            </div>

            <!-- 2-Column Info Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 text-xs">
                <!-- Kontak / Nomor HP -->
                <div class="bg-slate-50/90 p-3 rounded-xl border border-slate-100 flex flex-col justify-between">
                    <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Nomor HP / WhatsApp</p>
                    <div class="flex items-center justify-between gap-2 mt-1">
                        <span class="font-black text-slate-800 text-sm font-mono tracking-tight select-all">${safeHp}</span>
                        <div class="flex items-center gap-1.5 shrink-0">
                            ${safeHp && safeHp !== '-' ? `
                            <button type="button" onclick="copyToClipboard('${safeHp.replace(/'/g, "\\'")}', 'Nomor HP', this)" class="w-8 h-8 rounded-lg bg-white hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200/90 flex items-center justify-center text-xs shadow-2xs transition-all active:scale-95 cursor-pointer" title="Salin Nomor HP">
                                <i class="far fa-copy"></i>
                            </button>
                            ` : ''}
                            ${cleanWa ? `
                            <a href="${waLink}" target="_blank" class="w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center text-base shadow-sm shadow-emerald-500/20 transition-all shrink-0" title="Chat WhatsApp">
                                <i class="fab fa-whatsapp"></i>
                            </a>
                            ` : ''}
                        </div>
                    </div>
                </div>

                <!-- Alamat / Domisili -->
                <div class="bg-slate-50/90 p-3 rounded-xl border border-slate-100 flex flex-col justify-between">
                    <p class="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">Alamat / Domisili</p>
                    <div class="flex items-start gap-1.5 mt-1">
                        <i class="fas fa-map-marker-alt text-amber-500 text-xs mt-0.5 shrink-0"></i>
                        <span class="font-bold text-slate-700 text-xs leading-snug select-all">${displayAlamat}</span>
                    </div>
                </div>
            </div>

            <!-- Terdaftar Sejak Banner -->
            <div class="bg-slate-50/90 px-3.5 py-2.5 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Terdaftar Sejak</span>
                <span class="font-black text-slate-700 text-xs">${tglDaftar}</span>
            </div>

            <!-- Riwayat Pesanan jika ada -->
            ${bookingsHtml}
        </div>
    `;

    const safeHpAttr = safeHp.replace(/'/g, "\\'");
    const safeNameAttr = safeName.replace(/'/g, "\\'");
    const safeAlamatAttr = (displayAlamat !== '-' ? displayAlamat : '').replace(/'/g, "\\'");

    actions.innerHTML = `
        <div class="w-full flex items-center justify-between gap-2">
            <button type="button" onclick="deletePelangganFromDetail('${safeHpAttr}')" class="text-red-500 hover:text-red-700 hover:bg-red-50 active:bg-red-100 px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shrink-0">
                <i class="fas fa-trash-alt text-xs"></i> <span>Hapus</span>
            </button>
            <div class="flex items-center gap-2">
                <button type="button" onclick="closePelangganDetailModal()" class="bg-slate-200 hover:bg-slate-300 active:bg-slate-400 text-slate-700 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors">
                    Tutup
                </button>
                <button type="button" onclick="openEditPelangganModalFromDetail('${safeHpAttr}', '${safeNameAttr}', '${safeAlamatAttr}')" class="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 active:scale-95 text-slate-900 px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-amber-500/20 transition-all flex items-center gap-1.5">
                    <i class="fas fa-edit text-xs"></i> <span>Edit Data</span>
                </button>
            </div>
        </div>
    `;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        inner.classList.remove('scale-95', 'opacity-0');
        inner.classList.add('scale-100', 'opacity-100');
    }, 10);
}

function closePelangganDetailModal() {
    const modal = document.getElementById('pelangganDetailModal');
    const inner = document.getElementById('pelangganDetailModalInner');
    if (!modal) return;
    if (inner) {
        inner.classList.remove('scale-100', 'opacity-100');
        inner.classList.add('scale-95', 'opacity-0');
    }
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 250);
}

function openEditPelangganModalFromDetail(hp, nama, alamat) {
    closePelangganDetailModal();
    setTimeout(() => {
        openEditPelangganModal(hp, nama, alamat);
    }, 200);
}

function openEditPelangganModal(hp, nama, alamat) {
    const elHpOld = document.getElementById('editPelangganHpOld');
    const elHp = document.getElementById('editPelangganHp');
    const elNama = document.getElementById('editPelangganNama');
    const elAlamat = document.getElementById('editPelangganAlamat');

    if (elHpOld) elHpOld.value = hp || '';
    if (elHp) elHp.value = hp || '';
    if (elNama) elNama.value = nama || '';
    if (elAlamat) elAlamat.value = (alamat && alamat !== '-' && alamat !== 'null') ? alamat : '';

    const modal = document.getElementById('modalEditPelanggan');
    const content = document.getElementById('modalEditPelangganContent');
    if (!modal || !content) return;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95');
        content.classList.add('scale-100');
    }, 10);
}

function closeEditPelangganModal() {
    const modal = document.getElementById('modalEditPelanggan');
    const content = document.getElementById('modalEditPelangganContent');
    if (!modal) return;
    if (content) {
        content.classList.remove('scale-100');
        content.classList.add('scale-95');
    }
    modal.classList.add('opacity-0');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 250);
}

async function submitEditPelanggan() {
    const hpOld = document.getElementById('editPelangganHpOld')?.value.trim() || '';
    const hpNew = document.getElementById('editPelangganHp')?.value.trim() || '';
    const newNama = document.getElementById('editPelangganNama')?.value.trim() || '';
    const newAlamat = document.getElementById('editPelangganAlamat')?.value.trim() || '';

    if (!hpNew) {
        if (typeof Swal !== 'undefined') {
            return Swal.fire({ icon: 'warning', title: 'Nomor HP Kosong', text: 'Nomor HP pelanggan wajib diisi.' });
        }
        return alert('Nomor HP pelanggan wajib diisi');
    }

    if (!newNama) {
        if (typeof Swal !== 'undefined') {
            return Swal.fire({ icon: 'warning', title: 'Nama Kosong', text: 'Nama pelanggan wajib diisi.' });
        }
        return alert('Nama pelanggan wajib diisi');
    }
    
    const submitBtn = document.getElementById('btnSubmitEditPelanggan');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> <span>Menyimpan...</span>';
    }

    try {
        const res = await fetch('/api', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + localStorage.getItem('adminToken')
            },
            body: JSON.stringify({
                action: 'editPelanggan',
                payload: {
                    nomorHp: hpOld,
                    nomorHpBaru: hpNew,
                    namaBaru: newNama,
                    alamatBaru: newAlamat
                }
            })
        });
        const data = await res.json();
        if (data.status === 'success') {
            closeEditPelangganModal();
            await renderPelanggan();
            if (typeof window.showAdminToast === 'function') {
                window.showAdminToast('Data pelanggan berhasil diperbarui!');
            } else if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil Disimpan!',
                    text: 'Data kontak dan nomor HP pelanggan telah diperbarui.',
                    timer: 2000,
                    showConfirmButton: false
                });
            }
        } else {
            if (typeof Swal !== 'undefined') {
                Swal.fire({ icon: 'error', title: 'Gagal Menyimpan', text: data.message || 'Terjadi kesalahan' });
            } else {
                alert('Gagal: ' + (data.message || 'Terjadi kesalahan'));
            }
        }
    } catch (err) {
        console.error('Submit edit pelanggan error:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Kesalahan Jaringan', text: 'Gagal menyambung ke server' });
        } else {
            alert('Kesalahan jaringan');
        }
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = 'Simpan';
        }
    }
}

function deletePelangganFromDetail(hp) {
    closePelangganDetailModal();
    setTimeout(() => {
        deletePelanggan(hp);
    }, 200);
}

function deletePelanggan(hp) {
    if (typeof Swal === 'undefined') {
        if (confirm('Hapus pelanggan ini dari daftar kontak?')) {
            doDeletePelanggan(hp);
        }
        return;
    }

    Swal.fire({
        title: 'Hapus Kontak Pelanggan?',
        text: 'Kontak akan dihapus dari CRM. Riwayat tiket transaksi pesanan tetap aman dan tidak terhapus.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#64748b',
        confirmButtonText: 'Ya, Hapus!',
        cancelButtonText: 'Batal'
    }).then(async (result) => {
        if (result.isConfirmed) {
            await doDeletePelanggan(hp);
        }
    });
}

async function doDeletePelanggan(hp) {
    try {
        const res = await fetch('/api', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + localStorage.getItem('adminToken')
            },
            body: JSON.stringify({ action: 'deletePelanggan', payload: { nomorHp: hp } })
        });
        const data = await res.json();
        if (data.status === 'success') {
            await renderPelanggan();
            if (typeof window.showAdminToast === 'function') {
                window.showAdminToast('Pelanggan berhasil dihapus!');
            } else if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'success',
                    title: 'Terhapus!',
                    text: 'Data pelanggan berhasil dihapus.',
                    timer: 1800,
                    showConfirmButton: false
                });
            }
        } else {
            if (typeof Swal !== 'undefined') {
                Swal.fire({ icon: 'error', title: 'Gagal Menghapus', text: data.message || 'Error server' });
            } else {
                alert('Gagal: ' + (data.message || 'Error server'));
            }
        }
    } catch(err) {
        console.error('Delete pelanggan error:', err);
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Kesalahan Server', text: 'Gagal menyambung ke server' });
        } else {
            alert('Kesalahan jaringan');
        }
    }
}

function exportPelangganCSV() {
    window.location.href = `/api/export-pelanggan?token=${localStorage.getItem('adminToken')}`;
}

// ==========================================
// SUBTAB PESANAN & PELANGGAN LOGIC
// ==========================================
function switchPesananSubtab(sub) {
    currentPesananSubtab = sub;
    const tabTiket = document.getElementById('tabBtnPesananTiket');
    const tabPelanggan = document.getElementById('tabBtnPesananPelanggan');
    const paneTiket = document.getElementById('subtabPesananTiket');
    const panePelanggan = document.getElementById('subtabPesananPelanggan');

    if (sub === 'tiket') {
        if (tabTiket) {
            tabTiket.className = 'px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all bg-slate-900 text-amber-400 shadow-md flex items-center gap-2 whitespace-nowrap shrink-0';
        }
        if (tabPelanggan) {
            tabPelanggan.className = 'px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0';
        }
        if (paneTiket) paneTiket.classList.remove('hidden');
        if (panePelanggan) panePelanggan.classList.add('hidden');
        renderPesanan();
    } else {
        if (tabPelanggan) {
            tabPelanggan.className = 'px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all bg-slate-900 text-amber-400 shadow-md flex items-center gap-2 whitespace-nowrap shrink-0';
        }
        if (tabTiket) {
            tabTiket.className = 'px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0';
        }
        if (panePelanggan) panePelanggan.classList.remove('hidden');
        if (paneTiket) paneTiket.classList.add('hidden');
        renderPelanggan();
    }
}
window.switchPesananSubtab = switchPesananSubtab;

// Ensure renderPelanggan / renderPesanan is called when menu switches
const oldSwitchMenu = switchMenu;
window.switchMenu = function(menuId) {
    if (menuId === 'pelanggan') {
        oldSwitchMenu('pesanan');
        switchPesananSubtab('pelanggan');
        return;
    }
    oldSwitchMenu(menuId);
    if (menuId === 'pesanan') {
        switchPesananSubtab(currentPesananSubtab || 'tiket');
    }
    if (menuId === 'iklan') {
        renderIklan();
    }
    if (menuId === 'kontrol') {
        renderKontrol();
    }
};

// ========================================
// KELOLA IKLAN POP-UP
// ========================================
let cachedIklanList = [];

async function fetchIklanData() {
    try {
        const data = await fetchFromSheets('getSemuaIklan');
        if (data && Array.isArray(data)) {
            cachedIklanList = data;
        }
    } catch(e) {
        console.error('Error fetching iklan:', e);
    }
}

function renderIklan() {
    const container = document.getElementById('iklanListContainer');
    if (!container) return;

    fetchIklanData().then(() => {
        if (cachedIklanList.length === 0) {
            container.innerHTML = `
                <div class="chart-card text-center py-12 col-span-full">
                    <i class="fas fa-bullhorn text-4xl text-slate-200 mb-3"></i>
                    <p class="text-sm font-bold text-slate-400">Belum ada iklan. Klik "Tambah Iklan" untuk memulai.</p>
                </div>`;
            return;
        }

        const _now = new Date();
        const today = _now.getFullYear() + '-' + String(_now.getMonth() + 1).padStart(2, '0') + '-' + String(_now.getDate()).padStart(2, '0');
        container.innerHTML = cachedIklanList.map(iklan => {
            const isLive = iklan.isActive && iklan.tanggalMulai <= today && iklan.tanggalBerakhir >= today;
            const isExpired = iklan.tanggalBerakhir < today;
            let statusBadge, statusText;
            if (isLive) {
                statusBadge = 'bg-emerald-100 text-emerald-700';
                statusText = '● TAYANG';
            } else if (isExpired) {
                statusBadge = 'bg-red-100 text-red-600';
                statusText = '● BERAKHIR';
            } else if (iklan.isActive) {
                statusBadge = 'bg-blue-100 text-blue-600';
                statusText = '● TERJADWAL';
            } else {
                statusBadge = 'bg-slate-100 text-slate-500';
                statusText = '● NONAKTIF';
            }

            const tglMulai = new Date(iklan.tanggalMulai).toLocaleDateString('id-ID', {day:'numeric',month:'short',year:'numeric'});
            const tglAkhir = new Date(iklan.tanggalBerakhir).toLocaleDateString('id-ID', {day:'numeric',month:'short',year:'numeric'});

            return `
            <div class="chart-card overflow-hidden p-0 group hover:-translate-y-1 transition-all duration-300">
                <div class="relative">
                    <img src="${iklan.bannerUrl}" alt="${iklan.judul}" class="w-full max-h-48 object-contain bg-slate-50" onerror="this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDQwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjQwMCIgaGVpZ2h0PSIyMDAiIGZpbGw9IiNlMmU4ZjAiLz48dGV4dCB4PSIyMDAiIHk9IjEwMCIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zNWVtIiBmb250LWZhbWlseT0ic2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNiIgZmlsbD0iIzk0YTNiOCI+Tm8gSW1hZ2U8L3RleHQ+PC9zdmc+'">
                    <span class="absolute top-3 left-3 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${statusBadge}">${statusText}</span>
                </div>
                <div class="p-4">
                    <h4 class="text-sm font-black text-slate-800 mb-1 truncate">${iklan.judul}</h4>
                    <p class="text-xs text-slate-500 mb-3 line-clamp-2">${iklan.deskripsiSingkat}</p>
                    <div class="flex items-center gap-2 mb-3">
                        <i class="fas fa-calendar-alt text-[10px] text-slate-400"></i>
                        <span class="text-[10px] font-bold text-slate-400">${tglMulai} — ${tglAkhir}</span>
                    </div>
                    <div class="flex items-center gap-2 mb-4">
                        <i class="fab fa-whatsapp text-[10px] text-emerald-500"></i>
                        <span class="text-[10px] font-bold text-slate-400">${iklan.nomorWhatsapp}</span>
                    </div>
                    <div class="flex gap-2">
                        <button onclick="showPreviewFromData('${iklan.id}')" class="flex-1 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors" title="Preview">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button onclick="showEditIklanModal('${iklan.id}')" class="flex-1 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-600 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors" title="Edit">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button onclick="toggleIklanStatus('${iklan.id}', ${!iklan.isActive})" class="flex-1 px-3 py-2 ${iklan.isActive ? 'bg-slate-100 hover:bg-slate-200 text-slate-600' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-600'} rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors" title="${iklan.isActive ? 'Nonaktifkan' : 'Aktifkan'}">
                            <i class="fas fa-${iklan.isActive ? 'pause' : 'play'}"></i>
                        </button>
                        <button onclick="deleteIklan('${iklan.id}')" class="flex-1 px-3 py-2 bg-red-50 hover:bg-red-100 text-red-500 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors" title="Hapus">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            </div>`;
        }).join('');
    });
}

function showTambahIklanModal() {
    document.getElementById('iklanModalTitle').textContent = 'Tambah Iklan';
    document.getElementById('iklanEditId').value = '';
    document.getElementById('iklanForm').reset();
    document.getElementById('iklanIsActive').checked = true; // Default to active
    document.getElementById('iklanBannerPreview').classList.add('hidden');
    document.getElementById('iklanBannerFile').required = true;
    window._iklanOriginalDataUrl = null;
    window._iklanCroppedBlob = null;
    document.getElementById('iklanModal').classList.remove('hidden');
    document.getElementById('iklanModal').style.display = 'flex';
}

function showEditIklanModal(id) {
    const iklan = cachedIklanList.find(i => i.id === id);
    if (!iklan) return;

    document.getElementById('iklanModalTitle').textContent = 'Edit Iklan';
    document.getElementById('iklanEditId').value = id;
    document.getElementById('iklanJudul').value = iklan.judul;
    document.getElementById('iklanDeskripsiSingkat').value = iklan.deskripsiSingkat;
    document.getElementById('iklanDeskripsiLengkap').value = iklan.deskripsiLengkap || '';
    document.getElementById('iklanNomorWa').value = iklan.nomorWhatsapp;
    document.getElementById('iklanPesanWa').value = iklan.pesanWhatsapp || '';
    document.getElementById('iklanTglMulai').value = iklan.tanggalMulai;
    document.getElementById('iklanTglAkhir').value = iklan.tanggalBerakhir;
    document.getElementById('iklanIsActive').checked = iklan.isActive;
    document.getElementById('iklanBannerFile').required = false;

    // Show existing banner
    const preview = document.getElementById('iklanBannerPreview');
    document.getElementById('iklanBannerImg').src = iklan.bannerUrl;
    preview.classList.remove('hidden');

    document.getElementById('iklanModal').classList.remove('hidden');
    document.getElementById('iklanModal').style.display = 'flex';
}

function closeIklanModal() {
    document.getElementById('iklanModal').classList.add('hidden');
    document.getElementById('iklanModal').style.display = 'none';
}

function previewIklanBanner(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            document.getElementById('iklanBannerImg').src = e.target.result;
            document.getElementById('iklanBannerPreview').classList.remove('hidden');
            // Store original data URL for crop
            window._iklanOriginalDataUrl = e.target.result;
            window._iklanCroppedBlob = null; // Reset cropped blob
        };
        reader.readAsDataURL(input.files[0]);
    }
}

// ========================================
// IMAGE CROP FUNCTIONS (Cropper.js)
// ========================================
let cropperInstance = null;

function openCropModal() {
    const src = window._iklanOriginalDataUrl || document.getElementById('iklanBannerImg').src;
    if (!src) {
        Swal.fire('Info', 'Upload gambar terlebih dahulu', 'info');
        return;
    }
    const cropImg = document.getElementById('cropImage');
    cropImg.src = src;
    document.getElementById('cropModal').classList.remove('hidden');
    document.getElementById('cropModal').style.display = 'flex';

    // Destroy previous instance
    if (cropperInstance) {
        cropperInstance.destroy();
        cropperInstance = null;
    }

    // Wait for image to load, then init cropper
    cropImg.onload = function() {
        cropperInstance = new Cropper(cropImg, {
            viewMode: 1,
            dragMode: 'move',
            autoCropArea: 0.9,
            responsive: true,
            background: false,
            guides: true,
            center: true,
            highlight: true,
        });
    };

    // Reset ratio buttons
    document.querySelectorAll('.crop-ratio-btn').forEach((btn, i) => {
        btn.className = btn.className.replace(/bg-blue-100 text-blue-700/g, 'bg-slate-100 text-slate-600');
        if (i === 0) btn.className = btn.className.replace(/bg-slate-100 text-slate-600/g, 'bg-blue-100 text-blue-700');
    });
}

function closeCropModal() {
    if (cropperInstance) {
        cropperInstance.destroy();
        cropperInstance = null;
    }
    document.getElementById('cropModal').classList.add('hidden');
    document.getElementById('cropModal').style.display = 'none';
}

function setCropAspect(ratio) {
    if (!cropperInstance) return;
    cropperInstance.setAspectRatio(ratio);

    // Update button styles
    document.querySelectorAll('.crop-ratio-btn').forEach(btn => {
        btn.className = btn.className.replace(/bg-blue-100 text-blue-700/g, 'bg-slate-100 text-slate-600');
    });
    event.target.className = event.target.className.replace(/bg-slate-100 text-slate-600/g, 'bg-blue-100 text-blue-700');
}

function applyCrop() {
    if (!cropperInstance) return;

    const canvas = cropperInstance.getCroppedCanvas({
        maxWidth: 1200,
        maxHeight: 1200,
        imageSmoothingQuality: 'high'
    });

    canvas.toBlob((blob) => {
        window._iklanCroppedBlob = blob;
        // Update preview
        const url = URL.createObjectURL(blob);
        document.getElementById('iklanBannerImg').src = url;
        closeCropModal();
        Swal.fire({ icon: 'success', title: 'Gambar di-crop!', text: 'Gambar berhasil di-crop.', timer: 1200, showConfirmButton: false });
    }, 'image/jpeg', 0.9);
}

async function submitIklan(e) {
    e.preventDefault();
    const editId = document.getElementById('iklanEditId').value;
    const isEdit = !!editId;

    const formData = new FormData();
    const bannerFile = document.getElementById('iklanBannerFile').files[0];

    // Use cropped blob if available, otherwise use original file
    if (window._iklanCroppedBlob) {
        formData.append('banner', window._iklanCroppedBlob, 'cropped-banner.jpg');
    } else if (bannerFile) {
        formData.append('banner', bannerFile);
    } else if (!isEdit) {
        Swal.fire('Error', 'File banner wajib diupload!', 'error');
        return;
    }

    formData.append('judul', document.getElementById('iklanJudul').value);
    formData.append('deskripsiSingkat', document.getElementById('iklanDeskripsiSingkat').value);
    formData.append('deskripsiLengkap', document.getElementById('iklanDeskripsiLengkap').value);
    formData.append('nomorWhatsapp', document.getElementById('iklanNomorWa').value);
    formData.append('pesanWhatsapp', document.getElementById('iklanPesanWa').value);
    formData.append('tanggalMulai', document.getElementById('iklanTglMulai').value);
    formData.append('tanggalBerakhir', document.getElementById('iklanTglAkhir').value);
    formData.append('isActive', document.getElementById('iklanIsActive').checked ? 'true' : 'false');

    try {
        const url = isEdit ? `/api/iklan/${editId}` : '/api/iklan';
        const method = isEdit ? 'PUT' : 'POST';
        const token = localStorage.getItem('adminToken');

        const res = await fetch(url, {
            method,
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });

        let json;
        try {
            json = await res.json();
        } catch(parseErr) {
            const text = await res.text().catch(() => '');
            console.error('Non-JSON response:', res.status, text);
            Swal.fire('Error', `Server error (${res.status}). Pastikan tabel database sudah di-migrate.`, 'error');
            return;
        }

        if (json.status === 'success') {
            Swal.fire({ icon: 'success', title: 'Berhasil!', text: json.message, timer: 1500, showConfirmButton: false });
            closeIklanModal();
            renderIklan();
        } else {
            Swal.fire('Gagal', json.message || 'Terjadi kesalahan', 'error');
        }
    } catch(err) {
        console.error('Submit iklan error:', err);
        Swal.fire('Error', 'Gagal menghubungi server. Periksa koneksi internet Anda.', 'error');
    }
}

async function toggleIklanStatus(id, isActive) {
    try {
        const res = await postToSheets('toggleIklan', { id, isActive });
        if (res.status === 'success') {
            Swal.fire({ icon: 'success', title: 'Berhasil!', text: res.message, timer: 1200, showConfirmButton: false });
            renderIklan();
        } else {
            Swal.fire('Gagal', res.message, 'error');
        }
    } catch(e) {
        Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
}

async function deleteIklan(id) {
    const result = await Swal.fire({
        title: 'Hapus Iklan?',
        text: 'Iklan yang dihapus tidak dapat dikembalikan.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#94a3b8',
        confirmButtonText: 'Ya, Hapus!',
        cancelButtonText: 'Batal'
    });
    if (!result.isConfirmed) return;

    try {
        const res = await postToSheets('deleteIklan', { id });
        if (res.status === 'success') {
            Swal.fire({ icon: 'success', title: 'Dihapus!', text: res.message, timer: 1200, showConfirmButton: false });
            renderIklan();
        } else {
            Swal.fire('Gagal', res.message, 'error');
        }
    } catch(e) {
        Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
}

function previewIklanPopup() {
    const bannerFile = document.getElementById('iklanBannerFile').files[0];
    const existingSrc = document.getElementById('iklanBannerImg').src;
    const judul = document.getElementById('iklanJudul').value || 'Judul Iklan';
    const deskSingkat = document.getElementById('iklanDeskripsiSingkat').value || 'Deskripsi singkat iklan';
    const deskLengkap = document.getElementById('iklanDeskripsiLengkap').value || '';
    const nomorWa = document.getElementById('iklanNomorWa').value || '6281234567890';
    const pesanWa = document.getElementById('iklanPesanWa').value || 'Halo, saya tertarik dengan iklan Anda';

    document.getElementById('previewJudul').textContent = judul;
    document.getElementById('previewDeskripsiSingkat').textContent = deskSingkat;
    document.getElementById('previewDeskripsiLengkap').textContent = deskLengkap;
    document.getElementById('previewDeskripsiLengkapWrap').classList.add('hidden');
    document.getElementById('previewWaBtn').href = `https://wa.me/${nomorWa.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(pesanWa)}`;

    if (bannerFile) {
        const reader = new FileReader();
        reader.onload = function(e) {
            document.getElementById('previewBannerImg').src = e.target.result;
            document.getElementById('iklanPreviewModal').classList.remove('hidden');
            document.getElementById('iklanPreviewModal').style.display = 'flex';
        };
        reader.readAsDataURL(bannerFile);
    } else if (existingSrc) {
        document.getElementById('previewBannerImg').src = existingSrc;
        document.getElementById('iklanPreviewModal').classList.remove('hidden');
        document.getElementById('iklanPreviewModal').style.display = 'flex';
    } else {
        Swal.fire('Info', 'Upload banner terlebih dahulu untuk preview', 'info');
    }
}

function showPreviewFromData(id) {
    const iklan = cachedIklanList.find(i => i.id === id);
    if (!iklan) return;

    document.getElementById('previewBannerImg').src = iklan.bannerUrl;
    document.getElementById('previewJudul').textContent = iklan.judul;
    document.getElementById('previewDeskripsiSingkat').textContent = iklan.deskripsiSingkat;
    document.getElementById('previewDeskripsiLengkap').textContent = iklan.deskripsiLengkap || '';
    document.getElementById('previewDeskripsiLengkapWrap').classList.add('hidden');
    document.getElementById('previewWaBtn').href = `https://wa.me/${(iklan.nomorWhatsapp || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(iklan.pesanWhatsapp || 'Halo, saya tertarik dengan iklan Anda')}`;

    document.getElementById('iklanPreviewModal').classList.remove('hidden');
    document.getElementById('iklanPreviewModal').style.display = 'flex';
}



/* === FITUR DENAH & WIZARD 3 TAHAPAN === */

// State Subtab Armada & Denah
let currentArmadaSubtab = 'list';
let currentDenahKategori = 'ALL';

function switchArmadaSubtab(sub) {
    currentArmadaSubtab = sub;
    const tabList = document.getElementById('tabBtnArmadaList');
    const tabDenah = document.getElementById('tabBtnArmadaDenah');
    const paneList = document.getElementById('subtabArmadaList');
    const paneDenah = document.getElementById('subtabArmadaDenah');
    const actList = document.getElementById('armadaActionsList');
    const actDenah = document.getElementById('armadaActionsDenah');

    const activeClass = 'flex-1 sm:flex-initial px-4 py-2 rounded-xl font-black text-xs uppercase tracking-wider transition-all bg-slate-900 text-amber-400 shadow-sm flex items-center justify-center gap-2';
    const inactiveClass = 'flex-1 sm:flex-initial px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-wider transition-all bg-transparent hover:bg-slate-200/60 text-slate-500 hover:text-slate-800 flex items-center justify-center gap-2';

    if (sub === 'list') {
        if (tabList) tabList.className = activeClass;
        if (tabDenah) tabDenah.className = inactiveClass;
        if (paneList) paneList.classList.remove('hidden');
        if (paneDenah) paneDenah.classList.add('hidden');
        if (actList) actList.classList.remove('hidden');
        if (actDenah) actDenah.classList.add('hidden');
        renderArmada();
    } else {
        if (tabDenah) tabDenah.className = activeClass;
        if (tabList) tabList.className = inactiveClass;
        if (paneDenah) paneDenah.classList.remove('hidden');
        if (paneList) paneList.classList.add('hidden');
        if (actDenah) actDenah.classList.remove('hidden');
        if (actList) actList.classList.add('hidden');
        renderDenahCards();
    }
}

function filterDenahKategori(cat) {
    currentDenahKategori = cat;
    document.querySelectorAll('.denah-cat-pill').forEach(btn => {
        if (btn.getAttribute('data-cat') === cat) {
            btn.className = 'denah-cat-pill active px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-slate-900 text-amber-400 shadow-sm transition-all';
        } else {
            btn.className = 'denah-cat-pill px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-white text-slate-600 border border-slate-200 hover:border-amber-400 shadow-sm transition-all';
        }
    });
    renderDenahCards();
}

// State Subtab Report & Manifest & AP/3
let currentReportSubtab = 'laporan';

function switchReportSubtab(sub) {
    currentReportSubtab = sub;
    const tabLaporan = document.getElementById('tabBtnReportLaporan');
    const tabManifest = document.getElementById('tabBtnReportManifest');
    const tabAp3 = document.getElementById('tabBtnReportAp3');

    const paneLaporan = document.getElementById('subtabReportLaporan');
    const paneManifest = document.getElementById('subtabReportManifest');
    const paneAp3 = document.getElementById('subtabReportAp3');

    const activeClass = 'px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all bg-slate-900 text-amber-400 shadow-sm flex items-center justify-center gap-2 whitespace-nowrap active:scale-95';
    const inactiveClass = 'px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all bg-transparent hover:bg-slate-200/60 text-slate-500 hover:text-slate-800 flex items-center justify-center gap-2 whitespace-nowrap active:scale-95';

    if (tabLaporan) tabLaporan.className = (sub === 'laporan') ? activeClass : inactiveClass;
    if (tabManifest) tabManifest.className = (sub === 'manifest') ? activeClass : inactiveClass;
    if (tabAp3) tabAp3.className = (sub === 'ap3') ? activeClass : inactiveClass;

    if (paneLaporan) paneLaporan.classList.toggle('hidden', sub !== 'laporan');
    if (paneManifest) paneManifest.classList.toggle('hidden', sub !== 'manifest');
    if (paneAp3) paneAp3.classList.toggle('hidden', sub !== 'ap3');

    if (sub === 'manifest' && typeof populateCustomManifestFilters === 'function') {
        populateCustomManifestFilters();
    }
}
window.switchReportSubtab = switchReportSubtab;

// Seat Map DOM Generator
function buildSeatMapElement(layout, { taken = {}, selected = new Set(), onSeat = null, compact = false, currentUserSeat = '' } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'seatmap' + (compact ? ' is-compact' : '');
    
    const front = document.createElement('div');
    front.className = 'seatmap-front';
    front.innerHTML = '<i class="fas fa-arrow-up"></i> DEPAN (SUPIR)';
    wrap.appendChild(front);

    const grid = document.createElement('div');
    grid.className = 'seatmap-grid';
    grid.style.gridTemplateColumns = 'repeat(' + (layout.kolom || 4) + ', minmax(0, 1fr))';

    const cells = Array.isArray(layout.cells) ? layout.cells : (typeof layout.cells === 'string' ? JSON.parse(layout.cells || '[]') : []);

    cells.forEach((c) => {
        if (c.t === 'seat') {
            const seatNo = String(c.l || '').trim();
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'seat';
            btn.setAttribute('data-seat', seatNo);

            const isTaken = !!taken[seatNo];
            const isSel = selected.has(seatNo);
            const isUser = currentUserSeat && currentUserSeat.split(',').map(s=>s.trim()).includes(seatNo);

            if (isSel) {
                btn.classList.add('is-selected');
            } else if (isUser) {
                btn.classList.add('is-current-user');
            } else if (isTaken) {
                btn.classList.add('is-booked');
                btn.disabled = true;
                btn.title = 'Kursi ' + seatNo + ' sudah dibooking';
            }

            btn.innerHTML = '<span>' + seatNo + '</span>';
            if (onSeat) {
                btn.onclick = (e) => {
                    e.preventDefault();
                    onSeat(seatNo, isTaken, btn);
                };
            }
            grid.appendChild(btn);
        } else if (c.t === 'driver') {
            const div = document.createElement('div');
            div.className = 'seat-cell seat-cell-driver';
            div.innerHTML = '<i class="fas fa-id-card-alt text-sm"></i><small>Supir</small>';
            grid.appendChild(div);
        } else if (c.t === 'door') {
            const div = document.createElement('div');
            div.className = 'seat-cell seat-cell-door';
            div.innerHTML = '<i class="fas fa-door-open text-xs"></i><small>Pintu</small>';
            grid.appendChild(div);
        } else {
            const div = document.createElement('div');
            div.className = 'seat-cell';
            grid.appendChild(div);
        }
    });

    wrap.appendChild(grid);
    return wrap;
}

// Render Denah Cards in Subtab 2
function renderDenahCards() {
    const grid = document.getElementById('denahCardGrid');
    if (!grid) return;

    let denahList = (typeof getDenahList === 'function' ? getDenahList() : []) || [];
    if (currentDenahKategori !== 'ALL') {
        denahList = denahList.filter(d => (d.kategori || '').toLowerCase() === currentDenahKategori.toLowerCase());
    }

    if (!denahList.length) {
        grid.innerHTML = `<div class="col-span-full py-12 text-center bg-white rounded-3xl border border-slate-200">
            <i class="fas fa-chair text-4xl text-slate-300 mb-3 block"></i>
            <p class="font-extrabold text-slate-600 text-sm">Belum ada format denah untuk kategori ini</p>
            <button onclick="openDenahEditor()" class="mt-4 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-900 font-black text-xs uppercase tracking-widest rounded-xl shadow-md transition-all">
                + Buat Format Denah Baru
            </button>
        </div>`;
        return;
    }

    grid.innerHTML = '';
    denahList.forEach(d => {
        const card = document.createElement('div');
        card.className = 'bg-white rounded-3xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-all flex flex-col justify-between';
        
        const totalKursi = d.totalKursi || (Array.isArray(d.cells) ? d.cells.filter(c => c.t === 'seat').length : 0);
        
        const header = document.createElement('div');
        header.className = 'flex items-start justify-between gap-3 mb-4';
        header.innerHTML = `
            <div>
                <span class="text-[10px] font-black uppercase tracking-widest bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full inline-block mb-1">${d.kategori || 'Bus Besar'}</span>
                <h4 class="font-black text-slate-800 text-base leading-snug">${d.nama}</h4>
                <p class="text-[11px] font-bold text-slate-400 mt-0.5">${d.baris} baris × ${d.kolom} kolom • <b class="text-amber-600">${totalKursi} kursi</b></p>
            </div>
            <div class="flex gap-1.5 flex-shrink-0">
                <button type="button" class="btn-edit-denah w-8 h-8 rounded-xl bg-slate-100 hover:bg-amber-500 hover:text-white text-slate-600 flex items-center justify-center text-xs transition-colors shadow-sm" title="Edit Denah">
                    <i class="fas fa-edit"></i>
                </button>
                <button type="button" class="btn-del-denah w-8 h-8 rounded-xl bg-slate-100 hover:bg-red-500 hover:text-white text-slate-600 flex items-center justify-center text-xs transition-colors shadow-sm" title="Hapus Denah">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `;
        card.appendChild(header);

        // Compact Seat Map Preview
        const previewWrap = document.createElement('div');
        previewWrap.className = 'my-2 p-3 bg-slate-50 rounded-2xl border border-slate-100 overflow-hidden';
        previewWrap.appendChild(buildSeatMapElement(d, { compact: true }));
        card.appendChild(previewWrap);

        // Actions handlers
        header.querySelector('.btn-edit-denah').onclick = () => openDenahEditor(d);
        header.querySelector('.btn-del-denah').onclick = () => deleteDenah(d.id);

        grid.appendChild(card);
    });
}

// Visual Layout Editor State
let editorLayoutItem = null;
let editorRows = 5;
let editorCols = 4;
let editorCells = [];
let editorTool = 'seat';

function openDenahEditor(item = null) {
    editorLayoutItem = item;
    editorRows = item?.baris || 5;
    editorCols = item?.kolom || 4;
    editorTool = 'seat';

    if (item && item.cells) {
        editorCells = typeof item.cells === 'string' ? JSON.parse(item.cells) : JSON.parse(JSON.stringify(item.cells));
    } else {
        editorCells = [];
        const need = editorRows * editorCols;
        for (let i = 0; i < need; i++) editorCells.push({ t: 'empty' });
        // Driver at top right
        if (editorCells[editorCols - 1]) editorCells[editorCols - 1] = { t: 'driver' };
        if (editorCells[0]) editorCells[0] = { t: 'seat', l: '1' };
    }

    document.getElementById('denahEditorId').value = item?.id || '';
    document.getElementById('denahEditorNama').value = item?.nama || '';
    document.getElementById('denahEditorRows').value = editorRows;
    document.getElementById('denahEditorCols').value = editorCols;
    document.getElementById('denahEditorModalTitle').innerText = item ? 'Edit Format Denah: ' + item.nama : 'Buat Format Denah Baru';

    const katSelect = document.getElementById('denahEditorKategori');
    const customInput = document.getElementById('denahEditorKategoriCustom');
    const itemKat = item?.kategori || 'Bus Besar';
    const foundOpt = Array.from(katSelect.options).find(o => o.value.toLowerCase() === itemKat.toLowerCase());
    if (foundOpt) {
        katSelect.value = foundOpt.value;
        customInput.classList.add('hidden');
    } else {
        katSelect.value = 'CUSTOM';
        customInput.classList.remove('hidden');
        customInput.value = itemKat;
    }

    // Set active tool
    document.querySelectorAll('#denahEditorTools button').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-tool') === 'seat');
        b.onclick = () => {
            editorTool = b.getAttribute('data-tool');
            document.querySelectorAll('#denahEditorTools button').forEach(x => x.classList.toggle('active', x === b));
        };
    });

    drawDenahEditorGrid();

    const m = document.getElementById('modalDenahEditor');
    const c = document.getElementById('modalDenahEditorContent');
    m.classList.remove('hidden');
    m.classList.add('flex');
    setTimeout(() => {
        c.classList.remove('scale-95', 'opacity-0');
        c.classList.add('scale-100', 'opacity-100');
    }, 10);
}

function closeDenahEditor() {
    const m = document.getElementById('modalDenahEditor');
    const c = document.getElementById('modalDenahEditorContent');
    if (c) {
        c.classList.remove('scale-100', 'opacity-100');
        c.classList.add('scale-95', 'opacity-0');
    }
    setTimeout(() => {
        if (m) {
            m.classList.remove('flex');
            m.classList.add('hidden');
        }
    }, 300);
}

function toggleCustomDenahKategori() {
    const sel = document.getElementById('denahEditorKategori');
    const custom = document.getElementById('denahEditorKategoriCustom');
    if (sel.value === 'CUSTOM') {
        custom.classList.remove('hidden');
        custom.focus();
    } else {
        custom.classList.add('hidden');
    }
}

function syncEditorCellsSize() {
    const need = editorRows * editorCols;
    while (editorCells.length < need) editorCells.push({ t: 'empty' });
    editorCells = editorCells.slice(0, need);
}

function getNextSeatNo() {
    const used = new Set(editorCells.filter(c => c.t === 'seat').map(c => String(c.l || '').trim()));
    let n = 1;
    while (used.has(String(n))) n++;
    return String(n);
}

function drawDenahEditorGrid() {
    syncEditorCellsSize();
    const g = document.getElementById('denahEditorGrid');
    if (!g) return;

    g.style.gridTemplateColumns = 'repeat(' + editorCols + ', minmax(0, 1fr))';
    g.innerHTML = '';

    let seatCount = 0;
    editorCells.forEach((c, idx) => {
        const cellBtn = document.createElement('button');
        cellBtn.type = 'button';
        cellBtn.className = 'le-cell';

        if (c.t === 'seat') {
            seatCount++;
            cellBtn.classList.add('t-seat');
            cellBtn.innerHTML = '<span>' + (c.l || '?') + '</span><small>Kursi</small>';
        } else if (c.t === 'driver') {
            cellBtn.classList.add('t-driver');
            cellBtn.innerHTML = '<i class="fas fa-id-card-alt"></i><small>Sopir</small>';
        } else if (c.t === 'door') {
            cellBtn.classList.add('t-door');
            cellBtn.innerHTML = '<i class="fas fa-door-open"></i><small>Pintu</small>';
        } else {
            cellBtn.innerHTML = '<small class="text-slate-300">Lorong</small>';
        }

        cellBtn.onclick = () => {
            const cur = editorCells[idx];
            if (editorTool === 'seat' && cur.t === 'seat') {
                const nl = prompt('Ubah nomor/kode kursi (kosongkan untuk hapus kursi):', cur.l || '');
                if (nl === null) return;
                if (!nl.trim()) editorCells[idx] = { t: 'empty' };
                else editorCells[idx] = { t: 'seat', l: nl.trim().slice(0, 6) };
            } else if (editorTool === 'seat') {
                editorCells[idx] = { t: 'seat', l: getNextSeatNo() };
            } else {
                editorCells[idx] = { t: editorTool };
            }
            drawDenahEditorGrid();
        };

        g.appendChild(cellBtn);
    });

    document.getElementById('denahEditorTotalKursiDisplay').innerText = seatCount + ' kursi penumpang';
}

function onDenahDimensionsChange() {
    editorRows = Math.min(Math.max(parseInt(document.getElementById('denahEditorRows').value) || 1, 1), 15);
    editorCols = Math.min(Math.max(parseInt(document.getElementById('denahEditorCols').value) || 1, 1), 6);
    drawDenahEditorGrid();
}

function autoNumberDenahSeats() {
    let n = 1;
    editorCells.forEach(c => {
        if (c.t === 'seat') {
            c.l = String(n++);
        }
    });
    drawDenahEditorGrid();
    if (typeof showMessage === 'function') showMessage('Nomor kursi berhasil diurutkan!');
}

async function submitDenahEditor() {
    const nama = document.getElementById('denahEditorNama').value.trim();
    if (!nama) {
        alert('Nama format denah kursi wajib diisi!');
        return;
    }

    let kategori = document.getElementById('denahEditorKategori').value;
    if (kategori === 'CUSTOM') {
        kategori = document.getElementById('denahEditorKategoriCustom').value.trim() || 'Bus Besar';
    }

    const totalKursi = editorCells.filter(c => c.t === 'seat').length;
    if (totalKursi < 1) {
        alert('Denah minimal harus memiliki 1 kursi!');
        return;
    }

    const payload = {
        id: document.getElementById('denahEditorId').value || '',
        nama: nama,
        kategori: kategori,
        baris: editorRows,
        kolom: editorCols,
        totalKursi: totalKursi,
        cells: editorCells
    };

    const action = payload.id ? 'editDenahArmada' : 'addDenahArmada';
    try {
        const res = await postToSheets(action, payload);
        if (res.status === 'success') {
            if (typeof showMessage === 'function') showMessage('Format denah tempat duduk berhasil disimpan!');
            closeDenahEditor();
            await refreshData();
            renderDenahCards();
        } else {
            alert(res.message || 'Gagal menyimpan denah');
        }
    } catch (e) {
        alert(e.message);
    }
}

async function deleteDenah(id) {
    if (!confirm('Yakin ingin menghapus format denah tempat duduk ini?')) return;
    try {
        const res = await postToSheets('deleteDenahArmada', { id });
        if (res.status === 'success') {
            if (typeof showMessage === 'function') showMessage('Format denah tempat duduk berhasil dihapus');
            await refreshData();
            renderDenahCards();
        } else {
            alert(res.message || 'Gagal menghapus denah');
        }
    } catch (e) {
        alert(e.message);
    }
}

// Helper populate dropdown denah di form armada
function populateDenahDropdown(selectId, selectedId = null, filterTipe = null) {
    const sel = document.getElementById(selectId);
    if (!sel) return;

    const denahList = (typeof getDenahList === 'function' ? getDenahList() : []) || [];
    let html = '<option value="">-- Pilih Format Denah --</option>';

    denahList.forEach(d => {
        const isMatch = selectedId && selectedId === d.id;
        const total = d.totalKursi || (Array.isArray(d.cells) ? d.cells.filter(c => c.t === 'seat').length : 0);
        html += `<option value="${d.id}" ${isMatch ? 'selected' : ''}>${d.nama} (${d.kategori} - ${total} Kursi)</option>`;
    });

    sel.innerHTML = html;
}

function onArmadaTipeChange(mode) {
    const tipe = document.getElementById(mode + 'ArmadaTipe')?.value;
    const denahSelect = document.getElementById(mode + 'ArmadaDenah');
    if (!denahSelect || !tipe) return;

    // Filter or highlight best matching denah
    const denahList = (typeof getDenahList === 'function' ? getDenahList() : []) || [];
    const bestMatch = denahList.find(d => (d.kategori || '').toLowerCase() === tipe.toLowerCase());
    if (bestMatch && !denahSelect.value) {
        denahSelect.value = bestMatch.id;
        onArmadaDenahChange(mode);
    }
}

function onArmadaDenahChange(mode) {
    const denahId = document.getElementById(mode + 'ArmadaDenah')?.value;
    const seatInput = document.getElementById(mode + 'ArmadaSeat');
    if (!denahId || !seatInput) return;

    const denah = typeof getDenah === 'function' ? getDenah(denahId) : null;
    if (denah) {
        const total = denah.totalKursi || (Array.isArray(denah.cells) ? denah.cells.filter(c => c.t === 'seat').length : 0);
        if (total > 0) {
            seatInput.value = total;
        }
    }
}

/* ====================================================================
 * WIZARD 3 TAHAPAN BOOKING TIKET ADMIN & PEMILIHAN TEMPAT DUDUK INTERAKTIF
 * ==================================================================== */
let adminBookingStep = 1;
let adminBookingSelectedSeats = new Set();
let adminBookingTakenSeats = {};

function goToBookingStep(step) {
    // Validasi saat meninggalkan Step 1
    if (adminBookingStep === 1 && step > 1) {
        const dateVal = document.getElementById('adminBookingDate').value;
        const armadaNameVal = document.getElementById('adminBookingArmadaName').value;
        const armadaVal = document.getElementById('adminBookingArmada').value;
        if (!dateVal) {
            alert('Silakan pilih tanggal pemberangkatan terlebih dahulu!');
            document.getElementById('adminBookingDate').focus();
            return;
        }
        if (!armadaNameVal) {
            alert('Silakan pilih armada / PO terlebih dahulu!');
            const gridEl = document.getElementById('adminBookingArmadaVisualGrid');
            if (gridEl) {
                gridEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                gridEl.classList.add('ring-2', 'ring-red-400', 'rounded-2xl', 'p-1');
                setTimeout(() => gridEl.classList.remove('ring-2', 'ring-red-400', 'p-1'), 1800);
            }
            return;
        }
        if (!armadaVal) {
            alert('Silakan pilih jam dan rute perjalanan terlebih dahulu!');
            document.getElementById('adminBookingArmada').focus();
            return;
        }
    }

    // Validasi saat meninggalkan Step 2 menuju Step 3
    if (adminBookingStep === 2 && step > 2) {
        const nama = document.getElementById('adminBookingNama').value.trim();
        const hp = document.getElementById('adminBookingHp').value.trim();
        if (!nama) {
            alert('Nama penumpang wajib diisi!');
            document.getElementById('adminBookingNama').focus();
            return;
        }
        if (!hp) {
            alert('Nomor HP / WhatsApp penumpang wajib diisi!');
            document.getElementById('adminBookingHp').focus();
            return;
        }

        const qty = parseInt(document.getElementById('adminBookingPnp').value) || 1;
        if (adminBookingSelectedSeats.size > qty) {
            alert('Jumlah kursi yang dipilih (' + adminBookingSelectedSeats.size + ') melebihi jumlah penumpang (' + qty + '). Silakan batalkan pilihan kursi yang berlebih.');
            return;
        }
    }

    adminBookingStep = step;

    // Toggle Step Badges
    for (let i = 1; i <= 3; i++) {
        const badge = document.getElementById('bookingStepBadge' + i);
        const pane = document.getElementById('bookingStepPane' + i);
        if (badge) {
            badge.classList.remove('active', 'completed');
            if (i === step) badge.classList.add('active');
            else if (i < step) badge.classList.add('completed');
        }
        if (pane) {
            pane.classList.toggle('hidden', i !== step);
        }
    }

    if (step === 2) {
        updateAdminBookingSeatBadge();
        const col = document.getElementById('adminBookingSeatCollapse');
        if (isSeatPickerExpanded('adminBooking')) {
            loadAdminBookingSeatMap();
            if (col) col.dataset.dirty = '0';
        } else if (col) {
            col.dataset.dirty = '1';
        }
    } else if (step === 3) {
        updateAdminBookingSummary();
    }
}

function formatIndoDateFromInput(rawDate) {
    if (!rawDate) return '';
    if (!String(rawDate).includes('-') || !/^\d{4}-\d{2}-\d{2}/.test(String(rawDate))) return String(rawDate);
    const dObj = typeof parseLocalDateInput === 'function' ? parseLocalDateInput(rawDate) : new Date(rawDate);
    if (!dObj || isNaN(dObj.getTime())) return String(rawDate);
    return INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();
}

function isMobileSeatViewport() {
    return typeof window !== 'undefined' && window.innerWidth < 1024;
}

function isSeatPickerExpanded(prefix) {
    const col = document.getElementById(prefix + 'SeatCollapse');
    return Boolean(col && col.classList.contains('expanded'));
}

function toggleSeatPickerSection(prefix, forceExpanded = null) {
    const col = document.getElementById(prefix + 'SeatCollapse');
    const hdr = document.getElementById(prefix + 'SeatToggleHeader');
    const txt = document.getElementById(prefix + 'SeatToggleText');
    if (!col) return;

    const currentlyExpanded = col.classList.contains('expanded');
    const shouldExpand = (typeof forceExpanded === 'boolean') ? forceExpanded : !currentlyExpanded;

    col.classList.toggle('expanded', shouldExpand);
    if (hdr) {
        hdr.classList.toggle('is-expanded', shouldExpand);
        hdr.setAttribute('aria-expanded', shouldExpand ? 'true' : 'false');
    }
    if (txt) {
        txt.innerText = shouldExpand ? 'Tutup Denah' : 'Pilih Kursi';
    }

    if (shouldExpand) {
        const denahContainer = document.getElementById(prefix + 'DenahContainer');
        const needsLoad = col.dataset.dirty === '1' || !denahContainer || !denahContainer.querySelector('.seatmap');
        if (needsLoad) {
            col.dataset.dirty = '0';
            if (prefix === 'adminBooking' && typeof loadAdminBookingSeatMap === 'function') {
                loadAdminBookingSeatMap();
            } else if (prefix === 'editBooking' && typeof loadEditBookingSeatMap === 'function') {
                const id = document.getElementById('editBookingId')?.value;
                const armadaId = document.getElementById('editBookingArmada')?.value;
                const armada = typeof getArmada === 'function' ? getArmada(armadaId) : null;
                const rawDate = document.getElementById('editBookingDate')?.value;
                const b = id && typeof getBooking === 'function' ? getBooking(id) : null;
                const formattedDate = rawDate ? formatIndoDateFromInput(rawDate) : (b ? b.dateTravel : '');
                loadEditBookingSeatMap(id, armada, formattedDate);
            }
        }
    }
}
window.toggleSeatPickerSection = toggleSeatPickerSection;

async function onAdminBookingTripChange() {
    recalcAdminBooking();
    const armadaId = document.getElementById('adminBookingArmada')?.value;
    const armada = typeof getArmada === 'function' ? getArmada(armadaId) : null;
    const infoText = document.getElementById('adminBookingArmadaInfoText');
    const tarifBadge = document.getElementById('adminBookingTarifBadge');
    
    if (armada) {
        const rawDate = document.getElementById('adminBookingDate')?.value;
        const dObj = typeof parseLocalDateInput === 'function' ? parseLocalDateInput(rawDate) : (rawDate ? new Date(rawDate) : null);
        const effectivePrice = typeof getEffectiveHarga === 'function' ? getEffectiveHarga(armada, dObj) : armada.price;
        if (infoText) infoText.innerHTML = '<b>' + armada.name + '</b> (' + (armada.tipeArmada || 'Bus') + ') • Rute: ' + armada.destination + ' • Jam: ' + armada.time;
        if (tarifBadge) tarifBadge.innerText = formatRupiah(effectivePrice) + ' / kursi';
    } else {
        if (infoText) infoText.innerText = 'Silakan pilih armada, jam, dan rute di atas';
        if (tarifBadge) tarifBadge.innerText = 'Rp0 / kursi';
    }

    const col = document.getElementById('adminBookingSeatCollapse');
    if (col) col.dataset.dirty = '1';
    // Refresh seat map only if step 2 AND expanded
    if (adminBookingStep === 2 && isSeatPickerExpanded('adminBooking')) {
        loadAdminBookingSeatMap();
        if (col) col.dataset.dirty = '0';
    }
}

function onAdminBookingPnpChange() {
    recalcAdminBooking();
    updateAdminBookingSeatBadge();
}

/**
 * Sync seat counter badge, summary label, collapsed header summary, and optional hidden input.
 */
function syncSeatSummaryElements({ qtyId, seats, badgeId, dispId, hdrSumId, hiddenId = null, emptyDispText = 'Belum memilih kursi', badgeSuffix = '' }) {
    const qty = parseInt(document.getElementById(qtyId)?.value) || 1;
    const selCount = seats.size;
    const badge = document.getElementById(badgeId);
    const disp = document.getElementById(dispId);
    const hdrSum = document.getElementById(hdrSumId);
    const hidden = hiddenId ? document.getElementById(hiddenId) : null;

    if (badge) {
        badge.innerText = selCount + '/' + qty + badgeSuffix;
        if (selCount === qty) {
            badge.className = 'text-[10px] bg-green-100 text-green-800 font-extrabold px-2 py-0.5 rounded-full shrink-0';
        } else if (selCount > qty) {
            badge.className = 'text-[10px] bg-red-100 text-red-800 font-extrabold px-2 py-0.5 rounded-full shrink-0';
        } else {
            badge.className = 'text-[10px] bg-slate-200 text-slate-700 font-extrabold px-2 py-0.5 rounded-full shrink-0';
        }
    }

    const seatText = selCount > 0 ? [...seats].join(', ') : '';
    if (disp) {
        if (selCount === 0) {
            disp.innerText = emptyDispText;
            disp.className = 'font-bold text-slate-400 text-xs ml-1 italic';
        } else {
            disp.innerText = seatText;
            disp.className = 'font-black text-amber-600 text-sm ml-1';
        }
    }
    if (hdrSum) {
        if (selCount === 0) {
            hdrSum.innerText = 'Ketuk untuk pilih kursi';
            hdrSum.className = 'text-[11px] font-bold text-slate-500 truncate';
        } else {
            hdrSum.innerText = 'Kursi: ' + seatText;
            hdrSum.className = 'text-[11px] font-black text-amber-700 truncate';
        }
    }
    if (hidden) {
        hidden.value = seatText;
    }
}

function updateAdminBookingSeatBadge() {
    syncSeatSummaryElements({
        qtyId: 'adminBookingPnp',
        seats: adminBookingSelectedSeats,
        badgeId: 'adminBookingSeatCounterBadge',
        dispId: 'adminBookingSelectedSeatsDisplay',
        hdrSumId: 'adminBookingSeatHeaderSummary',
        emptyDispText: 'Belum memilih kursi (Bisa dilewati)',
        badgeSuffix: ' kursi'
    });
}

function clearAdminBookingSeats() {
    adminBookingSelectedSeats.clear();
    updateAdminBookingSeatBadge();
    if (isSeatPickerExpanded('adminBooking')) {
        loadAdminBookingSeatMap(false);
    } else {
        const col = document.getElementById('adminBookingSeatCollapse');
        if (col) col.dataset.dirty = '1';
    }
}

// Fetch taken seats for selected trip & render denah
async function loadAdminBookingSeatMap(refetchTaken = true) {
    const container = document.getElementById('adminBookingDenahContainer');
    if (!container) return;

    const armadaId = document.getElementById('adminBookingArmada')?.value;
    const armada = typeof getArmada === 'function' ? getArmada(armadaId) : null;
    const rawDate = document.getElementById('adminBookingDate')?.value;

    if (!armada || !rawDate) {
        container.innerHTML = '<div class="text-slate-400 text-xs font-bold py-6 text-center">Jadwal atau Armada belum dipilih di Tahap 1</div>';
        return;
    }

    // Determine layout: armada.denahId or default
    let layout = null;
    if (armada.denahId && typeof getDenah === 'function') {
        layout = getDenah(armada.denahId);
    }
    if (!layout && typeof getDenahList === 'function') {
        const allDenah = getDenahList();
        layout = allDenah.find(d => (d.kategori || '').toLowerCase() === (armada.tipeArmada || '').toLowerCase()) || allDenah[0];
    }

    if (!layout) {
        container.innerHTML = '<div class="text-slate-400 text-xs font-bold py-6 text-center">Format denah belum tersedia untuk tipe armada ini</div>';
        return;
    }

    document.getElementById('adminBookingDenahTipeLabel').innerText = armada.tipeArmada || 'Bus';
    document.getElementById('adminBookingDenahNamaLabel').innerText = layout.nama;

    const renderSeatGrid = () => {
        [...adminBookingSelectedSeats].forEach(s => {
            if (adminBookingTakenSeats[s]) adminBookingSelectedSeats.delete(s);
        });
        container.innerHTML = '';
        const seatMapEl = buildSeatMapElement(layout, {
            taken: adminBookingTakenSeats,
            selected: adminBookingSelectedSeats,
            onSeat: (seatNo, isTaken) => {
                if (isTaken) {
                    if (typeof showMessage === 'function') showMessage('Kursi ' + seatNo + ' sudah terisi oleh penumpang lain!', 'warning');
                    return;
                }
                const qty = parseInt(document.getElementById('adminBookingPnp').value) || 1;
                if (adminBookingSelectedSeats.has(seatNo)) {
                    adminBookingSelectedSeats.delete(seatNo);
                } else {
                    if (adminBookingSelectedSeats.size >= qty) {
                        if (qty === 1) {
                            adminBookingSelectedSeats.clear();
                            adminBookingSelectedSeats.add(seatNo);
                        } else {
                            alert('Jumlah kursi yang dipilih sudah mencapai ' + qty + ' kursi. Batalkan kursi lain terlebih dahulu jika ingin mengganti.');
                            return;
                        }
                    } else {
                        adminBookingSelectedSeats.add(seatNo);
                    }
                }
                updateAdminBookingSeatBadge();
                loadAdminBookingSeatMap(false);
            }
        });
        container.appendChild(seatMapEl);
        updateAdminBookingSeatBadge();
    };

    // Load Taken Seats from local cache immediately so denah renders without blocking UI slide-open
    let formattedDate = '';
    if (refetchTaken) {
        adminBookingTakenSeats = {};
        const [yyyy, mm, dd] = rawDate.split('-');
        const dObj = new Date(parseInt(yyyy), parseInt(mm)-1, parseInt(dd));
        formattedDate = INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();

        const allBookings = (typeof getBookings === 'function' ? getBookings() : []) || [];
        allBookings.forEach(b => {
            if (b.status === 'DITOLAK' || b.status === 'CANCEL') return;
            const bDate = b.dateTravel || b['TANGGAL PEMBERANGKATAN'];
            const bArmada = b.armada || b['JENIS KENDARAAN'];
            const bWaktu = b.waktu || b['WAKTU'];

            if (bDate === formattedDate && bArmada === armada.name && (!bWaktu || bWaktu === armada.time)) {
                const seatStr = b.kursi || b['NOMOR KURSI'] || '';
                if (seatStr && seatStr !== '-') {
                    seatStr.split(',').forEach(s => {
                        const trimmed = s.trim();
                        if (trimmed) adminBookingTakenSeats[trimmed] = { status: b.status, name: b.name };
                    });
                }
            }
        });
    }

    renderSeatGrid();

    // Query server for freshness after optimistic render without delaying accordion opening
    if (refetchTaken && formattedDate) {
        try {
            const apiRes = await fetchFromSheets('getTakenSeats', '&tanggal=' + encodeURIComponent(formattedDate) + '&armada=' + encodeURIComponent(armada.name) + '&waktu=' + encodeURIComponent(armada.time));
            const stillSameTrip = document.getElementById('adminBookingArmada')?.value === armadaId
                && document.getElementById('adminBookingDate')?.value === rawDate;
            if (stillSameTrip && apiRes && apiRes.data && apiRes.data.taken) {
                const serverTaken = apiRes.data.taken;
                const hasChanges = Object.keys(serverTaken).some(k => !adminBookingTakenSeats[k]);
                Object.assign(adminBookingTakenSeats, serverTaken);
                if (hasChanges) renderSeatGrid();
            }
        } catch(e) {}
    }
}

function updateAdminBookingSummary() {
    const armadaId = document.getElementById('adminBookingArmada')?.value;
    const armada = typeof getArmada === 'function' ? getArmada(armadaId) : null;
    const rawDate = document.getElementById('adminBookingDate')?.value;
    const tipePerjalanan = document.querySelector('input[name="adminTipePerjalanan"]:checked')?.value || 'Berangkat';

    let formattedDate = rawDate;
    if (rawDate) {
        const [yyyy, mm, dd] = rawDate.split('-');
        const dObj = new Date(parseInt(yyyy), parseInt(mm)-1, parseInt(dd));
        formattedDate = INDO_DAYS[dObj.getDay()] + ', ' + dObj.getDate() + ' ' + INDO_MONTHS[dObj.getMonth()] + ' ' + dObj.getFullYear();
    }

    const qty = parseInt(document.getElementById('adminBookingPnp')?.value) || 1;
    const nama = document.getElementById('adminBookingNama')?.value || '-';

    document.getElementById('summaryAdminTipeTrip').innerText = tipePerjalanan;
    document.getElementById('summaryAdminArmada').innerText = (armada ? armada.name : '-') + ' (' + (armada?.tipeArmada || 'Bus') + ')';
    document.getElementById('summaryAdminRute').innerText = armada ? armada.destination : '-';
    document.getElementById('summaryAdminJadwal').innerText = formattedDate + ' • ' + (armada ? armada.time : '-');
    document.getElementById('summaryAdminNama').innerText = nama;
    document.getElementById('summaryAdminPnp').innerText = qty + ' Penumpang';

    const seatDisp = document.getElementById('summaryAdminKursi');
    if (adminBookingSelectedSeats.size > 0) {
        seatDisp.innerText = [...adminBookingSelectedSeats].join(', ');
        seatDisp.className = 'text-amber-600 font-black text-sm';
    } else {
        seatDisp.innerText = 'Dilewati / Belum ditentukan';
        seatDisp.className = 'text-slate-400 font-bold text-xs italic';
    }

    recalcAdminBooking();
}

// Reset admin booking
function resetAdminBooking() {
    const form = document.getElementById('formAdminBooking');
    if (form) form.reset();
    
    // Set default tanggal keberangkatan ke hari ini (YYYY-MM-DD lokal)
    const todayStr = (typeof getLocalYYYYMMDD === 'function') ? getLocalYYYYMMDD(new Date()) : new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById('adminBookingDate');
    if (dateInput) {
        dateInput.value = todayStr;
    }

    const armadaNameSelect = document.getElementById('adminBookingArmadaName');
    if (armadaNameSelect) armadaNameSelect.value = '';
    const timeSelect = document.getElementById('adminBookingTime');
    if (timeSelect) timeSelect.innerHTML = '<option value="">-- Pilih Jam --</option>';
    const ruteSelect = document.getElementById('adminBookingArmada');
    if (ruteSelect) ruteSelect.innerHTML = '<option value="">-- Pilih Rute --</option>';

    if (typeof updateArmadaVisualPickerSelection === 'function') {
        updateArmadaVisualPickerSelection('adminBookingArmadaVisualGrid', 'adminBookingArmadaName', 'adminBookingArmadaSelectedBadge', '');
    }
    if (typeof toggleAdminBiayaTambahan === 'function') toggleAdminBiayaTambahan();

    adminBookingStep = 1;
    adminBookingSelectedSeats.clear();
    adminBookingTakenSeats = {};
    const adminCol = document.getElementById('adminBookingSeatCollapse');
    if (adminCol) adminCol.dataset.dirty = '1';
    if (typeof toggleSeatPickerSection === 'function') {
        toggleSeatPickerSection('adminBooking', !isMobileSeatViewport());
    }
    updateAdminBookingSeatBadge();
    for (let i = 1; i <= 3; i++) {
        const badge = document.getElementById('bookingStepBadge' + i);
        const pane = document.getElementById('bookingStepPane' + i);
        if (badge) {
            badge.classList.remove('active', 'completed');
            if (i === 1) badge.classList.add('active');
        }
        if (pane) pane.classList.toggle('hidden', i !== 1);
    }
    recalcAdminBooking();
}

/* ====================================================================
 * EDIT BOOKING MODAL WITH INTERACTIVE SEAT SELECTION
 * ==================================================================== */
let editBookingSelectedSeats = new Set();
let editBookingTakenSeats = {};

async function loadEditBookingSeatMap(bookingId, armada, formattedDate, initialKursiArr = []) {
    const container = document.getElementById('editBookingDenahContainer');
    if (!container) return;

    if (!armada) {
        container.innerHTML = '<div class="text-slate-400 text-xs font-bold py-4 text-center">Pilih armada untuk melihat denah</div>';
        return;
    }

    let layout = null;
    if (armada.denahId && typeof getDenah === 'function') {
        layout = getDenah(armada.denahId);
    }
    if (!layout && typeof getDenahList === 'function') {
        const allDenah = getDenahList();
        layout = allDenah.find(d => (d.kategori || '').toLowerCase() === (armada.tipeArmada || '').toLowerCase()) || allDenah[0];
    }

    if (!layout) {
        container.innerHTML = '<div class="text-slate-400 text-xs font-bold py-4 text-center">Format denah belum tersedia</div>';
        return;
    }

    document.getElementById('editBookingDenahInfoText').innerText = layout.nama + ' (' + (armada.tipeArmada || 'Bus') + ')';

    // Populate Taken seats excluding this booking
    editBookingTakenSeats = {};
    const allBookings = (typeof getBookings === 'function' ? getBookings() : []) || [];
    allBookings.forEach(b => {
        if (b.bookingId === bookingId || b.status === 'DITOLAK' || b.status === 'CANCEL') return;
        const bDate = b.dateTravel || b['TANGGAL PEMBERANGKATAN'];
        const bArmada = b.armada || b['JENIS KENDARAAN'];
        const bWaktu = b.waktu || b['WAKTU'];

        if (bDate === formattedDate && bArmada === armada.name && (!bWaktu || bWaktu === armada.time)) {
            const seatStr = b.kursi || b['NOMOR KURSI'] || '';
            if (seatStr && seatStr !== '-') {
                seatStr.split(',').forEach(s => {
                    const trimmed = s.trim();
                    if (trimmed) editBookingTakenSeats[trimmed] = { status: b.status, name: b.name };
                });
            }
        }
    });

    container.innerHTML = '';
    const seatMapEl = buildSeatMapElement(layout, {
        taken: editBookingTakenSeats,
        selected: editBookingSelectedSeats,
        compact: true,
        onSeat: (seatNo, isTaken) => {
            if (isTaken) {
                if (typeof showMessage === 'function') showMessage('Kursi ' + seatNo + ' sudah dibooking penumpang lain!', 'warning');
                return;
            }
            const qty = parseInt(document.getElementById('editBookingPnp').value) || 1;
            if (editBookingSelectedSeats.has(seatNo)) {
                editBookingSelectedSeats.delete(seatNo);
            } else {
                if (editBookingSelectedSeats.size >= qty) {
                    if (qty === 1) {
                        editBookingSelectedSeats.clear();
                        editBookingSelectedSeats.add(seatNo);
                    } else {
                        alert('Jumlah kursi yang dipilih sudah mencapai ' + qty + ' kursi. Batalkan kursi lain terlebih dahulu.');
                        return;
                    }
                } else {
                    editBookingSelectedSeats.add(seatNo);
                }
            }
            updateEditBookingSeatDisplay();
            loadEditBookingSeatMap(bookingId, armada, formattedDate);
        }
    });

    container.appendChild(seatMapEl);
    updateEditBookingSeatDisplay();
}

function updateEditBookingSeatDisplay() {
    syncSeatSummaryElements({
        qtyId: 'editBookingPnp',
        seats: editBookingSelectedSeats,
        badgeId: 'editBookingSeatCounterBadge',
        dispId: 'editBookingSelectedSeatsDisplay',
        hdrSumId: 'editBookingSeatHeaderSummary',
        hiddenId: 'editBookingKursiHidden',
        emptyDispText: 'Belum memilih kursi'
    });
}

function clearEditBookingSeats() {
    editBookingSelectedSeats.clear();
    updateEditBookingSeatDisplay();
    if (isSeatPickerExpanded('editBooking')) {
        const id = document.getElementById('editBookingId')?.value;
        const armadaId = document.getElementById('editBookingArmada')?.value;
        const armada = typeof getArmada === 'function' ? getArmada(armadaId) : null;
        const rawDate = document.getElementById('editBookingDate')?.value;
        loadEditBookingSeatMap(id, armada, formatIndoDateFromInput(rawDate));
    } else {
        const col = document.getElementById('editBookingSeatCollapse');
        if (col) col.dataset.dirty = '1';
    }
}

    if (typeof toggleSeatPickerSection !== 'undefined') window.toggleSeatPickerSection = toggleSeatPickerSection;
    if (typeof toggleDashboardNominal !== 'undefined') window.toggleDashboardNominal = toggleDashboardNominal;

// ========================================
// MENU AJAIB: KONTROL WEBSITE PELANGGAN
// ========================================
let kontrolConfigData = null;
let currentKontrolSubtab = 'profil';

const DEFAULT_AGEN_FACILITIES = [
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
];

function switchKontrolSubtab(tabKey) {
    currentKontrolSubtab = tabKey;
    const tabs = ['profil', 'pembayaran', 'fasilitas', 'hero', 'kebijakan', 'footer'];
    tabs.forEach(t => {
        const btn = document.getElementById('tabBtnKontrol' + t.charAt(0).toUpperCase() + t.slice(1));
        const pane = document.getElementById('subtabKontrol' + t.charAt(0).toUpperCase() + t.slice(1));
        if (btn) {
            if (t === tabKey) {
                btn.className = 'kontrol-subtab-btn px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all bg-slate-900 text-amber-400 shadow-sm flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0';
            } else {
                btn.className = 'kontrol-subtab-btn px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 shadow-xs flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0';
            }
        }
        if (pane) {
            pane.classList.toggle('hidden', t !== tabKey);
        }
    });

    if (tabKey === 'fasilitas') {
        if (!kontrolConfigData || !kontrolConfigData.facilities || !kontrolConfigData.facilities.length) {
            renderKontrol().then(() => renderKontrolFacilities());
        } else {
            renderKontrolFacilities();
        }
    }
}

async function renderKontrol() {
    const section = document.getElementById('sec-kontrol');
    if (!section) return;

    let cfg = null;
    try {
        cfg = await fetchFromSheets('getSiteConfig');
    } catch(e) {
        console.error('Gagal mengambil site config:', e);
    }
    if (!cfg && typeof getSiteConfig === 'function') {
        cfg = getSiteConfig();
    }
    if (!cfg) {
        cfg = {
            general: {
                agencyName: "AGEN DAMRI KAWUNGANTEN",
                brandName: "AGEN BUS KAWUNGANTEN",
                tagline: "Pusat Penjualan Tiket Bus, Travel, Pesawat & Kapal",
                description: "Pusat Penjualan Tiket Bus, Travel, Pesawat & Kapal Laut Resmi dan Terpercaya di Kawunganten Cilacap.",
                whatsapp: "082133607759",
                whatsappDisplay: "0821-3360-7759",
                operatingHours: "Setiap Hari (06.00 - 21.00 WIB)",
                address: "Jl. Raya Kawunganten, Desa Kawunganten, Kec. Kawunganten, Kab. Cilacap, Jawa Tengah.",
                googleMapsUrl: "https://maps.app.goo.gl/mFP2Nn4KUyworYe66"
            },
            hero: {
                marqueeActive: true,
                marqueeText: "Selamat Datang di Agen Bus Kawunganten! Pesan tiket bus, travel, pesawat & kapal resmi dengan mudah, aman, dan bergaransi.",
                heroBadge: "AGEN BUS KAWUNGANTEN",
                heroTitleLine1: "Perjalanan Nyaman",
                heroTitleLine2: "Pesan Tiket Aman",
                heroSubtitle: "Pusat Penjualan Tiket Bus, Travel, Pesawat & Kapal Laut Resmi dan Terpercaya di Kawunganten Cilacap"
            },
            paymentsInstruction: "PENTING: Dimohon untuk melakukan pembayaran sesuai total harga sebelum klik BOOKING, lalu sertakan bukti pembayaran saat chat WhatsApp.",
            payments: [
                { id: "mandiri", name: "Bank Mandiri", type: "bank", accountNumber: "1800013416526", accountName: "ISNU FADKHUL ROIS", isActive: true },
                { id: "seabank", name: "SeaBank", type: "bank", accountNumber: "901528007687", accountName: "ISNU FADKHUL ROIS", isActive: true },
                { id: "dana", name: "DANA", type: "ewallet", accountNumber: "082133607759", accountName: "ISNU FADKHUL ROIS", isActive: true },
                { id: "qris", name: "QRIS SCAN (Semua Bank / E-Wallet)", type: "qris", qrImage: "qris.webp", accountName: "AGEN DAMRI KAWUNGANTEN", isActive: true }
            ],
            facilities: DEFAULT_AGEN_FACILITIES,
            policy: {
                cancellationPolicy: "HADIR 30 MENIT SEBELUM PEMBERANGKATAN\nTIKET YANG SUDAH DIBOOKING TIDAK BISA DICANCEL MENDAK (MAX 1x24jam)",
                seatSelectionNotice: "Pemilihan kursi dilakukan oleh Admin Agen saat verifikasi pesanan. Nomor kursi resmi akan tertera pada E-Ticket Anda."
            },
            social: {
                facebook: "https://facebook.com",
                instagram: "https://instagram.com",
                tiktok: "https://tiktok.com",
                website: "agendamrikawunganten.net",
                copyrightText: "AGEN DAMRI KAWUNGANTEN. ALL RIGHTS RESERVED."
            }
        };
    }

    kontrolConfigData = JSON.parse(JSON.stringify(cfg));
    if (!kontrolConfigData.facilities || !Array.isArray(kontrolConfigData.facilities) || kontrolConfigData.facilities.length === 0) {
        kontrolConfigData.facilities = JSON.parse(JSON.stringify(DEFAULT_AGEN_FACILITIES));
    }

    // Subtab 1: Profil
    const elNama = document.getElementById('cfgNamaAgen');
    const elBrand = document.getElementById('cfgBrandName');
    const elTagline = document.getElementById('cfgTagline');
    const elDesc = document.getElementById('cfgDeskripsi');
    const elWa = document.getElementById('cfgWhatsappUtama');
    const elWaDisp = document.getElementById('cfgWhatsappDisplay');
    const elJam = document.getElementById('cfgJamLayanan');
    const elAlamat = document.getElementById('cfgAlamat');
    const elMaps = document.getElementById('cfgGoogleMapsUrl');

    if (elNama) elNama.value = kontrolConfigData.general?.namaAgen || kontrolConfigData.general?.agencyName || '';
    if (elBrand) elBrand.value = kontrolConfigData.general?.brandName || '';
    if (elTagline) elTagline.value = kontrolConfigData.general?.tagline || '';
    if (elDesc) elDesc.value = kontrolConfigData.general?.deskripsi || kontrolConfigData.general?.description || '';
    if (elWa) elWa.value = kontrolConfigData.general?.whatsappUtama || kontrolConfigData.general?.whatsapp || '';
    if (elWaDisp) elWaDisp.value = kontrolConfigData.general?.whatsappDisplay || '';
    if (elJam) elJam.value = kontrolConfigData.general?.jamLayanan || kontrolConfigData.general?.operatingHours || '';
    if (elAlamat) elAlamat.value = kontrolConfigData.general?.alamat || kontrolConfigData.general?.address || '';
    if (elMaps) elMaps.value = kontrolConfigData.general?.googleMapsUrl || '';

    // Subtab 2: Pembayaran
    const elCatatanBayar = document.getElementById('cfgCatatanPembayaran');
    if (elCatatanBayar) elCatatanBayar.value = kontrolConfigData.policy?.catatanPembayaran || kontrolConfigData.paymentsInstruction || '';
    renderKontrolPayments();

    // Subtab 3: Hero & Marquee
    const elMarqueeActive = document.getElementById('cfgRunningTextActive');
    const elMarqueeText = document.getElementById('cfgRunningText');
    const elHeroBadge = document.getElementById('cfgHeroBadge');
    const elHeroT1 = document.getElementById('cfgHeroTitle1');
    const elHeroT2 = document.getElementById('cfgHeroTitle2');
    const elHeroSub = document.getElementById('cfgHeroSubtitle');

    const isMarqActive = kontrolConfigData.general?.runningTextActive !== undefined ? !!kontrolConfigData.general.runningTextActive : (kontrolConfigData.hero?.marqueeActive !== undefined ? !!kontrolConfigData.hero.marqueeActive : true);
    if (elMarqueeActive) elMarqueeActive.checked = isMarqActive;
    if (elMarqueeText) elMarqueeText.value = kontrolConfigData.general?.runningText || kontrolConfigData.hero?.marqueeText || '';
    if (elHeroBadge) elHeroBadge.value = kontrolConfigData.hero?.badge || kontrolConfigData.hero?.heroBadge || '';
    if (elHeroT1) elHeroT1.value = kontrolConfigData.hero?.titleLine1 || kontrolConfigData.hero?.heroTitleLine1 || '';
    if (elHeroT2) elHeroT2.value = kontrolConfigData.hero?.titleLine2 || kontrolConfigData.hero?.heroTitleLine2 || '';
    if (elHeroSub) elHeroSub.value = kontrolConfigData.hero?.subtitle || kontrolConfigData.hero?.heroSubtitle || '';

    // Subtab 4: Kebijakan
    const elSyarat = document.getElementById('cfgSyaratKetentuan');
    if (elSyarat) elSyarat.value = kontrolConfigData.policy?.syaratKetentuan || kontrolConfigData.policy?.cancellationPolicy || '';

    // Subtab 5: Sosial Media & Footer
    const elFb = document.getElementById('cfgSocialFb');
    const elIg = document.getElementById('cfgSocialIg');
    const elTiktok = document.getElementById('cfgSocialTiktok');
    const elWeb = document.getElementById('cfgSocialWebsite');
    const elCopy = document.getElementById('cfgCopyright');

    if (elFb) elFb.value = kontrolConfigData.social?.facebook || '';
    if (elIg) elIg.value = kontrolConfigData.social?.instagram || '';
    if (elTiktok) elTiktok.value = kontrolConfigData.social?.tiktok || '';
    if (elWeb) elWeb.value = kontrolConfigData.social?.website || '';
    if (elCopy) elCopy.value = kontrolConfigData.social?.copyright || kontrolConfigData.social?.copyrightText || '';

    // Subtab 6: Fasilitas Agen
    if (!kontrolConfigData.facilities || !Array.isArray(kontrolConfigData.facilities) || kontrolConfigData.facilities.length === 0) {
        kontrolConfigData.facilities = JSON.parse(JSON.stringify(DEFAULT_AGEN_FACILITIES));
    }
    renderKontrolFacilities();
}

function renderKontrolPayments() {
    const container = document.getElementById('kontrolPaymentsContainer');
    if (!container || !kontrolConfigData || !kontrolConfigData.payments) return;

    container.innerHTML = kontrolConfigData.payments.map((p) => {
        const isQris = p.type === 'qris' || p.id === 'qris' || (p.name && p.name.toUpperCase().includes('QRIS'));
        const isActive = !!p.isActive;
        const pTitle = p.displayName || p.bankName || p.name;
        const pNoRek = p.nomorRekening || p.accountNumber || '';
        const pAtasNama = p.atasNama || p.accountName || '';
        const pQrImg = p.qrisImage || p.qrImage || 'qris.webp';

        let iconClass = 'fa-university text-blue-600';
        if (isQris) iconClass = 'fa-qrcode text-amber-500';
        else if (p.type === 'ewallet' || p.id === 'dana') iconClass = 'fa-wallet text-sky-500';

        return `
            <div class="bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border ${isActive ? 'border-amber-300 shadow-sm sm:shadow-md shadow-amber-500/5' : 'border-slate-200 opacity-75'} transition-all space-y-3.5 sm:space-y-4">
                <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div class="flex items-center gap-2.5 sm:gap-3">
                        <div class="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl ${isActive ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-400'} flex items-center justify-center text-base sm:text-lg font-black shrink-0">
                            <i class="fas ${iconClass}"></i>
                        </div>
                        <div>
                            <h4 class="font-black text-slate-800 text-xs sm:text-sm tracking-tight uppercase">${pTitle}</h4>
                            <span class="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider ${isQris ? 'text-amber-600' : 'text-slate-400'}">${isQris ? 'SCAN QRIS RESMI' : (p.type === 'ewallet' ? 'E-WALLET' : 'TRANSFER BANK')}</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 sm:gap-2">
                        <label class="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" class="sr-only peer" ${isActive ? 'checked' : ''} onchange="toggleKontrolPaymentStatus('${p.id}')">
                            <div class="w-10 sm:w-11 h-5 sm:h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 sm:after:h-5 after:w-4 sm:after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                        </label>
                        <span class="text-[9px] sm:text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">
                            ${isActive ? 'AKTIF' : 'NONAKTIF'}
                        </span>
                    </div>
                </div>

                ${isQris ? `
                    <div class="flex flex-col sm:flex-row items-center gap-3.5 bg-slate-50 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border border-slate-200">
                        <img src="${pQrImg}" alt="QRIS" class="w-20 h-20 sm:w-24 sm:h-24 object-contain rounded-xl border border-slate-200 bg-white p-1 shrink-0" onerror="this.src='qris.webp'">
                        <div class="flex-1 w-full space-y-2">
                            <div>
                                <label class="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Nama Usaha / Merchant (a.n) *</label>
                                <input type="text" value="${pAtasNama}" onchange="updateKontrolPaymentField('${p.id}', 'atasNama', this.value)" class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-amber-500" placeholder="Contoh: AGEN DAMRI KAWUNGANTEN">
                            </div>
                            <button type="button" onclick="openModalUploadQris()" class="w-full py-2 bg-amber-500 hover:bg-amber-600 text-slate-900 rounded-xl text-[10px] font-black uppercase tracking-wider shadow-xs transition-all flex items-center justify-center gap-1.5 active:scale-95">
                                <i class="fas fa-camera"></i> Ganti Gambar QRIS
                            </button>
                        </div>
                    </div>
                ` : `
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                        <div>
                            <label class="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Nomor Rekening / No. HP *</label>
                            <input type="text" value="${pNoRek}" onchange="updateKontrolPaymentField('${p.id}', 'nomorRekening', this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-amber-500 focus:bg-white" placeholder="Contoh: 1800013416526">
                        </div>
                        <div>
                            <label class="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Atas Nama (Pemilik) *</label>
                            <input type="text" value="${pAtasNama}" onchange="updateKontrolPaymentField('${p.id}', 'atasNama', this.value)" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-amber-500 focus:bg-white" placeholder="Contoh: ISNU FADKHUL ROIS">
                        </div>
                    </div>
                `}

                ${!['mandiri', 'seabank', 'dana', 'qris'].includes(p.id) ? `
                    <div class="flex justify-end pt-1">
                        <button type="button" onclick="deleteKontrolPaymentMethod('${p.id}')" class="text-xs font-bold text-red-500 hover:text-red-700 flex items-center gap-1">
                            <i class="fas fa-trash-alt"></i> Hapus Metode Ini
                        </button>
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

function toggleKontrolPaymentStatus(id) {
    if (!kontrolConfigData || !kontrolConfigData.payments) return;
    const p = kontrolConfigData.payments.find(item => item.id === id);
    if (p) {
        p.isActive = !p.isActive;
        renderKontrolPayments();
    }
}

function updateKontrolPaymentField(id, field, val) {
    if (!kontrolConfigData || !kontrolConfigData.payments) return;
    const p = kontrolConfigData.payments.find(item => item.id === id);
    if (p) {
        if (field === 'accountName' || field === 'atasNama') {
            p.atasNama = val;
            p.accountName = val;
        } else if (field === 'accountNumber' || field === 'nomorRekening') {
            p.nomorRekening = val;
            p.accountNumber = val;
        } else {
            p[field] = val;
        }
    }
}

async function addNewPaymentMethodPrompt() {
    if (!kontrolConfigData) return;
    if (typeof Swal !== 'undefined') {
        const { value: formValues } = await Swal.fire({
            title: 'Tambah Rekening / E-Wallet Baru',
            html: `
                <div class="text-left space-y-3 pt-2">
                    <div>
                        <label class="block text-xs font-bold text-slate-600 mb-1">Nama Bank / E-Wallet *</label>
                        <input id="swal-bank-name" class="swal2-input !m-0 !w-full !text-sm" placeholder="Contoh: Bank BCA / OVO / GoPay">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-slate-600 mb-1">Nomor Rekening / No. HP *</label>
                        <input id="swal-bank-num" class="swal2-input !m-0 !w-full !text-sm" placeholder="Contoh: 0123456789">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-slate-600 mb-1">Atas Nama (Pemilik Rekening) *</label>
                        <input id="swal-bank-owner" class="swal2-input !m-0 !w-full !text-sm" placeholder="Contoh: ISNU FADKHUL ROIS">
                    </div>
                </div>
            `,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Tambahkan',
            cancelButtonText: 'Batal',
            confirmButtonColor: '#8E2635',
            preConfirm: () => {
                const name = document.getElementById('swal-bank-name').value.trim();
                const num = document.getElementById('swal-bank-num').value.trim();
                const owner = document.getElementById('swal-bank-owner').value.trim();
                if (!name || !num || !owner) {
                    Swal.showValidationMessage('Semua kolom wajib diisi!');
                    return false;
                }
                return { name, num, owner };
            }
        });

        if (formValues) {
            const newId = 'custom_' + Date.now();
            kontrolConfigData.payments.push({
                id: newId,
                name: formValues.name,
                type: 'bank',
                accountNumber: formValues.num,
                accountName: formValues.owner,
                isActive: true
            });
            renderKontrolPayments();
            Swal.fire({
                icon: 'success',
                title: 'Ditambahkan',
                text: 'Metode ' + formValues.name + ' berhasil ditambahkan. Klik "Simpan Semua Perubahan" untuk mempublikasikan.',
                timer: 2000,
                showConfirmButton: false
            });
        }
    } else {
        const name = prompt('Masukkan Nama Bank / E-Wallet (misal: Bank BCA):');
        if (!name) return;
        const num = prompt('Masukkan Nomor Rekening / HP:');
        if (!num) return;
        const owner = prompt('Masukkan Atas Nama:');
        if (!owner) return;
        const newId = 'custom_' + Date.now();
        kontrolConfigData.payments.push({
            id: newId,
            name: name,
            type: 'bank',
            accountNumber: num,
            accountName: owner,
            isActive: true
        });
        renderKontrolPayments();
    }
}

function deleteKontrolPaymentMethod(id) {
    if (!kontrolConfigData || !kontrolConfigData.payments) return;
    if (confirm('Yakin ingin menghapus metode pembayaran ini?')) {
        kontrolConfigData.payments = kontrolConfigData.payments.filter(p => p.id !== id);
        renderKontrolPayments();
    }
}

// Modal QRIS
function openModalUploadQris() {
    const modal = document.getElementById('modalUploadQris');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const qrisObj = kontrolConfigData?.payments?.find(p => p.id === 'qris');
    const preview = document.getElementById('imgQrisPreview');
    if (preview && qrisObj?.qrImage) {
        preview.src = qrisObj.qrImage;
    }
}

function closeModalUploadQris() {
    const modal = document.getElementById('modalUploadQris');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function previewSelectedQris(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const preview = document.getElementById('imgQrisPreview');
            if (preview) preview.src = e.target.result;
        };
        reader.readAsDataURL(input.files[0]);
    }
}

async function submitUploadQris() {
    const fileInput = document.getElementById('inputQrisFile');
    if (!fileInput || !fileInput.files || !fileInput.files[0]) {
        alert('Pilih file gambar QRIS terlebih dahulu!');
        return;
    }

    const btn = document.getElementById('btnSubmitQris');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mengunggah...';
    }

    const formData = new FormData();
    formData.append('qris', fileInput.files[0]);
    formData.append('qrisImage', fileInput.files[0]);

    const headers = {};
    const token = localStorage.getItem('adminToken');
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
        const resp = await fetch('/api/upload-qris', {
            method: 'POST',
            headers: headers,
            body: formData
        });
        const res = await resp.json();
        if ((res.success || res.status === 'success') && res.url) {
            if (kontrolConfigData && kontrolConfigData.payments) {
                const qrisObj = kontrolConfigData.payments.find(p => p.id === 'qris');
                if (qrisObj) {
                    qrisObj.qrisImage = res.url;
                    qrisObj.qrImage = res.url;
                }
            }
            renderKontrolPayments();
            closeModalUploadQris();
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'success',
                    title: 'QRIS Diunggah',
                    text: 'Gambar QRIS baru berhasil diterapkan. Jangan lupa klik "Simpan Semua Perubahan"!',
                    timer: 2500,
                    showConfirmButton: false
                });
            } else {
                alert('Gambar QRIS baru berhasil diterapkan! Jangan lupa klik Simpan Semua Perubahan.');
            }
        } else {
            alert('Gagal mengunggah QRIS: ' + (res.error || 'Unknown error'));
        }
    } catch(err) {
        console.error(err);
        alert('Terjadi kesalahan saat mengunggah QRIS.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-cloud-upload-alt"></i> <span>Terapkan</span>';
        }
    }
}

// ==========================================
// KONTROL FASILITAS AGEN (SUBTAB 6)
// ==========================================
function renderKontrolFacilities() {
    const container = document.getElementById('kontrolFacilitiesContainer');
    const badge = document.getElementById('facCountBadge');
    if (!kontrolConfigData) return;

    if (!Array.isArray(kontrolConfigData.facilities)) {
        kontrolConfigData.facilities = [];
    }

    if (badge) {
        badge.innerText = `${kontrolConfigData.facilities.length} Fasilitas Tersedia`;
    }

    if (!container) return;

    if (kontrolConfigData.facilities.length === 0) {
        container.innerHTML = `
            <div class="col-span-full py-12 text-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
                <i class="fas fa-couch text-3xl text-slate-300 mb-2"></i>
                <p class="text-xs font-bold text-slate-500 uppercase tracking-wider">Belum ada fasilitas agen yang ditambahkan</p>
                <p class="text-[10px] text-slate-400 mt-1">Gunakan formulir di atas untuk menambahkan fasilitas pertama Anda.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = kontrolConfigData.facilities.map((f) => {
        const isActive = f.isActive !== false;
        const img = f.image || 'damri.webp';
        const tag = f.tag || 'Fasilitas';
        const title = f.title || '-';
        const desc = f.description || '-';

        return `
            <div class="bg-white rounded-2xl sm:rounded-3xl border ${isActive ? 'border-amber-300 shadow-xs sm:shadow-sm' : 'border-slate-200 opacity-60'} overflow-hidden flex flex-col transition-all">
                <div class="aspect-[16/10] overflow-hidden bg-slate-100 relative">
                    <img src="${img}" alt="${title}" class="w-full h-full object-cover" onerror="this.src='damri.webp'">
                    <span class="absolute top-2.5 left-2.5 bg-slate-900/85 backdrop-blur-xs text-amber-400 text-[9px] sm:text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider shadow-sm flex items-center gap-1">
                        <i class="fas fa-tag text-[8px]"></i> ${tag}
                    </span>
                    <span class="absolute top-2.5 right-2.5 text-[8px] sm:text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${isActive ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-200'}">
                        ${isActive ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                </div>
                <div class="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                        <h4 class="font-black text-slate-800 text-sm sm:text-base tracking-tight uppercase leading-snug line-clamp-1">${title}</h4>
                        <p class="text-[11px] sm:text-xs text-slate-500 font-medium mt-1 leading-relaxed line-clamp-2 sm:line-clamp-3">${desc}</p>
                    </div>
                    <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button type="button" onclick="toggleFacilityStatus('${f.id}')" class="px-2.5 py-1.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-wider transition-all ${isActive ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'}">
                            ${isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <div class="flex items-center gap-1.5">
                            <button type="button" onclick="editFacilityItem('${f.id}')" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 flex items-center justify-center text-xs transition-colors" title="Edit Fasilitas">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button type="button" onclick="deleteFacilityItem('${f.id}')" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 flex items-center justify-center text-xs transition-colors" title="Hapus Fasilitas">
                                <i class="fas fa-trash-alt"></i>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

async function handleFacilityFileSelect(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const statusEl = document.getElementById('facUploadStatus');
    const placeholder = document.getElementById('facUploadPlaceholder');
    const previewContainer = document.getElementById('facPreviewContainer');
    const previewImg = document.getElementById('facImagePreview');
    const hiddenUrl = document.getElementById('facImageUrl');

    const token = localStorage.getItem('adminToken');
    if (!token) {
        alert('Sesi admin berakhir, silakan login ulang');
        return;
    }

    if (statusEl) {
        statusEl.classList.remove('hidden');
        statusEl.innerHTML = '<i class="fas fa-spinner fa-spin text-amber-500"></i> Mengunggah foto ke server...';
    }

    const formData = new FormData();
    formData.append('image', file);

    try {
        const resp = await fetch('/api/upload-fasilitas', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer ' + token
            },
            body: formData
        });
        const res = await resp.json();
        if ((res.success || res.status === 'success') && res.url) {
            if (hiddenUrl) hiddenUrl.value = res.url;
            if (previewImg) previewImg.src = res.url;
            if (placeholder) placeholder.classList.add('hidden');
            if (previewContainer) previewContainer.classList.remove('hidden');
            if (statusEl) {
                statusEl.innerHTML = '<span class="text-emerald-600"><i class="fas fa-check-circle"></i> Foto berhasil diunggah!</span>';
            }
        } else {
            alert('Gagal mengunggah foto: ' + (res.message || 'Error server'));
            if (statusEl) statusEl.classList.add('hidden');
        }
    } catch (err) {
        console.error('Upload foto fasilitas gagal:', err);
        alert('Terjadi kesalahan jaringan saat mengunggah foto.');
        if (statusEl) statusEl.classList.add('hidden');
    }
}

async function saveFacilityItem() {
    if (!kontrolConfigData) return;
    if (!Array.isArray(kontrolConfigData.facilities)) {
        kontrolConfigData.facilities = [];
    }

    const editId = document.getElementById('facEditId')?.value.trim();
    const imageUrl = document.getElementById('facImageUrl')?.value.trim();
    const title = document.getElementById('facTitle')?.value.trim();
    const tag = document.getElementById('facTag')?.value.trim();
    const description = document.getElementById('facDescription')?.value.trim();

    if (!title) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'warning', title: 'Nama Fasilitas Kosong', text: 'Silakan isi nama fasilitas terlebih dahulu.' });
        } else {
            alert('Silakan isi nama fasilitas.');
        }
        return;
    }

    if (!imageUrl) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'warning', title: 'Foto Belum Diunggah', text: 'Silakan pilih dan unggah foto fasilitas terlebih dahulu.' });
        } else {
            alert('Silakan unggah foto fasilitas.');
        }
        return;
    }

    if (editId) {
        const item = kontrolConfigData.facilities.find(f => f.id === editId);
        if (item) {
            item.title = title;
            item.tag = tag || 'Fasilitas';
            item.description = description || '';
            item.image = imageUrl;
        }
    } else {
        const newItem = {
            id: 'fac-' + Date.now(),
            title: title,
            tag: tag || 'Fasilitas',
            description: description || '',
            image: imageUrl,
            isActive: true
        };
        kontrolConfigData.facilities.push(newItem);
    }

    renderKontrolFacilities();
    cancelEditFacility();

    await saveKontrolConfig();
}

function editFacilityItem(id) {
    if (!kontrolConfigData || !Array.isArray(kontrolConfigData.facilities)) return;
    const item = kontrolConfigData.facilities.find(f => f.id === id);
    if (!item) return;

    document.getElementById('facEditId').value = item.id;
    document.getElementById('facTitle').value = item.title || '';
    document.getElementById('facTag').value = item.tag || '';
    document.getElementById('facDescription').value = item.description || '';
    document.getElementById('facImageUrl').value = item.image || '';

    const previewImg = document.getElementById('facImagePreview');
    const placeholder = document.getElementById('facUploadPlaceholder');
    const previewContainer = document.getElementById('facPreviewContainer');
    const statusEl = document.getElementById('facUploadStatus');

    if (previewImg && item.image) {
        previewImg.src = item.image;
        if (placeholder) placeholder.classList.add('hidden');
        if (previewContainer) previewContainer.classList.remove('hidden');
    }
    if (statusEl) statusEl.classList.add('hidden');

    const formTitle = document.getElementById('formFacilityTitle');
    if (formTitle) {
        formTitle.innerHTML = '<i class="fas fa-edit text-amber-500"></i> Edit Fasilitas Agen';
    }
    const btnText = document.getElementById('btnSaveFacilityText');
    if (btnText) btnText.innerText = 'Simpan Perubahan';

    const btnCancel = document.getElementById('btnCancelFacility');
    if (btnCancel) btnCancel.classList.remove('hidden');

    document.getElementById('subtabKontrolFasilitas')?.scrollIntoView({ behavior: 'smooth' });
}

function cancelEditFacility() {
    const editId = document.getElementById('facEditId');
    if (editId) editId.value = '';
    const title = document.getElementById('facTitle');
    if (title) title.value = '';
    const tag = document.getElementById('facTag');
    if (tag) tag.value = '';
    const desc = document.getElementById('facDescription');
    if (desc) desc.value = '';
    const imgUrl = document.getElementById('facImageUrl');
    if (imgUrl) imgUrl.value = '';
    const fileInput = document.getElementById('facInputFile');
    if (fileInput) fileInput.value = '';

    const placeholder = document.getElementById('facUploadPlaceholder');
    const previewContainer = document.getElementById('facPreviewContainer');
    const statusEl = document.getElementById('facUploadStatus');
    if (placeholder) placeholder.classList.remove('hidden');
    if (previewContainer) previewContainer.classList.add('hidden');
    if (statusEl) statusEl.classList.add('hidden');

    const formTitle = document.getElementById('formFacilityTitle');
    if (formTitle) {
        formTitle.innerHTML = '<i class="fas fa-plus-circle text-amber-500"></i> Tambah Fasilitas Agen Baru';
    }
    const btnText = document.getElementById('btnSaveFacilityText');
    if (btnText) btnText.innerText = 'Tambah Fasilitas';

    const btnCancel = document.getElementById('btnCancelFacility');
    if (btnCancel) btnCancel.classList.add('hidden');
}

async function deleteFacilityItem(id) {
    if (!kontrolConfigData || !Array.isArray(kontrolConfigData.facilities)) return;

    const doDelete = async () => {
        kontrolConfigData.facilities = kontrolConfigData.facilities.filter(f => f.id !== id);
        renderKontrolFacilities();
        if (document.getElementById('facEditId')?.value === id) {
            cancelEditFacility();
        }
        await saveKontrolConfig();
    };

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: 'Hapus Fasilitas?',
            text: 'Fasilitas ini tidak akan ditampilkan lagi di halaman web.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: 'Ya, Hapus',
            cancelButtonText: 'Batal'
        }).then((result) => {
            if (result.isConfirmed) {
                doDelete();
            }
        });
    } else {
        if (confirm('Yakin ingin menghapus fasilitas ini?')) {
            doDelete();
        }
    }
}

async function toggleFacilityStatus(id) {
    if (!kontrolConfigData || !Array.isArray(kontrolConfigData.facilities)) return;
    const item = kontrolConfigData.facilities.find(f => f.id === id);
    if (!item) return;

    item.isActive = item.isActive === false ? true : false;
    renderKontrolFacilities();
    await saveKontrolConfig();
}

async function saveKontrolConfig() {
    if (!kontrolConfigData) return;

    // Collect profil
    kontrolConfigData.general = {
        namaAgen: document.getElementById('cfgNamaAgen')?.value.trim() || '',
        agencyName: document.getElementById('cfgNamaAgen')?.value.trim() || '',
        brandName: document.getElementById('cfgBrandName')?.value.trim() || '',
        tagline: document.getElementById('cfgTagline')?.value.trim() || '',
        deskripsi: document.getElementById('cfgDeskripsi')?.value.trim() || '',
        description: document.getElementById('cfgDeskripsi')?.value.trim() || '',
        alamat: document.getElementById('cfgAlamat')?.value.trim() || '',
        address: document.getElementById('cfgAlamat')?.value.trim() || '',
        googleMapsUrl: document.getElementById('cfgGoogleMapsUrl')?.value.trim() || '',
        whatsappUtama: document.getElementById('cfgWhatsappUtama')?.value.trim() || '',
        whatsapp: document.getElementById('cfgWhatsappUtama')?.value.trim() || '',
        whatsappDisplay: document.getElementById('cfgWhatsappDisplay')?.value.trim() || '',
        jamLayanan: document.getElementById('cfgJamLayanan')?.value.trim() || '',
        operatingHours: document.getElementById('cfgJamLayanan')?.value.trim() || '',
        runningText: document.getElementById('cfgRunningText')?.value.trim() || '',
        runningTextActive: !!document.getElementById('cfgRunningTextActive')?.checked
    };

    // Collect hero
    kontrolConfigData.hero = {
        badge: document.getElementById('cfgHeroBadge')?.value.trim() || '',
        heroBadge: document.getElementById('cfgHeroBadge')?.value.trim() || '',
        titleLine1: document.getElementById('cfgHeroTitle1')?.value.trim() || '',
        heroTitleLine1: document.getElementById('cfgHeroTitle1')?.value.trim() || '',
        titleLine2: document.getElementById('cfgHeroTitle2')?.value.trim() || '',
        heroTitleLine2: document.getElementById('cfgHeroTitle2')?.value.trim() || '',
        subtitle: document.getElementById('cfgHeroSubtitle')?.value.trim() || '',
        heroSubtitle: document.getElementById('cfgHeroSubtitle')?.value.trim() || '',
        marqueeActive: !!document.getElementById('cfgRunningTextActive')?.checked,
        marqueeText: document.getElementById('cfgRunningText')?.value.trim() || ''
    };

    // Collect payments note
    kontrolConfigData.paymentsInstruction = document.getElementById('cfgCatatanPembayaran')?.value.trim() || '';

    // Collect policy
    kontrolConfigData.policy = {
        catatanPembayaran: document.getElementById('cfgCatatanPembayaran')?.value.trim() || '',
        syaratKetentuan: document.getElementById('cfgSyaratKetentuan')?.value.trim() || '',
        cancellationPolicy: document.getElementById('cfgSyaratKetentuan')?.value.trim() || '',
        seatSelectionNotice: "Pemilihan kursi dilakukan oleh Admin Agen saat verifikasi pesanan. Nomor kursi resmi akan tertera pada E-Ticket Anda."
    };

    // Collect social
    kontrolConfigData.social = {
        facebook: document.getElementById('cfgSocialFb')?.value.trim() || '',
        instagram: document.getElementById('cfgSocialIg')?.value.trim() || '',
        tiktok: document.getElementById('cfgSocialTiktok')?.value.trim() || '',
        website: document.getElementById('cfgSocialWebsite')?.value.trim() || '',
        copyright: document.getElementById('cfgCopyright')?.value.trim() || '',
        copyrightText: document.getElementById('cfgCopyright')?.value.trim() || ''
    };

    const saveBtn = document.getElementById('btnSaveKontrol');
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> <span>Menyimpan...</span>';
    }

    try {
        const result = await postToSheets('saveSiteConfig', kontrolConfigData);
        if (result && (result.status === 'success' || result.success)) {
            localStorage.setItem('app_site_config', JSON.stringify(kontrolConfigData));
            if (typeof cachedSiteConfig !== 'undefined') {
                cachedSiteConfig = kontrolConfigData;
            }
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil Disimpan!',
                    text: 'Pengaturan KONTROL telah diperbarui dan langsung aktif di halaman website pelanggan.',
                    confirmButtonColor: '#8E2635',
                    confirmButtonText: 'Selesai'
                });
            } else {
                alert('Berhasil! Pengaturan website telah disimpan dan aktif.');
            }
        } else {
            alert('Gagal menyimpan: ' + (result?.message || result?.error || 'Koneksi bermasalah'));
        }
    } catch(err) {
        console.error(err);
        alert('Terjadi kesalahan saat menyimpan pengaturan KONTROL.');
    } finally {
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i class="fas fa-save"></i> <span>Simpan Perubahan</span>';
        }
    }
}

// Window bindings
if (typeof window !== 'undefined') {
    window.switchKontrolSubtab = switchKontrolSubtab;
    window.renderKontrol = renderKontrol;
    window.renderKontrolPayments = renderKontrolPayments;
    window.toggleKontrolPaymentStatus = toggleKontrolPaymentStatus;
    window.updateKontrolPaymentField = updateKontrolPaymentField;
    window.addNewPaymentMethodPrompt = addNewPaymentMethodPrompt;
    window.deleteKontrolPaymentMethod = deleteKontrolPaymentMethod;
    window.openModalUploadQris = openModalUploadQris;
    window.closeModalUploadQris = closeModalUploadQris;
    window.previewSelectedQris = previewSelectedQris;
    window.submitUploadQris = submitUploadQris;
    window.saveKontrolConfig = saveKontrolConfig;
    window.renderKontrolFacilities = renderKontrolFacilities;
    window.handleFacilityFileSelect = handleFacilityFileSelect;
    window.saveFacilityItem = saveFacilityItem;
    window.editFacilityItem = editFacilityItem;
    window.cancelEditFacility = cancelEditFacility;
    window.deleteFacilityItem = deleteFacilityItem;
    window.toggleFacilityStatus = toggleFacilityStatus;
}
