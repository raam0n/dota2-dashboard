import { CONFIG } from './config.js';
import { 
  getActivePlayerIds, 
  getAllConfiguredPlayerIds, 
  getDisabledPlayerIds, 
  saveDisabledPlayerIds, 
  saveActivePlayerIds, 
  getPlayerStats,
  getHeroesMap,
  fetchLiveMatches
} from './api.js?v=4';
import { renderPlayersGrid, showPlayerModal } from './dashboard.js?v=3';
import { renderWeeklyView } from './weekly.js';
import { renderTopHeroesView } from './heroes.js?v=6';
import { renderSynergyView } from './synergy.js?v=4';
import { renderMatchesView } from './matches.js?v=5';

const state = {
  currentTab: 'ranking', // 'ranking' | 'weekly' | 'synergy' | 'heroes' | 'matches'
  eloSortBy: 'current',  // 'current' | 'max'
  periodDays: 7,         // 7 | 30 | 90
  heroPartyFilter: 'all',        // 'all' | 'party' | '1' | '2' | '3' | '5'
  heroPlayerFilterIds: new Set(), // Vacío = todos los jugadores
  synergyHeroPartyFilter: 'all', // 'all' | 'party' | '1' | '2' | '3' | '5'
  selectedSynergyPlayerId: null,
  playerIds: getActivePlayerIds(),
  playersData: [],
  isLoading: false,
  pollTimer: null
};

const elements = {
  contentArea: document.getElementById('contentArea'),
  liveStatusBar: document.getElementById('liveStatusBar'),
  rankingToolbar: document.getElementById('rankingToolbar'),
  sortBtns: document.querySelectorAll('.sort-btn'),
  navTabs: document.querySelectorAll('.nav-tab'),
  refreshBtn: document.getElementById('refreshBtn'),
  addPlayerBtn: document.getElementById('addPlayerBtn'),
  addPlayerModal: document.getElementById('addPlayerModal'),
  addPlayerInput: document.getElementById('addPlayerInput'),
  confirmAddBtn: document.getElementById('confirmAddBtn'),
  cancelAddBtn: document.getElementById('cancelAddBtn'),
  managePlayersBtn: document.getElementById('managePlayersBtn'),
  managePlayersModal: document.getElementById('managePlayersModal'),
  closeManageBtn: document.getElementById('closeManageBtn'),
  playersChecklistContainer: document.getElementById('playersChecklistContainer'),
  searchPlayersListInput: document.getElementById('searchPlayersListInput'),
  selectAllPlayersBtn: document.getElementById('selectAllPlayersBtn'),
  deselectAllPlayersBtn: document.getElementById('deselectAllPlayersBtn'),
  resetDefaultPlayersBtn: document.getElementById('resetDefaultPlayersBtn'),
  applyPlayersListBtn: document.getElementById('applyPlayersListBtn'),
  checklistSummaryText: document.getElementById('checklistSummaryText'),
  activeCountBadge: document.getElementById('activeCountBadge'),
  modalOverlay: document.getElementById('modalOverlay'),
  modalContainer: document.getElementById('modalContainer')
};

async function init() {
  setupEventListeners();
  await loadAllData(false);
  updateLiveStatus();
  setInterval(updateLiveStatus, 60000);
  startPolling();
}

