import { getRankTierName, getEffectivePartySize } from './api.js?v=4';

function formatMatchDateTime(unixSeconds) {
  if (!unixSeconds) return 'Fecha desconocida';
  const d = new Date(unixSeconds * 1000);
  const now = new Date();
  const diffMs = now - d;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffHours / 24);

  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');

  if (diffHours < 1) {
    const mins = Math.max(1, Math.floor(diffMs / (1000 * 60)));
    return `Hace ${mins} min`;
  }
  if (diffHours < 24) {
    return `Hace ${diffHours}h (${hh}:${mm})`;
  }
  if (diffDays === 1) {
    return `Ayer ${hh}:${mm}`;
  }
  return `${day}/${month} ${hh}:${mm}`;
}

function formatDuration(seconds) {
  if (!seconds) return '--:--';
  const mins = Math.floor(seconds / 60);
  const secs = String(seconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

let currentFilter = 'all'; // 'all' | 'party' | 'solo' | 'win' | 'loss'
let selectedPlayerIds = new Set(); // Vacío = todos los jugadores

export function renderMatchesView(playersData, container) {
  const validPlayers = (playersData || []).filter(Boolean);
  if (validPlayers.length === 0) {
    container.innerHTML = `<div class="empty-state">No hay datos de jugadores para mostrar partidas.</div>`;
    return;
  }

  // Limpiar IDs seleccionados que ya no estén activos en el dashboard
  const activeIdSet = new Set(validPlayers.map(p => p.accountId));
  for (const id of [...selectedPlayerIds]) {
    if (!activeIdSet.has(id)) selectedPlayerIds.delete(id);
  }

  // Agrupar partidas por matchId
  const matchesMap = new Map();

  validPlayers.forEach(player => {
    if (!Array.isArray(player.matches)) return;
    player.matches.forEach(m => {
      if (!m.matchId) return;
      if (!matchesMap.has(m.matchId)) {
        matchesMap.set(m.matchId, {
          matchId: m.matchId,
          started: m.started || 0,
          duration: m.duration || 0,
          averageRank: m.averageRank || null,
          participants: []
        });
      }
      const entry = matchesMap.get(m.matchId);
      // Evitar duplicados si el mismo jugador apareciera dos veces
      if (!entry.participants.some(p => p.accountId === player.accountId)) {
        entry.participants.push({
          accountId: player.accountId,
          name: player.name,
          avatar: player.avatar,
          heroId: m.heroId,
          heroName: m.heroName,
          heroImg: m.heroImg,
          heroIcon: m.heroIcon,
          won: m.won,
          isRadiant: m.isRadiant,
          partySize: m.partySize || null,
          kills: m.kills ?? 0,
          deaths: m.deaths ?? 0,
          assists: m.assists ?? 0,
          kda: m.kda || '0/0/0'
        });
      }
    });
  });

  // Calcular tamaño efectivo de party por participante (mismo criterio que Sinergia)
  const allMatches = Array.from(matchesMap.values())
    .map(match => {
      match.participants.forEach(p => {
        const sameTeamCount = match.participants.filter(other => other.isRadiant === p.isRadiant).length || 1;
        p.effectivePartySize = getEffectivePartySize({ partySize: p.partySize }, sameTeamCount);
      });
      return match;
    })
    .sort((a, b) => b.started - a.started);

  const hasPlayerFilter = selectedPlayerIds.size > 0;

  // Filtrar primero por jugadores seleccionados (si hay alguno tildado)
  const playerFilteredMatches = hasPlayerFilter
    ? allMatches.filter(m => m.participants.some(p => selectedPlayerIds.has(p.accountId)))
    : allMatches;

  // Helper para obtener los participantes relevantes al filtro actual
  const getRelevantParticipants = (match) => {
    if (!hasPlayerFilter) return match.participants;
    return match.participants.filter(p => selectedPlayerIds.has(p.accountId));
  };

  // Calcular resumen rápido sobre el conjunto filtrado por jugador
  const totalCount = playerFilteredMatches.length;
  const partyMatchesCount = playerFilteredMatches.filter(m =>
    getRelevantParticipants(m).some(p => p.effectivePartySize >= 2)
  ).length;
  const soloMatchesCount = playerFilteredMatches.filter(m =>
    getRelevantParticipants(m).some(p => p.effectivePartySize === 1)
  ).length;

  // Aplicar filtro de tipo/resultado
  const filteredMatches = playerFilteredMatches.filter(m => {
    const rel = getRelevantParticipants(m);
    const allWon = rel.every(p => p.won);
    const allLost = rel.every(p => !p.won);
    if (currentFilter === 'party') return rel.some(p => p.effectivePartySize >= 2);
    if (currentFilter === 'solo') return rel.some(p => p.effectivePartySize === 1);
    if (currentFilter === 'win') return allWon;
    if (currentFilter === 'loss') return allLost;
    return true;
  });

  // Mostrar hasta 200 cuando hay filtros activos (para cubrir los 90 días completos) o 80 en vista general
  const maxVisible = (hasPlayerFilter || currentFilter !== 'all') ? 200 : 80;
  const visibleMatches = filteredMatches.slice(0, maxVisible);

  const playerPillsHtml = validPlayers.map(p => {
    const isSelected = selectedPlayerIds.has(p.accountId);
    return `
      <button type="button" class="player-filter-pill ${isSelected ? 'active' : ''}" data-player-id="${p.accountId}">
        <img src="${p.avatar}" alt="${p.name}" class="player-filter-avatar" onerror="this.onerror=null;this.src='assets/icons/dota2-logo.png';">
        <span>${p.name}</span>
      </button>
    `;
  }).join('');

  const html = `
    <div class="matches-view-container">
      <div class="matches-toolbar">
        <div class="matches-toolbar-left">
          <h2 class="matches-title">⚔️ Últimas Partidas del Grupo</h2>
          <span class="matches-subtitle">
            ${filteredMatches.length} mostradas (de ${totalCount} registradas) · ${partyMatchesCount} en party · ${soloMatchesCount} solo
          </span>
        </div>
        <div class="matches-filter-group">
          <button type="button" class="filter-pill ${currentFilter === 'all' ? 'active' : ''}" data-filter="all">Todas</button>
          <button type="button" class="filter-pill ${currentFilter === 'party' ? 'active' : ''}" data-filter="party">👥 En party (2+)</button>
          <button type="button" class="filter-pill ${currentFilter === 'solo' ? 'active' : ''}" data-filter="solo">👤 Solo (${soloMatchesCount})</button>
          <button type="button" class="filter-pill ${currentFilter === 'win' ? 'active' : ''}" data-filter="win">✅ Victorias</button>
          <button type="button" class="filter-pill ${currentFilter === 'loss' ? 'active' : ''}" data-filter="loss">❌ Derrotas</button>
        </div>
      </div>

      <div class="matches-player-filter-bar">
        <span class="matches-player-filter-label">Jugadores:</span>
        <button type="button" class="player-filter-pill ${!hasPlayerFilter ? 'active' : ''}" data-player-id="all">Todos</button>
        ${playerPillsHtml}
      </div>

      ${visibleMatches.length === 0 ? `
        <div class="empty-state" style="margin-top:24px;">No hay partidas que coincidan con este filtro.</div>
      ` : `
        <div class="matches-list">
          ${visibleMatches.map(m => renderMatchRow(m, hasPlayerFilter ? selectedPlayerIds : null)).join('')}
        </div>
      `}
    </div>
  `;

  container.innerHTML = html;

  container.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.filter;
      renderMatchesView(playersData, container);
    });
  });

  container.querySelectorAll('.player-filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.playerId;
      if (val === 'all') {
        selectedPlayerIds.clear();
      } else {
        const pid = parseInt(val, 10);
        if (selectedPlayerIds.has(pid)) {
          selectedPlayerIds.delete(pid);
        } else {
          selectedPlayerIds.add(pid);
        }
      }
      renderMatchesView(playersData, container);
    });
  });
}

