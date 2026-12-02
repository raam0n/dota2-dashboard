import { getRankTierName } from './api.js?v=2';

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

let currentFilter = 'all'; // 'all' | 'party' | 'win' | 'loss'

export function renderMatchesView(playersData, container) {
  if (!playersData || playersData.length === 0) {
    container.innerHTML = `<div class="empty-state">No hay datos de jugadores para mostrar partidas.</div>`;
    return;
  }

  // Agrupar partidas por matchId
  const matchesMap = new Map();

  playersData.forEach(player => {
    if (!player || !Array.isArray(player.matches)) return;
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
          kills: m.kills ?? 0,
          deaths: m.deaths ?? 0,
          assists: m.assists ?? 0,
          kda: m.kda || '0/0/0'
        });
      }
    });
  });

  // Ordenar de más reciente a más antigua
  let allMatches = Array.from(matchesMap.values()).sort((a, b) => b.started - a.started);

  // Calcular resumen rápido
  const totalCount = allMatches.length;
  const partyMatchesCount = allMatches.filter(m => m.participants.length >= 2).length;

  // Aplicar filtro
  const filteredMatches = allMatches.filter(m => {
    const allWon = m.participants.every(p => p.won);
    const allLost = m.participants.every(p => !p.won);
    if (currentFilter === 'party') return m.participants.length >= 2;
    if (currentFilter === 'win') return allWon;
    if (currentFilter === 'loss') return allLost;
    return true;
  });

  // Limitar a las últimas 80 para mantener el DOM ágil
  const visibleMatches = filteredMatches.slice(0, 80);

  const html = `
    <div class="matches-view-container">
      <div class="matches-toolbar">
        <div class="matches-toolbar-left">
          <h2 class="matches-title">⚔️ Últimas Partidas del Grupo</h2>
          <span class="matches-subtitle">${totalCount} partidas registradas · ${partyMatchesCount} en grupo (2+)</span>
        </div>
        <div class="matches-filter-group">
          <button class="filter-pill ${currentFilter === 'all' ? 'active' : ''}" data-filter="all">Todas</button>
          <button class="filter-pill ${currentFilter === 'party' ? 'active' : ''}" data-filter="party">👥 En grupo (2+)</button>
          <button class="filter-pill ${currentFilter === 'win' ? 'active' : ''}" data-filter="win">✅ Victorias</button>
          <button class="filter-pill ${currentFilter === 'loss' ? 'active' : ''}" data-filter="loss">❌ Derrotas</button>
        </div>
      </div>

      ${visibleMatches.length === 0 ? `
        <div class="empty-state" style="margin-top:24px;">No hay partidas que coincidan con este filtro.</div>
      ` : `
        <div class="matches-list">
          ${visibleMatches.map(m => renderMatchRow(m)).join('')}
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
}

function renderMatchRow(match) {
  const count = match.participants.length;
  const wins = match.participants.filter(p => p.won).length;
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

  const isParty = count >= 2;
  const avgRankLabel = match.averageRank ? getRankTierName(match.averageRank, null) : '';

  return `
    <div class="match-row match-row--${resultClass} ${isParty ? 'match-row--party' : ''}">
      <div class="match-meta-col">
        <div class="match-result-row">
          <span class="match-result-badge match-result-badge--${resultClass}">${resultLabel}</span>
          ${isParty ? `<span class="match-party-badge">👥 x${count}</span>` : ''}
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
        ${match.participants.map(p => `
          <div class="participant-chip ${p.won ? 'participant-chip--win' : 'participant-chip--loss'}">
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
        `).join('')}
      </div>
    </div>
  `;
}
