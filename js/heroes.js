import { formatDateDDMMYYYY, getEffectivePartySize } from './api.js?v=4';

const HERO_PERIOD_LABELS = {
  7: { badge: 'Acumulado Semanal (Últimos 7 días)', colHeader: 'Partidas (7d)' },
  30: { badge: 'Acumulado Mensual (Últimos 30 días)', colHeader: 'Partidas (30d)' },
  90: { badge: 'Acumulado Trimestral (Últimos 90 días)', colHeader: 'Partidas (90d)' }
};

const PARTY_FILTER_OPTIONS = [
  { key: 'all', label: 'Todas', subtitle: 'todos los tipos de party' },
  { key: 'party', label: 'En Party (2+)', subtitle: 'partidas en party (2, 3 o 5)' },
  { key: '1', label: '👤 Solo (1)', subtitle: 'Solo Queue' },
  { key: '2', label: '👥 Dúo (2)', subtitle: 'Party de 2' },
  { key: '3', label: '☘️ Trío (3)', subtitle: 'Party de 3' },
  { key: '5', label: '🖐️ Party 5', subtitle: 'Party de 5' }
];

function matchesPartyFilter(effectivePartySize, filterKey) {
  if (!filterKey || filterKey === 'all') return true;
  if (filterKey === 'party') return effectivePartySize > 1;
  return effectivePartySize === Number(filterKey);
}

/**
 * Renderiza el Top Héroes del grupo según el período seleccionado (7, 30 o 90 días)
 * y el filtro por tipo de party.
 */
