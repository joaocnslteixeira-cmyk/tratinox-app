const firebaseConfig = {
  apiKey: "AIzaSyAq4PSPyTjQ7EEnvWfd84nK7rCq5ieo0Mc",
  authDomain: "tratinox-app.firebaseapp.com",
  databaseURL: "https://tratinox-app-default-rtdb.europe-west1.firebasedatabase.app/",
  projectId: "tratinox-app",
  storageBucket: "tratinox-app.firebasestorage.app",
  messagingSenderId: "555344981046",
  appId: "1:555344981046:web:5adc9658f1e4dc06ec7c97",
  measurementId: "G-0EPYT54JD8"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}

let dbRef;
try {
    dbRef = firebase.database().ref('tratinox_producao_oficial');
} catch(e) {
    console.error("Firebase Realtime DB error", e);
}

const INITIAL_DATA = {
    users: [
        { username: 'joaoteixeira', password: 'joaoteixeira123', role: 'EDITOR', name: 'João Teixeira' },
        { username: 'carina', password: 'carina123', role: 'EDITOR', name: 'Carina' },
        { username: 'enc 123', password: 'enc456', role: 'VIEWER', name: 'Encarnação Loureiro' },
        { username: 'cristinaencarnacao', password: 'cristinaencarnacao123', role: 'VIEWER', name: 'Cristina Encarnação' },
        { username: 'monicaencarnacao', password: 'monicaencarnacao123', role: 'VIEWER', name: 'Mónica Encarnação' },
        { username: 'carlanunes', password: 'carlanunes123', role: 'VIEWER', name: 'Carla Nunes' }
    ],
    clientes: [],
    pecas: [],
    servicos: []
};

// --- PERSISTÊNCIA LOCAL ---
const LOCAL_KEY = 'tratinox_local_backup';

function loadLocalBackup() {
    try {
        const raw = localStorage.getItem(LOCAL_KEY);
        if(raw) return JSON.parse(raw);
    } catch(e) {}
    return null;
}

function saveLocalBackup(data) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(data)); } catch(e) {}
}

const localBackup = loadLocalBackup();
let localDB = localBackup || INITIAL_DATA;

let currentUser = JSON.parse(sessionStorage.getItem('currentUser')) || null;
let currentPage = sessionStorage.getItem('currentPage') || 'dashboard';
let prevPage = 'trabalhos-curso'; // página anterior para o botão voltar
let histCurrentPage = 1;
let histPageSize = 25;
let folhaCurrentFilter = 'ativos';
let folhaActiveServiceId = null;
let detalheNavIds = [];

if (dbRef) {
    const connectedRef = firebase.database().ref(".info/connected");
    connectedRef.on("value", (snap) => {
        if (snap.val() === true) {
            showToast("Nuvem Firebase Ativa ✅");
        } else {
            showToast("Offline ou Ligação Pendente ⏳");
        }
    });

    dbRef.on('value', (snapshot) => {
        const data = snapshot.val();
        if (!data) {
            const toWrite = loadLocalBackup() || INITIAL_DATA;
            dbRef.set(toWrite).catch(e => {});
        } else {
            localDB = data;
            localDB.users = INITIAL_DATA.users;
            localDB = fixPecasLegadas(localDB);
            saveLocalBackup(localDB);
            if (currentUser && currentPage !== 'detalhe-servico' && currentPage !== 'edicao' && !(currentPage === 'folha-producao' && folhaActiveServiceId)) refreshData(currentPage);
        }
    }, (error) => {
        showToast("AVISO: sem ligação à nuvem.");
        const backup = loadLocalBackup();
        if(backup) { localDB = backup; localDB.users = INITIAL_DATA.users; localDB = fixPecasLegadas(localDB); }
        if(currentUser && currentPage !== 'detalhe-servico' && currentPage !== 'edicao' && !(currentPage === 'folha-producao' && folhaActiveServiceId)) refreshData(currentPage);
    });
}

function fixPecasLegadas(db) {
    if (!db || !db.pecas) return db;
    let changed = false;
    db.pecas = db.pecas.map(p => {
        let pChanged = false;
        if (p.name && /^- ?/.test(p.name)) { p.name = p.name.replace(/^- ?/, '').trim(); pChanged = true; }
        if (p.ref && /^- ?/.test(p.ref)) { p.ref = p.ref.replace(/^- ?/, '').trim(); pChanged = true; }
        if (pChanged) changed = true;
        return p;
    });
    if (changed) { saveLocalBackup(db); if (dbRef) dbRef.set(db).catch(() => {}); }
    return db;
}

function getDB() { return localDB; }
function saveDB(data) {
    saveLocalBackup(data);
    if (dbRef) dbRef.set(data).catch(() => {});
}

window.resetSystem = function() {
    if(currentUser.username !== 'joaoteixeira') return showToast('Apenas o João Teixeira pode zerar o sistema.');
    const pass = prompt("DANGER: Digite 'APAGAR' para confirmar:");
    if(pass === 'APAGAR') {
        const db = getDB();
        db.pecas = []; db.clientes = []; db.servicos = [];
        saveDB(db); showToast('Sistema reiniciado!'); refreshData('dashboard');
    }
};

function showToast(msg) {
    const c = document.getElementById('toast-container');
    if(!c) return;
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    c.appendChild(t); setTimeout(() => t.remove(), 3000);
}

const switchPage = (id) => {
    currentPage = id;
    sessionStorage.setItem('currentPage', id);
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));
    const pg = document.getElementById(`page-${id}`);
    if(pg) pg.classList.add('active');
    const nl = document.querySelector(`.nav-links li[data-target="${id}"]`);
    if(nl) nl.classList.add('active');
    // Fechar menu gaveta no mobile/tablet se estiver aberto
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if(sidebar) sidebar.classList.remove('mobile-open');
    if(overlay) overlay.classList.remove('active');
    refreshData(id);
};

window.toggleSidebar = function() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if(sidebar) sidebar.classList.toggle('mobile-open');
    if(overlay) overlay.classList.toggle('active');
};

function enforceRoles() {
    const isE = currentUser.role === 'EDITOR';
    const isJoao = currentUser.username === 'joaoteixeira';
    const isAdmin = isJoao || currentUser.username === 'carina';
    document.querySelectorAll('.editor-only').forEach(el => {
        el.style.display = isE ? '' : 'none';
        if(['INPUT','SELECT','TEXTAREA'].includes(el.tagName)) el.disabled = !isE;
    });
    document.querySelectorAll('.joao-only').forEach(el => el.style.display = isJoao ? '' : 'none');
    document.querySelectorAll('.admin-only').forEach(el => el.style.display = isAdmin ? '' : 'none');
}

