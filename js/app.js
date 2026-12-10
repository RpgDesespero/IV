(function () {
  let appState = null;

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

  function formatBRL(val) {
    return Number(val || 0).toFixed(2).replace('.', ',');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadgeHtml(status) {
    switch (status) {
      case 'confirmado':
        return '<span class="badge badge-confirmed">✓ PIX Confirmado</span>';
      case 'pendente_pix':
        return '<span class="badge badge-pending">⏳ Aguardando PIX</span>';
      case 'fila_espera':
        return '<span class="badge badge-waitlist">📋 Lista de Espera</span>';
      case 'cancelado':
        return '<span class="badge badge-cancelled">✕ Cancelado</span>';
      default:
        return '<span class="badge">Inscrito</span>';
    }
  }

  function renderAll() {
    if (!appState) return;
    const { settings, stats, tables, waitingShuffleQueue, waitingQueue } = appState;

    $('#heroDate').textContent = `${settings.eventDate} • ${settings.eventTime}`;
    $('#heroFee').textContent = `R$ ${formatBRL(settings.entryFee)}`;
    $('#heroDeadline').textContent = `Até ${settings.paymentDeadline}`;
    $$('.feeText').forEach((el) => (el.textContent = formatBRL(settings.entryFee)));
    $$('.deadlineText').forEach((el) => (el.textContent = settings.paymentDeadline));
    $$('.orgNameText').forEach((el) => (el.textContent = settings.organizerName || 'Daniel Brasil'));
    $$('.rulesContactText').forEach((el) => (el.textContent = settings.rulesContactName || 'Victor Brasil'));

    $('#sidePixBeneficiary').textContent = settings.pixBeneficiary || settings.organizerName || 'Daniel Brasil';
    $('#sidePixType').textContent = settings.pixKeyType || 'Chave PIX';
    $('#sidePixKey').textContent =
      settings.pixKey && settings.pixKey !== 'DEFINIR-CHAVE-PIX-NO-ADMIN'
        ? settings.pixKey
        : 'Será exibida após configuração no Painel Admin';

    const regForm = $('#registrationForm');
    const isRegOpen = settings.registrationsOpen !== false && settings.registrationsOpen !== 'false';
    const heroBtn = $('#heroPrimaryCta');
    const navBtn = $('#navRegBtn');

    if (!isRegOpen) {
      $('#regClosedBox').classList.remove('hidden');
      regForm.classList.add('hidden');
      $('#submitRegBtn').disabled = true;
      if (heroBtn) heroBtn.textContent = '🔒 Inscrições Encerradas';
      if (navBtn) navBtn.textContent = '🔒 Encerradas';
    } else {
      $('#regClosedBox').classList.add('hidden');
      regForm.classList.remove('hidden');
      $('#submitRegBtn').disabled = false;
      $('#submitRegBtn').textContent = 'Finalizar Inscrição e Ver Dados do PIX';
      if (heroBtn) heroBtn.textContent = 'Garantir Minha Vaga';
      if (navBtn) navBtn.textContent = 'Inscrever-se';
    }

    const mesasWord = stats.closedTablesCount === 1 ? 'mesa fechada' : 'mesas fechadas';
    $('#heroLiveText').textContent = `${stats.closedTablesCount} ${mesasWord} (${stats.playersInTablesCount} em mesas) • ${stats.queueTotalCount} na fila (esperando 4)`;

    $('#statClosedTables').textContent = String(stats.closedTablesCount);
    $('#statLockedPlayers').textContent = `${stats.playersInTablesCount} jogador(es) em mesas`;
    $('#statConfirmed').textContent = String(stats.confirmedCount);
    $('#statNextProgress').textContent = String(stats.queueTotalCount);
    $('#statNeededText').textContent = `${stats.queueConfirmedCount} PIX pago(s) esperando completar 4`;
    $('#statQueueTotal').textContent = String(stats.pendingPixCount + stats.waitlistCount);
    $('#statQueueBreakdown').textContent = `${stats.pendingPixCount} PIX pendente • ${stats.waitlistCount} lista de espera`;

    $('#formingBannerTitle').textContent = `Fila: Esperando completar uma mesa (4 pessoas)`;
    if (waitingQueue.length === 0) {
      $('#formingBannerDesc').textContent = `Nenhum jogador na fila no momento. Inscreva-se para abrir a próxima mesa de 4 jogadores!`;
    } else if (stats.queueConfirmedCount >= 4) {
      $('#formingBannerDesc').textContent = `Já temos ${stats.queueConfirmedCount} jogador(es) com PIX confirmado na fila prontos para a organização fechar uma nova mesa!`;
    } else {
      $('#formingBannerDesc').textContent = `Temos ${stats.queueConfirmedCount} de 4 jogadores com PIX confirmado na fila. Assim que completar 4 pessoas, a organização confirma a nova mesa!`;
    }

    const slotsBar = $('#formingSlotsBar');
    slotsBar.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const p = waitingQueue[i];
      const div = document.createElement('div');
      if (p) {
        if (p.status === 'confirmado') {
          div.className = 'slot-pill confirmed';
          div.innerHTML = `✓ ${escapeHtml(p.displayName)}`;
        } else if (p.status === 'pendente_pix') {
          div.className = 'slot-pill pending';
          div.innerHTML = `⏳ ${escapeHtml(p.displayName)}`;
        } else {
          div.className = 'slot-pill waitlist';
          div.innerHTML = `📋 ${escapeHtml(p.displayName)}`;
        }
      } else {
        div.className = 'slot-pill';
        div.textContent = `Vaga ${i + 1}`;
      }
      slotsBar.appendChild(div);
    }

    const grid = $('#tablesGrid');
    grid.innerHTML = '';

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
              <div style="min-width: 0;">
                <div class="seat-name">${idx + 1}. ${escapeHtml(p.displayName)}</div>
                ${p.commander ? `<span class="seat-cmd">${escapeHtml(p.commander)} • B${escapeHtml(p.bracket)}</span>` : `<span class="seat-cmd">Bracket ${escapeHtml(p.bracket)}</span>`}
              </div>
              <span class="badge badge-confirmed">✓ Pago</span>
            </div>`
            )
            .join('')}
        </div>
      `;
      grid.appendChild(card);
    });

    // Card: Esperando pelo embaralhamento das mesas (quando houver jogadores nessa etapa)
    if (waitingShuffleQueue && waitingShuffleQueue.length > 0) {
      const shuffleCard = document.createElement('div');
      shuffleCard.className = 'table-card closed';
      shuffleCard.style.borderColor = 'rgba(139, 92, 246, 0.5)';
      shuffleCard.innerHTML = `
        <div class="table-card-head">
          <div class="table-title">🎲 Esperando pelo embaralhamento das mesas</div>
          <span class="badge badge-confirmed">${waitingShuffleQueue.length} confirmado(s)</span>
        </div>
        <div class="seat-list">
          ${waitingShuffleQueue
            .map(
              (p, idx) => `
            <div class="seat-row">
              <div style="min-width: 0;">
                <div class="seat-name">${idx + 1}. ${escapeHtml(p.displayName)}</div>
                ${p.commander ? `<span class="seat-cmd">${escapeHtml(p.commander)} • B${escapeHtml(p.bracket)}</span>` : `<span class="seat-cmd">Bracket ${escapeHtml(p.bracket)}</span>`}
              </div>
              <span class="badge badge-confirmed">✓ Pago</span>
            </div>`
            )
            .join('')}
        </div>
      `;
      grid.appendChild(shuffleCard);
    }

    // Card da Fila: Esperando completar uma mesa (4 pessoas)
    const queueCard = document.createElement('div');
    queueCard.className = 'table-card forming';
    let queueSeatsHtml = '';
    const displayCount = Math.max(4, Math.min(waitingQueue.length, 4));
    for (let i = 0; i < displayCount; i++) {
      const p = waitingQueue[i];
      if (p) {
        queueSeatsHtml += `
          <div class="seat-row">
            <div style="min-width: 0;">
              <div class="seat-name">${i + 1}. ${escapeHtml(p.displayName)}</div>
              ${p.commander ? `<span class="seat-cmd">${escapeHtml(p.commander)} • B${escapeHtml(p.bracket)}</span>` : `<span class="seat-cmd">Bracket ${escapeHtml(p.bracket)}</span>`}
            </div>
            ${statusBadgeHtml(p.status)}
          </div>`;
      } else {
        queueSeatsHtml += `
          <div class="seat-row empty">
            <span>${i + 1}. Vaga disponível — esperando completar 4</span>
            <span style="font-size: 12px;">Livre</span>
          </div>`;
      }
    }
    queueCard.innerHTML = `
      <div class="table-card-head">
        <div class="table-title">Esperando completar uma mesa (4 pessoas)</div>
        <span class="badge badge-waitlist">${waitingQueue.length} na fila</span>
      </div>
      <div class="seat-list">${queueSeatsHtml}</div>
    `;
    grid.appendChild(queueCard);

    const overflowWrap = $('#overflowWrap');
    if (waitingQueue.length > 4) {
      const extra = waitingQueue.slice(4);
      overflowWrap.classList.remove('hidden');
      $('#overflowCountBadge').textContent = `+${extra.length} na fila`;
      $('#overflowList').innerHTML = extra
        .map(
          (p) => `
        <div class="seat-row">
          <div style="min-width: 0;">
            <div class="seat-name">#${p.queuePosition} — ${escapeHtml(p.displayName)}</div>
            <span class="seat-cmd">${p.commander ? escapeHtml(p.commander) + ' • ' : ''}Bracket ${escapeHtml(p.bracket)}</span>
          </div>
          ${statusBadgeHtml(p.status)}
        </div>`
        )
        .join('');
    } else {
      overflowWrap.classList.add('hidden');
    }
  }

  function openPixModal(registration, settings) {
    $('#modalRegCode').textContent = `Código: ${registration.code}`;
    $('#pixModalTitle').textContent =
      registration.status === 'confirmado'
        ? `Tudo certo, ${registration.displayName}!`
        : `Inscrição de ${registration.displayName}`;
    $('#modalStatusBadgeWrap').innerHTML = statusBadgeHtml(registration.status);
    $('#modalPlacementText').textContent = registration.placement?.label || '';
    $('#modalEventDate').textContent = settings.eventDate || '13/12';

    const pixSection = $('#modalPixSection');
    const confirmedSection = $('#modalConfirmedSection');

    if (registration.status === 'confirmado') {
      pixSection.classList.add('hidden');
      confirmedSection.classList.remove('hidden');
    } else {
      pixSection.classList.remove('hidden');
      confirmedSection.classList.add('hidden');

      $('#modalPixAmount').textContent = formatBRL(settings.entryFee);
      $('#modalPixBeneficiary').textContent = settings.pixBeneficiary || 'DANIEL LUCENA BRASIL';
      $('#modalPixKeyType').textContent = settings.pixKeyType || 'Telefone';

      const pixKeyVal =
        settings.pixKey && settings.pixKey !== 'DEFINIR-CHAVE-PIX-NO-ADMIN'
          ? settings.pixKey
          : '61 996708686';
      $('#modalPixKeyInput').value = pixKeyVal;

      const waBtn = $('#modalWhatsappBtn');
      const orgPhone = String(settings.organizerWhatsapp || '61996708686').replace(/\D/g, '');
      if (orgPhone.length >= 10) {
        const phoneWithCountry = orgPhone.startsWith('55') ? orgPhone : `55${orgPhone}`;
        const msg = encodeURIComponent(
          `Olá Daniel! Fiz minha inscrição no Mesão do Desespero IV (${registration.code} - ${registration.displayName}). Segue meu comprovante do PIX de R$ ${formatBRL(settings.entryFee)}!`
        );
        waBtn.href = `https://wa.me/${phoneWithCountry}?text=${msg}`;
        waBtn.classList.remove('hidden');
      } else {
        waBtn.classList.add('hidden');
      }
    }

    $('#pixModal').classList.add('open');
  }

  function closePixModal() {
    $('#pixModal').classList.remove('open');
  }

  $$('#paymentModeCards .radio-card').forEach((card) => {
    card.addEventListener('click', () => {
      $$('#paymentModeCards .radio-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      const input = card.querySelector('input[type="radio"]');
      if (input) input.checked = true;
    });
  });

  $('#registrationForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#regErrorBox');
    errBox.classList.add('hidden');

    const btn = $('#submitRegBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Registrando inscrição...';

    const formData = new FormData(e.target);
    const payload = {
      name: formData.get('name'),
      nickname: formData.get('nickname'),
      whatsapp: formData.get('whatsapp'),
      commander: formData.get('commander'),
      bracket: formData.get('bracket'),
      paymentMode: formData.get('paymentMode'),
      agreedRules: $('#regAgreed').checked,
    };

    try {
      const created = await window.TournamentCore.createRegistration(payload, appState);
      e.target.reset();
      $$('#paymentModeCards .radio-card').forEach((c, idx) => c.classList.toggle('selected', idx === 0));
      showToast(`Inscrição ${created.code} registrada com sucesso!`);
      openPixModal(created, appState.settings);
    } catch (err) {
      errBox.textContent = err.message || 'Não foi possível concluir a inscrição.';
      errBox.classList.remove('hidden');
      if (err.existingRegistration && appState) {
        openPixModal(err.existingRegistration, appState.settings);
      }
    } finally {
      const stillOpen =
        appState?.settings?.registrationsOpen !== false && appState?.settings?.registrationsOpen !== 'false';
      btn.disabled = !stillOpen;
      btn.textContent = stillOpen ? origText : '🔒 Inscrições Encerradas';
    }
  });

  function performLookup(query, errorEl) {
    if (errorEl) errorEl.classList.add('hidden');
    if (!appState) return;
    const found = window.TournamentCore.lookupRegistration(query, appState.registrations);
    if (!found) {
      const msg = 'Inscrição não encontrada. Confira o código (ex: MD4-1234) ou o WhatsApp.';
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.classList.remove('hidden');
      } else {
        showToast(msg);
      }
      return;
    }
    $('#lookupModal').classList.remove('open');
    openPixModal(found, appState.settings);
  }

  $('#inlineLookupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('#inlineLookupInput').value;
    if (val.trim()) performLookup(val, null);
  });

  $('#modalLookupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('#modalLookupInput').value;
    if (val.trim()) performLookup(val, $('#lookupError'));
  });

  $('#closePixModal').addEventListener('click', closePixModal);
  $('#pixModal').addEventListener('click', (e) => {
    if (e.target === $('#pixModal')) closePixModal();
  });

  $('#openLookupBtn').addEventListener('click', () => {
    $('#lookupError').classList.add('hidden');
    $('#lookupModal').classList.add('open');
    setTimeout(() => $('#modalLookupInput').focus(), 50);
  });
  $('#closeLookupModal').addEventListener('click', () => $('#lookupModal').classList.remove('open'));
  $('#lookupModal').addEventListener('click', (e) => {
    if (e.target === $('#lookupModal')) $('#lookupModal').classList.remove('open');
  });

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copiado!`);
    } catch {
      showToast('Selecione e copie manualmente.');
    }
  }

  $('#copyPixKeyBtn').addEventListener('click', () => copyText($('#modalPixKeyInput').value, 'Chave PIX'));

  // Boot Firebase + real-time listener
  window.TournamentCore.init();
  window.TournamentCore.subscribe(
    (state) => {
      appState = state;
      renderAll();
    },
    () => {
      showToast('Erro ao conectar com o Firebase. Verifique js/firebase-config.js.');
    }
  );
})();