function setupEventListeners() {
  // Cambio de pestañas
  elements.navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      elements.navTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.currentTab = tab.dataset.tab;
      renderCurrentView();
    });
  });

  // Ordenar por MMR actual vs Max
  elements.sortBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      elements.sortBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.eloSortBy = btn.dataset.sort;
      renderCurrentView();
    });
  });

  // Refrescar
  elements.refreshBtn.addEventListener('click', async () => {
    elements.refreshBtn.disabled = true;
    elements.refreshBtn.innerHTML = '🔄 Cargando...';
    await Promise.all([loadAllData(true), updateLiveStatus()]);
    elements.refreshBtn.disabled = false;
    elements.refreshBtn.innerHTML = '🔄 Refrescar';
  });

  // Agregar jugador
  elements.addPlayerBtn.addEventListener('click', () => {
    elements.addPlayerModal.classList.add('active');
    elements.addPlayerInput.value = '';
    elements.addPlayerInput.focus();
  });

  elements.cancelAddBtn.addEventListener('click', () => {
    elements.addPlayerModal.classList.remove('active');
  });

  elements.confirmAddBtn.addEventListener('click', async () => {
    const val = elements.addPlayerInput.value.trim();
    if (!val) return;
    const allConfigured = getAllConfiguredPlayerIds();
    const newIds = val.split(',')
      .map(s => parseInt(s.trim(), 10))
      .filter(n => !isNaN(n) && !allConfigured.includes(n));

    if (newIds.length > 0) {
      allConfigured.push(...newIds);
      saveActivePlayerIds(allConfigured);
      const disabled = getDisabledPlayerIds().filter(id => !newIds.includes(id));
      saveDisabledPlayerIds(disabled);
      state.playerIds = getActivePlayerIds();
      elements.addPlayerModal.classList.remove('active');
      await loadAllData(true);
    } else {
      alert('Ingresa uno o varios Account IDs de Dota 2 válidos (ej: 70388657).');
    }
  });

  // Gestionar / Personalizar jugadores
  elements.managePlayersBtn.addEventListener('click', () => openManagePlayersModal());
  elements.closeManageBtn.addEventListener('click', () => elements.managePlayersModal.classList.remove('active'));

  elements.selectAllPlayersBtn.addEventListener('click', () => {
    elements.playersChecklistContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.checked = true;
      cb.closest('.player-check-item').classList.add('checked');
    });
    updateChecklistSummary();
  });

  elements.deselectAllPlayersBtn.addEventListener('click', () => {
    elements.playersChecklistContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.checked = false;
      cb.closest('.player-check-item').classList.remove('checked');
    });
    updateChecklistSummary();
  });

  elements.resetDefaultPlayersBtn.addEventListener('click', async () => {
    if (!confirm(`¿Restaurar los ${CONFIG.DEFAULT_PLAYERS.length} jugadores predeterminados?`)) return;
    localStorage.removeItem(CONFIG.STORAGE_KEY_PLAYERS);
    localStorage.removeItem(CONFIG.STORAGE_KEY_DISABLED);
    state.playerIds = getActivePlayerIds();
    elements.managePlayersModal.classList.remove('active');
    await loadAllData(true);
  });

  elements.applyPlayersListBtn.addEventListener('click', async () => {
    const disabled = [];
    elements.playersChecklistContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      if (!cb.checked) disabled.push(parseInt(cb.value, 10));
    });
    saveDisabledPlayerIds(disabled);
    state.playerIds = getActivePlayerIds();
    elements.managePlayersModal.classList.remove('active');
    await loadAllData(false);
  });

  elements.searchPlayersListInput.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    elements.playersChecklistContainer.querySelectorAll('.player-check-item').forEach(item => {
      item.style.display = item.textContent.toLowerCase().includes(q) ? 'flex' : 'none';
    });
  });

  elements.modalOverlay.addEventListener('click', (e) => {
    if (e.target === elements.modalOverlay) elements.modalOverlay.classList.remove('active');
  });
  elements.addPlayerModal.addEventListener('click', (e) => {
    if (e.target === elements.addPlayerModal) elements.addPlayerModal.classList.remove('active');
  });
  elements.managePlayersModal.addEventListener('click', (e) => {
    if (e.target === elements.managePlayersModal) elements.managePlayersModal.classList.remove('active');
  });
}

async function fetchPlayersBatch(playerIds, forceRefresh = false) {
  await getHeroesMap();
  const results = [];
  const batchSize = 6;
  for (let i = 0; i < playerIds.length; i += batchSize) {
    const batch = playerIds.slice(i, i + batchSize);
    const batchRes = await Promise.all(batch.map(id => getPlayerStats(id, forceRefresh)));
    results.push(...batchRes.filter(Boolean));
  }
  return results;
}

async function loadAllData(forceRefresh = false) {
  state.isLoading = true;
  elements.contentArea.innerHTML = `
    <div class="loading-box">
      <div class="spinner"></div>
      <p>Cargando partidas Ranked de ${state.playerIds.length} jugadores de Dota 2...</p>
    </div>
  `;

  try {
    state.playersData = await fetchPlayersBatch(state.playerIds, forceRefresh);
    if (!state.selectedSynergyPlayerId && state.playersData.length > 0) {
      state.selectedSynergyPlayerId = state.playersData[0].accountId;
    }
  } catch (err) {
    console.error('Error cargando jugadores:', err);
  } finally {
    state.isLoading = false;
    renderCurrentView();
  }
}