export function renderTopHeroesView(
  playersData,
  container,
  periodDays = 7,
  onPeriodChange = null,
  partyFilter = 'all',
  onPartyFilterChange = null,
  selectedPlayerIds = new Set(),
  onPlayerFilterChange = null
) {
  const days = HERO_PERIOD_LABELS[periodDays] ? periodDays : 7;
  const meta = HERO_PERIOD_LABELS[days];
  const activeFilterObj = PARTY_FILTER_OPTIONS.find(f => f.key === partyFilter) || PARTY_FILTER_OPTIONS[0];
  const activeFilter = activeFilterObj.key;

  const nowSec = Date.now() / 1000;
  const cutoffSec = nowSec - (days * 24 * 60 * 60);
  const fromDateStr = formatDateDDMMYYYY(cutoffSec);
  const toDateStr = formatDateDDMMYYYY(nowSec);

  const validPlayers = (playersData || []).filter(Boolean);
  const selectedSet = selectedPlayerIds instanceof Set ? selectedPlayerIds : new Set();
  const activeIdSet = new Set(validPlayers.map(p => p.accountId));
  const validSelectedIds = new Set([...selectedSet].filter(id => activeIdSet.has(id)));
  const hasPlayerFilter = validSelectedIds.size > 0;

  // Indexar partidas de todo el grupo por matchId para complementar party_size cuando falte
  const matchIndex = new Map();
  validPlayers.forEach(p => {
    (p.matches || []).forEach(m => {
      if (!m.matchId) return;
      if (!matchIndex.has(m.matchId)) {
        matchIndex.set(m.matchId, []);
      }
      matchIndex.get(m.matchId).push({ accountId: p.accountId, isRadiant: m.isRadiant });
    });
  });

  const targetPlayers = hasPlayerFilter
    ? validPlayers.filter(p => validSelectedIds.has(p.accountId))
    : validPlayers;

  const heroMap = {};

  targetPlayers.forEach(p => {
    (p.matches || []).forEach(m => {
      if (m.started && m.started >= cutoffSec && m.heroName) {
        const participants = matchIndex.get(m.matchId) || [];
        const sameTeamCount = participants.filter(entry => entry.isRadiant === m.isRadiant).length || 1;
        const effectivePartySize = getEffectivePartySize(m, sameTeamCount);

        if (!matchesPartyFilter(effectivePartySize, activeFilter)) return;

        if (!heroMap[m.heroName]) {
          heroMap[m.heroName] = {
            name: m.heroName,
            icon: m.heroIcon,
            img: m.heroImg,
            total: 0,
            wins: 0,
            losses: 0,
            kills: 0,
            deaths: 0,
            assists: 0
          };
        }
        heroMap[m.heroName].total += 1;
        if (m.won) heroMap[m.heroName].wins += 1;
        else heroMap[m.heroName].losses += 1;
        heroMap[m.heroName].kills += (m.kills || 0);
        heroMap[m.heroName].deaths += (m.deaths || 0);
        heroMap[m.heroName].assists += (m.assists || 0);
      }
    });
  });

  const sortedHeroes = Object.values(heroMap)
    .map(h => ({
      ...h,
      winRate: (h.wins / h.total) * 100,
      kda: `${(h.kills / h.total).toFixed(1)} / ${(h.deaths / h.total).toFixed(1)} / ${(h.assists / h.total).toFixed(1)}`
    }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return b.winRate - a.winRate;
    });

  const heroRows = sortedHeroes.map((h, idx) => `
    <tr>
      <td><strong>#${idx + 1}</strong></td>
      <td>
        <div style="display:flex; align-items:center; gap:8px;">
          <img src="${h.icon || h.img || 'assets/icons/dota2-logo.png'}" style="width:28px; border-radius:3px;" onerror="this.style.display='none';">
          <strong>${h.name}</strong>
        </div>
      </td>
      <td>${h.total}</td>
      <td><span class="green">${h.wins}W</span> / <span class="red">${h.losses}L</span></td>
      <td>
        <span class="${h.winRate >= 50 ? 'green' : 'red'}" style="font-weight:700;">${h.winRate.toFixed(1)}%</span>
        <div class="progress-bar-bg" style="width:100px;">
          <div class="progress-bar-fill" style="width:${h.winRate}%; background:${h.winRate >= 50 ? '#22c55e' : '#ef4444'};"></div>
        </div>
      </td>
      <td>${h.kda}</td>
    </tr>
  `).join('');

  const selectedNamesLabel = hasPlayerFilter
    ? targetPlayers.map(p => p.name).join(', ')
    : 'todo el grupo';

  const playerPillsHtml = validPlayers.map(p => {
    const isSelected = validSelectedIds.has(p.accountId);
    return `
      <button type="button" class="player-filter-pill hero-player-pill ${isSelected ? 'active' : ''}" data-player-id="${p.accountId}">
        <img src="${p.avatar}" alt="${p.name}" class="player-filter-avatar" onerror="this.onerror=null;this.src='assets/icons/dota2-logo.png';">
        <span>${p.name}</span>
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="view-container">
      <div class="view-header-row">
        <div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <h2>🦸 Héroes más Jugados${hasPlayerFilter ? '' : ' por el Grupo'}</h2>
            <span class="weekly-period-badge">📅 ${meta.badge}</span>
          </div>
          <p class="subtitle">Elecciones y rendimiento de héroes (${fromDateStr} al ${toDateStr}) • Jugadores: <strong>${selectedNamesLabel}</strong> • Filtro: <strong>${activeFilterObj.subtitle}</strong>.</p>
        </div>
        <div class="sort-toggle-group" role="group" aria-label="Filtro de período">
          <span class="sort-label">Período:</span>
          <button type="button" class="sort-btn period-btn ${days === 7 ? 'active' : ''}" data-days="7">7 Días (Semanal)</button>
          <button type="button" class="sort-btn period-btn ${days === 30 ? 'active' : ''}" data-days="30">30 Días</button>
          <button type="button" class="sort-btn period-btn ${days === 90 ? 'active' : ''}" data-days="90">Últ. 90 Días</button>
        </div>
      </div>

      <div class="matches-player-filter-bar" style="margin-bottom:12px;">
        <span class="matches-player-filter-label">Jugadores:</span>
        <button type="button" class="player-filter-pill hero-player-pill ${!hasPlayerFilter ? 'active' : ''}" data-player-id="all">Todos</button>
        ${playerPillsHtml}
      </div>

      <div class="heroes-party-filter-bar">
        <div class="sort-toggle-group party-filter-group" role="group" aria-label="Filtro por tipo de party">
          <span class="sort-label">Tipo de Party:</span>
          ${PARTY_FILTER_OPTIONS.map(f => `
            <button type="button" class="sort-btn hero-party-btn ${activeFilter === f.key ? 'active' : ''}" data-party-filter="${f.key}">${f.label}</button>
          `).join('')}
        </div>
      </div>

      <table class="matches-table" style="font-size:1rem;">
        <thead>
          <tr>
            <th>#</th>
            <th>Héroe</th>
            <th>${meta.colHeader}</th>
            <th>V/D</th>
            <th>Winrate</th>
            <th>Promedio K/D/A</th>
          </tr>
        </thead>
        <tbody>
          ${heroRows || `<tr><td colspan="6" style="text-align:center; padding:20px; color:#777;">Sin partidas registradas para ${activeFilterObj.subtitle} en los últimos ${days} días</td></tr>`}
        </tbody>
      </table>
    </div>
  `;

  if (onPeriodChange) {
    container.querySelectorAll('.period-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const selectedDays = parseInt(btn.dataset.days, 10);
        if (selectedDays && selectedDays !== days) {
          onPeriodChange(selectedDays);
        }
      });
    });
  }

  if (onPartyFilterChange) {
    container.querySelectorAll('.hero-party-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const selectedFilter = btn.dataset.partyFilter;
        if (selectedFilter && selectedFilter !== activeFilter) {
          onPartyFilterChange(selectedFilter);
        }
      });
    });
  }

  if (onPlayerFilterChange) {
    container.querySelectorAll('.hero-player-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.playerId;
        const nextSet = new Set(validSelectedIds);
        if (val === 'all') {
          nextSet.clear();
        } else {
          const pid = parseInt(val, 10);
          if (nextSet.has(pid)) nextSet.delete(pid);
          else nextSet.add(pid);
        }
        onPlayerFilterChange(nextSet);
      });
    });
  }
}