function refreshData(id) {
    const db = getDB();
    if(id === 'dashboard') {
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('stat-curso').textContent = (db.servicos || []).filter(s => s.status === 'Em Curso').length;
        document.getElementById('stat-hoje').textContent = (db.servicos || []).filter(s => s.dataEntrada === today).length;
        document.getElementById('stat-concluidos').textContent = (db.servicos || []).filter(s => s.status === 'Concluído' && s.dataReal === today).length;
        
        const dlClientes = document.getElementById('dl-clientes');
        if(dlClientes) {
            dlClientes.innerHTML = '';
            [...(db.clientes || [])].sort((a,b) => a.name.localeCompare(b.name)).forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.name;
                dlClientes.appendChild(opt);
            });
        }

        const tMonitor = document.getElementById('table-monitor');
        if(tMonitor) {
            tMonitor.innerHTML = '';
            const emCurso = (db.servicos || []).filter(s => s.status === 'Em Curso');
            emCurso.forEach(s => {
                const p = (db.pecas || []).find(x => x.id === s.partId);
                const c = (db.clientes || []).find(x => x.id === s.clienteId);
                const decapStr = p ? (p.decap ? `${p.decap} <small>(${p.decapTempo || '-'})</small>` : '-') : '-';
                const electroStr = p ? (p.electro ? `${p.electro} <small>(${p.electroTempo || '-'})</small>` : '-') : '-';
                const passivStr = p ? (p.passiv ? `${p.passiv} <small>(${p.passivTempo || '-'})</small>` : '-') : '-';
                tMonitor.innerHTML += `<tr><td><strong>${p ? p.name : '-'}</strong></td><td>${c ? c.name : '-'}</td><td style="color:#555;">${decapStr}</td><td style="color:var(--primary); font-weight:600; background: rgba(59,130,246,0.05);">${electroStr}</td><td style="color:#555;">${passivStr}</td></tr>`;
            });
            if(!emCurso.length) tMonitor.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:3rem; color:var(--text-muted);">Sem trabalhos para visualização no monitor de produção.</td></tr>';
        }
    }
    if(id === 'trabalhos-curso') {
        const tbody = document.getElementById('table-trabalhos');
        tbody.innerHTML = '';
        const today = new Date().toISOString().split('T')[0];
        // Mostrar Em Curso E Pendente
        const ativos = (db.servicos || []).filter(s => s.status === 'Em Curso' || s.status === 'Pendente');
        const grouped = {};
        ativos.forEach(s => {
            if(!grouped[s.clienteId]) grouped[s.clienteId] = [];
            grouped[s.clienteId].push(s);
        });
        const clientIds = Object.keys(grouped).sort((a, b) => {
            const cA = (db.clientes || []).find(x => x.id === parseInt(a));
            const cB = (db.clientes || []).find(x => x.id === parseInt(b));
            return (cA ? cA.name : '').localeCompare(cB ? cB.name : '');
        });
        clientIds.forEach(cid => {
            const client = (db.clientes || []).find(x => x.id === parseInt(cid));
            const services = grouped[cid];
            const headerRow = document.createElement('tr');
            headerRow.className = 'client-group-header';
            headerRow.innerHTML = `<td colspan="11"><i class="fa-solid fa-chevron-right"></i> ${client ? client.name : 'Cliente Desconhecido'} <span class="badge">${services.length}</span></td>`;
            headerRow.onclick = () => {
                const isExpanded = headerRow.classList.toggle('expanded');
                const workRows = tbody.querySelectorAll(`.work-of-client-${cid}`);
                workRows.forEach(r => r.classList.toggle('work-row-hidden', !isExpanded));
                headerRow.querySelector('i').className = isExpanded ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right';
            };
            tbody.appendChild(headerRow);
            services.forEach(s => {
                const p = (db.pecas || []).find(x => x.id === s.partId);
                const isLate = s.dataPrevista < today;
                const obsIcon = s.observacoes ? `<i class="fa-solid fa-comment-dots" title="Tem observações" style="color:#f59e0b;margin-left:4px;"></i>` : '';
                const isPendente = s.status === 'Pendente';
                const isEmCurso = s.status === 'Em Curso';
                // Cor de fundo da linha
                const rowBg = isPendente
                    ? 'background: rgba(245,158,11,0.08); border-left: 3px solid #f59e0b;'
                    : 'background: rgba(16,185,129,0.08); border-left: 3px solid #10b981;';
                // Badge de estado
                const estadoBadge = isPendente
                    ? `<span class="badge" style="background:rgba(245,158,11,0.2);color:#b45309;font-weight:700;"><i class="fa-solid fa-hourglass-half"></i> Aguardar Produção</span>`
                    : `<span class="badge" style="background:rgba(16,185,129,0.2);color:#065f46;font-weight:700;"><i class="fa-solid fa-play"></i> Em Curso</span>`;
                // Checkbox foto na lista
                const fotoChecked = s.foto ? 'checked' : '';
                const fotoCell = `<td style="text-align:center;" onclick="event.stopPropagation()"><label class="foto-mini-check" title="${s.foto ? 'Foto tirada' : 'Sem foto'}">
                    <input type="checkbox" ${fotoChecked} onchange="toggleFotoLista(${s.id}, this)">
                    <span>${s.foto ? '<i class="fa-solid fa-circle-check" style="color:#10b981;font-size:1.2rem;"></i>' : '<i class="fa-regular fa-circle" style="color:#ccc;font-size:1.2rem;"></i>'}</span>
                </label></td>`;

                // Badge de trabalhador atribuído
                let trabBadge = '<span style="color:#94a3b8;font-size:0.8rem;font-style:italic;">-</span>';
                if(s.trabalhador === 'Nuno') {
                    trabBadge = `<span class="badge" style="background:rgba(37,99,235,0.15);color:#2563eb;font-weight:700;"><i class="fa-solid fa-user"></i> Nuno</span>`;
                } else if(s.trabalhador === 'Marcele') {
                    trabBadge = `<span class="badge" style="background:rgba(168,85,247,0.15);color:#a855f7;font-weight:700;"><i class="fa-solid fa-user"></i> Marcele</span>`;
                } else if(s.trabalhador === 'Cris') {
                    trabBadge = `<span class="badge" style="background:rgba(16,185,129,0.15);color:#10b981;font-weight:700;"><i class="fa-solid fa-user"></i> Cris</span>`;
                }

                const tr = document.createElement('tr');
                tr.className = `clickable-row work-of-client-${cid} work-row-hidden`;
                tr.setAttribute('style', rowBg);
                tr.onclick = () => verServico(s.id);
                tr.innerHTML = `<td></td><td>${s.guia}${obsIcon}</td><td style="font-size:0.85rem;color:#64748b;">${p ? (p.ref || '-') : '-'}</td><td>${p ? p.name : '-'}</td><td>${s.qty}</td><td>${s.dataEntrada}</td><td>${s.dataPrevista}</td><td>${trabBadge}</td><td>${estadoBadge}</td>${fotoCell}<td style="display:flex;gap:6px;flex-wrap:wrap;" onclick="event.stopPropagation()"><button class="btn small-btn editor-only" style="background:#475569;color:white;" onclick="abrirEdicao(${s.id})"><i class="fa-solid fa-pen-to-square"></i></button>${isPendente ? `<button class="btn small-btn editor-only" style="background:#f59e0b;color:white;" title="Mover para Em Curso" onclick="iniciarServico(${s.id})"><i class="fa-solid fa-play"></i> Iniciar</button>` : `<button class="btn small-btn primary-btn editor-only" onclick="concluirServico(${s.id})"><i class="fa-solid fa-check"></i></button>`}</td>`;
                tbody.appendChild(tr);
            });
        });
        if(!ativos.length) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding:3rem; color:var(--text-muted);">Sem trabalhos em curso.</td></tr>';
        enforceRoles();
    }
    if(id === 'historico') {
        const tbody = document.getElementById('table-historico');
        const filterSelect = document.getElementById('history-filter-cliente');
        if(filterSelect) {
            const currentVal = filterSelect.value;
            const histClients = (db.clientes || []).filter(c => (db.servicos || []).some(s => s.status === 'Concluído' && s.clienteId === c.id)).sort((a,b) => String(a.name || '').localeCompare(String(b.name || '')));
            filterSelect.innerHTML = '<option value="all">Todos os Clientes</option>';
            histClients.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.id;
                opt.textContent = c.name;
                filterSelect.appendChild(opt);
            });
            filterSelect.value = [...filterSelect.options].some(o => o.value === currentVal) ? currentVal : 'all';
        }
        const filterVal = filterSelect ? filterSelect.value : 'all';
        tbody.innerHTML = '';
        let servicosMostrados = (db.servicos || []).filter(s => s.status === 'Concluído');
        if(filterVal !== 'all') {
            const cid = parseInt(filterVal);
            servicosMostrados = servicosMostrados.filter(s => s.clienteId === cid);
        }
        // Ordenar do mais recente para o mais antigo (por dataReal, depois dataEntrada, depois id)
        servicosMostrados.sort((a, b) => {
            const dateA = a.dataReal || a.dataEntrada || '';
            const dateB = b.dataReal || b.dataEntrada || '';
            if (dateB !== dateA) return dateB.localeCompare(dateA);
            return (Number(b.id) || 0) - (Number(a.id) || 0);
        });

        const pageSizeSelect = document.getElementById('history-page-size');
        if (pageSizeSelect) {
            const parsedSize = parseInt(pageSizeSelect.value);
            if (!isNaN(parsedSize) && parsedSize > 0) histPageSize = parsedSize;
        }
        const totalItems = servicosMostrados.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / histPageSize));
        if (histCurrentPage > totalPages) histCurrentPage = totalPages;
        if (histCurrentPage < 1) histCurrentPage = 1;
        const startIdx = (histCurrentPage - 1) * histPageSize;
        const endIdx = Math.min(startIdx + histPageSize, totalItems);
        const servicosPagina = servicosMostrados.slice(startIdx, endIdx);

        const pecasMap = new Map((db.pecas || []).map(x => [x.id, x]));
        const clientesMap = new Map((db.clientes || []).map(x => [x.id, x]));
        const histRows = [];
        servicosPagina.forEach(s => {
            const p = pecasMap.get(s.partId);
            const c = clientesMap.get(s.clienteId);
            const isLate = s.dataPrevista < s.dataReal;
            histRows.push(`<tr style="cursor:pointer;" onclick="verServico(${s.id})"><td>${c?c.name:'-'}</td><td>${s.guia}</td><td>${p?p.name:'-'}</td><td>${s.qty}</td><td>${s.dataEntrada}</td><td>${s.dataReal}</td><td><span class="badge ${isLate?'danger':'success'}">${isLate?'NÃO CUMPRIU':'NO PRAZO'}</span></td><td onclick="event.stopPropagation()" style="display:flex;gap:6px;"><button class="btn small-btn admin-only" onclick="abrirEdicao(${s.id})" title="Editar Registo" style="background-color:#475569;color:white;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;"><i class="fa-solid fa-pen-to-square"></i></button><button class="btn small-btn admin-only" onclick="reabrirServico(${s.id})" title="Retomar Produção" style="background-color:#f59e0b;color:white;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;"><i class="fa-solid fa-rotate-left"></i></button><button class="btn small-btn danger-btn editor-only" onclick="eliminarHistorico(${s.id})" style="background-color:#e74c3c;color:white;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;"><i class="fa-solid fa-trash"></i></button></td></tr>`);
        });
        tbody.innerHTML = histRows.join('');
        if(!servicosMostrados.length) tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:2rem; color: #888;">Nenhum registo encontrado para este filtro.</td></tr>';
        renderHistPagination(totalItems, totalPages, startIdx, endIdx);
        enforceRoles();
    }
    if(id === 'pecas') {
        const sCliente = document.getElementById('np-cliente');
        if(sCliente) sCliente.innerHTML = (db.clientes || []).map(c => `<option value="${c.id}">${c.name}</option>`).join('');
        const tbody = document.getElementById('table-pecas');
        tbody.innerHTML = '';
        (db.pecas || []).forEach(p => {
            const c = (db.clientes || []).find(x => x.id === p.clienteId);
            tbody.innerHTML += `<tr><td>${p.ref}</td><td>${p.refInterna||'-'}</td><td>${p.name}</td><td>${c?c.name:'-'}</td><td>${p.peso} kg</td><td>${p.ciclo||'0'}</td><td class="joao-only"><button class="btn small-btn danger-btn" onclick="eliminarPeca(${p.id})"><i class="fa-solid fa-trash"></i></button></td></tr>`;
        });
    }
    if(id === 'clientes') {
        const tbody = document.getElementById('table-clientes');
        tbody.innerHTML = '';
        (db.clientes || []).forEach(c => {
            const pecas = (db.pecas || []).filter(p => p.clienteId === c.id).length;
            const emCurso = (db.servicos || []).filter(s => s.clienteId === c.id && s.status === 'Em Curso').length;
            const concluidos = (db.servicos || []).filter(s => s.clienteId === c.id && s.status === 'Concluído').length;
            tbody.innerHTML += `<tr style="cursor:pointer;" onclick="abrirCliente(${c.id})"><td><strong>${c.name}</strong></td><td><span class="badge" style="background:rgba(59,130,246,0.15);color:#3b82f6;">${pecas}</span></td><td><span class="badge" style="background:rgba(168,85,247,0.15);color:#a855f7;">${emCurso}</span></td><td><span class="badge" style="background:rgba(16,185,129,0.15);color:#10b981;">${concluidos}</span></td><td onclick="event.stopPropagation()"><button class="btn small-btn editor-only" style="background:#e74c3c;color:white;" onclick="eliminarCliente(${c.id})"><i class="fa-solid fa-trash"></i></button></td></tr>`;
        });
        if(!(db.clientes || []).length) tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">Nenhum cliente registado ainda.</td></tr>';
        enforceRoles();
    }
    if(id === 'planeamento') {
        renderPlaneamento();
    }
    if(id === 'folha-producao') {
        if (folhaActiveServiceId) {
            abrirFolhaProducao(folhaActiveServiceId);
        } else {
            folhaVoltarLista();
        }
    }
    if(id === 'exportar-excel') {
        renderExportPage();
    }
}

window.histResetAndRefresh = function() {
    histCurrentPage = 1;
    refreshData('historico');
};

window.histMudarTamanhoPagina = function(val) {
    const n = parseInt(val);
    if (!isNaN(n) && n > 0) histPageSize = n;
    histCurrentPage = 1;
    refreshData('historico');
};

window.histMudarPagina = function(page) {
    histCurrentPage = page;
    refreshData('historico');
    const pc = document.querySelector('.page-content');
    if (pc) pc.scrollTo({ top: 0, behavior: 'smooth' });
};

function renderHistPagination(totalItems, totalPages, startIdx, endIdx) {
    const container = document.getElementById('history-pagination');
    if (!container) return;
    if (!totalItems) {
        container.innerHTML = '';
        return;
    }

    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages || (p >= histCurrentPage - 1 && p <= histCurrentPage + 1)) {
            pages.push(p);
        } else if (pages[pages.length - 1] !== '...') {
            pages.push('...');
        }
    }

    const buttonsHtml = pages.map(p => {
        if (p === '...') return '<span class="pagination-ellipsis">...</span>';
        return `<button class="page-btn ${p === histCurrentPage ? 'active' : ''}" onclick="histMudarPagina(${p})">${p}</button>`;
    }).join('');

    container.innerHTML = `
        <div class="pagination-info">A mostrar <strong>${startIdx + 1}–${endIdx}</strong> de <strong>${totalItems}</strong> registos</div>
        <div class="pagination-controls">
            <button class="page-btn" onclick="histMudarPagina(${histCurrentPage - 1})" ${histCurrentPage <= 1 ? 'disabled' : ''} title="Página Anterior"><i class="fa-solid fa-chevron-left"></i></button>
            ${buttonsHtml}
            <button class="page-btn" onclick="histMudarPagina(${histCurrentPage + 1})" ${histCurrentPage >= totalPages ? 'disabled' : ''} title="Próxima Página"><i class="fa-solid fa-chevron-right"></i></button>
        </div>
    `;
}

window.concluirServico = function(id) {
    if(currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === id);
    if(s) {
        s.status = 'Concluído'; s.dataReal = new Date().toISOString().split('T')[0];
        saveDB(db); showToast('Serviço concluído!');
        if(currentPage === 'trabalhos-curso') refreshData('trabalhos-curso');
    }
};

window.iniciarServico = function(id) {
    if(currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === id);
    if(s) {
        s.status = 'Em Curso';
        saveDB(db);
        showToast('▶️ Serviço iniciado! A peça está agora em produção.');
        refreshData('trabalhos-curso');
    }
};

window.reabrirServico = function(id) {
    if(currentUser.username !== 'joaoteixeira' && currentUser.username !== 'carina') return showToast('Apenas administradores.');
    if(!confirm("Retomar trabalho?")) return;
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === id);
    if(s) { s.status = 'Em Curso'; s.dataReal = null; saveDB(db); showToast('Retomado!'); refreshData(currentPage); }
};