function handlePeriodChange(newDays) {
  state.periodDays = newDays;
  renderCurrentView();
}

function handleSelectSynergyPlayer(playerId) {
  state.selectedSynergyPlayerId = playerId;
  renderCurrentView();
}

function handleHeroPartyFilterChange(newFilter) {
  state.heroPartyFilter = newFilter;
  renderCurrentView();
}

function handleHeroPlayerFilterChange(nextSet) {
  state.heroPlayerFilterIds = nextSet;
  renderCurrentView();
}

function handleSynergyHeroPartyFilterChange(newFilter) {
  state.synergyHeroPartyFilter = newFilter;
  renderCurrentView();
}

function renderCurrentView() {
  if (elements.activeCountBadge) {
    elements.activeCountBadge.textContent = state.playerIds.length;
  }

  if (elements.rankingToolbar) {
    elements.rankingToolbar.style.display = state.currentTab === 'ranking' ? 'flex' : 'none';
  }

  if (state.isLoading) return;

  if (state.currentTab === 'ranking') {
    elements.contentArea.className = 'ranking-list-container';
    renderPlayersGrid(state.playersData, elements.contentArea, onCardClick, onRemovePlayer, state.eloSortBy);
  } else if (state.currentTab === 'weekly') {
    elements.contentArea.className = '';
    renderWeeklyView(state.playersData, elements.contentArea, state.periodDays, handlePeriodChange);
  } else if (state.currentTab === 'synergy') {
    elements.contentArea.className = '';
    renderSynergyView(
      state.playersData,
      elements.contentArea,
      state.periodDays,
      state.selectedSynergyPlayerId,
      handlePeriodChange,
      handleSelectSynergyPlayer,
      state.synergyHeroPartyFilter,
      handleSynergyHeroPartyFilterChange
    );
  } else if (state.currentTab === 'heroes') {
    elements.contentArea.className = '';
    renderTopHeroesView(
      state.playersData,
      elements.contentArea,
      state.periodDays,
      handlePeriodChange,
      state.heroPartyFilter,
      handleHeroPartyFilterChange,
      state.heroPlayerFilterIds,
      handleHeroPlayerFilterChange
    );
  } else if (state.currentTab === 'matches') {
    elements.contentArea.className = '';
    renderMatchesView(state.playersData, elements.contentArea);
  }
}

function onCardClick(player) {
  showPlayerModal(player, elements.modalContainer, elements.modalOverlay);
}

async function onRemovePlayer(accountId) {
  if (!confirm('¿Deseas ocultar este jugador del dashboard?')) return;
  const disabled = getDisabledPlayerIds();
  if (!disabled.includes(accountId)) {
    disabled.push(accountId);
    saveDisabledPlayerIds(disabled);
  }
  state.playerIds = getActivePlayerIds();
  state.playersData = state.playersData.filter(p => p.accountId !== accountId);
  if (state.selectedSynergyPlayerId === accountId) {
    state.selectedSynergyPlayerId = state.playersData[0]?.accountId || null;
  }
  renderCurrentView();
}

function dateStrToSortableInt(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const m = dateStr.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return 0;
  return parseInt(`${m[3]}${m[2]}${m[1]}`, 10) || 0;
}

