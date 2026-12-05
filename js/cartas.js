(function () {
  const data = window.TOURNAMENT_CARDS || { gamechangers: [], banned: [], ligaMagicLinks: {} };
  let activeTab = 'gamechangers';
  let searchQuery = '';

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

  const gcItems = (data.gamechangers || []).map((c) => ({ ...c, kind: 'gamechanger' }));
  const banItems = (data.banned || []).map((c) => ({ ...c, kind: 'banned' }));

  $('#cntGc').textContent = String(gcItems.length);
  $('#cntBan').textContent = String(banItems.length);
  $('#cntAllCards').textContent = String(gcItems.length + banItems.length);

  function render() {
    let list = [];
    if (activeTab === 'gamechangers') list = gcItems;
    else if (activeTab === 'banned') list = banItems;
    else list = [...gcItems, ...banItems];

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.tag || '').toLowerCase().includes(q) ||
          (c.note || '').toLowerCase().includes(q)
      );
    }

    const grid = $('#cardsGrid');
    if (list.length === 0) {
      grid.innerHTML = `
        <div class="card" style="grid-column: 1 / -1; text-align: center; padding: 36px; color: var(--text-muted);">
          Nenhuma carta encontrada para "<strong>${escapeHtml(searchQuery)}</strong>". Em caso de dúvida sobre legalidade, consulte <strong>Victor Brasil</strong>!
        </div>`;
      return;
    }

    grid.innerHTML = list
      .map((c) => {
        const isBan = c.kind === 'banned';
        const badgeClass = isBan ? 'badge-cancelled' : 'badge-gold';
        const badgeIcon = isBan ? '🚫' : '⚡';
        return `
          <button type="button" class="mtg-card-item ${isBan ? 'is-banned' : ''}" data-name="${escapeHtml(c.name)}" data-kind="${c.kind}" data-tag="${escapeHtml(c.tag || '')}" data-note="${escapeHtml(c.note || '')}">
            <div>
              <div class="mtg-card-name">${escapeHtml(c.name)}</div>
              ${c.note ? `<div class="mtg-card-note" style="margin-top: 4px;">${escapeHtml(c.note)}</div>` : ''}
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 4px;">
              <span class="badge ${badgeClass}">${badgeIcon} ${escapeHtml(c.tag || (isBan ? 'Banida' : 'Gamechanger'))}</span>
              <span style="font-size: 11.5px; color: var(--text-muted);">Ver carta →</span>
            </div>
          </button>`;
      })
      .join('');
  }

  function openPreview(name, kind, tag, note) {
    const isBan = kind === 'banned';
    $('#previewCardTitle').textContent = name;
    $('#previewCardNote').textContent =
      note || (isBan ? 'Carta banida neste campeonato.' : 'Conta no limite máximo de 3 Gamechangers por deck.');
    $('#previewCardBadge').innerHTML = `<span class="badge ${isBan ? 'badge-cancelled' : 'badge-gold'}">${isBan ? '🚫' : '⚡'} ${escapeHtml(tag)}</span>`;
    $('#previewLigaLink').href = `https://www.ligamagic.com.br/?view=cards/card&card=${encodeURIComponent(name)}`;

    const img = $('#previewCardImg');
    const loading = $('#previewImgLoading');
    img.classList.add('hidden');
    loading.classList.remove('hidden');
    loading.textContent = 'Carregando arte oficial da carta...';

    img.onload = () => {
      loading.classList.add('hidden');
      img.classList.remove('hidden');
    };
    img.onerror = () => {
      loading.textContent = 'Não foi possível carregar a imagem agora. Use o link do LigaMagic abaixo.';
    };
    img.src = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=normal`;

    $('#cardPreviewModal').classList.add('open');
  }

  $$('#cardsTabBar .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('#cardsTabBar .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      render();
    });
  });

  $('#cardSearchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    render();
  });

  $('#cardsGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('.mtg-card-item');
    if (!btn) return;
    openPreview(btn.dataset.name, btn.dataset.kind, btn.dataset.tag, btn.dataset.note);
  });

  const closeModal = () => $('#cardPreviewModal').classList.remove('open');
  $('#closeCardPreview').addEventListener('click', closeModal);
  $('#cardPreviewModal').addEventListener('click', (e) => {
    if (e.target === $('#cardPreviewModal')) closeModal();
  });

  render();
})();