window.eliminarHistorico = function(id) {
    if(currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    if(!confirm("Eliminar definitivamente?")) return;
    const db = getDB();
    if(db.servicos) { db.servicos = db.servicos.filter(x => x.id !== id); saveDB(db); showToast('Apagado!'); if(currentPage === 'historico') refreshData('historico'); }
};

function buildDetalheNavList(sourcePage, currentServico, db) {
    const servicos = db.servicos || [];
    const clientes = db.clientes || [];
    let ids = [];

    if (sourcePage === 'trabalhos-curso') {
        const ativos = servicos.filter(x => x.status === 'Em Curso' || x.status === 'Pendente');
        const grouped = {};
        ativos.forEach(x => {
            if (!grouped[x.clienteId]) grouped[x.clienteId] = [];
            grouped[x.clienteId].push(x);
        });
        const clientIds = Object.keys(grouped).sort((a, b) => {
            const cA = clientes.find(c => c.id === parseInt(a));
            const cB = clientes.find(c => c.id === parseInt(b));
            return (cA ? cA.name : '').localeCompare(cB ? cB.name : '');
        });
        ids = clientIds.flatMap(cid => grouped[cid].map(x => x.id));
    } else if (sourcePage === 'historico') {
        const filterSelect = document.getElementById('history-filter-cliente');
        const filterVal = filterSelect ? filterSelect.value : 'all';
        let list = servicos.filter(x => x.status === 'Concluído');
        if (filterVal !== 'all') {
            const cid = parseInt(filterVal);
            list = list.filter(x => x.clienteId === cid);
        }
        list.sort((a, b) => {
            const dateA = a.dataReal || a.dataEntrada || '';
            const dateB = b.dataReal || b.dataEntrada || '';
            if (dateB !== dateA) return dateB.localeCompare(dateA);
            return (Number(b.id) || 0) - (Number(a.id) || 0);
        });
        ids = list.map(x => x.id);
    } else if (sourcePage === 'cliente-detalhe' && currentServico) {
        if (currentServico.status === 'Concluído') {
            ids = servicos.filter(x => x.clienteId === currentServico.clienteId && x.status === 'Concluído').map(x => x.id);
        } else {
            ids = servicos.filter(x => x.clienteId === currentServico.clienteId && x.status === 'Em Curso').map(x => x.id);
        }
    } else if (sourcePage === 'planeamento') {
        const ativos = servicos.filter(x => x.status === 'Em Curso' || x.status === 'Pendente');
        ids = ativos.map(x => x.id);
    }

    if (!ids.includes(currentServico.id)) {
        ids = [currentServico.id];
    }
    return ids;
}

function updateDetalheNavUI() {
    const posEl = document.getElementById('dv-nav-pos');
    const prevBtn = document.getElementById('dv-prev-btn');
    const nextBtn = document.getElementById('dv-next-btn');
    const idx = detalheNavIds.indexOf(window.currentViewingServicoId);
    const total = detalheNavIds.length || 1;
    const pos = idx >= 0 ? idx + 1 : 1;
    if (posEl) posEl.textContent = `${pos} / ${total}`;
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx < 0 || idx >= total - 1;
}

window.navegarServicoDetalhe = function(offset) {
    if (!detalheNavIds.length) return;
    const idx = detalheNavIds.indexOf(window.currentViewingServicoId);
    if (idx < 0) return;
    const targetIdx = idx + offset;
    if (targetIdx < 0 || targetIdx >= detalheNavIds.length) return;
    verServico(detalheNavIds[targetIdx]);
    const pc = document.querySelector('.page-content');
    if (pc) pc.scrollTo(0, 0);
};

window.verServico = function(servicoId) {
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === servicoId);
    if(!s) return;
    const p = (db.pecas || []).find(x => x.id === s.partId);
    const c = (db.clientes || []).find(x => x.id === s.clienteId);
    document.getElementById('dv-cliente').value = c ? c.name : '-';
    document.getElementById('dv-guia').value = s.guia || '';
    document.getElementById('dv-qty').value = s.qty || '';
    document.getElementById('dv-entrada').value = s.dataEntrada || '';
    document.getElementById('dv-entrega').value = s.dataReal || '-';
    document.getElementById('dv-estado').value = s.status || '';
    const trabEl = document.getElementById('dv-trabalhador');
    if(trabEl) trabEl.value = s.trabalhador || 'Por Atribuir';
    const planDiaEl = document.getElementById('dv-data-planeada');
    if(planDiaEl) planDiaEl.value = s.dataPlaneada || '-';
    document.getElementById('dv-observacoes').value = s.observacoes || '';

    document.getElementById('dv-ref').value = p ? (p.ref || '') : '';
    document.getElementById('dv-ref-interna').value = p ? (p.refInterna || '') : '';
    document.getElementById('dv-nome').value = p ? (p.name || '') : '';
    document.getElementById('dv-peso').value = (p && p.peso) ? p.peso + ' kg' : '';
    document.getElementById('dv-ciclo').value = p ? (p.ciclo || '') : '';
    document.getElementById('dv-potencia').value = (p && p.potencia) ? p.potencia + ' A' : '';
    document.getElementById('dv-tipo-inox').value = p ? (p.tipoInox || '') : '';
    document.getElementById('dv-comprimento').value = p ? (p.comprimento || '') : '';
    document.getElementById('dv-altura').value = p ? (p.altura || '') : '';
    document.getElementById('dv-largura').value = p ? (p.largura || '') : '';
    document.getElementById('dv-diametro').value = p ? (p.diametro || '') : '';
    document.getElementById('dv-dm2').value = p ? (p.dm2 || '') : '';
    document.getElementById('dv-deseng').value = p ? (p.deseng || '') : '';
    document.getElementById('dv-deseng-tempo').value = p ? (p.desengTempo || '') : '';
    document.getElementById('dv-decap').value = p ? (p.decap || '') : '';
    document.getElementById('dv-decap-tempo').value = p ? (p.decapTempo || '') : '';
    document.getElementById('dv-electro').value = p ? (p.electro || '') : '';
    document.getElementById('dv-electro-tempo').value = p ? (p.electroTempo || '') : '';
    document.getElementById('dv-passiv').value = p ? (p.passiv || '') : '';
    document.getElementById('dv-passiv-tempo').value = p ? (p.passivTempo || '') : '';

    // Carregar estado da foto
    const fotoCheck = document.getElementById('dv-foto');
    const fotoBadge = document.getElementById('dv-foto-badge');
    if (fotoCheck) {
        fotoCheck.checked = !!s.foto;
        fotoCheck.dataset.servicoId = s.id;
    }
    if (fotoBadge) {
        fotoBadge.textContent = s.foto ? '✅ Foto Registada' : '';
        fotoBadge.style.color = '#10b981';
        fotoBadge.style.fontWeight = '700';
    }
    window.currentViewingServicoId = s.id;
    if (currentPage !== 'detalhe-servico') {
        prevPage = currentPage || 'trabalhos-curso';
        detalheNavIds = buildDetalheNavList(prevPage, s, db);
    } else if (!detalheNavIds.includes(s.id)) {
        detalheNavIds = [s.id];
    }
    updateDetalheNavUI();
    switchPage('detalhe-servico');
};

window.abrirEdicaoAtual = function() {
    if (window.currentViewingServicoId) {
        abrirEdicao(window.currentViewingServicoId);
    }
};

window.voltarDetalhe = function() {
    switchPage(prevPage || 'trabalhos-curso');
};

window.eliminarCliente = function(id) {
    if(currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    const db = getDB();
    const c = (db.clientes || []).find(x => x.id === id);
    if((db.servicos || []).some(s => s.clienteId === id && s.status === 'Em Curso')) return showToast('Cliente tem trabalhos em curso!');
    if(!confirm(`Eliminar ${c?.name}?`)) return;
    db.clientes = (db.clientes || []).filter(x => x.id !== id);
    saveDB(db); showToast('Eliminado!'); refreshData('clientes');
};

window.eliminarPeca = function(id) {
    if(currentUser.username !== 'joaoteixeira') return showToast('Admin apenas.');
    const db = getDB();
    if((db.servicos || []).some(s => s.partId === id && s.status === 'Em Curso')) return showToast('Peça em curso!');
    if(!confirm("Eliminar peça?")) return;
    db.pecas = (db.pecas || []).filter(x => x.id !== id);
    saveDB(db); showToast('Eliminada!'); refreshData('pecas');
};

window.abrirCliente = function(clienteId) {
    const db = getDB();
    const c = (db.clientes || []).find(x => x.id === clienteId);
    if(!c) return;
    document.getElementById('cliente-detalhe-nome').textContent = c.name;
    const pecas = (db.pecas || []).filter(p => p.clienteId === clienteId);
    const servicosCurso = (db.servicos || []).filter(s => s.clienteId === clienteId && s.status === 'Em Curso');
    const servicosHist = (db.servicos || []).filter(s => s.clienteId === clienteId && s.status === 'Concluído');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('cd-stat-pecas').textContent = pecas.length;
    document.getElementById('cd-stat-curso').textContent = servicosCurso.length;
    document.getElementById('cd-stat-historico').textContent = servicosHist.length;
    const tbodyCurso = document.getElementById('cd-table-curso');
    tbodyCurso.innerHTML = '';
    servicosCurso.forEach(s => {
        const p = pecas.find(x => x.id === s.partId);
        const isLate = s.dataPrevista < today;
        tbodyCurso.innerHTML += `<tr style="cursor:pointer;" onclick="verServico(${s.id})"><td>${s.guia}</td><td>${p?p.name:'-'}</td><td>${s.qty}</td><td>${s.dataEntrada}</td><td>${s.dataPrevista}</td><td><span class="badge ${isLate?'danger':'success'}">${isLate?'NÃO CUMPRIU':'NO PRAZO'}</span></td></tr>`;
    });
    const tbodyHist = document.getElementById('cd-table-historico');
    tbodyHist.innerHTML = '';
    servicosHist.forEach(s => {
        const p = pecas.find(x => x.id === s.partId);
        const isLate = s.dataPrevista < s.dataReal;
        tbodyHist.innerHTML += `<tr style="cursor:pointer;" onclick="verServico(${s.id})"><td>${s.guia}</td><td>${p?p.name:'-'}</td><td>${s.qty}</td><td>${s.dataEntrada}</td><td>${s.dataReal || '-'}</td><td><span class="badge ${isLate?'danger':'success'}">${isLate?'NÃO CUMPRIU':'NO PRAZO'}</span></td><td><button class="btn small-btn admin-only" onclick="abrirEdicao(${s.id})"><i class="fa-solid fa-pen-to-square"></i></button></td></tr>`;
    });
    switchPage('cliente-detalhe'); enforceRoles();
};

window.abrirEdicao = function(servicoId) {
    if(currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === servicoId);
    if(!s) return;
    if (s.status === 'Concluído' && currentUser.username !== 'joaoteixeira' && currentUser.username !== 'carina') return showToast('Admin apenas.');
    const p = (db.pecas || []).find(x => x.id === s.partId);
    if (currentPage === 'detalhe-servico') { if (!prevPage || prevPage === 'detalhe-servico' || prevPage === 'edicao') prevPage = 'trabalhos-curso'; }
    else prevPage = currentPage !== 'edicao' ? currentPage : 'trabalhos-curso';
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val != null ? val : '';
    };

    setVal('ed-servico-id', servicoId);
    setVal('ed-peca-id', s.partId);
    const sCliente = document.getElementById('ed-cliente');
    if(sCliente) { sCliente.innerHTML = (db.clientes || []).map(c => `<option value="${c.id}">${c.name}</option>`).join(''); sCliente.value = s.clienteId; }
    setVal('ed-guia', s.guia);
    setVal('ed-data-entrada', s.dataEntrada);
    setVal('ed-data-prevista', s.dataPrevista);
    setVal('ed-trabalhador', s.trabalhador || '');
    setVal('ed-data-planeada', s.dataPlaneada || '');
    setVal('ed-quantidade', s.qty);
    const realGroup = document.getElementById('ed-data-real-group');
    if (realGroup) {
        if (s.status === 'Concluído') { realGroup.style.display = 'block'; setVal('ed-data-real', s.dataReal); }
        else realGroup.style.display = 'none';
    }
    setVal('ed-observacoes', s.observacoes);
    if(p) {
        setVal('ed-ref', p.ref);
        setVal('ed-ref-interna', p.refInterna);
        setVal('ed-nome', p.name);
        setVal('ed-dm2', p.dm2);
        setVal('ed-potencia', p.potencia);
        setVal('ed-ciclo', p.ciclo);
        setVal('ed-peso', p.peso);
        setVal('ed-ref-interna', p.refInterna);
        setVal('ed-tipo-inox', p.tipoInox);
        setVal('ed-comprimento', p.comprimento);
        setVal('ed-comp', p.comprimento);
        setVal('ed-altura', p.altura);
        setVal('ed-alt', p.altura);
        setVal('ed-largura', p.largura);
        setVal('ed-larg', p.largura);
        setVal('ed-diametro', p.diametro);
        setVal('ed-diam', p.diametro);
        setVal('ed-deseng', p.deseng);
        setVal('ed-deseng-tempo', p.desengTempo);
        setVal('ed-deseng-t', p.desengTempo);
        setVal('ed-decap', p.decap);
        setVal('ed-decap-tempo', p.decapTempo);
        setVal('ed-decap-t', p.decapTempo);
        setVal('ed-electro', p.electro);
        setVal('ed-electro-tempo', p.electroTempo);
        setVal('ed-electro-t', p.electroTempo);
        setVal('ed-passiv', p.passiv);
        setVal('ed-passiv-tempo', p.passivTempo);
        setVal('ed-passiv-t', p.passivTempo);
    }
    switchPage('edicao'); enforceRoles();
};

