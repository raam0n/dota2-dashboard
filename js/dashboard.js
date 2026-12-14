/**
 * Genera el HTML de la medalla de Dota 2 (ícono + estrellas + nombre)
 */
function buildMedalHtml(player) {
  const rankTier = player.rankTier || 0;
  const tier = Math.floor(rankTier / 10);
  const stars = rankTier % 10;
  const tierClass = tier >= 1 && tier <= 8 ? `medal-tier-${tier}` : 'medal-tier-0';

  const medalIconUrl = `https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_${tier}.png`;
  const starIconUrl = tier >= 1 && tier <= 7 && stars >= 1 && stars <= 5
    ? `https://www.opendota.com/assets/images/dota2/rank_icons/rank_star_${stars}.png`
    : '';

  return `
    <div class="ranking-medal-cell">
      <div class="medal-icon-stack" aria-hidden="true">
        <img
          src="${medalIconUrl}"
          class="medal-base-img"
          alt=""
          loading="lazy"
          onerror="this.parentElement.style.display='none';"
        />
        ${starIconUrl ? `<img src="${starIconUrl}" class="medal-star-img" alt="" loading="lazy" onerror="this.style.display='none';" />` : ''}
      </div>
      <span class="ranking-medal-name ${tierClass}">${player.rankTierName}</span>
    </div>
  `;
}

/**
 * Renderiza el listado en tabla de jugadores de Dota 2 con sus últimas partidas
 */
