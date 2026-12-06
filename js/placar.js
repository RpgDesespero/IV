(function () {
  let state = null;
  let viewMode = 'auto';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTimer(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function updateTvTimer() {
    const bar = $('#tvTimerBar');
    const digits = $('#tvTimerDigits');
    const status = $('#tvTimerStatusText');
    if (!bar || !digits || !state?.roundsData?.timer) return;

    const t = state.roundsData.timer;
    const rem = window.TournamentCore.getTimerRemainingSeconds(t);
    digits.textContent = formatTimer(rem);

    bar.classList.remove('warn', 'expired');
    if (rem === 0) {
      bar.classList.add('expired');
      status.innerHTML = '<strong style="color:#fda4af;">⏰ TEMPO ESGOTADO! Turno atual + 2 turnos extras por jogador.</strong>';
    } else if (rem <= 600) {
      bar.classList.add('warn');
      status.textContent = t.running ? '⚠️ Últimos 10 minutos da rodada!' : '⏸️ Cronômetro pausado (reta final)';
    } else {
      status.textContent = t.running ? '🟢 Rodada em andamento' : '⏸️ Cronômetro pausado / aguardando início';
    }
  }

  setInterval(updateTvTimer, 1000);

  function render() {
    if (!state || !state.roundsData) return;
    const { roundsData, leaderboard } = state;
    updateTvTimer();
    const activeNum = Number(roundsData.activeRound) || 1;
    const displayNum = viewMode === 'auto' ? activeNum : Number(viewMode);
    const round = roundsData.rounds[displayNum] || roundsData.rounds[1];

    const totalById = new Map();
    (leaderboard || []).forEach((p) => totalById.set(p.id, Number(p.totalPoints) || 0));

    const roundLabel = displayNum === 4 ? 'RODADA 4 (FINAL)' : `RODADA ${displayNum}`;
    $('#placarLiveLabel').textContent = `AO VIVO • ${activeNum === 4 ? 'FINAL' : `RODADA ${activeNum}`}`;
    $('#placarRoundTitle').textContent = `${roundLabel} — MESAS & PONTUAÇÃO`;

    const tablesList = $('#placarTablesList');
    if (!round.tables || round.tables.length === 0) {
      tablesList.innerHTML = `
        <div class="card" style="text-align: center; padding: 48px 24px;">
          <div style="font-size: 38px; margin-bottom: 10px;">🎲</div>
          <h2 style="color: var(--gold-light); font-size: 20px; margin-bottom: 8px;">Aguardando sorteio da ${roundLabel}</h2>
          <p style="color: var(--text-secondary); margin: 0;">
            Assim que a organização embaralhar as mesas no Painel Admin, os confrontos e pontuações aparecerão aqui automaticamente!
          </p>
        </div>`;
    } else {
      const renderPair = (label, pair) => {
        const p1Pts = Number(pair?.p1Points) || 0;
        const p2Pts = Number(pair?.p2Points) || 0;
        const pairRoundPts = p1Pts + p2Pts;
        const p1Accum = totalById.get(pair?.p1?.id) ?? p1Pts;
        const p2Accum = totalById.get(pair?.p2?.id) ?? p2Pts;
        const pairAccum = p1Accum + p2Accum;

        return `
          <div class="pair-panel">
            <div class="pair-header">
              <span class="pair-name">${label}</span>
              <span class="pair-total-pill">Dupla na rodada: ${pairRoundPts} pts</span>
            </div>
            <div style="display: flex; flex-direction: column; gap: 10px;">
              <div class="player-score-row">
                <div>
                  <strong style="color: var(--text-primary); display: block;">${pair?.p1?.seed ? `<span class="badge badge-gold" style="padding:2px 6px;font-size:11px;margin-right:6px;">#${pair.p1.seed}</span>` : ''}${escapeHtml(pair?.p1?.name || 'Jogador 1')}</strong>
                  <span style="font-size: 11.5px; color: var(--text-muted);">Total geral: <strong style="color: #6ee7b7;">${p1Accum} pts</strong></span>
                </div>
                <span class="player-score-val">+${p1Pts} pts</span>
              </div>
              <div class="player-score-row">
                <div>
                  <strong style="color: var(--text-primary); display: block;">${pair?.p2?.seed ? `<span class="badge badge-gold" style="padding:2px 6px;font-size:11px;margin-right:6px;">#${pair.p2.seed}</span>` : ''}${escapeHtml(pair?.p2?.name || 'Jogador 2')}</strong>
                  <span style="font-size: 11.5px; color: var(--text-muted);">Total geral: <strong style="color: #6ee7b7;">${p2Accum} pts</strong></span>
                </div>
                <span class="player-score-val">+${p2Pts} pts</span>
              </div>
            </div>
            <div style="padding-top: 7px; border-top: 1px dashed rgba(255,255,255,0.08); display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
              <span>Acumulado da dupla (geral):</span>
              <span style="color: var(--text-secondary); font-weight: 600;">${pairAccum} pts</span>
            </div>
          </div>`;
      };

      tablesList.innerHTML = round.tables
        .map(
          (tbl) => `
          <div class="match-card">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
              <h2 style="margin: 0; font-size: 19px; color: var(--gold-light);">MESA ${tbl.tableNumber}${tbl.playoffLabel ? ` • ${escapeHtml(tbl.playoffLabel)}` : ''}</h2>
              <span class="badge badge-gold">${roundLabel}</span>
            </div>
            <div class="match-grid">
              ${renderPair('DUPLA A', tbl.pairA)}
              <div class="vs-badge">VS</div>
              ${renderPair('DUPLA B', tbl.pairB)}
            </div>
          </div>`
        )
        .join('');
    }

    const lbBody = $('#placarLeaderboardBody');
    if (!leaderboard || leaderboard.length === 0) {
      lbBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Nenhum jogador confirmado ainda.</td></tr>`;
    } else {
      lbBody.innerHTML = leaderboard
        .map((p, idx) => {
          const medal = idx === 0 ? '🏆' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`;
          return `
            <tr class="${idx === 0 ? 'rank-row-top1' : ''}">
              <td><strong style="color: ${idx === 0 ? 'var(--gold-light)' : 'var(--text-secondary)'};">${medal}</strong></td>
              <td><strong>${escapeHtml(p.name)}</strong></td>
              <td style="color: var(--text-secondary);">${p.roundBreakdown?.[1] ?? 0}</td>
              <td style="color: var(--text-secondary);">${p.roundBreakdown?.[2] ?? 0}</td>
              <td style="color: var(--text-secondary);">${p.roundBreakdown?.[3] ?? 0}</td>
              <td><span class="pts-pill">${p.totalPoints}</span></td>
            </tr>`;
        })
        .join('');
    }
  }

  $$('#placarRoundTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('#placarRoundTabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      viewMode = btn.dataset.mode;
      render();
    });
  });

  $('#fullscreenBtn').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  window.TournamentCore.init();
  window.TournamentCore.subscribe((nextState) => {
    state = nextState;
    render();
  });
})();
