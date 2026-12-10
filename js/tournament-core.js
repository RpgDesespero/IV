// Camada de dados (Firebase Firestore em tempo real + fallback local para testes)
// + Lógica de mesas (atribuição manual de Mesa ou Fila "Esperando completar uma mesa (4 pessoas)")
window.TournamentCore = (function () {
  const DEFAULT_SETTINGS = {
    eventTitle: 'TORNEIO COMMANDER: MESÃO DO DESESPERO – IV EDIÇÃO',
    eventSubtitle: 'Edição Especial em Duplas',
    eventDate: '13/12',
    eventTime: '08:30',
    paymentDeadline: '07/12',
    entryFee: 50,
    pixKey: '61 996708686',
    pixKeyType: 'Telefone',
    pixBeneficiary: 'DANIEL LUCENA BRASIL',
    pixCity: 'BRASILIA',
    pixCustomPayload: '',
    organizerName: 'Daniel Brasil',
    organizerWhatsapp: '61996708686',
    rulesContactName: 'Victor Brasil',
    registrationsOpen: true,
    adminPassword: 'desespero2026',
  };

  const LOCAL_SETTINGS_KEY = 'mesao_iv_local_settings';
  const LOCAL_REGS_KEY = 'mesao_iv_local_registrations';
  const LOCAL_ROUNDS_KEY = 'mesao_iv_local_rounds';

  function createDefaultRoundsData() {
    return {
      activeRound: 1,
      timer: {
        durationSeconds: 5400,
        running: false,
        endTime: null,
        remainingSeconds: 5400,
      },
      rounds: {
        1: { number: 1, label: 'Rodada 1', mode: 'aleatorio', shuffledAt: null, tables: [], byePlayers: [] },
        2: { number: 2, label: 'Rodada 2', mode: 'aleatorio', shuffledAt: null, tables: [], byePlayers: [] },
        3: { number: 3, label: 'Rodada 3', mode: 'aleatorio', shuffledAt: null, tables: [], byePlayers: [] },
        4: { number: 4, label: 'Rodada 4 (Final)', mode: 'final', shuffledAt: null, tables: [], byePlayers: [] },
      },
    };
  }

  function mergeRoundsData(raw) {
    const base = createDefaultRoundsData();
    if (!raw || typeof raw !== 'object') return base;
    const merged = {
      activeRound: Number(raw.activeRound) || 1,
      timer: {
        ...base.timer,
        ...(raw.timer && typeof raw.timer === 'object' ? raw.timer : {}),
      },
      rounds: { ...base.rounds },
    };
    if (raw.rounds && typeof raw.rounds === 'object') {
      [1, 2, 3, 4].forEach((n) => {
        const src = raw.rounds[String(n)] || raw.rounds[n];
        if (src) {
          merged.rounds[n] = {
            ...base.rounds[n],
            ...src,
            tables: Array.isArray(src.tables) ? src.tables : [],
            byePlayers: Array.isArray(src.byePlayers) ? src.byePlayers : [],
          };
        }
      });
    }
    return merged;
  }

  function readLocalRounds() {
    try {
      const raw = localStorage.getItem(LOCAL_ROUNDS_KEY);
      return mergeRoundsData(raw ? JSON.parse(raw) : null);
    } catch {
      return createDefaultRoundsData();
    }
  }

  function writeLocalRounds(roundsData) {
    localStorage.setItem(LOCAL_ROUNDS_KEY, JSON.stringify(roundsData));
  }

  const OFFICIAL_SCORE_PRESETS = [
    { pts: 6, label: '6 pts — Vitória sem baixas' },
    { pts: 5, label: '5 pts — Vitória c/ 1 aliado eliminado' },
    { pts: 4, label: '4 pts — Empate (1 elim. adv., 0 aliada)' },
    { pts: 3, label: '3 pts — Empate (1x1 ou 0x0 eliminações)' },
    { pts: 2, label: '2 pts — Empate (1 elim. aliada, 0 adv.)' },
    { pts: 1, label: '1 pt — Derrota eliminando 1 adversário' },
    { pts: 0, label: '0 pts — Derrota sem eliminações' },
  ];

  function computeLeaderboard(roundsData, registrations, maxRound = 4) {
    const map = new Map();
    const activeConfirmed = (registrations || []).filter((r) => r.status === 'confirmado');
    activeConfirmed.forEach((r) => {
      map.set(r.id, {
        id: r.id,
        code: r.code,
        name: r.nickname || r.name,
        fullName: r.name,
        commander: r.commander || '',
        totalPoints: 0,
        roundsPlayed: 0,
        roundBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0 },
      });
    });

    [1, 2, 3, 4]
      .filter((rNum) => rNum <= maxRound)
      .forEach((rNum) => {
        const round = roundsData.rounds[rNum];
        if (!round || !Array.isArray(round.tables)) return;
        round.tables.forEach((tbl) => {
          ['pairA', 'pairB'].forEach((side) => {
            const pair = tbl[side];
            if (!pair) return;
            [
              { player: pair.p1, ownPts: Number(pair.p1Points) || 0 },
              { player: pair.p2, ownPts: Number(pair.p2Points) || 0 },
            ].forEach(({ player, ownPts }) => {
              if (!player || !player.id || !map.has(player.id)) return;
              const entry = map.get(player.id);
              entry.roundBreakdown[rNum] = ownPts;
              entry.totalPoints += ownPts;
              entry.roundsPlayed += 1;
            });
          });
        });
      });

    return Array.from(map.values()).sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return a.name.localeCompare(b.name);
    });
  }

  let db = null;
  let usingFirebase = false;

  function isFirebaseConfigured() {
    const cfg = window.FIREBASE_CONFIG;
    return Boolean(
      cfg &&
      cfg.apiKey &&
      cfg.projectId &&
      !String(cfg.apiKey).includes('COLE_SUA') &&
      !String(cfg.projectId).includes('SEU_PROJETO') &&
      typeof window.firebase !== 'undefined'
    );
  }

  function init() {
    if (isFirebaseConfigured()) {
      try {
        if (!window.firebase.apps.length) {
          window.firebase.initializeApp(window.FIREBASE_CONFIG);
        }
        db = window.firebase.firestore();
        usingFirebase = true;
      } catch (err) {
        console.error('Erro ao inicializar Firebase:', err);
        usingFirebase = false;
      }
    }
    return { usingFirebase };
  }

  // --- Local fallback helpers ---
  function readLocalSettings() {
    try {
      const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
      return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function writeLocalSettings(settings) {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  }

  function readLocalRegs() {
    try {
      const raw = localStorage.getItem(LOCAL_REGS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function writeLocalRegs(regs) {
    localStorage.setItem(LOCAL_REGS_KEY, JSON.stringify(regs));
  }

  function normalizePhone(phone) {
    return String(phone || '').replace(/\D/g, '');
  }

  function generateCode(existingRegs) {
    const codes = new Set(existingRegs.map((r) => r.code));
    let code;
    do {
      const n = Math.floor(1000 + Math.random() * 9000);
      code = `MD4-${n}`;
    } while (codes.has(code));
    return code;
  }

  // --- State Computation: Assigned Tables + Queue ("Esperando completar uma mesa (4 pessoas)") ---
  function computeState(settings, registrations, roundsData) {
    const mergedSettings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    const mergedRounds = mergeRoundsData(roundsData);
    const list = Array.isArray(registrations) ? registrations : [];

    const active = list.filter((r) => r.status !== 'cancelado');
    const confirmed = active.filter((r) => r.status === 'confirmado');
    const pendingPix = active.filter((r) => r.status === 'pendente_pix');
    const waitlist = active.filter((r) => r.status === 'fila_espera');
    const cancelled = list.filter((r) => r.status === 'cancelado');

    // Group players explicitly assigned to a table (tableAssignment >= 1)
    const tableMap = new Map();
    let maxTableNum = 0;
    active.forEach((r) => {
      const tNum = Number(r.tableAssignment);
      if (Number.isInteger(tNum) && tNum >= 1) {
        if (tNum > maxTableNum) maxTableNum = tNum;
        if (!tableMap.has(tNum)) tableMap.set(tNum, []);
        tableMap.get(tNum).push(r);
      }
    });

    const tables = [];
    let closedTablesCount = 0;
    let playersInTablesCount = 0;

    for (let t = 1; t <= maxTableNum; t++) {
      const rawPlayers = (tableMap.get(t) || []).sort(
        (a, b) => new Date(a.confirmedAt || a.createdAt) - new Date(b.confirmedAt || b.createdAt)
      );
      if (rawPlayers.length === 0) continue;

      const isClosed = rawPlayers.length >= 4;
      if (isClosed) closedTablesCount++;
      playersInTablesCount += rawPlayers.length;

      tables.push({
        tableNumber: t,
        status: isClosed ? 'fechada' : 'aberta',
        filledCount: rawPlayers.length,
        confirmedCount: rawPlayers.filter((p) => p.status === 'confirmado').length,
        players: rawPlayers.map((p, idx) => ({
          id: p.id,
          code: p.code,
          displayName: p.nickname || p.name,
          fullName: p.name,
          commander: p.commander || '',
          bracket: p.bracket || '3',
          status: p.status,
          seat: idx + 1,
        })),
      });
    }

    // Queue 1: "Esperando pelo embaralhamento das mesas" (tableAssignment === 'embaralhamento')
    const waitingShuffleRaw = active
      .filter((r) => r.tableAssignment === 'embaralhamento')
      .sort((a, b) => new Date(a.confirmedAt || a.createdAt) - new Date(b.confirmedAt || b.createdAt));

    const waitingShuffleQueue = waitingShuffleRaw.map((p, idx) => ({
      id: p.id,
      code: p.code,
      displayName: p.nickname || p.name,
      fullName: p.name,
      commander: p.commander || '',
      bracket: p.bracket || '3',
      status: p.status,
      position: idx + 1,
    }));

    // Queue 2: everyone active WITHOUT a tableAssignment and NOT in 'embaralhamento' ("Esperando completar uma mesa (4 pessoas)")
    const statusOrder = { confirmado: 0, pendente_pix: 1, fila_espera: 2 };
    const queueRaw = active
      .filter(
        (r) =>
          r.tableAssignment !== 'embaralhamento' &&
          !(Number.isInteger(Number(r.tableAssignment)) && Number(r.tableAssignment) >= 1)
      )
      .sort((a, b) => {
        const diff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
        if (diff !== 0) return diff;
        return new Date(a.createdAt) - new Date(b.createdAt);
      });

    const queueConfirmedCount = queueRaw.filter((r) => r.status === 'confirmado').length;
    const queuePendingCount = queueRaw.filter((r) => r.status === 'pendente_pix').length;
    const queueWaitlistCount = queueRaw.filter((r) => r.status === 'fila_espera').length;

    const queueInNextGroup = queueRaw.length % 4;
    const queueConfirmedInNext4 = queueConfirmedCount % 4;
    const neededToComplete4 =
      queueRaw.length === 0
        ? 4
        : queueConfirmedCount > 0
          ? queueConfirmedInNext4 === 0
            ? 0
            : 4 - queueConfirmedInNext4
          : 4 - queueInNextGroup;

    const waitingQueue = queueRaw.map((p, idx) => ({
      id: p.id,
      code: p.code,
      displayName: p.nickname || p.name,
      fullName: p.name,
      commander: p.commander || '',
      bracket: p.bracket || '3',
      status: p.status,
      queuePosition: idx + 1,
    }));

    // Next suggested table number for admin
    let nextAvailableTableNumber = 1;
    for (let t = 1; t <= maxTableNum + 1; t++) {
      const count = (tableMap.get(t) || []).length;
      if (count < 4) {
        nextAvailableTableNumber = t;
        break;
      }
    }

    // Placement description per player
    const placementMap = new Map();
    active.forEach((r) => {
      if (r.tableAssignment === 'embaralhamento') {
        const prefix = r.status === 'confirmado' ? 'PIX Confirmado' : 'Inscrito';
        placementMap.set(r.id, {
          tableNumber: null,
          inQueue: false,
          inShuffleWait: true,
          isTableClosed: false,
          label: `${prefix} • Esperando pelo embaralhamento das mesas`,
        });
        return;
      }
      const tNum = Number(r.tableAssignment);
      if (Number.isInteger(tNum) && tNum >= 1) {
        const countInTable = (tableMap.get(tNum) || []).length;
        placementMap.set(r.id, {
          tableNumber: tNum,
          inQueue: false,
          inShuffleWait: false,
          isTableClosed: countInTable >= 4,
          label:
            countInTable >= 4
              ? `Confirmado • Mesa ${tNum} (Fechada 4/4)`
              : `Na Mesa ${tNum} (${countInTable}/4 jogadores)`,
        });
      } else {
        const prefix =
          r.status === 'confirmado'
            ? 'PIX Confirmado'
            : r.status === 'pendente_pix'
              ? 'Aguardando Confirmação do PIX'
              : 'Lista de Espera';
        placementMap.set(r.id, {
          tableNumber: null,
          inQueue: true,
          inShuffleWait: false,
          isTableClosed: false,
          label: `${prefix} • Esperando completar uma mesa (4 pessoas)`,
        });
      }
    });

    cancelled.forEach((r) => {
      placementMap.set(r.id, {
        tableNumber: null,
        inQueue: false,
        inShuffleWait: false,
        isTableClosed: false,
        label: 'Cancelado / Reembolsado',
      });
    });

    const enrichedRegistrations = list.map((r) => ({
      ...r,
      tableAssignment:
        r.tableAssignment === 'embaralhamento'
          ? 'embaralhamento'
          : Number.isInteger(Number(r.tableAssignment)) && Number(r.tableAssignment) >= 1
            ? Number(r.tableAssignment)
            : null,
      displayName: r.nickname || r.name,
      placement: placementMap.get(r.id) || { tableNumber: null, inQueue: true, inShuffleWait: false, isTableClosed: false, label: '' },
    }));

    const stats = {
      totalActive: active.length,
      confirmedCount: confirmed.length,
      pendingPixCount: pendingPix.length,
      waitlistCount: waitlist.length,
      cancelledCount: cancelled.length,
      closedTablesCount,
      openTablesCount: tables.filter((t) => t.status === 'aberta').length,
      playersInTablesCount,
      waitingShuffleCount: waitingShuffleQueue.length,
      queueTotalCount: waitingQueue.length,
      queueConfirmedCount,
      queuePendingCount,
      queueWaitlistCount,
      neededToComplete4,
      nextAvailableTableNumber,
      maxTableNum,
      totalRevenueConfirmed: confirmed.length * (Number(mergedSettings.entryFee) || 50),
    };

    const leaderboard = computeLeaderboard(mergedRounds, list);

    return {
      usingFirebase,
      settings: mergedSettings,
      stats,
      tables,
      waitingShuffleQueue,
      waitingQueue,
      registrations: enrichedRegistrations,
      roundsData: mergedRounds,
      leaderboard,
    };
  }

  // --- Real-time Subscription ---
  function subscribe(onUpdate, onError) {
    if (!usingFirebase) {
      const emitLocal = () => onUpdate(computeState(readLocalSettings(), readLocalRegs(), readLocalRounds()));
      emitLocal();
      const handler = () => emitLocal();
      window.addEventListener('storage', handler);
      window.addEventListener('mesao-local-update', handler);
      return () => {
        window.removeEventListener('storage', handler);
        window.removeEventListener('mesao-local-update', handler);
      };
    }

    let latestSettings = { ...DEFAULT_SETTINGS };
    let latestRegs = [];
    let latestRounds = createDefaultRoundsData();

    const emit = () => onUpdate(computeState(latestSettings, latestRegs, latestRounds));

    const unsubSettings = db
      .collection('config')
      .doc('tournament')
      .onSnapshot(
        (doc) => {
          latestSettings = doc.exists ? { ...DEFAULT_SETTINGS, ...doc.data() } : { ...DEFAULT_SETTINGS };
          emit();
        },
        (err) => {
          console.error('Erro Firestore settings:', err);
          if (onError) onError(err);
        }
      );

    const unsubRounds = db
      .collection('config')
      .doc('rounds')
      .onSnapshot(
        (doc) => {
          latestRounds = doc.exists ? mergeRoundsData(doc.data()) : createDefaultRoundsData();
          emit();
        },
        (err) => {
          console.error('Erro Firestore rounds:', err);
          if (onError) onError(err);
        }
      );

    const unsubRegs = db.collection('registrations').onSnapshot(
      (snap) => {
        latestRegs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      (err) => {
        console.error('Erro Firestore registrations:', err);
        if (onError) onError(err);
      }
    );

    return () => {
      unsubSettings();
      unsubRounds();
      unsubRegs();
    };
  }

  // --- Write Operations ---
  async function createRegistration(payload, currentState) {
    const name = String(payload.name || '').trim();
    const nickname = String(payload.nickname || '').trim();
    const whatsapp = String(payload.whatsapp || '').trim();
    const commander = String(payload.commander || '').trim();
    const bracket = String(payload.bracket || '3').trim();
    const paymentMode = payload.paymentMode === 'lista_espera' ? 'lista_espera' : 'pix_agora';
    const agreedRules = Boolean(payload.agreedRules);

    const isRegOpen =
      currentState ? currentState.settings.registrationsOpen !== false && currentState.settings.registrationsOpen !== 'false' : true;
    if (!isRegOpen) {
      throw new Error('As inscrições estão trancadas pela organização.');
    }

    if (usingFirebase) {
      const cfgDoc = await db.collection('config').doc('tournament').get();
      if (cfgDoc.exists) {
        const cfgData = cfgDoc.data() || {};
        if (cfgData.registrationsOpen === false || cfgData.registrationsOpen === 'false') {
          throw new Error('As inscrições estão trancadas pela organização.');
        }
      }
    }
    if (name.length < 3) {
      throw new Error('Informe seu nome completo (mínimo 3 caracteres).');
    }
    const phoneDigits = normalizePhone(whatsapp);
    if (phoneDigits.length < 10) {
      throw new Error('Informe um número de WhatsApp válido com DDD.');
    }
    if (!['1', '2', '3'].includes(bracket)) {
      throw new Error('Power Level permitido apenas para Bracket 1, 2 ou 3.');
    }
    if (!agreedRules) {
      throw new Error('Você precisa concordar com o regulamento e a regra de múltiplos de 4.');
    }

    const existingList = currentState ? currentState.registrations : readLocalRegs();
    const duplicate = existingList.find(
      (r) => r.status !== 'cancelado' && normalizePhone(r.whatsapp) === phoneDigits
    );
    if (duplicate) {
      const err = new Error(
        `Já existe uma inscrição ativa para este WhatsApp (Código ${duplicate.code}). Abrimos seus dados para você!`
      );
      err.existingRegistration = duplicate;
      throw err;
    }

    const newRecord = {
      code: generateCode(existingList),
      name,
      nickname: nickname || name.split(' ')[0],
      whatsapp,
      commander,
      bracket,
      paymentMode,
      status: paymentMode === 'lista_espera' ? 'fila_espera' : 'pendente_pix',
      tableAssignment: null, // Começa na fila "Esperando completar uma mesa (4 pessoas)"
      createdAt: new Date().toISOString(),
      confirmedAt: null,
    };

    if (usingFirebase) {
      const ref = await db.collection('registrations').add(newRecord);
      const saved = { id: ref.id, ...newRecord };
      const nextState = computeState(currentState.settings, [...existingList, saved]);
      return nextState.registrations.find((r) => r.id === ref.id);
    } else {
      const id = 'loc_' + Date.now() + '_' + Math.floor(Math.random() * 9999);
      const saved = { id, ...newRecord };
      const all = [...readLocalRegs(), saved];
      writeLocalRegs(all);
      window.dispatchEvent(new Event('mesao-local-update'));
      const nextState = computeState(readLocalSettings(), all);
      return nextState.registrations.find((r) => r.id === id);
    }
  }

  async function updateRegistration(id, patch) {
    if (usingFirebase) {
      await db.collection('registrations').doc(id).update(patch);
    } else {
      const all = readLocalRegs();
      const idx = all.findIndex((r) => r.id === id);
      if (idx !== -1) {
        all[idx] = { ...all[idx], ...patch };
        writeLocalRegs(all);
        window.dispatchEvent(new Event('mesao-local-update'));
      }
    }
  }

  async function updateRegistrationStatus(id, nextStatus) {
    const patch = {
      status: nextStatus,
      confirmedAt: nextStatus === 'confirmado' ? new Date().toISOString() : null,
    };
    if (nextStatus === 'cancelado' || nextStatus === 'fila_espera') {
      patch.tableAssignment = null;
    }
    return updateRegistration(id, patch);
  }

  async function assignToTable(id, tableNumber) {
    const num = Number(tableNumber);
    if (!Number.isInteger(num) || num < 1) {
      return updateRegistration(id, { tableAssignment: null });
    }
    return updateRegistration(id, { tableAssignment: num });
  }

  async function sendToShuffleWait(id) {
    return updateRegistration(id, { tableAssignment: 'embaralhamento' });
  }

  async function sendToWaitingQueue(id, targetStatus) {
    const patch = { tableAssignment: null };
    if (targetStatus) {
      patch.status = targetStatus;
      if (targetStatus !== 'confirmado') patch.confirmedAt = null;
    }
    return updateRegistration(id, patch);
  }

  async function prunePlayersFromRounds(removedIds, currentRoundsData) {
    const idSet = new Set(Array.isArray(removedIds) ? removedIds : [removedIds]);
    if (idSet.size === 0) return;

    let roundsData = currentRoundsData ? mergeRoundsData(currentRoundsData) : null;
    if (!roundsData) {
      if (usingFirebase) {
        const doc = await db.collection('config').doc('rounds').get();
        roundsData = doc.exists ? mergeRoundsData(doc.data()) : createDefaultRoundsData();
      } else {
        roundsData = readLocalRounds();
      }
    }

    let changed = false;
    [1, 2, 3, 4].forEach((rNum) => {
      const round = roundsData.rounds[rNum];
      if (!round) return;
      const beforeTables = round.tables.length;
      round.tables = round.tables.filter((tbl) => {
        const ids = [tbl.pairA?.p1?.id, tbl.pairA?.p2?.id, tbl.pairB?.p1?.id, tbl.pairB?.p2?.id];
        return !ids.some((pid) => pid && idSet.has(pid));
      });
      round.tables.forEach((tbl, idx) => {
        tbl.tableNumber = idx + 1;
      });
      const beforeByes = round.byePlayers.length;
      round.byePlayers = round.byePlayers.filter((p) => p && !idSet.has(p.id));
      if (round.tables.length === 0) round.shuffledAt = null;
      if (round.tables.length !== beforeTables || round.byePlayers.length !== beforeByes) {
        changed = true;
      }
    });

    if (changed) {
      await saveRoundsData(roundsData);
    }
  }

  async function deleteRegistration(id) {
    if (usingFirebase) {
      await db.collection('registrations').doc(id).delete();
    } else {
      const all = readLocalRegs().filter((r) => r.id !== id);
      writeLocalRegs(all);
      window.dispatchEvent(new Event('mesao-local-update'));
    }
    await prunePlayersFromRounds([id]);
  }

  async function saveSettings(newSettings) {
    if (usingFirebase) {
      await db.collection('config').doc('tournament').set(newSettings, { merge: true });
    } else {
      const merged = { ...readLocalSettings(), ...newSettings };
      writeLocalSettings(merged);
      window.dispatchEvent(new Event('mesao-local-update'));
    }
  }

  async function saveRoundsData(roundsData) {
    const clean = mergeRoundsData(roundsData);
    if (usingFirebase) {
      await db.collection('config').doc('rounds').set(clean, { merge: true });
    } else {
      writeLocalRounds(clean);
      window.dispatchEvent(new Event('mesao-local-update'));
    }
    return clean;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  async function shuffleRound(roundNum, currentState) {
    const rNum = Number(roundNum);
    if (![1, 2, 3].includes(rNum)) {
      throw new Error('Apenas as Rodadas 1, 2 e 3 usam embaralhamento aleatório.');
    }

    const regs = currentState?.registrations || [];
    // Usa jogadores alocados em mesas ou aguardando embaralhamento; se houver menos de 4, usa todos os PIX confirmados
    let pool = regs.filter(
      (r) => r.status === 'confirmado' && (r.tableAssignment === 'embaralhamento' || Number(r.tableAssignment) >= 1)
    );
    if (pool.length < 4) {
      pool = regs.filter((r) => r.status === 'confirmado');
    }
    if (pool.length < 4) {
      throw new Error('É necessário ter pelo menos 4 jogadores com PIX confirmado para embaralhar as mesas.');
    }

    // Coleta histórico de duplas e adversários das outras rodadas para evitar repetições
    const pastPartners = new Set();
    const pastOpponents = new Set();
    const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

    const existingRounds = currentState?.roundsData?.rounds || {};
    [1, 2, 3].forEach((otherNum) => {
      if (otherNum === rNum) return;
      const other = existingRounds[otherNum];
      if (!other || !Array.isArray(other.tables)) return;
      other.tables.forEach((t) => {
        const a1 = t.pairA?.p1?.id;
        const a2 = t.pairA?.p2?.id;
        const b1 = t.pairB?.p1?.id;
        const b2 = t.pairB?.p2?.id;
        if (a1 && a2) pastPartners.add(pairKey(a1, a2));
        if (b1 && b2) pastPartners.add(pairKey(b1, b2));
        [a1, a2].forEach((a) => {
          [b1, b2].forEach((b) => {
            if (a && b) pastOpponents.add(pairKey(a, b));
          });
        });
      });
    });

    const usableCount = Math.floor(pool.length / 4) * 4;

    const scoreOrder = (order) => {
      let penalty = 0;
      for (let i = 0; i < usableCount; i += 4) {
        const p1 = order[i].id;
        const p2 = order[i + 1].id;
        const p3 = order[i + 2].id;
        const p4 = order[i + 3].id;
        if (pastPartners.has(pairKey(p1, p2))) penalty += 100;
        if (pastPartners.has(pairKey(p3, p4))) penalty += 100;
        [p1, p2].forEach((a) => {
          [p3, p4].forEach((b) => {
            if (pastOpponents.has(pairKey(a, b))) penalty += 10;
          });
        });
      }
      return penalty;
    };

    let bestOrder = null;
    let bestPenalty = Infinity;

    for (let attempt = 0; attempt < 4000; attempt++) {
      const shuffled = shuffleArray(pool);
      const penalty = scoreOrder(shuffled);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestOrder = shuffled;
        if (penalty === 0) break;
      }
    }

    // Otimização local por trocas caso ainda exista alguma repetição
    if (bestPenalty > 0 && bestOrder) {
      let improved = true;
      let passes = 0;
      while (improved && bestPenalty > 0 && passes < 15) {
        improved = false;
        passes++;
        for (let a = 0; a < usableCount; a++) {
          for (let b = a + 1; b < usableCount; b++) {
            [bestOrder[a], bestOrder[b]] = [bestOrder[b], bestOrder[a]];
            const p = scoreOrder(bestOrder);
            if (p < bestPenalty) {
              bestPenalty = p;
              improved = true;
              if (bestPenalty === 0) break;
            } else {
              [bestOrder[a], bestOrder[b]] = [bestOrder[b], bestOrder[a]];
            }
          }
          if (bestPenalty === 0) break;
        }
      }
    }

    const toPlayerObj = (r) => ({
      id: r.id,
      code: r.code || '',
      name: r.nickname || r.name,
      fullName: r.name,
      commander: r.commander || '',
    });

    const tables = [];
    for (let i = 0; i < usableCount; i += 4) {
      tables.push({
        tableNumber: i / 4 + 1,
        pairA: {
          p1: toPlayerObj(bestOrder[i]),
          p2: toPlayerObj(bestOrder[i + 1]),
          p1Points: 0,
          p2Points: 0,
          pairPoints: 0,
        },
        pairB: {
          p1: toPlayerObj(bestOrder[i + 2]),
          p2: toPlayerObj(bestOrder[i + 3]),
          p1Points: 0,
          p2Points: 0,
          pairPoints: 0,
        },
      });
    }

    const byePlayers = bestOrder.slice(usableCount).map(toPlayerObj);
    const nextRoundsData = mergeRoundsData(currentState?.roundsData);
    nextRoundsData.rounds[rNum] = {
      ...nextRoundsData.rounds[rNum],
      shuffledAt: new Date().toISOString(),
      tables,
      byePlayers,
    };

    return saveRoundsData(nextRoundsData);
  }

  async function generateFinalPlayoffRound(currentState) {
    const roundsData = mergeRoundsData(currentState?.roundsData);
    const ranked = computeLeaderboard(roundsData, currentState?.registrations || [], 3);
    if (ranked.length < 4) {
      throw new Error('É necessário ter pelo menos 4 jogadores confirmados para gerar o Play-off da Final.');
    }

    const usableCount = Math.floor(ranked.length / 4) * 4;
    const toSeededPlayer = (entry, seedNum) => ({
      id: entry.id,
      code: entry.code || '',
      name: entry.name,
      fullName: entry.fullName || entry.name,
      commander: entry.commander || '',
      seed: seedNum,
      priorPoints: entry.totalPoints,
    });

    const tables = [];
    for (let i = 0; i < usableCount; i += 4) {
      const tableNum = i / 4 + 1;
      let playoffLabel = `⚔️ Play-off (${i + 1}º ao ${i + 4}º Lugar)`;
      if (tableNum === 1) playoffLabel = '🏆 FINAL — Vale Campeão e 2º Lugar';
      else if (tableNum === 2) playoffLabel = '🥉 Disputa de 3º e 4º Lugar';

      tables.push({
        tableNumber: tableNum,
        playoffLabel,
        pairA: {
          p1: toSeededPlayer(ranked[i], i + 1),
          p2: toSeededPlayer(ranked[i + 1], i + 2),
          p1Points: 0,
          p2Points: 0,
          pairPoints: 0,
        },
        pairB: {
          p1: toSeededPlayer(ranked[i + 2], i + 3),
          p2: toSeededPlayer(ranked[i + 3], i + 4),
          p1Points: 0,
          p2Points: 0,
          pairPoints: 0,
        },
      });
    }

    const byePlayers = ranked.slice(usableCount).map((entry, idx) => toSeededPlayer(entry, usableCount + idx + 1));
    roundsData.rounds[4] = {
      ...roundsData.rounds[4],
      shuffledAt: new Date().toISOString(),
      tables,
      byePlayers,
    };

    return saveRoundsData(roundsData);
  }

  async function saveRoundTableScores(roundNum, tableNumber, pairAScores, pairBScores, currentState) {
    const rNum = Number(roundNum);
    const nextRoundsData = mergeRoundsData(currentState?.roundsData);
    const round = nextRoundsData.rounds[rNum];
    if (!round) throw new Error('Rodada não encontrada.');
    const tbl = round.tables.find((t) => t.tableNumber === Number(tableNumber));
    if (!tbl) throw new Error('Mesa não encontrada nesta rodada.');

    tbl.pairA.p1Points = Number(pairAScores.p1Points) || 0;
    tbl.pairA.p2Points = Number(pairAScores.p2Points) || 0;
    tbl.pairA.pairPoints = tbl.pairA.p1Points + tbl.pairA.p2Points;

    tbl.pairB.p1Points = Number(pairBScores.p1Points) || 0;
    tbl.pairB.p2Points = Number(pairBScores.p2Points) || 0;
    tbl.pairB.pairPoints = tbl.pairB.p1Points + tbl.pairB.p2Points;

    return saveRoundsData(nextRoundsData);
  }

  async function clearRound(roundNum, currentState) {
    const rNum = Number(roundNum);
    const nextRoundsData = mergeRoundsData(currentState?.roundsData);
    if (!nextRoundsData.rounds[rNum]) return nextRoundsData;
    nextRoundsData.rounds[rNum] = {
      ...nextRoundsData.rounds[rNum],
      shuffledAt: null,
      tables: [],
      byePlayers: [],
    };
    return saveRoundsData(nextRoundsData);
  }

  async function clearAllRounds() {
    return saveRoundsData(createDefaultRoundsData());
  }

  async function setActivePresentationRound(roundNum, currentState) {
    const nextRoundsData = mergeRoundsData(currentState?.roundsData);
    nextRoundsData.activeRound = Number(roundNum) || 1;
    return saveRoundsData(nextRoundsData);
  }

  function getTimerRemainingSeconds(timer) {
    if (!timer) return 5400;
    if (timer.running && timer.endTime) {
      return Math.max(0, Math.ceil((Number(timer.endTime) - Date.now()) / 1000));
    }
    return Math.max(0, Number(timer.remainingSeconds ?? timer.durationSeconds ?? 5400));
  }

  async function updateRoundTimer(action, currentState) {
    const nextRoundsData = mergeRoundsData(currentState?.roundsData);
    const t = nextRoundsData.timer;
    const now = Date.now();
    const curRem = getTimerRemainingSeconds(t);

    if (action === 'start') {
      const secs = curRem > 0 ? curRem : (Number(t.durationSeconds) || 5400);
      nextRoundsData.timer = {
        ...t,
        running: true,
        remainingSeconds: secs,
        endTime: now + secs * 1000,
      };
    } else if (action === 'pause') {
      nextRoundsData.timer = {
        ...t,
        running: false,
        remainingSeconds: curRem,
        endTime: null,
      };
    } else if (action === 'reset') {
      const dur = Number(t.durationSeconds) || 5400;
      nextRoundsData.timer = {
        ...t,
        running: false,
        remainingSeconds: dur,
        endTime: null,
      };
    } else if (action === 'add5') {
      const secs = curRem + 300;
      nextRoundsData.timer = {
        ...t,
        remainingSeconds: secs,
        endTime: t.running ? now + secs * 1000 : null,
      };
    }
    return saveRoundsData(nextRoundsData);
  }

  async function seedTestRegistrations(currentState) {
    const samplePlayers = [
      { name: 'Lucas Ferreira', nickname: 'Lucas MTG', commander: 'Atraxa, Praetors\' Voice', bracket: '3' },
      { name: 'Gabriel Souza', nickname: 'Gabs', commander: 'The Ur-Dragon', bracket: '3' },
      { name: 'Rafael Oliveira', nickname: 'Rafa', commander: 'Krenko, Mob Boss', bracket: '2' },
      { name: 'Matheus Costa', nickname: 'Teteu', commander: 'Muldrotha, the Gravetide', bracket: '3' },
      { name: 'Bruno Almeida', nickname: 'Brunão', commander: 'Edgar Markov', bracket: '3' },
      { name: 'Felipe Santos', nickname: 'Lipe', commander: 'Isshin, Two Heavens as One', bracket: '2' },
      { name: 'Thiago Lima', nickname: 'Thigas', commander: 'Lathril, Blade of the Elves', bracket: '2' },
      { name: 'Rodrigo Pereira', nickname: 'Rod', commander: 'Prosper, Tome-Bound', bracket: '3' },
      { name: 'Vinícius Rocha', nickname: 'Vini', commander: 'Gishath, Sun\'s Avatar', bracket: '2' },
      { name: 'Caio Martins', nickname: 'Caio', commander: 'Teysa Karlov', bracket: '3' },
      { name: 'Pedro Henrique', nickname: 'PH', commander: 'Korvold, Fae-Cursed King', bracket: '3' },
      { name: 'André Barbosa', nickname: 'Dedé', commander: 'Yuriko, the Tiger\'s Shadow', bracket: '3' },
      { name: 'Gustavo Ribeiro', nickname: 'Guga', commander: 'Miirym, Sentinel Wyrm', bracket: '2' },
      { name: 'Leonardo Cardoso', nickname: 'Léo', commander: 'Pantlaza, Sun-Favored', bracket: '2' },
      { name: 'Igor Nascimento', nickname: 'Igor', commander: 'Ghave, Guru of Spores', bracket: '3' },
      { name: 'Eduardo Teixeira', nickname: 'Dudu', commander: 'Chulane, Teller of Tales', bracket: '3' },
      { name: 'Marcelo Gomes', nickname: 'Marcelão', commander: 'Nekusar, the Mindrazer', bracket: '2' },
      { name: 'Henrique Dias', nickname: 'Rick', commander: 'Wilhelt, the Rotcleaver', bracket: '2' },
      { name: 'Diego Moreira', nickname: 'Diegão', commander: 'Sauron, the Dark Lord', bracket: '3' },
      { name: 'João Pedro', nickname: 'JP', commander: 'Jodah, the Unifier', bracket: '3' },
      { name: 'Fernando Lopes', nickname: 'Nando', commander: 'Kinnan, Bonder Prodigy', bracket: '3' },
      { name: 'Arthur Mendes', nickname: 'Arthur', commander: 'Sidar Jabari of Zhalfir', bracket: '2' },
      { name: 'Renan Araújo', nickname: 'Renan', commander: 'Henzie "Toolbox" Torre', bracket: '3' },
      { name: 'Murilo Castro', nickname: 'Murilo', commander: 'Niv-Mizzet, Parun', bracket: '3' },
      { name: 'Thiago Nogueira', nickname: 'Nogueira', commander: 'Korvold, Gleeful Glutton', bracket: '3' },
      { name: 'Vitor Hugo', nickname: 'VH', commander: 'Kess, Dissident Mage', bracket: '3' },
      { name: 'Daniela Rocha', nickname: 'Dani', commander: 'Sythis, Harvest\'s Hand', bracket: '2' },
      { name: 'Mateus Vieira', nickname: 'Mat', commander: 'Pantlaza, Sun-Favored', bracket: '2' },
    ];

    const existingList = currentState ? currentState.registrations : readLocalRegs();
    const now = Date.now();
    const newRecords = samplePlayers.map((p, idx) => {
      const isConfirmed = idx < 24; // 24 confirmados (6 mesas) + 4 pendentes de PIX na fila
      const codeNum = 9001 + idx;
      return {
        code: `TST-${codeNum}`,
        name: p.name,
        nickname: p.nickname,
        whatsapp: `(11) 98888-${String(1000 + idx)}`,
        commander: p.commander,
        bracket: p.bracket,
        paymentMode: 'pix_agora',
        status: isConfirmed ? 'confirmado' : 'pendente_pix',
        tableAssignment: isConfirmed ? Math.floor(idx / 4) + 1 : null,
        isTest: true,
        createdAt: new Date(now + idx * 1000).toISOString(),
        confirmedAt: isConfirmed ? new Date(now + idx * 1000).toISOString() : null,
      };
    });

    if (usingFirebase) {
      const batch = db.batch();
      newRecords.forEach((rec) => {
        const ref = db.collection('registrations').doc();
        batch.set(ref, rec);
      });
      await batch.commit();
    } else {
      const withIds = newRecords.map((rec, idx) => ({
        id: `test_${now}_${idx}`,
        ...rec,
      }));
      const all = [...existingList, ...withIds];
      writeLocalRegs(all);
      window.dispatchEvent(new Event('mesao-local-update'));
    }
  }

  async function clearTestRegistrations(currentState) {
    const existingList = currentState ? currentState.registrations : readLocalRegs();
    const testItems = existingList.filter((r) => r.isTest || String(r.code || '').startsWith('TST-'));
    if (testItems.length === 0) return 0;

    if (usingFirebase) {
      const batch = db.batch();
      testItems.forEach((item) => {
        batch.delete(db.collection('registrations').doc(item.id));
      });
      await batch.commit();
    } else {
      const remaining = existingList.filter((r) => !r.isTest && !String(r.code || '').startsWith('TST-'));
      writeLocalRegs(remaining);
      window.dispatchEvent(new Event('mesao-local-update'));
    }
    await prunePlayersFromRounds(
      testItems.map((i) => i.id),
      currentState?.roundsData
    );
    return testItems.length;
  }

  function lookupRegistration(query, registrations) {
    const q = String(query || '').trim();
    if (!q) return null;
    const qUpper = q.toUpperCase();
    const qDigits = normalizePhone(q);

    return (
      registrations.find((r) => {
        if (r.code && r.code.toUpperCase() === qUpper) return true;
        if (qDigits.length >= 8 && normalizePhone(r.whatsapp).endsWith(qDigits)) return true;
        return false;
      }) || null
    );
  }

  return {
    DEFAULT_SETTINGS,
    OFFICIAL_SCORE_PRESETS,
    init,
    subscribe,
    createRegistration,
    updateRegistrationStatus,
    assignToTable,
    sendToShuffleWait,
    sendToWaitingQueue,
    deleteRegistration,
    saveSettings,
    shuffleRound,
    generateFinalPlayoffRound,
    saveRoundTableScores,
    clearRound,
    clearAllRounds,
    setActivePresentationRound,
    getTimerRemainingSeconds,
    updateRoundTimer,
    seedTestRegistrations,
    clearTestRegistrations,
    lookupRegistration,
  };
})();