window.guardarEdicao = function() {
    if(currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    const db = getDB();
    const servicoId = parseInt(document.getElementById('ed-servico-id').value);
    const pecaId = parseInt(document.getElementById('ed-peca-id').value);
    const s = (db.servicos || []).find(x => x.id === servicoId);
    
    const getVal = (id1, id2, defaultVal = '') => {
        const el1 = document.getElementById(id1);
        if (el1 && el1.value !== undefined) return el1.value;
        if (id2) {
            const el2 = document.getElementById(id2);
            if (el2 && el2.value !== undefined) return el2.value;
        }
        return defaultVal;
    };

    if(s) {
        s.observacoes = getVal('ed-observacoes', null, s.observacoes || '');
        s.dataEntrada = getVal('ed-data-entrada', null, s.dataEntrada);
        s.dataPrevista = getVal('ed-data-prevista', null, s.dataPrevista);
        s.trabalhador = getVal('ed-trabalhador', null, s.trabalhador || '');
        s.dataPlaneada = getVal('ed-data-planeada', null, s.dataPlaneada || '');
        s.guia = getVal('ed-guia', null, s.guia) || s.guia;
        const qVal = parseInt(getVal('ed-quantidade'));
        s.qty = isNaN(qVal) ? s.qty : qVal;
        const cVal = parseInt(getVal('ed-cliente'));
        if(!isNaN(cVal)) s.clienteId = cVal;
        if (s.status === 'Concluído') s.dataReal = getVal('ed-data-real', null, s.dataReal);
    }

    const p = (db.pecas || []).find(x => x.id === pecaId);
    if(p) {
        const cVal = parseInt(getVal('ed-cliente'));
        if(!isNaN(cVal)) p.clienteId = cVal;
        const refVal = getVal('ed-ref', null, null);
        if(refVal !== null) p.ref = refVal.trim();
        const nomeVal = getVal('ed-nome', null, null);
        if(nomeVal !== null && nomeVal.trim()) p.name = nomeVal.trim();
        p.refInterna = getVal('ed-ref-interna', null, p.refInterna || '');
        p.dm2 = getVal('ed-dm2', null, p.dm2 || '');
        p.potencia = parseFloat(getVal('ed-potencia', null, p.potencia || 0)) || p.potencia;
        p.ciclo = parseInt(getVal('ed-ciclo', null, p.ciclo || 0)) || 0;
        const pesoRaw = getVal('ed-peso', null, p.peso || 0);
        p.peso = parseFloat(pesoRaw.toString().replace(',','.')) || p.peso;
        p.refInterna = getVal('ed-ref-interna', null, p.refInterna || '');
        p.tipoInox = getVal('ed-tipo-inox', null, p.tipoInox || '');
        p.comprimento = getVal('ed-comprimento', 'ed-comp', p.comprimento || '');
        p.altura = getVal('ed-altura', 'ed-alt', p.altura || '');
        p.largura = getVal('ed-largura', 'ed-larg', p.largura || '');
        p.diametro = getVal('ed-diametro', 'ed-diam', p.diametro || '');
        p.deseng = getVal('ed-deseng', null, p.deseng || '');
        p.desengTempo = getVal('ed-deseng-tempo', 'ed-deseng-t', p.desengTempo || '');
        p.decap = getVal('ed-decap', null, p.decap || '');
        p.decapTempo = getVal('ed-decap-tempo', 'ed-decap-t', p.decapTempo || '');
        p.electro = getVal('ed-electro', null, p.electro || '');
        p.electroTempo = getVal('ed-electro-tempo', 'ed-electro-t', p.electroTempo || '');
        p.passiv = getVal('ed-passiv', null, p.passiv || '');
        p.passivTempo = getVal('ed-passiv-tempo', 'ed-passiv-t', p.passivTempo || '');
    }

    saveDB(db);
    showToast('Guardado com sucesso! ✅');
    if (s && s.status === 'Concluído') switchPage('historico');
    else switchPage('trabalhos-curso');
};

document.addEventListener('DOMContentLoaded', () => {
    const d = new Date();
    document.getElementById('current-date').textContent = `${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()}`;
    if (currentUser) {
        document.getElementById('current-username').textContent = currentUser.username;
        document.getElementById('current-role').textContent = currentUser.role;
        document.getElementById('login-view').classList.remove('active');
        document.getElementById('app-view').classList.add('active');
        switchPage(currentPage); enforceRoles();
    }
    document.getElementById('login-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const u = document.getElementById('username').value;
        const p = document.getElementById('password').value;
        const db = getDB();
        const found = (db.users || []).find(x => x.username === u && x.password === p);
        if(found) {
            currentUser = found; sessionStorage.setItem('currentUser', JSON.stringify(found));
            document.getElementById('current-username').textContent = u; document.getElementById('current-role').textContent = found.role;
            document.getElementById('login-view').classList.remove('active');
            document.getElementById('app-view').classList.add('active');
            switchPage('dashboard'); enforceRoles(); showToast('Ligado!');
        } else alert('Errado.');
    });
    document.getElementById('logout-btn').onclick = () => { currentUser = null; sessionStorage.clear(); location.reload(); };
    document.querySelectorAll('.nav-links li, .nav-btn').forEach(el => el.onclick = (e) => { const t = e.currentTarget.getAttribute('data-target'); if(t) { if(t === 'folha-producao') folhaActiveServiceId = null; switchPage(t); } });

    const nsInpCliente = document.getElementById('ns-search-cliente');
    const nsInpPeca = document.getElementById('ns-search-peca');
    const dlPecas = document.getElementById('dl-pecas');
    if(nsInpCliente) {
        nsInpCliente.oninput = () => {
            const val = nsInpCliente.value.trim(); const db = getDB();
            const found = (db.clientes || []).find(c => c.name.toLowerCase() === val.toLowerCase());
            dlPecas.innerHTML = ''; document.getElementById('ns-cliente-id').value = found ? found.id : '';
            if(val.length > 0) {
                nsInpPeca.disabled = false;
                if(found) {
                    (db.pecas || []).filter(p => p.clienteId === found.id).forEach(p => {
                        const opt = document.createElement('option');
                        if (p.ref && p.name && p.ref !== p.name) {
                            opt.value = `${p.ref} - ${p.name}`;
                        } else {
                            opt.value = p.name || p.ref || '';
                        }
                        if (p.refInterna) {
                            opt.label = `Ref Int: ${p.refInterna}`;
                        }
                        dlPecas.appendChild(opt);
                    });
                }
            } else nsInpPeca.disabled = true;
        };
    }
    if(nsInpPeca) {
        nsInpPeca.oninput = () => {
            const val = nsInpPeca.value.trim().toLowerCase().replace(/^- ?/, '');
            const db = getDB(); const cid = parseInt(document.getElementById('ns-cliente-id').value);
            let found = null;
            if(cid) {
                found = (db.pecas || []).find(p => {
                    if (p.clienteId !== cid) return false;
                    const r = (p.ref || '').toLowerCase().replace(/^- ?/, '').trim();
                    const ri = (p.refInterna || '').toLowerCase().replace(/^- ?/, '').trim();
                    const n = (p.name || '').toLowerCase().replace(/^- ?/, '').trim();
                    return (r && r === val) || (ri && ri === val) || (n && n === val) || (r && n && `${r} - ${n}` === val);
                });
            }
            document.getElementById('new-service-form').classList.remove('hidden');
            document.getElementById('ns-part-id').value = found ? found.id : '';
            document.getElementById('ns-data-entrada').value = new Date().toISOString().split('T')[0];
            
            // Mostrar secção de identificação da peça
            const identitySection = document.getElementById('ns-peca-identity');
            if(identitySection) identitySection.classList.remove('hidden');
            
            const p = found || {};
            
            // Preencher campos de identificação (sempre editáveis)
            const refField = document.getElementById('ns-peca-ref');
            const refInternaField = document.getElementById('ns-peca-ref-interna');
            const nomeField = document.getElementById('ns-peca-nome');
            if(refField) { refField.value = p.ref || ''; refField.disabled = false; }
            if(refInternaField) { refInternaField.value = p.refInterna || ''; refInternaField.disabled = false; }
            if(nomeField) {
                if(found) {
                    nomeField.value = p.name || '';
                } else if(!nomeField.value.trim()) {
                    nomeField.value = nsInpPeca.value.trim().replace(/^- ?/, '');
                }
                nomeField.disabled = false;
            }
            
            // Mostrar observações do último serviço desta peça (se existir)
            const obsAnteriorGroup = document.getElementById('ns-obs-anterior-group');
            const obsAnteriorField = document.getElementById('ns-obs-anterior');
            const obsNovoField = document.getElementById('ns-observacoes');
            if(found && obsAnteriorGroup && obsAnteriorField) {
                const servicosDaPeca = (db.servicos || []).filter(s => s.partId === found.id).sort((a,b) => b.id - a.id);
                const ultimoServico = servicosDaPeca.length > 0 ? servicosDaPeca[0] : null;
                if(ultimoServico && ultimoServico.observacoes) {
                    obsAnteriorField.value = ultimoServico.observacoes;
                    obsAnteriorGroup.classList.remove('hidden');
                    if(obsNovoField && !obsNovoField.value.trim()) {
                        obsNovoField.value = ultimoServico.observacoes;
                    }
                } else {
                    obsAnteriorField.value = '';
                    obsAnteriorGroup.classList.add('hidden');
                }
            } else if(obsAnteriorGroup) {
                obsAnteriorGroup.classList.add('hidden');
            }
            document.getElementById('ns-parametros').innerHTML = `
                <div class="input-group"><label>Ref Interna</label><input type="text" id="ns-p-ref-interna" value="${p.refInterna||''}"></div>
                <div class="input-group"><label>Tipo de Inox</label><input type="text" id="ns-p-tipo-inox" value="${p.tipoInox||''}" placeholder="Ex: 304, 316"></div>
                <div class="input-group"><label>Área (dm²)</label><input type="text" id="ns-p-dm2" value="${p.dm2||''}"></div>
                <div class="input-group"><label>Peso (kg)</label><input type="text" id="ns-p-peso" value="${p.peso||0}"></div>
                <div class="input-group"><label>Potência (A)</label><input type="text" id="ns-p-potencia" value="${p.potencia||0}"></div>
                <div class="input-group"><label>Peças/Ciclo</label><input type="number" id="ns-p-ciclo" value="${p.ciclo||0}"></div>
                <div class="input-group"><label>Comp. (mm)</label><input type="text" id="ns-p-comp" value="${p.comprimento||''}"></div>
                <div class="input-group"><label>Alt. (mm)</label><input type="text" id="ns-p-alt" value="${p.altura||''}"></div>
                <div class="input-group"><label>Larg. (mm)</label><input type="text" id="ns-p-larg" value="${p.largura||''}"></div>
                <div class="input-group"><label>Diâm. (mm)</label><input type="text" id="ns-p-diam" value="${p.diametro||''}"></div>
                <div class="input-group"><label>Deseng.</label><input type="text" id="ns-p-deseng" value="${p.deseng||'Smart Cleaner'}"></div>
                <div class="input-group"><label>Tempo Des.</label><input type="text" id="ns-p-deseng-t" value="${p.desengTempo||'10'}"></div>
                <div class="input-group"><label>Decap.</label><input type="text" id="ns-p-decap" value="${p.decap||'Ecoinox'}"></div>
                <div class="input-group"><label>Tempo Dec.</label><input type="text" id="ns-p-decap-t" value="${p.decapTempo||'1h'}"></div>
                <div class="input-group"><label>Electro.</label><input type="text" id="ns-p-electro" value="${p.electro||'LE2000'}"></div>
                <div class="input-group"><label>Tempo El.</label><input type="text" id="ns-p-electro-t" value="${p.electroTempo||'10'}"></div>
                <div class="input-group"><label>Passiv.</label><input type="text" id="ns-p-passiv" value="${p.passiv||'Passivante P'}"></div>
                <div class="input-group"><label>Tempo Pas.</label><input type="text" id="ns-p-passiv-t" value="${p.passivTempo||'10'}"></div>
            `;
        };
    }

    document.getElementById('new-service-form').onsubmit = (e) => {
        e.preventDefault(); if(currentUser.role !== 'EDITOR') return;
        const db = getDB(); let cid = parseInt(document.getElementById('ns-cliente-id').value);
        let pid = parseInt(document.getElementById('ns-part-id').value);
        if(!cid) {
            const n = nsInpCliente.value.trim(); if(!n) return;
            cid = Date.now(); if(!db.clientes) db.clientes = []; db.clientes.push({ id: cid, name: n });
        }
        if(!pid) {
            const d = nsInpPeca.value.trim().replace(/^- ?/, ''); if(!d) return;
            pid = Date.now() + 1; if(!db.pecas) db.pecas = [];
            // Usar os campos dedicados de Ref, Ref Interna e Designação
            const refVal = document.getElementById('ns-peca-ref') ? document.getElementById('ns-peca-ref').value.trim() : '';
            const refInternaVal = document.getElementById('ns-peca-ref-interna') ? document.getElementById('ns-peca-ref-interna').value.trim() : '';
            const nomeVal = document.getElementById('ns-peca-nome') ? document.getElementById('ns-peca-nome').value.trim() : '';
            let r = refVal;
            let nm = nomeVal || d;
            if(!r && !nomeVal) {
                const di = d.indexOf('-');
                r = (di > 0) ? d.substring(0, di).trim() : '';
                nm = (di > 0 && d.substring(di + 1).trim()) ? d.substring(di + 1).trim() : d;
            }
            db.pecas.push({
                id: pid, clienteId: cid, ref: r, name: nm,
                refInterna: refInternaVal || (document.getElementById('ns-p-ref-interna') ? document.getElementById('ns-p-ref-interna').value : ''),
                dm2: document.getElementById('ns-p-dm2').value,
                peso: parseFloat(document.getElementById('ns-p-peso').value.toString().replace(',','.')) || 0,
                potencia: parseFloat(document.getElementById('ns-p-potencia').value) || 0,
                ciclo: parseInt(document.getElementById('ns-p-ciclo').value) || 0,
                tipoInox: document.getElementById('ns-p-tipo-inox') ? document.getElementById('ns-p-tipo-inox').value : '',
                comprimento: document.getElementById('ns-p-comp').value,
                altura: document.getElementById('ns-p-alt').value,
                largura: document.getElementById('ns-p-larg').value,
                diametro: document.getElementById('ns-p-diam').value,
                deseng: document.getElementById('ns-p-deseng').value,
                desengTempo: document.getElementById('ns-p-deseng-t').value,
                decap: document.getElementById('ns-p-decap').value,
                decapTempo: document.getElementById('ns-p-decap-t').value,
                electro: document.getElementById('ns-p-electro').value,
                electroTempo: document.getElementById('ns-p-electro-t').value,
                passiv: document.getElementById('ns-p-passiv').value,
                passivTempo: document.getElementById('ns-p-passiv-t').value
            });
        } else {
            const p = db.pecas.find(x => x.id === pid);
            if(p) {
                const editRef = document.getElementById('ns-peca-ref');
                if(editRef && editRef.value !== undefined) p.ref = editRef.value.trim();
                const editNome = document.getElementById('ns-peca-nome');
                if(editNome && editNome.value.trim()) p.name = editNome.value.trim();
                const editRefInt = document.getElementById('ns-peca-ref-interna');
                p.refInterna = (editRefInt && editRefInt.value.trim()) ? editRefInt.value.trim() : document.getElementById('ns-p-ref-interna').value;
                p.dm2 = document.getElementById('ns-p-dm2').value;
                if(document.getElementById('ns-p-tipo-inox')) p.tipoInox = document.getElementById('ns-p-tipo-inox').value;
                p.peso = parseFloat(document.getElementById('ns-p-peso').value.toString().replace(',','.')) || 0;
                p.potencia = parseFloat(document.getElementById('ns-p-potencia').value) || 0;
                p.ciclo = parseInt(document.getElementById('ns-p-ciclo').value) || 0;
                p.comprimento = document.getElementById('ns-p-comp').value;
                p.altura = document.getElementById('ns-p-alt').value;
                p.largura = document.getElementById('ns-p-larg').value;
                p.diametro = document.getElementById('ns-p-diam').value;
                p.deseng = document.getElementById('ns-p-deseng').value;
                p.desengTempo = document.getElementById('ns-p-deseng-t').value;
                p.decap = document.getElementById('ns-p-decap').value;
                p.decapTempo = document.getElementById('ns-p-decap-t').value;
                p.electro = document.getElementById('ns-p-electro').value;
                p.electroTempo = document.getElementById('ns-p-electro-t').value;
                p.passiv = document.getElementById('ns-p-passiv').value;
                p.passivTempo = document.getElementById('ns-p-passiv-t').value;
            }
        }
        if(!db.servicos) db.servicos = [];
        // Verificar se a peça mestre tem fotoDefault para herdar
        const pecaMestre = (db.pecas || []).find(x => x.id === pid);
        const fotoHerdada = pecaMestre && pecaMestre.fotoDefault ? true : false;
        db.servicos.push({
            id: Date.now() + 2, partId: pid, clienteId: cid,
            guia: document.getElementById('ns-guia').value, qty: parseInt(document.getElementById('ns-quantidade').value),
            dataEntrada: document.getElementById('ns-data-entrada').value, dataPrevista: document.getElementById('ns-data-prevista').value,
            status: document.getElementById('ns-estado').value, dataReal: null,
            observacoes: document.getElementById('ns-observacoes').value || '',
            foto: fotoHerdada
        });
        saveDB(db); showToast('Guardado!'); e.target.reset(); 
        document.getElementById('new-service-form').classList.add('hidden');
        const idSec = document.getElementById('ns-peca-identity'); if(idSec) idSec.classList.add('hidden');
        const obsAntGrp = document.getElementById('ns-obs-anterior-group'); if(obsAntGrp) obsAntGrp.classList.add('hidden');
        const nsRef = document.getElementById('ns-peca-ref'); if(nsRef) { nsRef.value = ''; nsRef.disabled = false; }
        const nsRefInt = document.getElementById('ns-peca-ref-interna'); if(nsRefInt) { nsRefInt.value = ''; nsRefInt.disabled = false; }
        const nsNome = document.getElementById('ns-peca-nome'); if(nsNome) { nsNome.value = ''; nsNome.disabled = false; }
        nsInpCliente.value = ''; nsInpPeca.value = '';
        nsInpPeca.disabled = true; refreshData('dashboard');
    };

    document.getElementById('btn-cancel-service').onclick = () => { 
        document.getElementById('new-service-form').classList.add('hidden');
        const idSec = document.getElementById('ns-peca-identity'); if(idSec) idSec.classList.add('hidden');
        const obsAntGrp = document.getElementById('ns-obs-anterior-group'); if(obsAntGrp) obsAntGrp.classList.add('hidden');
        const nsRef = document.getElementById('ns-peca-ref'); if(nsRef) { nsRef.value = ''; nsRef.disabled = false; }
        const nsRefInt = document.getElementById('ns-peca-ref-interna'); if(nsRefInt) { nsRefInt.value = ''; nsRefInt.disabled = false; }
        const nsNome = document.getElementById('ns-peca-nome'); if(nsNome) { nsNome.value = ''; nsNome.disabled = false; }
        nsInpPeca.disabled = true; 
    };

    // Função para guardar foto na ficha de detalhe
    window.guardarFoto = function(checkbox) {
        const sid = parseInt(checkbox.dataset.servicoId);
        if(!sid) return;
        const db = getDB();
        const s = (db.servicos || []).find(x => x.id === sid);
        if(s) {
            s.foto = checkbox.checked;
            // Guardar também na peça mestre para que fique memorizado
            const p = (db.pecas || []).find(x => x.id === s.partId);
            if(p) p.fotoDefault = checkbox.checked;
            saveDB(db);
            const badge = document.getElementById('dv-foto-badge');
            if(badge) { badge.textContent = checkbox.checked ? '✅ Foto Registada' : ''; }
            showToast(checkbox.checked ? '📸 Foto marcada!' : 'Foto desmarcada.');
        }
    };

    // Função para toggle de foto direto na lista de trabalhos
    window.toggleFotoLista = function(servicoId, checkbox) {
        const db = getDB();
        const s = (db.servicos || []).find(x => x.id === servicoId);
        if(s) {
            s.foto = checkbox.checked;
            // Guardar também na peça mestre para que fique memorizado
            const p = (db.pecas || []).find(x => x.id === s.partId);
            if(p) p.fotoDefault = checkbox.checked;
            // Guardar apenas localmente + Firebase (sem redesenhar a tabela)
            saveLocalBackup(db);
            if (dbRef) dbRef.set(db).catch(() => {});
            // Atualizar ícone visualmente sem refresh
            const span = checkbox.nextElementSibling;
            if(span) span.innerHTML = checkbox.checked
                ? '<i class="fa-solid fa-circle-check" style="color:#10b981;font-size:1.2rem;"></i>'
                : '<i class="fa-regular fa-circle" style="color:#ccc;font-size:1.2rem;"></i>';
            showToast(checkbox.checked ? '📸 Foto marcada!' : 'Foto desmarcada.');
        }
    };

    const btnNovaPeca = document.getElementById('btn-nova-peca');
    if(btnNovaPeca) btnNovaPeca.onclick = () => {
        document.getElementById('form-nova-peca').classList.toggle('hidden');
        document.getElementById('np-data-entrada').value = new Date().toISOString().split('T')[0];
        document.getElementById('np-data-prevista').value = new Date().toISOString().split('T')[0];
    };

    const btnGuardarPeca = document.getElementById('btn-guardar-peca');
    if(btnGuardarPeca) {
        btnGuardarPeca.onclick = () => {
            if(currentUser.role !== 'EDITOR') return showToast("Sem Permissão");
            const db = getDB(); if(!db.pecas) db.pecas=[];
            const nid = Date.now(); const cid = parseInt(document.getElementById('np-cliente').value) || 0;
            db.pecas.push({
                id: nid, ref: document.getElementById('np-ref').value, refInterna: document.getElementById('np-ref-interna').value,
                name: document.getElementById('np-nome').value, clienteId: cid,
                peso: parseFloat(document.getElementById('np-peso').value.toString().replace(',','.')) || 0,
                ciclo: parseInt(document.getElementById('np-ciclo').value) || 0,
                potencia: parseFloat(document.getElementById('np-potencia').value) || 0,
                tipoInox: document.getElementById('np-tipo-inox').value,
                dm2: document.getElementById('np-dm2').value, deseng: document.getElementById('np-deseng').value,
                desengTempo: document.getElementById('np-deseng-tempo').value, decap: document.getElementById('np-decap').value,
                decapTempo: document.getElementById('np-decap-tempo').value, electro: document.getElementById('np-electro').value,
                electroTempo: document.getElementById('np-electro-tempo').value, passiv: document.getElementById('np-passiv').value,
                passivTempo: document.getElementById('np-passiv-tempo').value, comprimento: document.getElementById('np-comprimento').value,
                altura: document.getElementById('np-altura').value, largura: document.getElementById('np-largura').value, diametro: document.getElementById('np-diametro').value
            });
            const g = document.getElementById('np-guia').value;
            if(g) {
                if(!db.servicos) db.servicos = [];
                db.servicos.push({
                    id: Date.now() + 1, partId: nid, clienteId: cid, guia: g,
                    qty: parseInt(document.getElementById('np-quantidade').value) || 1,
                    dataEntrada: document.getElementById('np-data-entrada').value || new Date().toISOString().split('T')[0],
                    dataPrevista: document.getElementById('np-data-prevista').value || new Date().toISOString().split('T')[0],
                    status: 'Em Curso', dataReal: null, observacoes: document.getElementById('np-observacoes').value || ''
                });
            }
            saveDB(db); showToast('Guardado!'); location.reload();
        };
    }

    const btnNovoCliente = document.getElementById('btn-novo-cliente');
    if(btnNovoCliente) {
        btnNovoCliente.onclick = () => {
            if(currentUser.role !== 'EDITOR') return showToast("Sem Permissão");
            const n = prompt("Nome do Cliente:");
            if(n) { const db = getDB(); if(!db.clientes) db.clientes=[]; db.clientes.push({ id: Date.now(), name: n }); saveDB(db); showToast('Adicionado!'); refreshData('pecas'); refreshData('clientes'); }
        };
    }
    const btnNovoClientePg = document.getElementById('btn-novo-cliente-pg');
    if(btnNovoClientePg) {
        btnNovoClientePg.onclick = () => {
            if(currentUser.role !== 'EDITOR') return showToast("Sem Permissão");
            const n = prompt("Nome do Cliente:");
            if(n) { const db = getDB(); if(!db.clientes) db.clientes=[]; db.clientes.push({ id: Date.now(), name: n }); saveDB(db); showToast('Adicionado!'); refreshData('clientes'); }
        };
    }
});