export function renderPlayersGrid(playersData, container, onCardClick, onRemovePlayer, sortBy = 'current') {
  const sorted = [...playersData.filter(Boolean)].sort((a, b) => {
    if (sortBy === 'max') {
      if (b.maxElo !== a.maxElo) return b.maxElo - a.maxElo;
      return b.currentElo - a.currentElo;
    }
    if (b.currentElo !== a.currentElo) return b.currentElo - a.currentElo;
    return b.maxElo - a.maxElo;
  });

  if (sorted.length === 0) {
    container.innerHTML = `<div class="loading-box"><p>No hay datos de jugadores cargados.</p></div>`;
    return;
  }

  container.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'ranking-table-wrapper';

  const table = document.createElement('table');
  table.className = 'ranking-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th class="col-pos">POS</th>
        <th class="col-player">JUGADOR</th>
        <th class="col-medal">MEDALLA ACTUAL</th>
        <th class="col-mmr">${sortBy === 'max' ? 'MMR MÁX' : 'MMR'}</th>
        <th class="col-streak">RACHA</th>
        <th class="col-last-match">ÚLT. PARTIDA</th>
        <th class="col-heroes">ÚLTIMAS PARTIDAS (HÉROES)</th>
        <th class="col-actions"></th>
      </tr>
    </thead>
    <tbody></tbody>
  `;

  const tbody = table.querySelector('tbody');

  sorted.forEach((player, index) => {
    const rank = index + 1;
    let posClass = 'pos-badge-other';
    if (rank === 1) posClass = 'pos-badge-1';
    else if (rank === 2) posClass = 'pos-badge-2';
    else if (rank === 3) posClass = 'pos-badge-3';

    // MMR mostrado según ordenamiento activo
    const displayedMmr = sortBy === 'max'
      ? (player.maxElo || 'N/A')
      : (player.currentElo || 'N/A');
    const mmrTooltip = `MMR Estimado: ${player.currentElo || 'N/A'} • MMR Máx: ${player.maxElo || 'N/A'}`;
    const mmrClass = sortBy === 'max' ? 'ranking-mmr-val ranking-mmr-max' : 'ranking-mmr-val';

    // Racha
    let streakHtml = '<span class="ranking-streak-neutral">-</span>';
    if (player.streak !== 0) {
      const isWinStreak = player.streak > 0;
      const streakArrow = isWinStreak ? '↑' : '↓';
      const streakColor = isWinStreak ? 'green' : 'red';
      streakHtml = `<span class="ranking-streak ${streakColor}">${streakArrow}${Math.abs(player.streak)}</span>`;
    }

    // Últimas 10 partidas con la carita del héroe y recuadro verde/rojo
    const recentMatchesHtml = player.matches.slice(0, 10).map(m => {
      const resultClass = m.won ? 'hero-match-win' : 'hero-match-loss';
      const dateStr = m.started ? new Date(m.started * 1000).toLocaleDateString('es-AR') : '';
      const tooltip = `${m.heroName} • ${m.won ? 'Victoria' : 'Derrota'} • KDA: ${m.kda}${dateStr ? ` • ${dateStr}` : ''}`;
      return `
        <div class="hero-match-box ${resultClass}" title="${tooltip}">
          <img
            src="${m.heroIcon || m.heroImg || 'assets/icons/dota2-logo.png'}"
            class="hero-face-img"
            alt="${m.heroName}"
            loading="lazy"
            onerror="this.onerror=null;this.src='assets/icons/dota2-logo.png';"
          />
        </div>
      `;
    }).join('');

    const tr = document.createElement('tr');
    tr.className = `ranking-row${rank <= 3 ? ` ranking-row-top-${rank}` : ''}`;
    tr.innerHTML = `
      <td class="col-pos">
        <span class="pos-badge ${posClass}">#${rank}</span>
      </td>
      <td class="col-player">
        <div class="ranking-player-cell">
          <img
            src="${player.avatar}"
            class="ranking-avatar"
            alt="${player.name}"
            loading="lazy"
            onerror="this.onerror=null;this.src='assets/icons/dota2-logo.png';"
          />
          <span class="ranking-player-name" title="${player.name}">${player.name}</span>
        </div>
      </td>
      <td class="col-medal">
        ${buildMedalHtml(player)}
      </td>
      <td class="col-mmr" title="${mmrTooltip}">
        <span class="${mmrClass}">${displayedMmr}</span>
      </td>
      <td class="col-streak">
        ${streakHtml}
      </td>
      <td class="col-last-match">
        <span class="ranking-last-date">${player.lastMatchDate}</span>
      </td>
      <td class="col-heroes">
        <div class="hero-matches-row">
          ${recentMatchesHtml || '<span class="no-matches-text">Sin partidas recientes</span>'}
        </div>
      </td>
      <td class="col-actions">
        <button type="button" class="row-remove-btn" title="Ocultar jugador">×</button>
      </td>
    `;

    // Click en la fila abre el modal detallado del jugador
    tr.addEventListener('click', (e) => {
      if (e.target.closest('.row-remove-btn')) return;
      if (onCardClick) onCardClick(player);
    });

    // Botón sutil para ocultar jugador
    tr.querySelector('.row-remove-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (onRemovePlayer) onRemovePlayer(player.accountId);
    });

    tbody.appendChild(tr);
  });

  wrapper.appendChild(table);
  container.appendChild(wrapper);
}

/**
 * Modal detallado del jugador
 */
export function showPlayerModal(player, modalContainer, modalOverlay) {
  // Estadísticas por héroe
  const heroStats = {};
  player.matches.forEach(m => {
    if (!heroStats[m.heroName]) {
      heroStats[m.heroName] = { name: m.heroName, img: m.heroImg, total: 0, wins: 0, losses: 0 };
    }
    heroStats[m.heroName].total += 1;
    if (m.won) heroStats[m.heroName].wins += 1;
    else heroStats[m.heroName].losses += 1;
  });

  const heroList = Object.values(heroStats)
    .map(h => ({ ...h, winRate: (h.wins / h.total) * 100 }))
    .sort((a, b) => b.total - a.total);

  const heroStatsHtml = heroList.map(h => `
    <div class="civ-stat-box">
      <img src="${h.img || 'assets/icons/dota2-logo.png'}" alt="${h.name}">
      <div class="civ-stat-info">
        <span class="civ-stat-name">${h.name}</span>
        <span class="civ-stat-numbers">Total: ${h.total} (${h.wins}W / ${h.losses}L)</span>
        <span style="font-weight:700;" class="${h.winRate >= 50 ? 'green' : 'red'}">${h.winRate.toFixed(1)}% WR</span>
      </div>
    </div>
  `).join('');

  const matchesTableHtml = player.matches.map(m => {
    const dateStr = m.started ? new Date(m.started * 1000).toLocaleDateString() : '-';
    const durationMin = m.duration ? `${Math.floor(m.duration / 60)}m` : '-';
    return `
      <tr>
        <td>${dateStr}</td>
        <td>
          <div style="display:flex; align-items:center; gap:8px;">
            <img src="${m.heroIcon || 'assets/icons/dota2-logo.png'}" style="width:26px; border-radius:3px;">
            <strong>${m.heroName}</strong>
          </div>
        </td>
        <td><strong class="${m.won ? 'green' : 'red'}">${m.won ? 'Victoria' : 'Derrota'}</strong></td>
        <td>${m.kda}</td>
        <td>${durationMin}</td>
        <td>
          <a href="https://www.opendota.com/matches/${m.matchId}" target="_blank" style="color:#60a5fa; text-decoration:none; font-size:0.85rem;">Ver ↗</a>
        </td>
      </tr>
    `;
  }).join('');

  modalContainer.innerHTML = `
    <button class="modal-close" id="modalCloseBtn">&times;</button>
    <div class="modal-title-row">
      <img src="${player.avatar}" style="width:48px; height:48px; border-radius:8px;">
      <div>
        <h2>${player.name}</h2>
        <span style="color:#f59e0b; font-weight:700;">${player.rankTierName}</span>
      </div>
      <a href="${player.profileUrl}" target="_blank" class="btn" style="margin-left:auto; font-size:0.85rem;">OpenDota ↗</a>
    </div>

    <div class="modal-collapsible-section">
      <div class="modal-section-header">
        <span>📜 Historial de Partidas Recientes (${player.matches.length})</span>
      </div>
      <div class="modal-section-body">
        <div style="overflow-x:auto;">
          <table class="matches-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Héroe</th>
                <th>Resultado</th>
                <th>KDA</th>
                <th>Duración</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              ${matchesTableHtml || '<tr><td colspan="6">Sin partidas recientes</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="modal-collapsible-section">
      <div class="modal-section-header">
        <span>🛡️ Héroes Jugados Recientemente (${heroList.length})</span>
      </div>
      <div class="modal-section-body">
        <div class="civs-stats-grid">
          ${heroStatsHtml || '<p style="color:#777;">No hay datos de héroes suficientes.</p>'}
        </div>
      </div>
    </div>
  `;

  modalOverlay.classList.add('active');
  document.getElementById('modalCloseBtn').onclick = () => {
    modalOverlay.classList.remove('active');
  };
}