function openManagePlayersModal() {
  const allConfigured = getAllConfiguredPlayerIds();
  const disabledIds = getDisabledPlayerIds();
  const nameMap = new Map();
  const lastMatchMap = new Map();
  const lastMatchTsMap = new Map();

  CONFIG.DEFAULT_PLAYERS.forEach(p => nameMap.set(p.id, p.name));
  state.playersData.forEach(p => {
    if (p && p.accountId) {
      if (p.name) nameMap.set(p.accountId, p.name);
      if (p.lastMatchDate) lastMatchMap.set(p.accountId, p.lastMatchDate);
      if (p.lastMatchTimestamp) lastMatchTsMap.set(p.accountId, p.lastMatchTimestamp);
    }
  });

  const sortedIds = [...allConfigured].sort((a, b) => {
    const dayA = dateStrToSortableInt(lastMatchMap.get(a));
    const dayB = dateStrToSortableInt(lastMatchMap.get(b));
    if (dayB !== dayA) return dayB - dayA;
    const tsA = lastMatchTsMap.get(a) ?? -1;
    const tsB = lastMatchTsMap.get(b) ?? -1;
    if (tsB !== tsA) return tsB - tsA;
    return (nameMap.get(a) || '').localeCompare(nameMap.get(b) || '');
  });

  elements.playersChecklistContainer.innerHTML = sortedIds.map(id => {
    const isChecked = !disabledIds.includes(id);
    const playerName = nameMap.get(id) || `Player #${id}`;
    const lastMatchStr = lastMatchMap.get(id) || 'Cargando...';
    return `
      <label class="player-check-item ${isChecked ? 'checked' : ''}" data-item-id="${id}">
        <input type="checkbox" value="${id}" ${isChecked ? 'checked' : ''}>
        <div class="player-check-info">
          <span class="player-check-name" title="${playerName}">${playerName}</span>
          <span class="player-check-id">ID: ${id} • Últ. partida: ${lastMatchStr}</span>
        </div>
      </label>
    `;
  }).join('');

  elements.playersChecklistContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', () => {
      cb.closest('.player-check-item').classList.toggle('checked', cb.checked);
      updateChecklistSummary();
    });
  });

  elements.searchPlayersListInput.value = '';
  updateChecklistSummary();
  elements.managePlayersModal.classList.add('active');
}

function updateChecklistSummary() {
  const total = elements.playersChecklistContainer.querySelectorAll('input[type="checkbox"]').length;
  const checked = elements.playersChecklistContainer.querySelectorAll('input[type="checkbox"]:checked').length;
  elements.checklistSummaryText.textContent = `${checked} de ${total} seleccionados`;
}

function startPolling() {
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = setInterval(async () => {
    if (document.hidden || state.isLoading) return;
    console.log('🔄 Actualizando datos de Dota 2...');
    try {
      state.playersData = await fetchPlayersBatch(state.playerIds, true);
      renderCurrentView();
    } catch (e) {
      console.warn('Error en polling:', e);
    }
  }, CONFIG.POLL_INTERVAL_MS);
}

window.addEventListener('DOMContentLoaded', init);

async function updateLiveStatus() {
  if (!elements.liveStatusBar) return;

  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const liveGames = await fetchLiveMatches(state.playerIds);

  if (!liveGames || liveGames.length === 0) {
    elements.liveStatusBar.className = 'live-status-bar';
    elements.liveStatusBar.innerHTML = `
      <span class="live-time-stamp">${timeStr}</span>
      <span class="live-idle-text">⚔️ No hay partidas en curso en este momento (monitoreando en vivo)</span>
    `;
    return;
  }

  const nameMap = new Map();
  state.playersData.forEach(p => {
    if (p) nameMap.set(Number(p.accountId), p.name);
  });

  elements.liveStatusBar.className = 'live-status-bar live-status-bar--active';
  elements.liveStatusBar.innerHTML = `
    <div class="live-active-header">
      <span class="live-badge"><span class="live-dot"></span> EN VIVO</span>
      <span class="live-time-stamp">${timeStr}</span>
    </div>
    <div class="live-games-list">
      ${liveGames.map(g => {
        const mins = Math.floor((g.gameTime || 0) / 60);
        const secs = String((g.gameTime || 0) % 60).padStart(2, '0');
        const playersHtml = g.players.map(p => {
          const pName = nameMap.get(p.accountId) || `Player #${p.accountId}`;
          return `
            <span class="live-player-pill">
              ${p.heroImg ? `<img src="${p.heroImg}" alt="${p.heroName}" class="live-hero-img">` : ''}
              <strong>${pName}</strong> (${p.heroName})
            </span>
          `;
        }).join('');
        return `
          <div class="live-game-item">
            <div class="live-game-players">${playersHtml}</div>
            <div class="live-game-meta">
              <span>⏱ ${mins}:${secs}</span>
              <span>⚔️ ${g.radiantScore} - ${g.direScore}</span>
              ${g.averageMmr ? `<span>~${g.averageMmr} MMR</span>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