// --- PLANEAMENTO DIÁRIO (DRAG & DROP KANBAN POR DIA E TRABALHADOR) ---
let currentPlanDate = new Date().toISOString().split('T')[0];
let currentPlanWorker = 'todos'; // 'todos' | 'Nuno' | 'Marcele' | 'Cris'

function formatarDataExtenso(dateStr) {
    if(!dateStr) return '';
    const parts = dateStr.split('-');
    if(parts.length !== 3) return dateStr;
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const diasSemana = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const hoje = new Date().toISOString().split('T')[0];
    const prefixo = (dateStr === hoje) ? 'Hoje • ' : '';
    return `${prefixo}${diasSemana[d.getDay()]}, ${d.getDate()} de ${meses[d.getMonth()]}`;
}

window.planMudarDia = function(offset) {
    const parts = currentPlanDate.split('-');
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    d.setDate(d.getDate() + offset);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    currentPlanDate = `${yyyy}-${mm}-${dd}`;
    renderPlaneamento();
};

window.planSetData = function(dateVal) {
    if(!dateVal) return;
    currentPlanDate = dateVal;
    renderPlaneamento();
};

window.planIrHoje = function() {
    currentPlanDate = new Date().toISOString().split('T')[0];
    renderPlaneamento();
};

window.planFiltrarTrab = function(trab) {
    currentPlanWorker = trab;
    document.querySelectorAll('.plan-tab').forEach(tab => {
        tab.classList.toggle('active', tab.getAttribute('data-trab') === trab);
    });
    renderPlaneamento();
};

