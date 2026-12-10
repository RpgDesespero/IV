(function () {
  const AUTH_KEY = 'mesao_admin_logged_in';
  let isLoggedIn = sessionStorage.getItem(AUTH_KEY) === '1';
  let adminState = null;
  let settingsPopulated = false;
  let currentFilter = 'all';
  let searchQuery = '';
  let selectedRound = 1;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function showToast(msg) {
    const container = $('#toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBRL(val) {
    return Number(val || 0).toFixed(2).replace('.', ',');
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function statusBadgeHtml(status) {
    switch (status) {
      case 'confirmado':
        return '<span class="badge badge-confirmed">✓ PIX Confirmado</span>';
      case 'pendente_pix':
        return '<span class="badge badge-pending">⏳ Pendente PIX</span>';
      case 'fila_espera':
        return '<span class="badge badge-waitlist">📋 Lista de Espera</span>';
      case 'cancelado':
        return '<span class="badge badge-cancelled">✕ Cancelado</span>';
      default:
        return '<span class="badge">Inscrito</span>';
    }
  }

  function syncAuthUi() {
    $('#loginView').classList.toggle('hidden', isLoggedIn);
    $('#dashboardView').classList.toggle('hidden', !isLoggedIn);
    $('#logoutBtn').classList.toggle('hidden', !isLoggedIn);
  }

  function buildTableOptions(selectedTable, maxTableNum, nextSuggested) {
    const totalOptions = Math.max(maxTableNum + 2, 4);
    const defaultVal = selectedTable || nextSuggested || 1;
    let html = '';
    for (let i = 1; i <= totalOptions; i++) {
      html += `<option value="${i}" ${i === defaultVal ? 'selected' : ''}>Mesa ${i}</option>`;
    }
    return html;
  }

  function renderDashboard() {
    if (!adminState) return;
    const { stats, registrations, tables, waitingShuffleQueue, waitingQueue, usingFirebase } = adminState;

    const badge = $('#dbModeBadge');
    if (usingFirebase) {
      badge.className = 'badge badge-confirmed';
      badge.textContent = '● Firebase Online';
      $('#localModeBanner').classList.add('hidden');
    } else {
      badge.className = 'badge badge-pending';
      badge.textContent = '● Modo Teste Local';
      $('#localModeBanner').classList.remove('hidden');
    }

    if (!isLoggedIn) return;

    const regOpen =
      adminState.settings?.registrationsOpen !== false && adminState.settings?.registrationsOpen !== 'false';
    const regBadge = $('#regStatusBadge');
    const toggleRegBtn = $('#toggleRegLockBtn');
    const cfgCheck = $('#cfgRegistrationsOpen');
    if (cfgCheck) cfgCheck.checked = regOpen;
    if (regBadge && toggleRegBtn) {
      if (regOpen) {
        regBadge.className = 'badge badge-confirmed';
        regBadge.textContent = '🟢 Inscrições Abertas';
        toggleRegBtn.className = 'btn btn-rose btn-sm';
        toggleRegBtn.textContent = '🔒 Trancar Inscrições';
      } else {
        regBadge.className = 'badge badge-cancelled';
        regBadge.textContent = '🔒 Inscrições Trancadas';
        toggleRegBtn.className = 'btn btn-emerald btn-sm';
        toggleRegBtn.textContent = '🔓 Abrir Inscrições';
      }
    }

    $('#admClosedTables').textContent = String(stats.closedTablesCount);
    $('#admLockedPlayers').textContent = `${stats.playersInTablesCount} jogador(es) alocados em mesas`;
    $('#admConfirmed').textContent = String(stats.confirmedCount);
    $('#admRevenue').textContent = `R$ ${formatBRL(stats.totalRevenueConfirmed)} arrecadados`;
    $('#admPending').textContent = String(stats.pendingPixCount);
    $('#admNextTable').textContent = String(stats.queueTotalCount);
    $('#admWaitlistSub').textContent = `${stats.queueConfirmedCount} pagos • ${stats.queuePendingCount + stats.queueWaitlistCount} aguardando PIX`;

    $('#cntAll').textContent = String(registrations.length);
    $('#cntPending').textContent = String(stats.pendingPixCount);
    $('#cntConfirmed').textContent = String(stats.confirmedCount);
    $('#cntShuffleWait').textContent = String(stats.waitingShuffleCount || 0);
    $('#cntQueue').textContent = String(stats.queueTotalCount);
    $('#cntCancelled').textContent = String(stats.cancelledCount);

    const q = searchQuery.trim().toLowerCase();
    const filtered = registrations
      .filter((r) => {
        if (currentFilter === 'all') return true;
        if (currentFilter === 'embaralhamento') return r.status !== 'cancelado' && r.tableAssignment === 'embaralhamento';
        if (currentFilter === 'esperando_mesa') return r.status !== 'cancelado' && !r.tableAssignment;
        return r.status === currentFilter;
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          (r.nickname || '').toLowerCase().includes(q) ||
          (r.code || '').toLowerCase().includes(q) ||
          (r.whatsapp || '').toLowerCase().includes(q) ||
          (r.commander || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order = { pendente_pix: 0, confirmado: 1, fila_espera: 2, cancelado: 3 };
        if (currentFilter === 'all' && order[a.status] !== order[b.status]) {
          return order[a.status] - order[b.status];
        }
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

    const tbody = $('#adminTableBody');
    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; color: var(--text-muted); padding: 34px;">
            Nenhuma inscrição encontrada para este filtro.
          </td>
        </tr>`;
    } else {
      tbody.innerHTML = filtered
        .map((r) => {
          const digits = String(r.whatsapp || '').replace(/\D/g, '');
          const waPhone = digits.startsWith('55') ? digits : `55${digits}`;
          const waMsg =
            r.status === 'confirmado'
              ? `Olá ${r.nickname || r.name}! Seu PIX para o Mesão do Desespero IV (${r.code}) foi CONFIRMADO! ${r.placement?.label || ''}`
              : `Olá ${r.nickname || r.name}! Sobre sua inscrição (${r.code}) no Mesão do Desespero IV...`;
          const waLink = digits.length >= 10 ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}` : '';

          const isInTable = Number.isInteger(Number(r.tableAssignment)) && Number(r.tableAssignment) >= 1;
          const isInShuffle = r.tableAssignment === 'embaralhamento';

          const placementBadge = isInTable
            ? `<span class="badge badge-gold">🪑 Mesa ${r.tableAssignment}</span>`
            : isInShuffle
              ? `<span class="badge badge-confirmed">🎲 Esperando pelo embaralhamento das mesas</span>`
              : r.status !== 'cancelado'
                ? `<span class="badge badge-waitlist">⏳ Esperando completar uma mesa (4 pessoas)</span>`
                : '';

          // Opções após confirmar PIX (mandar p/ mesa, tirar da mesa, esperando embaralhamento ou fila de 4)
          const tableAssignControls =
            r.status === 'confirmado'
              ? `
                <div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(255,255,255,0.1);">
                  <select class="table-select" data-id="${r.id}" style="width: auto; padding: 5px 8px; font-size: 12px; border-radius: 7px;">
                    ${buildTableOptions(isInTable ? r.tableAssignment : null, stats.maxTableNum, stats.nextAvailableTableNumber)}
                  </select>
                  <button class="btn btn-outline btn-sm" data-action="send-table" data-id="${r.id}" type="button">🪑 Mandar p/ Mesa</button>
                  ${
                    !isInShuffle
                      ? `<button class="btn btn-emerald btn-sm" data-action="send-shuffle" data-id="${r.id}" type="button">🎲 Esperando Embaralhamento</button>`
                      : ''
                  }
                  ${
                    isInTable
                      ? `<button class="btn btn-rose btn-sm" data-action="send-queue" data-id="${r.id}" type="button">↩ Tirar da Mesa</button>`
                      : isInShuffle
                        ? `<button class="btn btn-ghost btn-sm" data-action="send-queue" data-id="${r.id}" type="button">⏳ Fila (Esperando 4)</button>`
                        : ''
                  }
                </div>`
              : '';

          return `
          <tr>
            <td>
              <div class="font-mono" style="color: var(--gold-light); font-weight: 700;">${escapeHtml(r.code)}</div>
              <div style="font-size: 11.5px; color: var(--text-muted);">${formatDateTime(r.createdAt)}</div>
            </td>
            <td>
              <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(r.name)}</div>
              <div style="font-size: 12px; color: var(--text-muted);">Apelido: ${escapeHtml(r.nickname || '-')}</div>
            </td>
            <td>
              <div class="font-mono" style="font-size: 12.5px;">${escapeHtml(r.whatsapp)}</div>
              ${waLink ? `<a href="${waLink}" target="_blank" rel="noopener noreferrer" style="font-size: 12px; color: #6ee7b7;">Abrir WhatsApp ↗</a>` : ''}
            </td>
            <td>
              <div>${escapeHtml(r.commander || 'Não informado')}</div>
              <div style="font-size: 12px; color: var(--text-muted);">Bracket ${escapeHtml(r.bracket)}</div>
            </td>
            <td>
              <div style="display: flex; flex-direction: column; gap: 5px; align-items: flex-start;">
                ${statusBadgeHtml(r.status)}
                ${placementBadge}
              </div>
            </td>
            <td>
              <div class="action-group">
                ${
                  r.status !== 'confirmado'
                    ? `<button class="btn btn-emerald btn-sm" data-action="confirm" data-id="${r.id}" type="button">✓ Liberar PIX</button>`
                    : `<button class="btn btn-ghost btn-sm" data-action="pending" data-id="${r.id}" type="button">↩ Voltar Pendente</button>`
                }
                ${
                  r.status !== 'fila_espera' && r.status !== 'confirmado'
                    ? `<button class="btn btn-ghost btn-sm" data-action="waitlist" data-id="${r.id}" type="button">⏳ Fila (Esperando 4)</button>`
                    : ''
                }
                ${
                  r.status !== 'cancelado'
                    ? `<button class="btn btn-rose btn-sm" data-action="cancel" data-id="${r.id}" type="button">Cancelar</button>`
                    : `<button class="btn btn-rose btn-sm" data-action="delete" data-id="${r.id}" type="button">Excluir</button>`
                }
              </div>
              ${tableAssignControls}
            </td>
          </tr>`;
        })
        .join('');
    }

    // Render Admin Tables Preview + Queue Card
    const tablesGrid = $('#adminTablesGrid');
    tablesGrid.innerHTML = '';

    tables.forEach((tbl) => {
      const card = document.createElement('div');
      card.className = tbl.status === 'fechada' ? 'table-card closed' : 'table-card forming';
      card.innerHTML = `
        <div class="table-card-head">
          <div class="table-title">Mesa ${tbl.tableNumber}</div>
          <span class="badge ${tbl.status === 'fechada' ? 'badge-confirmed' : 'badge-gold'}">
            ${tbl.status === 'fechada' ? 'Fechada • 4/4' : `Aberta • ${tbl.filledCount}/4`}
          </span>
        </div>
        <div class="seat-list">
          ${tbl.players
            .map(
              (p, idx) => `
            <div class="seat-row">
              <div><strong>${idx + 1}.</strong> ${escapeHtml(p.fullName)} <span style="color:var(--text-muted);font-size:12px;">(${escapeHtml(p.code)})</span></div>
              <div style="display: flex; gap: 5px;">
                <button class="btn btn-emerald btn-sm" data-action="send-shuffle" data-id="${p.id}" type="button" title="Mover para Esperando pelo embaralhamento das mesas">🎲</button>
                <button class="btn btn-rose btn-sm" data-action="send-queue" data-id="${p.id}" type="button" title="Tirar da mesa">↩ Tirar</button>
              </div>
            </div>`
            )
            .join('')}
        </div>`;
      tablesGrid.appendChild(card);
    });

    // Waiting for Shuffle card in Tables Preview
    const sCard = document.createElement('div');
    sCard.className = 'table-card closed';
    sCard.style.borderColor = 'rgba(139, 92, 246, 0.5)';
    const shuffleList = waitingShuffleQueue || [];
    sCard.innerHTML = `
      <div class="table-card-head">
        <div class="table-title">🎲 Esperando pelo embaralhamento das mesas</div>
        <span class="badge badge-confirmed">${shuffleList.length} jogador(es)</span>
      </div>
      <div class="seat-list">
        ${
          shuffleList.length === 0
            ? '<div class="seat-row empty"><span>Nenhum jogador nesta espera ainda.</span></div>'
            : shuffleList
                .map(
                  (p, idx) => `
              <div class="seat-row">
                <div>
                  <strong>${idx + 1}.</strong> ${escapeHtml(p.fullName)}
                  <span style="display:block;font-size:11.5px;color:var(--text-muted);">${escapeHtml(p.code)} • PIX Confirmado</span>
                </div>
                <div style="display: flex; gap: 5px;">
                  <button class="btn btn-outline btn-sm" data-action="quick-table" data-table="${stats.nextAvailableTableNumber}" data-id="${p.id}" type="button">🪑 M${stats.nextAvailableTableNumber}</button>
                  <button class="btn btn-ghost btn-sm" data-action="send-queue" data-id="${p.id}" type="button" title="Mover para fila de 4">⏳</button>
                </div>
              </div>`
                )
                .join('')
        }
      </div>`;
    tablesGrid.appendChild(sCard);

    // Waiting queue card in Tables Preview
    const qCard = document.createElement('div');
    qCard.className = 'table-card forming';
    qCard.innerHTML = `
      <div class="table-card-head">
        <div class="table-title">Fila: Esperando completar uma mesa (4 pessoas)</div>
        <span class="badge badge-waitlist">${waitingQueue.length} jogador(es)</span>
      </div>
      <div class="seat-list">
        ${
          waitingQueue.length === 0
            ? '<div class="seat-row empty"><span>Nenhum jogador na fila no momento.</span></div>'
            : waitingQueue
                .map(
                  (p, idx) => `
              <div class="seat-row">
                <div>
                  <strong>${idx + 1}.</strong> ${escapeHtml(p.fullName)}
                  <span style="display:block;font-size:11.5px;color:var(--text-muted);">${escapeHtml(p.code)} • ${p.status === 'confirmado' ? 'PIX Pago' : p.status === 'pendente_pix' ? 'Aguardando PIX' : 'Lista de Espera'}</span>
                </div>
                ${
                  p.status === 'confirmado'
                    ? `<button class="btn btn-outline btn-sm" data-action="quick-table" data-table="${stats.nextAvailableTableNumber}" data-id="${p.id}" type="button">🪑 Mesa ${stats.nextAvailableTableNumber}</button>`
                    : statusBadgeHtml(p.status)
                }
              </div>`
                )
                .join('')
        }
      </div>`;
    tablesGrid.appendChild(qCard);

    if (!settingsPopulated) {
      populateSettingsForm();
      settingsPopulated = true;
    }

    renderRoundsTab();
  }

  function getPlayerPriorPoints(playerId, excludeRoundNum) {
    if (!adminState?.leaderboard || !playerId) return 0;
    const entry = adminState.leaderboard.find((p) => p.id === playerId);
    if (!entry) return 0;
    let sum = 0;
    [1, 2, 3, 4].forEach((r) => {
      if (r !== Number(excludeRoundNum)) {
        sum += Number(entry.roundBreakdown?.[r]) || 0;
      }
    });
    return sum;
  }

  function refreshLivePairSums(tblNum, sideKey) {
    const p1Input = document.querySelector(
      `input.score-input[data-table="${tblNum}"][data-side="${sideKey}"][data-field="p1Points"]`
    );
    const p2Input = document.querySelector(
      `input.score-input[data-table="${tblNum}"][data-side="${sideKey}"][data-field="p2Points"]`
    );
    if (!p1Input || !p2Input) return;

    const p1Val = Number(p1Input.value) || 0;
    const p2Val = Number(p2Input.value) || 0;
    const p1Prior = Number(p1Input.dataset.prior) || 0;
    const p2Prior = Number(p2Input.dataset.prior) || 0;

    const p1Total = p1Prior + p1Val;
    const p2Total = p2Prior + p2Val;
    const pairRoundTotal = p1Val + p2Val;
    const pairAllTotal = p1Total + p2Total;

    const p1SumEl = document.querySelector(`.player-live-total[data-table="${tblNum}"][data-side="${sideKey}"][data-slot="p1"]`);
    const p2SumEl = document.querySelector(`.player-live-total[data-table="${tblNum}"][data-side="${sideKey}"][data-slot="p2"]`);
    const pairRoundEl = document.querySelector(`.pair-round-total[data-table="${tblNum}"][data-side="${sideKey}"]`);
    const pairAllEl = document.querySelector(`.pair-all-total[data-table="${tblNum}"][data-side="${sideKey}"]`);

    if (p1SumEl) p1SumEl.textContent = `${p1Total} pts`;
    if (p2SumEl) p2SumEl.textContent = `${p2Total} pts`;
    if (pairRoundEl) pairRoundEl.textContent = `${pairRoundTotal} pts`;
    if (pairAllEl) pairAllEl.textContent = `${pairAllTotal} pts`;
  }

  const SHORT_PRESETS = [
    { pts: 6, short: '+6 • Vitória limpa', title: '+6 pts — Vitória da dupla sem perder nenhum integrante' },
    { pts: 5, short: '+5 • Vit. (-1 aliado)', title: '+5 pts — Vitória com 1 aliado eliminado' },
    { pts: 4, short: '+4 • Emp. (+1 elim)', title: '+4 pts — Empate com 1 eliminação adversária e 0 aliada' },
    { pts: 3, short: '+3 • Empate', title: '+3 pts — Empate (1x1 ou 0x0 eliminações)' },
    { pts: 2, short: '+2 • Emp. (-1 aliado)', title: '+2 pts — Empate com 1 eliminação aliada e 0 adversária' },
    { pts: 1, short: '+1 • Derr. (+1 elim)', title: '+1 pt — Derrota eliminando 1 adversário' },
  ];

  let scoreSaveTimers = {};
  let isEditingScoreInput = false;

  async function persistTableScores(tblNum, silent = false) {
    if (!adminState) return;
    const getVal = (side, field) => {
      const el = document.querySelector(
        `input.score-input[data-table="${tblNum}"][data-side="${side}"][data-field="${field}"]`
      );
      return Number(el?.value) || 0;
    };

    const pairAScores = {
      p1Points: getVal('pairA', 'p1Points'),
      p2Points: getVal('pairA', 'p2Points'),
    };
    const pairBScores = {
      p1Points: getVal('pairB', 'p1Points'),
      p2Points: getVal('pairB', 'p2Points'),
    };

    const statusEl = document.querySelector(`.table-save-status[data-table="${tblNum}"]`);
    if (statusEl) {
      statusEl.textContent = 'Salvando...';
      statusEl.className = 'badge badge-pending table-save-status';
    }

    try {
      await window.TournamentCore.saveRoundTableScores(selectedRound, tblNum, pairAScores, pairBScores, adminState);
      if (statusEl) {
        statusEl.textContent = '✓ Salvo';
        statusEl.className = 'badge badge-confirmed table-save-status';
      }
      if (!silent) {
        showToast(`Pontos da Mesa ${tblNum} salvos e atualizados no Telão!`);
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = 'Erro ao salvar';
        statusEl.className = 'badge badge-cancelled table-save-status';
      }
      showToast('Erro ao salvar pontos: ' + err.message);
    }
  }

  function highlightActiveChips(tblNum, sideKey, field, val) {
    const num = Number(val);
    $$(`.player-chip-btn[data-table="${tblNum}"][data-side="${sideKey}"][data-field="${field}"]`).forEach((btn) => {
      const isMatch = Number(btn.dataset.pts) === num;
      btn.classList.toggle('btn-gold', isMatch);
      btn.classList.toggle('btn-ghost', !isMatch);
    });
  }

  function renderRoundsTab() {
    if (!adminState || !adminState.roundsData) return;
    const { roundsData, leaderboard } = adminState;
    const round = roundsData.rounds[selectedRound] || roundsData.rounds[1];
    const isFinal = selectedRound === 4;
    const isLive = Number(roundsData.activeRound) === Number(selectedRound);

    // Update round tab active state
    $$('#roundSelectTabs .tab-btn').forEach((b) => {
      const r = Number(b.dataset.round);
      b.classList.toggle('active', r === selectedRound);
      const isActiveLive = Number(roundsData.activeRound) === r;
      const baseLabel = r === 4 ? 'Rodada 4 (Final)' : `Rodada ${r}`;
      b.textContent = isActiveLive ? `${baseLabel} • AO VIVO` : baseLabel;
    });

    const shuffleBtn = $('#shuffleRoundBtn');
    const playoffBtn = $('#generatePlayoffBtn');
    const setActiveBtn = $('#setActiveRoundBtn');
    const clearRoundBtn = $('#clearRoundBtn');
    const liveBadge = $('#roundLiveStatusBadge');
    const finalNotice = $('#finalRoundNotice');

    if (isFinal) {
      shuffleBtn.classList.add('hidden');
      playoffBtn.classList.remove('hidden');
      playoffBtn.textContent =
        round.tables.length > 0
          ? '🏆 Regerar Play-off da Final (por Ranking)'
          : '🏆 Gerar Play-off da Final (por Ranking)';
      finalNotice.classList.remove('hidden');
    } else {
      shuffleBtn.classList.remove('hidden');
      playoffBtn.classList.add('hidden');
      shuffleBtn.textContent =
        round.tables.length > 0
          ? `🎲 Re-embaralhar Mesas da Rodada ${selectedRound}`
          : `🎲 Embaralhar Mesas da Rodada ${selectedRound}`;
      finalNotice.classList.add('hidden');
    }

    clearRoundBtn.textContent = `🗑️ Limpar Rodada ${selectedRound}`;
    clearRoundBtn.classList.toggle('hidden', !round.tables || round.tables.length === 0);

    setActiveBtn.textContent = `📺 Exibir Rodada ${selectedRound} no Telão`;
    setActiveBtn.classList.toggle('hidden', isLive);
    liveBadge.classList.toggle('hidden', !isLive);
    updateAdminTimerText();

    // Always update leaderboard without disrupting active score typing
    const lbBody = $('#adminLeaderboardBody');
    if (!leaderboard || leaderboard.length === 0) {
      lbBody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px;">Nenhum jogador confirmado ainda.</td></tr>`;
    } else {
      lbBody.innerHTML = leaderboard
        .map(
          (p, idx) => `
          <tr>
            <td><strong style="color: ${idx === 0 ? 'var(--gold-light)' : 'var(--text-secondary)'};">${idx + 1}º${idx === 0 ? ' 🏆' : ''}</strong></td>
            <td><strong>${escapeHtml(p.name)}</strong> <span style="font-size:12px;color:var(--text-muted);">(${escapeHtml(p.code)})</span></td>
            <td>${p.roundBreakdown?.[1] ?? 0}</td>
            <td>${p.roundBreakdown?.[2] ?? 0}</td>
            <td>${p.roundBreakdown?.[3] ?? 0}</td>
            <td>${p.roundBreakdown?.[4] ?? 0}</td>
            <td><span class="pts-pill">${p.totalPoints} pts</span></td>
          </tr>`
        )
        .join('');
    }

    // Do not wipe the table inputs while the user is actively typing a custom number
    if (isEditingScoreInput) return;

    const container = $('#roundTablesContainer');
    if (!round.tables || round.tables.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 36px; color: var(--text-muted);">
          ${
            isFinal
              ? 'Play-off da Rodada 4 ainda não gerado. Após lançar os pontos das Rodadas 1 a 3, clique em <strong>🏆 Gerar Play-off da Final (por Ranking)</strong> acima!'
              : `Nenhuma mesa sorteada na Rodada ${selectedRound} ainda. Clique em <strong>🎲 Embaralhar Mesas da Rodada ${selectedRound}</strong> acima quando quiser sortear!`
          }
        </div>`;
    } else {
      const renderPlayerRow = (tblNum, sideKey, slot, player, currentPts) => {
        const field = slot === 'p1' ? 'p1Points' : 'p2Points';
        const prior = getPlayerPriorPoints(player?.id, selectedRound);
        const curNum = Number(currentPts) || 0;
        const totalNow = prior + curNum;
        const seedBadge = player?.seed ? `<span class="badge badge-gold" style="padding: 2px 7px; font-size: 11px; margin-right: 6px;">#${player.seed}</span>` : '';

        const chipsHtml =
          SHORT_PRESETS.map(
            (pr) =>
              `<button type="button" class="btn btn-ghost btn-sm player-chip-btn" data-table="${tblNum}" data-side="${sideKey}" data-field="${field}" data-pts="${pr.pts}" title="${escapeHtml(pr.title)}" style="padding: 5px 9px; font-size: 11.5px;">${escapeHtml(pr.short)}</button>`
          ).join('') +
          `<button type="button" class="btn btn-rose btn-sm player-reset-btn" data-table="${tblNum}" data-side="${sideKey}" data-field="${field}" title="Zerar pontos deste jogador nesta rodada" style="padding: 5px 9px; font-size: 11.5px;">Zerar</button>`;

        return `
          <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.09); border-radius: 10px; padding: 11px 12px; margin-bottom: 10px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 9px; flex-wrap: wrap;">
              <div>
                <div style="font-weight: 700; font-size: 14.5px; color: var(--text-primary);">${seedBadge}${escapeHtml(player?.name || 'Jogador')}</div>
                <div style="font-size: 11.5px; color: var(--text-muted);">
                  Outras rodadas: <strong>${prior} pts</strong> • Total acumulado: <strong class="player-live-total" data-table="${tblNum}" data-side="${sideKey}" data-slot="${slot}" style="color: #6ee7b7;">${totalNow} pts</strong>
                </div>
              </div>
              <div style="display: flex; align-items: center; gap: 5px;">
                <button type="button" class="btn btn-ghost btn-sm step-score-btn" data-table="${tblNum}" data-side="${sideKey}" data-field="${field}" data-delta="-1" style="padding: 6px 10px;">−</button>
                <input type="number" class="score-input" data-table="${tblNum}" data-side="${sideKey}" data-field="${field}" data-prior="${prior}" value="${curNum}" step="1" style="width: 68px; padding: 6px 8px; text-align: center; font-weight: 700;" />
                <button type="button" class="btn btn-ghost btn-sm step-score-btn" data-table="${tblNum}" data-side="${sideKey}" data-field="${field}" data-delta="1" style="padding: 6px 10px;">+</button>
              </div>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 5px;">${chipsHtml}</div>
          </div>`;
      };

      const renderPairEditor = (tblNum, sideKey, label, pair) => {
        const p1Val = Number(pair.p1Points) || 0;
        const p2Val = Number(pair.p2Points) || 0;
        const pairRoundTotal = p1Val + p2Val;
        const p1Prior = getPlayerPriorPoints(pair.p1?.id, selectedRound);
        const p2Prior = getPlayerPriorPoints(pair.p2?.id, selectedRound);
        const pairAllTotal = p1Prior + p1Val + p2Prior + p2Val;

        const bothChipsHtml =
          SHORT_PRESETS.map(
            (pr) =>
              `<button type="button" class="btn btn-outline btn-sm pair-both-chip-btn" data-table="${tblNum}" data-side="${sideKey}" data-pts="${pr.pts}" title="${escapeHtml(pr.title)}" style="padding: 4px 8px; font-size: 11px;">+${pr.pts}</button>`
          ).join('') +
          `<button type="button" class="btn btn-rose btn-sm pair-both-reset-btn" data-table="${tblNum}" data-side="${sideKey}" title="Zerar os 2 jogadores da dupla" style="padding: 4px 8px; font-size: 11px;">Zerar</button>`;

        return `
          <div style="background: rgba(7,5,15,0.58); border: 1px solid var(--gold-border); border-radius: 12px; padding: 14px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; flex-wrap: wrap;">
              <strong style="color: var(--gold-light); font-family: 'Cinzel', serif; font-size: 15px;">${label}</strong>
              <span class="badge badge-gold">Dupla na Rodada: <span class="pair-round-total" data-table="${tblNum}" data-side="${sideKey}" style="margin-left: 3px;">${pairRoundTotal} pts</span></span>
            </div>

            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; padding: 7px 10px; border-radius: 8px; background: rgba(223,184,86,0.08); border: 1px solid rgba(223,184,86,0.2);">
              <span style="font-size: 11.5px; color: var(--gold-light); font-weight: 600;">👥 Somar aos 2 da dupla:</span>
              <div style="display: flex; flex-wrap: wrap; gap: 4px;">${bothChipsHtml}</div>
            </div>

            ${renderPlayerRow(tblNum, sideKey, 'p1', pair.p1, p1Val)}
            ${renderPlayerRow(tblNum, sideKey, 'p2', pair.p2, p2Val)}

            <div style="display: flex; align-items: center; justify-content: space-between; padding-top: 7px; border-top: 1px dashed rgba(255,255,255,0.1); font-size: 11.5px; color: var(--text-muted);">
              <span>Acumulado da dupla (geral):</span>
              <span class="pair-all-total" data-table="${tblNum}" data-side="${sideKey}" style="color: var(--text-secondary); font-weight: 600;">${pairAllTotal} pts</span>
            </div>
          </div>`;
      };

      container.innerHTML = round.tables
        .map(
          (tbl) => `
          <div class="card">
            <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px;">
              <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                <h3 style="margin: 0; color: var(--gold-light);">Mesa ${tbl.tableNumber} — ${tbl.playoffLabel ? escapeHtml(tbl.playoffLabel) : `Rodada ${selectedRound}`}</h3>
                <span class="badge badge-confirmed table-save-status" data-table="${tbl.tableNumber}">✓ Salvo</span>
              </div>
              <button type="button" class="btn btn-emerald btn-sm save-table-scores-btn" data-table="${tbl.tableNumber}">
                💾 Salvar Mesa ${tbl.tableNumber}
              </button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 16px;">
              ${renderPairEditor(tbl.tableNumber, 'pairA', 'Dupla A', tbl.pairA)}
              ${renderPairEditor(tbl.tableNumber, 'pairB', 'Dupla B', tbl.pairB)}
            </div>
          </div>`
        )
        .join('');
    }

    // Bye players
    const byeBox = $('#roundByeBox');
    if (round.byePlayers && round.byePlayers.length > 0) {
      byeBox.classList.remove('hidden');
      $('#roundByeList').textContent = round.byePlayers.map((p) => p.name).join(', ');
    } else {
      byeBox.classList.add('hidden');
    }
  }

  function populateSettingsForm() {
    if (!adminState) return;
    const s = adminState.settings;
    $('#cfgPixKey').value = s.pixKey || '';
    $('#cfgPixKeyType').value = s.pixKeyType || 'Chave PIX';
    $('#cfgPixBeneficiary').value = s.pixBeneficiary || '';
    $('#cfgPixCity').value = s.pixCity || '';
    $('#cfgPixCustomPayload').value = s.pixCustomPayload || '';
    $('#cfgEntryFee').value = s.entryFee ?? 50;
    $('#cfgDeadline').value = s.paymentDeadline || '07/12';
    $('#cfgEventDate').value = s.eventDate || '13/12';
    $('#cfgEventTime').value = s.eventTime || '08:30';
    $('#cfgOrgName').value = s.organizerName || 'Daniel Brasil';
    $('#cfgOrgWhatsapp').value = s.organizerWhatsapp || '';
    $('#cfgRulesName').value = s.rulesContactName || 'Victor Brasil';
    $('#cfgNewPassword').value = '';
    $('#cfgRegistrationsOpen').checked = Boolean(s.registrationsOpen);
  }

  async function handleActionButton(btn) {
    const id = btn.dataset.id;
    const action = btn.dataset.action;

    if (action === 'delete') {
      if (!confirm('Remover esta inscrição permanentemente?')) return;
      try {
        await window.TournamentCore.deleteRegistration(id);
        showToast('Inscrição removida.');
      } catch (err) {
        showToast('Erro ao remover: ' + err.message);
      }
      return;
    }

    if (action === 'send-table') {
      const sel = document.querySelector(`select.table-select[data-id="${id}"]`);
      const tableNum = sel ? Number(sel.value) : 1;
      btn.disabled = true;
      try {
        await window.TournamentCore.assignToTable(id, tableNum);
        showToast(`Jogador enviado para a Mesa ${tableNum}!`);
      } catch (err) {
        showToast('Erro ao enviar para mesa: ' + err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    if (action === 'quick-table') {
      const tableNum = Number(btn.dataset.table) || 1;
      btn.disabled = true;
      try {
        await window.TournamentCore.assignToTable(id, tableNum);
        showToast(`Jogador enviado para a Mesa ${tableNum}!`);
      } catch (err) {
        showToast('Erro ao enviar para mesa: ' + err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    if (action === 'send-shuffle') {
      btn.disabled = true;
      try {
        await window.TournamentCore.sendToShuffleWait(id);
        showToast('Movido para: Esperando pelo embaralhamento das mesas!');
      } catch (err) {
        showToast('Erro ao mover: ' + err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    if (action === 'send-queue') {
      btn.disabled = true;
      try {
        await window.TournamentCore.sendToWaitingQueue(id);
        showToast('Jogador retirado da mesa e movido para: Esperando completar uma mesa (4 pessoas).');
      } catch (err) {
        showToast('Erro ao mover para fila: ' + err.message);
      } finally {
        btn.disabled = false;
      }
      return;
    }

    const statusMap = {
      confirm: 'confirmado',
      pending: 'pendente_pix',
      waitlist: 'fila_espera',
      cancel: 'cancelado',
    };
    const nextStatus = statusMap[action];
    if (!nextStatus) return;

    btn.disabled = true;
    try {
      await window.TournamentCore.updateRegistrationStatus(id, nextStatus);
      const labels = {
        confirmado: 'PIX liberado! Agora você pode mandá-lo para uma Mesa ou deixá-lo na Fila (Esperando 4).',
        pendente_pix: 'Movido para Pendente PIX.',
        fila_espera: 'Movido para Fila: Esperando completar uma mesa (4 pessoas).',
        cancelado: 'Inscrição cancelada.',
      };
      showToast(labels[nextStatus]);
    } catch (err) {
      showToast('Erro ao atualizar: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  $('#adminTableBody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (btn) handleActionButton(btn);
  });

  $('#adminTablesGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (btn) handleActionButton(btn);
  });

  // Login submit
  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const errBox = $('#loginError');
    errBox.classList.add('hidden');
    const typed = $('#adminPasswordInput').value;
    const expected = adminState?.settings?.adminPassword || 'desespero2026';

    if (typed !== expected) {
      errBox.textContent = 'Senha incorreta.';
      errBox.classList.remove('hidden');
      return;
    }

    isLoggedIn = true;
    sessionStorage.setItem(AUTH_KEY, '1');
    $('#adminPasswordInput').value = '';
    syncAuthUi();
    settingsPopulated = false;
    renderDashboard();
    showToast('Bem-vindo ao Painel Admin!');
  });

  $('#logoutBtn').addEventListener('click', () => {
    isLoggedIn = false;
    sessionStorage.removeItem(AUTH_KEY);
    syncAuthUi();
    showToast('Você saiu do painel admin.');
  });

  // Settings submit
  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = $('#settingsAlert');
    alertEl.classList.add('hidden');

    const payload = {
      pixKey: $('#cfgPixKey').value.trim(),
      pixKeyType: $('#cfgPixKeyType').value,
      pixBeneficiary: $('#cfgPixBeneficiary').value.trim(),
      pixCity: $('#cfgPixCity').value.trim(),
      pixCustomPayload: $('#cfgPixCustomPayload').value.trim(),
      entryFee: Number($('#cfgEntryFee').value) || 50,
      paymentDeadline: $('#cfgDeadline').value.trim(),
      eventDate: $('#cfgEventDate').value.trim(),
      eventTime: $('#cfgEventTime').value.trim(),
      organizerName: $('#cfgOrgName').value.trim(),
      organizerWhatsapp: $('#cfgOrgWhatsapp').value.trim(),
      rulesContactName: $('#cfgRulesName').value.trim(),
      registrationsOpen: $('#cfgRegistrationsOpen').checked,
    };

    const newPw = $('#cfgNewPassword').value.trim();
    if (newPw.length >= 4) {
      payload.adminPassword = newPw;
    }

    try {
      await window.TournamentCore.saveSettings(payload);
      $('#cfgNewPassword').value = '';
      alertEl.className = 'alert-box alert-success';
      alertEl.textContent = 'Configurações salvas! O site público já está atualizado em tempo real.';
      alertEl.classList.remove('hidden');
      showToast('Configurações salvas com sucesso!');
    } catch (err) {
      alertEl.className = 'alert-box alert-error';
      alertEl.textContent = 'Erro ao salvar: ' + err.message;
      alertEl.classList.remove('hidden');
    }
  });

  // Toggle lock/unlock registrations (1-click, safe merge on config/tournament)
  $('#toggleRegLockBtn').addEventListener('click', async () => {
    if (!adminState) return;
    const currentlyOpen =
      adminState.settings?.registrationsOpen !== false && adminState.settings?.registrationsOpen !== 'false';
    const nextOpen = !currentlyOpen;
    const btn = $('#toggleRegLockBtn');
    btn.disabled = true;
    try {
      await window.TournamentCore.saveSettings({ registrationsOpen: nextOpen });
      if ($('#cfgRegistrationsOpen')) $('#cfgRegistrationsOpen').checked = nextOpen;
      showToast(nextOpen ? '🔓 Inscrições ABERTAS novamente!' : '🔒 Inscrições TRANCADAS com sucesso!');
    } catch (err) {
      showToast('Erro ao trancar/abrir inscrições: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Copy WhatsApp list
  $('#copyWhatsappListBtn').addEventListener('click', async () => {
    if (!adminState) return;
    const { settings, stats, tables, waitingShuffleQueue, waitingQueue } = adminState;
    const lines = [];
    lines.push(`🏆 *MESÃO DO DESESPERO – IV EDIÇÃO (DUPLAS)*`);
    lines.push(`📅 Dia ${settings.eventDate} às ${settings.eventTime} | 💰 R$ ${formatBRL(settings.entryFee)}`);
    lines.push(`⏰ Pagamento até ${settings.paymentDeadline}`);
    lines.push('');
    lines.push(`✅ *MESAS (${stats.closedTablesCount} fechadas • ${stats.playersInTablesCount} jogadores):*`);

    if (tables.length === 0) {
      lines.push('_Nenhuma mesa formada ainda._');
    } else {
      tables.forEach((t) => {
        const tag = t.status === 'fechada' ? 'FECHADA 4/4' : `${t.filledCount}/4`;
        lines.push(`\n*Mesa ${t.tableNumber} (${tag}):*`);
        t.players.forEach((p, idx) => lines.push(`  ${idx + 1}. ${p.displayName} ✅`));
      });
    }

    if (waitingShuffleQueue && waitingShuffleQueue.length > 0) {
      lines.push(`\n🎲 *ESPERANDO PELO EMBARALHAMENTO DAS MESAS (${waitingShuffleQueue.length}):*`);
      waitingShuffleQueue.forEach((p, idx) => lines.push(`  ${idx + 1}. ${p.displayName} ✅`));
    }

    lines.push(`\n⏳ *FILA — ESPERANDO COMPLETAR UMA MESA (4 PESSOAS) (${waitingQueue.length}):*`);
    if (waitingQueue.length === 0) {
      lines.push('  _Nenhum jogador na fila._');
    } else {
      waitingQueue.forEach((p, idx) => {
        const icon = p.status === 'confirmado' ? '✅ PIX Pago' : p.status === 'pendente_pix' ? '⏳ Aguardando PIX' : '📋 Lista de Espera';
        lines.push(`  ${idx + 1}. ${p.displayName} (${icon})`);
      });
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('Lista formatada copiada! Agora é só colar no grupo do WhatsApp.');
    } catch {
      showToast('Não foi possível copiar automaticamente.');
    }
  });

  // Tabs switching
  $$('.admin-tabs > .tab-btn[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.admin-tabs > .tab-btn[data-section]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const sec = btn.dataset.section;
      ['inscritos', 'mesas', 'rodadas', 'config'].forEach((s) => {
        $(`#sec-${s}`).classList.toggle('hidden', s !== sec);
      });
    });
  });

  // Round selector tabs
  $$('#roundSelectTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedRound = Number(btn.dataset.round) || 1;
      renderRoundsTab();
    });
  });

  // Shuffle round button
  $('#shuffleRoundBtn').addEventListener('click', async () => {
    if (!adminState) return;
    const round = adminState.roundsData?.rounds?.[selectedRound];
    if (round && round.tables && round.tables.length > 0) {
      if (!confirm(`A Rodada ${selectedRound} já possui mesas sorteadas. Deseja embaralhar todas as mesas novamente? (Os pontos desta rodada serão zerados.)`)) {
        return;
      }
    }
    const btn = $('#shuffleRoundBtn');
    btn.disabled = true;
    try {
      await window.TournamentCore.shuffleRound(selectedRound, adminState);
      showToast(`Mesas da Rodada ${selectedRound} embaralhadas com sucesso!`);
    } catch (err) {
      showToast(err.message || 'Erro ao embaralhar mesas.');
    } finally {
      btn.disabled = false;
    }
  });

  // Generate Round 4 Play-off button
  $('#generatePlayoffBtn').addEventListener('click', async () => {
    if (!adminState) return;
    const round = adminState.roundsData?.rounds?.[4];
    if (round && round.tables && round.tables.length > 0) {
      if (!confirm('A Rodada 4 (Play-off) já foi gerada. Deseja gerar novamente pelo ranking atual das Rodadas 1–3?')) {
        return;
      }
    }
    const btn = $('#generatePlayoffBtn');
    btn.disabled = true;
    try {
      await window.TournamentCore.generateFinalPlayoffRound(adminState);
      showToast('Play-off da Final gerado pelo Ranking! (1º+2º vs 3º+4º, 5º+6º vs 7º+8º...)');
    } catch (err) {
      showToast(err.message || 'Erro ao gerar Play-off.');
    } finally {
      btn.disabled = false;
    }
  });

  // Clear single round & Clear all rounds
  $('#clearRoundBtn').addEventListener('click', async () => {
    if (!adminState) return;
    if (!confirm(`Limpar todas as mesas e pontos da Rodada ${selectedRound}?`)) return;
    const btn = $('#clearRoundBtn');
    btn.disabled = true;
    try {
      await window.TournamentCore.clearRound(selectedRound, adminState);
      showToast(`Rodada ${selectedRound} limpa!`);
    } catch (err) {
      showToast('Erro ao limpar rodada: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  $('#clearAllRoundsBtn').addEventListener('click', async () => {
    if (!adminState) return;
    if (!confirm('Zerar TODAS as 4 rodadas e apagar todas as pontuações?')) return;
    const btn = $('#clearAllRoundsBtn');
    btn.disabled = true;
    try {
      await window.TournamentCore.clearAllRounds();
      showToast('Todas as rodadas e pontuações foram zeradas!');
    } catch (err) {
      showToast('Erro ao zerar rodadas: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Set active presentation round
  $('#setActiveRoundBtn').addEventListener('click', async () => {
    if (!adminState) return;
    try {
      await window.TournamentCore.setActivePresentationRound(selectedRound, adminState);
      showToast(`Tela de Apresentação atualizada para a Rodada ${selectedRound}!`);
    } catch (err) {
      showToast('Erro ao atualizar telão: ' + err.message);
    }
  });

  // Track focus on custom score inputs so live auto-save never interrupts typing
  $('#roundTablesContainer').addEventListener('focusin', (e) => {
    if (e.target.closest('input.score-input')) isEditingScoreInput = true;
  });

  $('#roundTablesContainer').addEventListener('focusout', (e) => {
    const inp = e.target.closest('input.score-input');
    if (inp) {
      isEditingScoreInput = false;
      const tblNum = Number(inp.dataset.table);
      clearTimeout(scoreSaveTimers[tblNum]);
      persistTableScores(tblNum, true);
    }
  });

  // Live recalculation + debounced auto-save when typing custom points
  $('#roundTablesContainer').addEventListener('input', (e) => {
    const inp = e.target.closest('input.score-input');
    if (!inp) return;
    const { table, side, field } = inp.dataset;
    refreshLivePairSums(table, side);
    highlightActiveChips(table, side, field, inp.value);
    const tblNum = Number(table);
    clearTimeout(scoreSaveTimers[tblNum]);
    scoreSaveTimers[tblNum] = setTimeout(() => persistTableScores(tblNum, true), 450);
  });

  // Clickable regulation chips (cumulative sum), reset, stepper (-/+), and manual save
  $('#roundTablesContainer').addEventListener('click', async (e) => {
    const playerChip = e.target.closest('.player-chip-btn');
    if (playerChip) {
      const { table, side, field, pts } = playerChip.dataset;
      const inp = document.querySelector(
        `input.score-input[data-table="${table}"][data-side="${side}"][data-field="${field}"]`
      );
      if (inp) {
        inp.value = String((Number(inp.value) || 0) + Number(pts));
        refreshLivePairSums(table, side);
        await persistTableScores(Number(table), true);
      }
      return;
    }

    const playerReset = e.target.closest('.player-reset-btn');
    if (playerReset) {
      const { table, side, field } = playerReset.dataset;
      const inp = document.querySelector(
        `input.score-input[data-table="${table}"][data-side="${side}"][data-field="${field}"]`
      );
      if (inp) {
        inp.value = '0';
        refreshLivePairSums(table, side);
        await persistTableScores(Number(table), true);
      }
      return;
    }

    const bothChip = e.target.closest('.pair-both-chip-btn');
    if (bothChip) {
      const { table, side, pts } = bothChip.dataset;
      ['p1Points', 'p2Points'].forEach((field) => {
        const inp = document.querySelector(
          `input.score-input[data-table="${table}"][data-side="${side}"][data-field="${field}"]`
        );
        if (inp) {
          inp.value = String((Number(inp.value) || 0) + Number(pts));
        }
      });
      refreshLivePairSums(table, side);
      await persistTableScores(Number(table), true);
      return;
    }

    const bothReset = e.target.closest('.pair-both-reset-btn');
    if (bothReset) {
      const { table, side } = bothReset.dataset;
      ['p1Points', 'p2Points'].forEach((field) => {
        const inp = document.querySelector(
          `input.score-input[data-table="${table}"][data-side="${side}"][data-field="${field}"]`
        );
        if (inp) inp.value = '0';
      });
      refreshLivePairSums(table, side);
      await persistTableScores(Number(table), true);
      return;
    }

    const stepBtn = e.target.closest('.step-score-btn');
    if (stepBtn) {
      const { table, side, field, delta } = stepBtn.dataset;
      const inp = document.querySelector(
        `input.score-input[data-table="${table}"][data-side="${side}"][data-field="${field}"]`
      );
      if (inp) {
        inp.value = String((Number(inp.value) || 0) + Number(delta));
        refreshLivePairSums(table, side);
        await persistTableScores(Number(table), true);
      }
      return;
    }

    const saveBtn = e.target.closest('.save-table-scores-btn');
    if (saveBtn) {
      saveBtn.disabled = true;
      await persistTableScores(Number(saveBtn.dataset.table), false);
      saveBtn.disabled = false;
    }
  });

  $$('#statusFilterTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('#statusFilterTabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      renderDashboard();
    });
  });

  $('#adminSearchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderDashboard();
  });

  // Cronômetro 1h30 no Admin (sincronizado com o Telão)
  function formatTimer(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function updateAdminTimerText() {
    const el = $('#admTimerDisplay');
    if (!el || !adminState?.roundsData?.timer) return;
    const rem = window.TournamentCore.getTimerRemainingSeconds(adminState.roundsData.timer);
    el.textContent = formatTimer(rem);
    if (rem === 0) el.style.color = '#fda4af';
    else if (rem <= 600) el.style.color = '#fcd34d';
    else el.style.color = 'var(--gold-light)';
  }

  setInterval(updateAdminTimerText, 1000);

  $('#timerStartBtn').addEventListener('click', async () => {
    if (!adminState) return;
    await window.TournamentCore.updateRoundTimer('start', adminState);
    showToast('Cronômetro de 1h30 iniciado no Telão!');
  });
  $('#timerPauseBtn').addEventListener('click', async () => {
    if (!adminState) return;
    await window.TournamentCore.updateRoundTimer('pause', adminState);
    showToast('Cronômetro pausado.');
  });
  $('#timerAdd5Btn').addEventListener('click', async () => {
    if (!adminState) return;
    await window.TournamentCore.updateRoundTimer('add5', adminState);
    showToast('+5 minutos adicionados ao cronômetro!');
  });
  $('#timerResetBtn').addEventListener('click', async () => {
    if (!adminState) return;
    await window.TournamentCore.updateRoundTimer('reset', adminState);
    showToast('Cronômetro reiniciado para 01:30:00.');
  });

  // Boot
  syncAuthUi();
  window.TournamentCore.init();
  window.TournamentCore.subscribe(
    (state) => {
      adminState = state;
      renderDashboard();
    },
    (err) => {
      showToast('Erro ao conectar no Firebase: ' + (err?.message || 'verifique as regras do Firestore'));
    }
  );
})();