function renderMatchRow(match, highlightPlayerIds = null) {
  const relevant = highlightPlayerIds
    ? match.participants.filter(p => highlightPlayerIds.has(p.accountId))
    : match.participants;
  const count = relevant.length;
  const wins = relevant.filter(p => p.won).length;
  const losses = count - wins;

  let resultClass = 'mixed';
  let resultLabel = 'MIXTO';
  if (wins === count) {
    resultClass = 'win';
    resultLabel = 'VICTORIA';
  } else if (losses === count) {
    resultClass = 'loss';
    resultLabel = 'DERROTA';
  }

  const maxPartySize = Math.max(...relevant.map(p => p.effectivePartySize || 1));
  const isParty = maxPartySize >= 2;
  const avgRankLabel = match.averageRank ? getRankTierName(match.averageRank, null) : '';

  const partyBadgeHtml = isParty
    ? `<span class="match-party-badge">👥 Party x${maxPartySize}</span>`
    : `<span class="match-solo-badge">👤 Solo</span>`;

  return `
    <div class="match-row match-row--${resultClass} ${isParty ? 'match-row--party' : ''}">
      <div class="match-meta-col">
        <div class="match-result-row">
          <span class="match-result-badge match-result-badge--${resultClass}">${resultLabel}</span>
          ${partyBadgeHtml}
        </div>
        <div class="match-time-row">
          <span class="match-date">${formatMatchDateTime(match.started)}</span>
          <span class="match-dot">•</span>
          <span class="match-duration">⏱ ${formatDuration(match.duration)}</span>
        </div>
        <div class="match-extra-row">
          ${avgRankLabel ? `<span class="match-rank-pill">${avgRankLabel}</span>` : ''}
          <a href="https://www.opendota.com/matches/${match.matchId}" target="_blank" rel="noopener" class="match-opendota-link" title="Ver en OpenDota">
            #${match.matchId} ↗
          </a>
        </div>
      </div>

      <div class="match-participants-col">
        ${match.participants.map(p => {
          const isHighlighted = highlightPlayerIds && highlightPlayerIds.has(p.accountId);
          return `
            <div class="participant-chip ${p.won ? 'participant-chip--win' : 'participant-chip--loss'} ${isHighlighted ? 'participant-chip--selected' : ''}">
              <div class="participant-hero-wrap">
                ${p.heroImg
                  ? `<img src="${p.heroImg}" alt="${p.heroName}" class="participant-hero-img" loading="lazy">`
                  : `<div class="participant-hero-fallback">?</div>`
                }
              </div>
              <div class="participant-info">
                <div class="participant-player-row">
                  <img src="${p.avatar}" alt="${p.name}" class="participant-avatar" loading="lazy">
                  <span class="participant-player-name" title="${p.name}">${p.name}</span>
                </div>
                <div class="participant-hero-row">
                  <span class="participant-hero-name">${p.heroName}</span>
                  <span class="participant-kda">${p.kda}</span>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}