function renderPlaneamento() {
    const db = getDB();
    const canPlan = currentUser && (currentUser.username === 'joaoteixeira' || currentUser.username === 'carina');
    const ativos = (db.servicos || []).filter(s => s.status === 'Em Curso' || s.status === 'Pendente');

    // Sincronizar inputs de data no DOM
    const dataInput = document.getElementById('plan-data-input');
    if(dataInput && dataInput.value !== currentPlanDate) {
        dataInput.value = currentPlanDate;
    }
    const dataExtenso = document.getElementById('plan-data-extenso');
    if(dataExtenso) {
        dataExtenso.textContent = formatarDataExtenso(currentPlanDate);
    }

    const totalBadge = document.getElementById('plan-total-badge');
    if(totalBadge) totalBadge.textContent = `${ativos.length} Serviços em Produção`;

    // Visibilidade das colunas conforme filtro selecionado
    const boardContainer = document.getElementById('kanban-board-container');
    const colUn = document.getElementById('kcol-unassigned');
    const colNu = document.getElementById('kcol-Nuno');
    const colMa = document.getElementById('kcol-Marcele');
    const colCr = document.getElementById('kcol-Cris');

    if(boardContainer) {
        boardContainer.classList.toggle('single-worker', currentPlanWorker !== 'todos');
    }
    if(colUn) colUn.style.display = '';
    if(colNu) colNu.style.display = (currentPlanWorker === 'todos' || currentPlanWorker === 'Nuno') ? '' : 'none';
    if(colMa) colMa.style.display = (currentPlanWorker === 'todos' || currentPlanWorker === 'Marcele') ? '' : 'none';
    if(colCr) colCr.style.display = (currentPlanWorker === 'todos' || currentPlanWorker === 'Cris') ? '' : 'none';

    // Contagens gerais do dia selecionado
    const counts = { '': 0, 'Nuno': 0, 'Marcele': 0, 'Cris': 0 };
    const qtys = { '': 0, 'Nuno': 0, 'Marcele': 0, 'Cris': 0 };

    // Limpar cartões
    const cols = {
        '': document.getElementById('kcards-unassigned'),
        'Nuno': document.getElementById('kcards-Nuno'),
        'Marcele': document.getElementById('kcards-Marcele'),
        'Cris': document.getElementById('kcards-Cris')
    };
    Object.values(cols).forEach(el => { if(el) el.innerHTML = ''; });

    ativos.forEach(s => {
        const trab = s.trabalhador || '';
        const dataPlan = s.dataPlaneada || '';

        // "Por Atribuir": peças sem trabalhador
        if(!trab) {
            counts['']++;
            qtys[''] += (s.qty || 1);
            if(cols['']) {
                cols[''].appendChild(criarCardKanban(s, db, canPlan, ''));
            }
            return;
        }

        // Peça com trabalhador: verificar se é do dia selecionado
        // (Se não tiver dataPlaneada definida, assume como visível no dia atual para não se perder)
        const pertenceAoDia = (dataPlan === currentPlanDate) || (!dataPlan && currentPlanDate === new Date().toISOString().split('T')[0]);

        if(pertenceAoDia && cols[trab]) {
            counts[trab] = (counts[trab] || 0) + 1;
            qtys[trab] = (qtys[trab] || 0) + (s.qty || 1);
            cols[trab].appendChild(criarCardKanban(s, db, canPlan, trab));
        }
    });

    // Atualizar badges das colunas
    const countUn = document.getElementById('kcount-unassigned');
    if(countUn) countUn.textContent = counts[''] || 0;

    ['Nuno', 'Marcele', 'Cris'].forEach(nome => {
        const cEl = document.getElementById(`kcount-${nome}`);
        if(cEl) cEl.textContent = counts[nome] || 0;
        const qEl = document.getElementById(`kqty-${nome}`);
        if(qEl) qEl.textContent = `${qtys[nome] || 0} pcs`;
        const tabEl = document.getElementById(`tabcount-${nome}`);
        if(tabEl) tabEl.textContent = counts[nome] || 0;
    });

    // Mensagem de vazio quando aplicável
    Object.keys(cols).forEach(k => {
        const el = cols[k];
        if(el && !el.children.length) {
            const labelVazio = k ? `Sem tarefas para ${k} neste dia.` : 'Nenhuma peça pendente de atribuição.';
            el.innerHTML = `<div class="kanban-empty-msg"><i class="fa-regular fa-circle-check" style="margin-right:6px;"></i>${labelVazio}</div>`;
        }
    });
}

function criarCardKanban(s, db, canPlan, trab) {
    const p = (db.pecas || []).find(x => x.id === s.partId);
    const c = (db.clientes || []).find(x => x.id === s.clienteId);
    const clientName = c ? c.name : 'Cliente Desconhecido';
    const pecaName = p ? p.name : '-';
    const pecaRef = p ? (p.ref || p.refInterna || '') : '';
    const isLate = s.dataPrevista && s.dataPrevista < new Date().toISOString().split('T')[0];
    const prazoColor = isLate ? '#dc2626' : '#64748b';

    // Banhos/Parâmetros em destaque no cartão
    const banhos = [];
    if(p && p.decap) banhos.push(`Dec: ${p.decap}`);
    if(p && p.electro) banhos.push(`El: ${p.electro}`);
    if(p && p.passiv) banhos.push(`Pas: ${p.passiv}`);
    const banhosTxt = banhos.length ? banhos.join(' • ') : '';

    const card = document.createElement('div');
    card.className = 'kanban-card';
    card.id = `kcard-${s.id}`;
    card.setAttribute('draggable', canPlan ? 'true' : 'false');
    card.style.cursor = canPlan ? 'grab' : 'pointer';
    if(!canPlan) {
        card.title = 'Apenas o João Teixeira e a Carina podem atribuir tarefas.';
    }

    let cardBorder = '#64748b';
    if(trab === 'Nuno') cardBorder = '#2563eb';
    else if(trab === 'Marcele') cardBorder = '#a855f7';
    else if(trab === 'Cris') cardBorder = '#10b981';
    card.style.borderLeftColor = cardBorder;

    const dataPlaneadaBadge = s.dataPlaneada ? `<span style="font-size:0.75rem;background:rgba(37,99,235,0.08);color:#2563eb;padding:2px 6px;border-radius:4px;font-weight:600;"><i class="fa-solid fa-calendar-check"></i> ${s.dataPlaneada}</span>` : '';

    // Seletor rápido de atribuição (ideal para iPad/Tablet touch e telemóvel)
    let quickAssignHtml = '';
    if(canPlan) {
        quickAssignHtml = `
            <div class="kanban-quick-assign">
                <select class="kanban-quick-select" onchange="planMoverRapido(${s.id}, this.value)" onclick="event.stopPropagation()">
                    <option value="" disabled selected>👉 Atribuir / Mover...</option>
                    <option value="Nuno" ${trab === 'Nuno' ? 'disabled' : ''}>➜ Nuno</option>
                    <option value="Marcele" ${trab === 'Marcele' ? 'disabled' : ''}>➜ Marcele</option>
                    <option value="Cris" ${trab === 'Cris' ? 'disabled' : ''}>➜ Cris</option>
                    <option value="POR_ATRIBUIR" ${!trab ? 'disabled' : ''}>➜ Desatribuir (Por Atribuir)</option>
                </select>
            </div>
        `;
    }

    card.innerHTML = `
        <div class="kanban-card-header">
            <span class="kanban-client-name">${clientName}</span>
            <span class="kanban-guia">Guia ${s.guia || '-'}</span>
        </div>
        <div class="kanban-card-title">${pecaName}</div>
        <div class="kanban-card-ref">${pecaRef ? 'Ref: ' + pecaRef : ''}</div>
        ${banhosTxt ? `<div style="font-size:0.75rem;color:#475569;background:#f8fafc;padding:3px 6px;border-radius:4px;margin-bottom:6px;border:1px solid #e2e8f0;">⚡ ${banhosTxt}</div>` : ''}
        ${s.observacoes ? `<div style="font-size:0.75rem;color:#b45309;background:#fffbeb;padding:3px 6px;border-radius:4px;margin-bottom:6px;"><i class="fa-solid fa-note-sticky"></i> ${s.observacoes}</div>` : ''}
        <div class="kanban-card-footer">
            <span class="kanban-card-qty"><i class="fa-solid fa-cubes"></i> ${s.qty || 1} peças</span>
            <div style="display:flex;align-items:center;gap:6px;">
                ${dataPlaneadaBadge}
                <span style="color:${prazoColor};font-weight:600;" title="Prazo de entrega"><i class="fa-regular fa-clock"></i> ${s.dataPrevista || '-'}</span>
            </div>
        </div>
        ${quickAssignHtml}
    `;

    // Eventos de Drag & Drop para utilizadores com permissão
    if(canPlan) {
        card.addEventListener('dragstart', (e) => {
            card.classList.add('dragging');
            e.dataTransfer.setData('text/plain', s.id.toString());
            e.dataTransfer.effectAllowed = 'move';
        });

        card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
        });
    }

    // Clicar no cartão abre a ficha de detalhe para consultar
    card.addEventListener('click', (e) => {
        if(!card.classList.contains('dragging')) {
            verServico(s.id);
        }
    });

    return card;
}

// Atribuição Rápida 1-toque para iPad, Tablet e Telemóvel
window.planMoverRapido = function(serviceId, workerChoice) {
    if(!currentUser || (currentUser.username !== 'joaoteixeira' && currentUser.username !== 'carina')) {
        showToast('Apenas o João Teixeira e a Carina podem atribuir tarefas.');
        return;
    }
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === serviceId);
    if(!s) return;

    if(workerChoice === 'POR_ATRIBUIR') {
        s.trabalhador = '';
        s.dataPlaneada = '';
        saveDB(db);
        showToast('Tarefa movida para Por Atribuir.');
    } else if(workerChoice) {
        s.trabalhador = workerChoice;
        s.dataPlaneada = currentPlanDate;
        saveDB(db);
        showToast(`Tarefa atribuída a ${workerChoice} para ${formatarDataExtenso(currentPlanDate)}! ✅`);
    }

    renderPlaneamento();
};

// Handlers Drag & Drop globais
window.planDragOver = function(e) {
    if(!currentUser || (currentUser.username !== 'joaoteixeira' && currentUser.username !== 'carina')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const container = e.currentTarget;
    if(container) container.classList.add('drag-over');
};

window.planDragLeave = function(e) {
    const container = e.currentTarget;
    if(container) container.classList.remove('drag-over');
};

window.planDrop = function(e, workerName) {
    if(!currentUser || (currentUser.username !== 'joaoteixeira' && currentUser.username !== 'carina')) {
        showToast('Apenas o João Teixeira e a Carina podem atribuir tarefas.');
        return;
    }
    e.preventDefault();
    const container = e.currentTarget;
    if(container) container.classList.remove('drag-over');

    const serviceIdStr = e.dataTransfer.getData('text/plain');
    const sid = parseInt(serviceIdStr);
    if(!sid) return;

    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === sid);
    if(s) {
        const oldTrab = s.trabalhador || '';
        const oldData = s.dataPlaneada || '';

        // Se mover para trabalhador, define também a data planeada para o dia atualmente selecionado no filtro
        if(workerName) {
            if(oldTrab === workerName && oldData === currentPlanDate) return;
            s.trabalhador = workerName;
            s.dataPlaneada = currentPlanDate;
        } else {
            // Mover para 'Por Atribuir'
            if(!oldTrab && !oldData) return;
            s.trabalhador = '';
            s.dataPlaneada = '';
        }

        saveDB(db);

        const msg = workerName 
            ? `Tarefa atribuída a ${workerName} para ${formatarDataExtenso(currentPlanDate)}! ✅`
            : 'Tarefa movida para Por Atribuir.';
        showToast(msg);

        renderPlaneamento();
    }
};

// --- FOLHA DE PRODUÇÃO DIGITAL ---
function fpEscHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function isFolhaPreenchida(s) {
    if (!s) return false;
    return !!(
        s.folhaPreenchidaEm ||
        s.dataInicioProd ||
        s.horaInicioTrat ||
        s.horaFimTrat ||
        s.dataFimProd ||
        s.valorPassivacao ||
        s.horaInicioEmbalo ||
        s.horaFimEmbalo ||
        s.limpezaPosTrat ||
        s.qcOk ||
        s.testePassivacao ||
        s.inspecaoVisual ||
        s.obsTratamento ||
        s.obsQualidade
    );
}

function fpBuildDimensoes(s, p) {
    if (s && s.dimensoesFicha) return s.dimensoesFicha;
    if (p && p.dimensoesTexto) return p.dimensoesTexto;
    if (!p) return '';
    const dims = [p.comprimento, p.altura, p.largura].map(v => String(v || '').trim()).filter(Boolean);
    let txt = dims.join('x');
    if (p.diametro && String(p.diametro).trim()) {
        txt = txt ? `${txt} Ø${String(p.diametro).trim()}` : `Ø${String(p.diametro).trim()}`;
    }
    return txt;
}

window.folhaSetFiltro = function(filtro) {
    folhaCurrentFilter = filtro;
    document.querySelectorAll('#page-folha-producao .plan-tab').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-fpfilter') === filtro);
    });
    renderFolhaLista();
};

window.folhaVoltarLista = function() {
    folhaActiveServiceId = null;
    const listaView = document.getElementById('folha-lista-view');
    const detalheView = document.getElementById('folha-detalhe-view');
    if (listaView) listaView.classList.remove('hidden');
    if (detalheView) detalheView.classList.add('hidden');
    renderFolhaLista();
};

window.renderFolhaLista = function() {
    const grid = document.getElementById('folha-cards-grid');
    if (!grid) return;
    const db = getDB();
    const pecasMap = new Map((db.pecas || []).map(x => [x.id, x]));
    const clientesMap = new Map((db.clientes || []).map(x => [x.id, x]));

    const allServices = db.servicos || [];
    const ativos = allServices.filter(s => s.status === 'Em Curso' || s.status === 'Pendente');
    const porPreencher = ativos.filter(s => !isFolhaPreenchida(s));
    const preenchidas = ativos.filter(s => isFolhaPreenchida(s));

    const cAtivos = document.getElementById('fp-count-ativos');
    const cPend = document.getElementById('fp-count-pendentes');
    const cPreench = document.getElementById('fp-count-preenchidas');
    if (cAtivos) cAtivos.textContent = ativos.length;
    if (cPend) cPend.textContent = porPreencher.length;
    if (cPreench) cPreench.textContent = preenchidas.length;

    let list = [];
    if (folhaCurrentFilter === 'ativos') list = ativos;
    else if (folhaCurrentFilter === 'por_preencher') list = porPreencher;
    else if (folhaCurrentFilter === 'preenchidas') list = preenchidas;
    else if (folhaCurrentFilter === 'concluidos') {
        list = allServices
            .filter(s => s.status === 'Concluído')
            .sort((a, b) => {
                const dA = a.dataReal || a.dataEntrada || '';
                const dB = b.dataReal || b.dataEntrada || '';
                if (dB !== dA) return dB.localeCompare(dA);
                return (Number(b.id) || 0) - (Number(a.id) || 0);
            });
    }

    const searchInput = document.getElementById('folha-search');
    const q = searchInput ? searchInput.value.trim().toLowerCase() : '';
    if (q) {
        list = list.filter(s => {
            const p = pecasMap.get(s.partId);
            const c = clientesMap.get(s.clienteId);
            const hay = [
                c ? c.name : '',
                s.guia || '',
                p ? p.name : '',
                p ? p.ref : '',
                p ? p.refInterna : '',
                s.trabalhador || ''
            ].join(' ').toLowerCase();
            return hay.includes(q);
        });
    }

    // Limitar concluídos sem pesquisa a 60 cartões recentes para manter fluidez no tablet
    if (folhaCurrentFilter === 'concluidos' && !q && list.length > 60) {
        list = list.slice(0, 60);
    }

    if (!list.length) {
        grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:2.5rem;color:var(--text-muted);border:1px dashed var(--border-color);border-radius:10px;">Nenhum trabalho encontrado para este filtro.</div>';
        return;
    }

    grid.innerHTML = list.map(s => {
        const p = pecasMap.get(s.partId);
        const c = clientesMap.get(s.clienteId);
        const filled = isFolhaPreenchida(s);
        const statusBadge = filled
            ? `<span class="badge success"><i class="fa-solid fa-check"></i> Preenchida${s.qcOk ? ' • OK' : ''}</span>`
            : `<span class="badge warning"><i class="fa-regular fa-pen-to-square"></i> Por Preencher</span>`;
        const opBadge = s.trabalhador
            ? `<span><i class="fa-solid fa-user"></i> ${fpEscHtml(s.trabalhador)}</span>`
            : `<span><i class="fa-regular fa-user"></i> Sem operador</span>`;

        return `
            <div class="folha-list-card ${filled ? 'is-filled' : ''}" onclick="abrirFolhaProducao(${s.id})">
                <div class="folha-list-top">
                    <span class="folha-list-client">${fpEscHtml(c ? c.name : 'Cliente Desconhecido')}</span>
                    <span class="kanban-guia">Guia ${fpEscHtml(s.guia || '-')}</span>
                </div>
                <div class="folha-list-piece">${fpEscHtml(p ? p.name : '-')}</div>
                <div class="folha-list-meta">
                    ${p && (p.ref || p.refInterna) ? `<span><strong>Ref:</strong> ${fpEscHtml(p.ref || p.refInterna)}</span>` : ''}
                    <span><strong>Qtd:</strong> ${s.qty || 0} pcs</span>
                    ${s.dataPrevista ? `<span><strong>Prazo:</strong> ${fpEscHtml(s.dataPrevista)}</span>` : ''}
                </div>
                <div class="folha-list-footer">
                    ${opBadge}
                    ${statusBadge}
                </div>
            </div>
        `;
    }).join('');
};

window.abrirFolhaProducao = function(servicoId) {
    const db = getDB();
    const s = (db.servicos || []).find(x => x.id === servicoId);
    if (!s) {
        folhaVoltarLista();
        return;
    }
    const p = (db.pecas || []).find(x => x.id === s.partId);
    const c = (db.clientes || []).find(x => x.id === s.clienteId);

    folhaActiveServiceId = servicoId;
    const listaView = document.getElementById('folha-lista-view');
    const detalheView = document.getElementById('folha-detalhe-view');
    if (listaView) listaView.classList.add('hidden');
    if (detalheView) detalheView.classList.remove('hidden');

    const pill = document.getElementById('fp-status-pill');
    if (pill) {
        pill.textContent = s.status || 'Em Curso';
        pill.className = 'badge ' + (s.status === 'Concluído' ? 'success' : (s.status === 'Pendente' ? 'warning' : ''));
        if (s.status === 'Em Curso') pill.style.cssText = 'background:rgba(37,99,235,0.12);color:#2563eb;';
        else pill.style.cssText = '';
    }

    const notaBox = document.getElementById('fp-nota-secretaria-box');
    const notaTxt = document.getElementById('fp-nota-secretaria-txt');
    if (notaBox && notaTxt) {
        if (s.observacoes && String(s.observacoes).trim()) {
            notaTxt.textContent = s.observacoes;
            notaBox.classList.remove('hidden');
        } else {
            notaTxt.textContent = '';
            notaBox.classList.add('hidden');
        }
    }

    const setV = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = (val !== undefined && val !== null) ? val : '';
    };

    setV('fp-servico-id', s.id);
    setV('fp-peca-id', s.partId || '');
    setV('fp-cliente', c ? c.name : 'Cliente Desconhecido');
    setV('fp-peca', p ? p.name : '');
    setV('fp-ref', p ? (p.ref || p.refInterna || '') : '');

    setV('fp-data-inicio', s.dataInicioProd || '');
    setV('fp-hora-i-trat', s.horaInicioTrat || '');
    setV('fp-hora-f-trat', s.horaFimTrat || '');
    setV('fp-data-fim', s.dataFimProd || '');

    setV('fp-qty', s.qty || '');
    setV('fp-peso', p && p.peso !== undefined && p.peso !== null ? p.peso : '');
    setV('fp-dm2', p ? (p.dm2 || '') : '');
    setV('fp-potencia', p && p.potencia !== undefined && p.potencia !== null ? p.potencia : '');

    setV('fp-operador', s.trabalhador || '');
    setV('fp-guia', s.guia || '');
    setV('fp-valor-passivacao', s.valorPassivacao || '');
    setV('fp-dimensoes', fpBuildDimensoes(s, p));
    setV('fp-data-prioridade', s.dataPrevista || '');

    setV('fp-deseng-tempo', p ? (p.desengTempo || '') : '');
    setV('fp-deseng', p ? (p.deseng || '') : '');
    setV('fp-decap-tempo', p ? (p.decapTempo || '') : '');
    setV('fp-decap', p ? (p.decap || '') : '');
    setV('fp-electro-tempo', p ? (p.electroTempo || '') : '');
    setV('fp-electro', p ? (p.electro || '') : '');
    setV('fp-passiv-tempo', p ? (p.passivTempo || '') : '');
    setV('fp-passiv', p ? (p.passiv || '') : '');

    setV('fp-hora-i-embalo', s.horaInicioEmbalo || '');
    setV('fp-hora-f-embalo', s.horaFimEmbalo || '');
    setV('fp-limpeza', s.limpezaPosTrat || '');
    setV('fp-tipo-inox', p ? (p.tipoInox || '') : '');

    const okEl = document.getElementById('fp-ok');
    if (okEl) okEl.checked = !!s.qcOk;
    setV('fp-teste-passivacao', s.testePassivacao || '');
    const inspEl = document.getElementById('fp-inspecao-visual');
    if (inspEl) inspEl.checked = !!s.inspecaoVisual;

    setV('fp-obs-tratamento', s.obsTratamento || '');
    setV('fp-obs-qualidade', s.obsQualidade || '');
    setV('fp-data-chegada', s.dataEntrada || '');

    const canEdit = currentUser && currentUser.role === 'EDITOR';
    document.querySelectorAll('#folha-detalhe-view .fp-editable').forEach(el => {
        el.disabled = !canEdit;
    });
    enforceRoles();

    const pc = document.querySelector('.page-content');
    if (pc) pc.scrollTo(0, 0);
};

window.fpSetHoje = function(inputId) {
    const el = document.getElementById(inputId);
    if (!el || el.disabled) return;
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    el.value = `${yyyy}-${mm}-${dd}`;
};

window.fpSetAgora = function(inputId) {
    const el = document.getElementById(inputId);
    if (!el || el.disabled) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    el.value = `${hh}:${min}`;
};

window.fpSetTexto = function(inputId, texto) {
    const el = document.getElementById(inputId);
    if (!el || el.disabled) return;
    el.value = texto;
};

window.guardarFolhaProducao = function() {
    if (!currentUser || currentUser.role !== 'EDITOR') return showToast('Sem permissão.');
    const db = getDB();
    const servicoId = parseInt(document.getElementById('fp-servico-id').value);
    const pecaId = parseInt(document.getElementById('fp-peca-id').value);
    const s = (db.servicos || []).find(x => x.id === servicoId);
    if (!s) return showToast('Serviço não encontrado.');

    const getV = (id) => {
        const el = document.getElementById(id);
        return el ? el.value : '';
    };

    // 1. Gravar dados no Serviço (incluindo campos extra da Folha de Produção)
    const guiaVal = getV('fp-guia').trim();
    if (guiaVal) s.guia = guiaVal;
    const qtyVal = parseInt(getV('fp-qty'));
    if (!isNaN(qtyVal) && qtyVal > 0) s.qty = qtyVal;
    s.trabalhador = getV('fp-operador');
    s.dataPrevista = getV('fp-data-prioridade') || s.dataPrevista;
    s.dataEntrada = getV('fp-data-chegada') || s.dataEntrada;

    s.dataInicioProd = getV('fp-data-inicio');
    s.horaInicioTrat = getV('fp-hora-i-trat');
    s.horaFimTrat = getV('fp-hora-f-trat');
    s.dataFimProd = getV('fp-data-fim');
    s.valorPassivacao = getV('fp-valor-passivacao').trim();
    const dimVal = getV('fp-dimensoes').trim();
    s.dimensoesFicha = dimVal;
    s.horaInicioEmbalo = getV('fp-hora-i-embalo');
    s.horaFimEmbalo = getV('fp-hora-f-embalo');
    s.limpezaPosTrat = getV('fp-limpeza').trim();

    const okEl = document.getElementById('fp-ok');
    s.qcOk = okEl ? okEl.checked : false;
    s.testePassivacao = getV('fp-teste-passivacao').trim();
    const inspEl = document.getElementById('fp-inspecao-visual');
    s.inspecaoVisual = inspEl ? inspEl.checked : false;

    s.obsTratamento = getV('fp-obs-tratamento').trim();
    s.obsQualidade = getV('fp-obs-qualidade').trim();
    s.folhaPreenchidaEm = new Date().toISOString();

    // 2. Gravar automaticamente na Receita Base da Peça Mestre
    const p = (db.pecas || []).find(x => x.id === pecaId);
    if (p) {
        const nomeVal = getV('fp-peca').trim();
        if (nomeVal) p.name = nomeVal;
        p.ref = getV('fp-ref').trim();

        const pesoRaw = getV('fp-peso').trim().replace(',', '.');
        if (pesoRaw === '') {
            p.peso = 0;
        } else {
            const pesoNum = parseFloat(pesoRaw);
            if (!isNaN(pesoNum)) p.peso = pesoNum;
        }

        p.dm2 = getV('fp-dm2').trim();

        const potRaw = getV('fp-potencia').trim().replace(',', '.');
        if (potRaw === '') {
            p.potencia = 0;
        } else {
            const potNum = parseFloat(potRaw);
            if (!isNaN(potNum)) p.potencia = potNum;
        }

        p.tipoInox = getV('fp-tipo-inox').trim();

        p.desengTempo = getV('fp-deseng-tempo').trim();
        p.deseng = getV('fp-deseng').trim();
        p.decapTempo = getV('fp-decap-tempo').trim();
        p.decap = getV('fp-decap').trim();
        p.electroTempo = getV('fp-electro-tempo').trim();
        p.electro = getV('fp-electro').trim();
        p.passivTempo = getV('fp-passiv-tempo').trim();
        p.passiv = getV('fp-passiv').trim();

        p.dimensoesTexto = dimVal;
        const dimMatch = dimVal.match(/^\s*([0-9.,]+)\s*[x×]\s*([0-9.,]+)(?:\s*[x×]\s*([0-9.,]+))?\s*$/i);
        if (dimMatch) {
            p.comprimento = dimMatch[1];
            p.altura = dimMatch[2];
            p.largura = dimMatch[3] || '';
        }
    }

    saveDB(db);
    showToast('Ficha de Produção guardada e sincronizada nos dois locais! ✅');
};

// --- EXPORTAR PARA EXCEL ---
const EXP_PRINCIPAIS_KEYS = new Set([
    'cliente', 'guia', 'ref', 'refInterna', 'peca', 'qty', 'peso', 'pesoTotal',
    'dm2', 'tipoInox', 'ciclo', 'potencia', 'dimensoes', 'dataEntrada',
    'dataPrevista', 'trabalhador', 'status', 'foto', 'observacoes',
    'deseng', 'decap', 'electro', 'passiv'
]);

const EXP_COLUMNS = [
    { key: 'cliente', header: 'Cliente', get: (s, p, c) => c ? c.name : 'Cliente Desconhecido' },
    { key: 'guia', header: 'Guia de Remessa', get: (s) => s.guia || '' },
    { key: 'ref', header: 'Ref', get: (s, p) => p ? (p.ref || '') : '' },
    { key: 'refInterna', header: 'Ref Interna', get: (s, p) => p ? (p.refInterna || '') : '' },
    { key: 'peca', header: 'Designação da Peça', get: (s, p) => p ? (p.name || '') : '' },
    { key: 'qty', header: 'Quantidade', get: (s) => Number(s.qty) || 0 },
    { key: 'peso', header: 'Peso Unit. (kg)', get: (s, p) => (p && p.peso !== undefined && p.peso !== null && p.peso !== '') ? Number(p.peso) : '' },
    { key: 'pesoTotal', header: 'Peso Total (kg)', get: (s, p) => (p && p.peso && s.qty) ? Number((Number(p.peso) * Number(s.qty)).toFixed(3)) : '' },
    { key: 'dm2', header: 'Área (dm²)', get: (s, p) => p ? (p.dm2 || '') : '' },
    { key: 'tipoInox', header: 'Tipo de Inox', get: (s, p) => p ? (p.tipoInox || '') : '' },
    { key: 'ciclo', header: 'Peças/Ciclo', get: (s, p) => (p && p.ciclo) ? Number(p.ciclo) : '' },
    { key: 'potencia', header: 'Potência (A)', get: (s, p) => (p && p.potencia) ? Number(p.potencia) : '' },
    { key: 'dimensoes', header: 'Dimensões', get: (s, p) => fpBuildDimensoes(s, p) },
    { key: 'dataEntrada', header: 'Data de Entrada', get: (s) => s.dataEntrada || '' },
    { key: 'dataPrevista', header: 'Saída Prevista / Prazo', get: (s) => s.dataPrevista || '' },
    { key: 'dataReal', header: 'Data de Entrega', get: (s) => s.dataReal || '' },
    { key: 'trabalhador', header: 'Trabalhador', get: (s) => s.trabalhador || 'Por Atribuir' },
    { key: 'status', header: 'Estado', get: (s) => s.status || '' },
    { key: 'foto', header: 'Foto', get: (s) => s.foto ? 'Sim' : 'Não' },
    { key: 'observacoes', header: 'Observações', get: (s) => s.observacoes || '' },
    { key: 'deseng', header: 'Desengorduramento', get: (s, p) => p ? (p.deseng || '') : '' },
    { key: 'desengTempo', group: 'deseng', header: 'Tempo Deseng.', get: (s, p) => p ? (p.desengTempo || '') : '' },
    { key: 'decap', header: 'Decapagem', get: (s, p) => p ? (p.decap || '') : '' },
    { key: 'decapTempo', group: 'decap', header: 'Tempo Decap.', get: (s, p) => p ? (p.decapTempo || '') : '' },
    { key: 'electro', header: 'Eletropolimento', get: (s, p) => p ? (p.electro || '') : '' },
    { key: 'electroTempo', group: 'electro', header: 'Tempo Eletro.', get: (s, p) => p ? (p.electroTempo || '') : '' },
    { key: 'passiv', header: 'Passivação', get: (s, p) => p ? (p.passiv || '') : '' },
    { key: 'passivTempo', group: 'passiv', header: 'Tempo Passiv.', get: (s, p) => p ? (p.passivTempo || '') : '' },
    {
        key: 'folhaProd',
        header: 'Folha de Produção',
        get: (s) => {
            const parts = [];
            if (s.dataInicioProd || s.horaInicioTrat) parts.push(`Início: ${s.dataInicioProd || ''} ${s.horaInicioTrat || ''}`.trim());
            if (s.dataFimProd || s.horaFimTrat) parts.push(`Fim: ${s.dataFimProd || ''} ${s.horaFimTrat || ''}`.trim());
            if (s.valorPassivacao) parts.push(`Passiv: ${s.valorPassivacao}`);
            if (s.limpezaPosTrat) parts.push(`Limpeza: ${s.limpezaPosTrat}`);
            if (s.qcOk) parts.push('OK: Sim');
            if (s.testePassivacao) parts.push(`Teste Passiv: ${s.testePassivacao}`);
            if (s.inspecaoVisual) parts.push('Insp. Visual: Sim');
            if (s.obsTratamento) parts.push(`Obs Trat: ${s.obsTratamento}`);
            if (s.obsQualidade) parts.push(`QC: ${s.obsQualidade}`);
            return parts.join(' | ');
        }
    }
];

function getExportServicesFiltered(estadoFiltro, clienteFiltro) {
    const db = getDB();
    const servicos = db.servicos || [];
    const clientes = db.clientes || [];
    const pecasMap = new Map((db.pecas || []).map(x => [x.id, x]));
    const clientesMap = new Map(clientes.map(x => [x.id, x]));

    let list = servicos.filter(s => {
        if (estadoFiltro === 'ativos') return s.status === 'Em Curso' || s.status === 'Pendente';
        if (estadoFiltro === 'em_curso') return s.status === 'Em Curso';
        if (estadoFiltro === 'pendente') return s.status === 'Pendente';
        if (estadoFiltro === 'concluidos') return s.status === 'Concluído';
        return true;
    });

    if (clienteFiltro && clienteFiltro !== 'all') {
        const cid = parseInt(clienteFiltro);
        list = list.filter(s => s.clienteId === cid);
    }

    if (estadoFiltro === 'concluidos') {
        list.sort((a, b) => {
            const dA = a.dataReal || a.dataEntrada || '';
            const dB = b.dataReal || b.dataEntrada || '';
            if (dB !== dA) return dB.localeCompare(dA);
            return (Number(b.id) || 0) - (Number(a.id) || 0);
        });
    } else {
        list.sort((a, b) => {
            const cA = clientesMap.get(a.clienteId);
            const cB = clientesMap.get(b.clienteId);
            const nameCmp = (cA ? cA.name : '').localeCompare(cB ? cB.name : '');
            if (nameCmp !== 0) return nameCmp;
            return (a.dataEntrada || '').localeCompare(b.dataEntrada || '');
        });
    }

    return { list, pecasMap, clientesMap };
}

function getSelectedExportCols() {
    const checked = new Set();
    document.querySelectorAll('#exp-cols-grid input[type="checkbox"]:checked').forEach(chk => {
        checked.add(chk.value);
    });
    return EXP_COLUMNS.filter(col => checked.has(col.group || col.key));
}

window.renderExportPage = function() {
    const db = getDB();
    const selCliente = document.getElementById('exp-filtro-cliente');
    if (selCliente) {
        const cur = selCliente.value || 'all';
        const sortedClients = [...(db.clientes || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
        selCliente.innerHTML = '<option value="all">Todos os Clientes</option>';
        sortedClients.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.name;
            selCliente.appendChild(opt);
        });
        selCliente.value = [...selCliente.options].some(o => o.value === cur) ? cur : 'all';
    }
    renderExportPreview();
};

window.expToggleAllCols = function(checked) {
    document.querySelectorAll('#exp-cols-grid input[type="checkbox"]').forEach(chk => {
        chk.checked = !!checked;
    });
    renderExportPreview();
};

window.expTogglePrincipais = function() {
    document.querySelectorAll('#exp-cols-grid input[type="checkbox"]').forEach(chk => {
        chk.checked = EXP_PRINCIPAIS_KEYS.has(chk.value);
    });
    renderExportPreview();
};

window.renderExportPreview = function() {
    const estadoEl = document.getElementById('exp-filtro-estado');
    const clienteEl = document.getElementById('exp-filtro-cliente');
    const countEl = document.getElementById('exp-preview-count');
    const thead = document.getElementById('exp-preview-head');
    const tbody = document.getElementById('exp-preview-body');
    if (!thead || !tbody) return;

    const estadoFiltro = estadoEl ? estadoEl.value : 'ativos';
    const clienteFiltro = clienteEl ? clienteEl.value : 'all';
    const cols = getSelectedExportCols();
    const { list, pecasMap, clientesMap } = getExportServicesFiltered(estadoFiltro, clienteFiltro);

    if (countEl) {
        countEl.textContent = `${list.length} ${list.length === 1 ? 'registo encontrado' : 'registos encontrados'}`;
    }

    if (!cols.length) {
        thead.innerHTML = '';
        tbody.innerHTML = '<tr><td style="text-align:center;padding:1.5rem;color:var(--text-muted);">Selecione pelo menos 1 campo para exportar.</td></tr>';
        return;
    }

    thead.innerHTML = `<tr>${cols.map(c => `<th>${fpEscHtml(c.header)}</th>`).join('')}</tr>`;
    const sample = list.slice(0, 10);
    if (!sample.length) {
        tbody.innerHTML = `<tr><td colspan="${cols.length}" style="text-align:center;padding:2rem;color:var(--text-muted);">Nenhum registo para este filtro.</td></tr>`;
        return;
    }

    tbody.innerHTML = sample.map(s => {
        const p = pecasMap.get(s.partId);
        const c = clientesMap.get(s.clienteId);
        return `<tr>${cols.map(col => `<td>${fpEscHtml(col.get(s, p, c))}</td>`).join('')}</tr>`;
    }).join('');
};

function downloadExcelFile(rows, cols, sheetName, filePrefix) {
    const today = new Date().toISOString().split('T')[0];
    if (typeof XLSX !== 'undefined') {
        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!cols'] = cols.map(col => {
            let maxLen = col.header.length;
            rows.forEach(r => {
                const v = r[col.header] !== undefined && r[col.header] !== null ? String(r[col.header]) : '';
                if (v.length > maxLen) maxLen = v.length;
            });
            return { wch: Math.min(Math.max(maxLen + 3, 10), 45) };
        });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        XLSX.writeFile(wb, `${filePrefix}_${today}.xlsx`);
        showToast(`Excel exportado (${rows.length} registos)! ✅`);
        return;
    }

    // Fallback CSV compatível com Excel PT caso esteja offline sem CDN SheetJS
    const sep = ';';
    const escCsv = (val) => {
        const str = val !== undefined && val !== null ? String(val) : '';
        if (str.includes(sep) || str.includes('"') || str.includes('\n')) {
            return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
    };
    const headers = cols.map(c => escCsv(c.header)).join(sep);
    const lines = rows.map(r => cols.map(c => escCsv(r[c.header])).join(sep));
    const csvContent = '\uFEFF' + [headers, ...lines].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filePrefix}_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Ficheiro CSV para Excel exportado (${rows.length} registos)! ✅`);
}

window.exportarExcelPersonalizado = function() {
    const estadoEl = document.getElementById('exp-filtro-estado');
    const clienteEl = document.getElementById('exp-filtro-cliente');
    const estadoFiltro = estadoEl ? estadoEl.value : 'ativos';
    const clienteFiltro = clienteEl ? clienteEl.value : 'all';
    const cols = getSelectedExportCols();

    if (!cols.length) return showToast('Selecione pelo menos 1 campo para exportar.');

    const { list, pecasMap, clientesMap } = getExportServicesFiltered(estadoFiltro, clienteFiltro);
    if (!list.length) return showToast('Não há registos para exportar neste filtro.');

    const rows = list.map(s => {
        const p = pecasMap.get(s.partId);
        const c = clientesMap.get(s.clienteId);
        const obj = {};
        cols.forEach(col => {
            obj[col.header] = col.get(s, p, c);
        });
        return obj;
    });

    const prefixMap = {
        ativos: 'Tratinox_Trabalhos_em_Curso',
        em_curso: 'Tratinox_Em_Curso',
        pendente: 'Tratinox_Pendentes',
        concluidos: 'Tratinox_Historico'
    };
    downloadExcelFile(rows, cols, 'Trabalhos', prefixMap[estadoFiltro] || 'Tratinox_Export');
};

window.exportarTrabalhosCursoRapido = function() {
    const cols = EXP_COLUMNS.filter(col => EXP_PRINCIPAIS_KEYS.has(col.group || col.key));
    const { list, pecasMap, clientesMap } = getExportServicesFiltered('ativos', 'all');
    if (!list.length) return showToast('Não há trabalhos em curso para exportar.');

    const rows = list.map(s => {
        const p = pecasMap.get(s.partId);
        const c = clientesMap.get(s.clienteId);
        const obj = {};
        cols.forEach(col => {
            obj[col.header] = col.get(s, p, c);
        });
        return obj;
    });

    downloadExcelFile(rows, cols, 'Trabalhos em Curso', 'Tratinox_Trabalhos_em_Curso');
};
