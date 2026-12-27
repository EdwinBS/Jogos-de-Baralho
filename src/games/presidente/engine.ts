import type {
  Card,
  ExchangeRecord,
  ExchangeTask,
  GameState,
  Player,
  PublicGameState,
  RankLabel,
  Role,
  RoundRankingEntry,
  Suit,
} from './types';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 8;
const KING_CLEAR_DELAY_MS = 1200;
export const EXCHANGE_TIMEOUT_MS = 60000;

function resolvePendingTableClear(state: GameState): void {
  if (state.tableClearAt && Date.now() >= state.tableClearAt) {
    state.tablePlay = null;
    state.passedPlayerIds = [];
    state.tableClearAt = null;
  }
}

const SUITS: Suit[] = ['clubs', 'diamonds', 'hearts', 'spades'];

const RANKS: { label: RankLabel; value: number; filePart: string }[] = [
  { label: 'A', value: 1, filePart: 'ace' },
  { label: '2', value: 2, filePart: '2' },
  { label: '3', value: 3, filePart: '3' },
  { label: '4', value: 4, filePart: '4' },
  { label: '5', value: 5, filePart: '5' },
  { label: '6', value: 6, filePart: '6' },
  { label: '7', value: 7, filePart: '7' },
  { label: '8', value: 8, filePart: '8' },
  { label: '9', value: 9, filePart: '9' },
  { label: '10', value: 10, filePart: '10' },
  { label: 'J', value: 11, filePart: 'jack' },
  { label: 'Q', value: 12, filePart: 'queen' },
  { label: 'K', value: 13, filePart: 'king' },
];

const SUIT_ORDER: Record<Suit, number> = {
  clubs: 0,
  diamonds: 1,
  hearts: 2,
  spades: 3,
};

export const ROLE_LABELS: Record<Role, string> = {
  sem_cargo: 'Sem Cargo',
  presidente: 'Presidente',
  vice_presidente: 'Vice-Presidente',
  neutro: 'Neutro',
  vice_contribuidor: 'Vice-Contribuidor',
  contribuidor: 'Contribuidor',
};

const BOT_NAMES = [
  'Bot Helena',
  'Bot Mateus',
  'Bot Sofia',
  'Bot Lucas',
  'Bot Clara',
  'Bot Rafael',
  'Bot Beatriz',
];

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank.filePart}_of_${suit}`,
        suit,
        rank: rank.label,
        value: rank.value,
        imagePath: `/cards/fronts/${suit}/${rank.filePart} of ${suit}.svg`,
      });
    }
  }
  return deck;
}

export function shuffleDeck(cards: Card[]): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (a.value !== b.value) return a.value - b.value;
    return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
  });
}

function appendLog(state: GameState, message: string): void {
  state.actionLog = [message, ...state.actionLog].slice(0, 25);
}

export function createInitialState(
  roomCode: string,
  hostId: string,
  hostName: string,
  hostSecret?: string
): GameState {
  const host: Player = {
    id: hostId,
    secret: hostSecret,
    name: hostName.trim() || 'Jogador 1',
    isBot: false,
    isHost: true,
    role: 'sem_cargo',
    hand: [],
    score: 0,
    seatIndex: 0,
  };

  return {
    roomCode,
    gameType: 'presidente',
    status: 'lobby',
    roundNumber: 0,
    players: [host],
    turnOrder: [hostId],
    currentTurnIndex: 0,
    tablePlay: null,
    passedPlayerIds: [],
    finishOrder: [],
    exchangeTasks: [],
    exchangeRecords: [],
    receivedCards: {},
    turnTimeLimitSeconds: 30,
    turnStartedAt: null,
    exchangeStartedAt: null,
    lastRoundRanking: [],
    actionLog: [`${host.name} criou a sala ${roomCode}.`],
    updatedAt: Date.now(),
  };
}

export function assertPlayerSecret(
  state: GameState,
  playerId: string,
  secret?: string | null
): void {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error('Jogador não encontrado na sala.');
  }
  if (player.secret && player.secret !== secret) {
    throw new Error('Sessão inválida para este jogador.');
  }
}

export function addHumanPlayer(
  state: GameState,
  playerId: string,
  name: string,
  playerSecret?: string
): GameState {
  const existing = state.players.find((p) => p.id === playerId);
  if (existing) {
    if (existing.secret && playerSecret && existing.secret !== playerSecret) {
      throw new Error('Sessão inválida para este jogador.');
    }
    if (!existing.secret && playerSecret) {
      existing.secret = playerSecret;
    }
    if (name.trim() && existing.name !== name.trim()) {
      existing.name = name.trim();
      state.updatedAt = Date.now();
    }
    return state;
  }

  if (state.status !== 'lobby') {
    throw new Error('A partida já começou. Não é possível entrar agora.');
  }
  if (state.players.length >= MAX_PLAYERS) {
    throw new Error(`A sala já atingiu o limite máximo de ${MAX_PLAYERS} jogadores.`);
  }

  const cleanName = name.trim() || `Jogador ${state.players.length + 1}`;
  const player: Player = {
    id: playerId,
    secret: playerSecret,
    name: cleanName,
    isBot: false,
    isHost: false,
    role: 'sem_cargo',
    hand: [],
    score: 0,
    seatIndex: state.players.length,
  };

  state.players.push(player);
  state.turnOrder = state.players.map((p) => p.id);
  appendLog(state, `${cleanName} entrou na sala.`);
  state.updatedAt = Date.now();
  return state;
}

export function addBotPlayer(state: GameState, requesterId: string): GameState {
  assertHost(state, requesterId);
  if (state.status !== 'lobby') {
    throw new Error('Só é possível adicionar bots no lobby.');
  }
  if (state.players.length >= MAX_PLAYERS) {
    throw new Error(`Limite máximo de ${MAX_PLAYERS} jogadores atingido.`);
  }

  const usedNames = new Set(state.players.map((p) => p.name));
  const botName =
    BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${state.players.length + 1}`;
  const botId = `bot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  state.players.push({
    id: botId,
    name: botName,
    isBot: true,
    isHost: false,
    role: 'sem_cargo',
    hand: [],
    score: 0,
    seatIndex: state.players.length,
  });
  state.turnOrder = state.players.map((p) => p.id);
  appendLog(state, `${botName} foi adicionado à mesa.`);
  state.updatedAt = Date.now();
  return state;
}

export function removeBotPlayer(
  state: GameState,
  requesterId: string,
  botId?: string
): GameState {
  assertHost(state, requesterId);
  if (state.status !== 'lobby') {
    throw new Error('Só é possível remover bots no lobby.');
  }

  const idx = botId
    ? state.players.findIndex((p) => p.id === botId && p.isBot)
    : [...state.players].reverse().findIndex((p) => p.isBot) !== -1
      ? state.players.length -
        1 -
        [...state.players].reverse().findIndex((p) => p.isBot)
      : -1;

  if (idx === -1) {
    throw new Error('Nenhum bot encontrado para remover.');
  }

  const [removed] = state.players.splice(idx, 1);
  state.players.forEach((p, i) => {
    p.seatIndex = i;
  });
  state.turnOrder = state.players.map((p) => p.id);
  appendLog(state, `${removed.name} foi removido da mesa.`);
  state.updatedAt = Date.now();
  return state;
}

function assertHost(state: GameState, playerId: string): void {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.isHost) {
    throw new Error('Apenas o anfitrião da sala pode executar esta ação.');
  }
}

function dealCards(state: GameState): void {
  const deck = shuffleDeck(createDeck());
  state.players.forEach((p) => {
    p.hand = [];
  });

  const n = state.turnOrder.length;
  const cardsPerPlayer = Math.floor(deck.length / n);
  const totalDealt = cardsPerPlayer * n;
  state.leftoverCardCount = deck.length - totalDealt;

  for (let i = 0; i < totalDealt; i++) {
    const pid = state.turnOrder[i % n];
    const player = state.players.find((p) => p.id === pid);
    if (player) {
      player.hand.push(deck[i]);
    }
  }

  state.players.forEach((p) => {
    p.hand = sortHand(p.hand);
  });
}

export function setTurnTimeLimit(
  state: GameState,
  requesterId: string,
  seconds: number | null
): GameState {
  assertHost(state, requesterId);
  if (state.status !== 'lobby') {
    throw new Error('O tempo por jogada só pode ser alterado no lobby.');
  }
  if (seconds !== null) {
    const clamped = Math.round(seconds);
    if (Number.isNaN(clamped) || clamped < 15 || clamped > 120) {
      throw new Error('O tempo por jogada deve ser entre 15 e 120 segundos.');
    }
    state.turnTimeLimitSeconds = clamped;
  } else {
    state.turnTimeLimitSeconds = null;
  }
  state.updatedAt = Date.now();
  return state;
}

export function startRound(state: GameState, requesterId: string): GameState {
  assertHost(state, requesterId);

  if (state.status !== 'lobby' && state.status !== 'round_end') {
    throw new Error('A rodada atual ainda não terminou.');
  }
  if (state.players.length < MIN_PLAYERS) {
    throw new Error(`São necessários pelo menos ${MIN_PLAYERS} jogadores para iniciar.`);
  }

  state.roundNumber += 1;
  state.tablePlay = null;
  state.tableClearAt = null;
  state.passedPlayerIds = [];
  state.finishOrder = [];
  state.exchangeTasks = [];
  state.exchangeRecords = [];
  state.receivedCards = {};
  state.exchangeStartedAt = null;

  if (state.roundNumber === 1) {
    // Round 1: everyone has no role, random starting player
    state.players.forEach((p) => {
      p.role = 'sem_cargo';
    });
    const ids = state.players.map((p) => p.id);
    const startIdx = Math.floor(Math.random() * ids.length);
    state.turnOrder = [...ids.slice(startIdx), ...ids.slice(0, startIdx)];
    dealCards(state);
    state.currentTurnIndex = 0;
    state.status = 'playing';
    state.turnStartedAt = Date.now();
    const starter = state.players.find((p) => p.id === state.turnOrder[0]);
    appendLog(
      state,
      `Rodada 1 iniciada! ${starter?.name ?? 'Jogador'} foi sorteado para abrir a mesa.`
    );
  } else {
    // Rounds 2+: turnOrder follows ranking from previous round (Presidente -> ... -> Contribuidor)
    if (state.lastRoundRanking.length === state.players.length) {
      state.turnOrder = state.lastRoundRanking.map((r) => r.playerId);
    }
    dealCards(state);
    setupRoundExchanges(state);
  }

  state.updatedAt = Date.now();
  return state;
}

function recordReceivedCards(
  state: GameState,
  receiverId: string,
  fromName: string,
  fromRole: Role,
  cards: Card[]
): void {
  if (!state.receivedCards) state.receivedCards = {};
  if (!state.receivedCards[receiverId]) state.receivedCards[receiverId] = {};
  for (const c of cards) {
    state.receivedCards[receiverId][c.id] = { fromName, fromRole };
  }
}

function getBestCardIds(hand: Card[], count: number): string[] {
  return [...hand]
    .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
    .slice(0, count)
    .map((c) => c.id);
}

function isTaskReady(state: GameState, task: ExchangeTask): boolean {
  if (task.completed) return false;
  if (task.mandatory) return true;
  // Return donations (Presidente / Vice-Presidente) wait for their contributor's mandatory donation first
  return !state.exchangeTasks.some(
    (m) => m.mandatory && !m.completed && m.toPlayerId === task.fromPlayerId
  );
}

function setupRoundExchanges(state: GameState): void {
  const presidente = state.players.find((p) => p.role === 'presidente');
  const vicePresidente = state.players.find((p) => p.role === 'vice_presidente');
  const viceContribuidor = state.players.find((p) => p.role === 'vice_contribuidor');
  const contribuidor = state.players.find((p) => p.role === 'contribuidor');

  const tasks: ExchangeTask[] = [];
  state.receivedCards = {};

  // Contribuidor must confirm donating 2 highest cards to Presidente first
  if (contribuidor && presidente) {
    tasks.push({
      fromPlayerId: contribuidor.id,
      fromRole: 'contribuidor',
      toPlayerId: presidente.id,
      toRole: 'presidente',
      count: 2,
      completed: false,
      mandatory: true,
      lockedCardIds: getBestCardIds(contribuidor.hand, 2),
    });

    tasks.push({
      fromPlayerId: presidente.id,
      fromRole: 'presidente',
      toPlayerId: contribuidor.id,
      toRole: 'contribuidor',
      count: 2,
      completed: false,
      mandatory: false,
    });
  }

  // Vice-Contribuidor must confirm donating 1 highest card to Vice-Presidente first
  if (viceContribuidor && vicePresidente) {
    tasks.push({
      fromPlayerId: viceContribuidor.id,
      fromRole: 'vice_contribuidor',
      toPlayerId: vicePresidente.id,
      toRole: 'vice_presidente',
      count: 1,
      completed: false,
      mandatory: true,
      lockedCardIds: getBestCardIds(viceContribuidor.hand, 1),
    });

    tasks.push({
      fromPlayerId: vicePresidente.id,
      fromRole: 'vice_presidente',
      toPlayerId: viceContribuidor.id,
      toRole: 'vice_contribuidor',
      count: 1,
      completed: false,
      mandatory: false,
    });
  }

  state.exchangeRecords = [];
  state.exchangeTasks = tasks;
  state.status = tasks.length > 0 ? 'exchange' : 'playing';
  state.exchangeStartedAt = tasks.length > 0 ? Date.now() : null;
  state.currentTurnIndex = 0;

  appendLog(
    state,
    `Rodada ${state.roundNumber}: Aguardando Contribuidor e Vice-Contribuidor confirmarem a doação de suas melhores cartas.`
  );
}

export function applyExchangeChoice(
  state: GameState,
  playerId: string,
  cardIds: string[]
): GameState {
  if (state.status !== 'exchange') {
    throw new Error('O jogo não está na fase de troca de cartas.');
  }

  const task = state.exchangeTasks.find(
    (t) => t.fromPlayerId === playerId && isTaskReady(state, t)
  );
  if (!task) {
    throw new Error('Você não tem nenhuma troca disponível no momento.');
  }

  const sender = state.players.find((p) => p.id === task.fromPlayerId);
  const receiver = state.players.find((p) => p.id === task.toPlayerId);
  if (!sender || !receiver) {
    throw new Error('Jogador da troca não encontrado.');
  }

  const uniqueIds = Array.from(new Set(cardIds));
  if (uniqueIds.length !== task.count) {
    throw new Error(`Escolha exatamente ${task.count} carta(s) para doar.`);
  }

  if (task.mandatory) {
    const requiredIds =
      task.lockedCardIds && task.lockedCardIds.length === task.count
        ? task.lockedCardIds
        : getBestCardIds(sender.hand, task.count);
    const requiredSet = new Set(requiredIds);
    if (!uniqueIds.every((id) => requiredSet.has(id))) {
      throw new Error('As cartas obrigatórias da doação não podem ser alteradas.');
    }
  }

  const chosenCards = uniqueIds.map((id) => {
    const found = sender.hand.find((c) => c.id === id);
    if (!found) throw new Error('Carta selecionada não está na sua mão.');
    return found;
  });

  const chosenSet = new Set(uniqueIds);
  sender.hand = sortHand(sender.hand.filter((c) => !chosenSet.has(c.id)));
  receiver.hand = sortHand([...receiver.hand, ...chosenCards]);
  recordReceivedCards(state, receiver.id, sender.name, sender.role, chosenCards);

  task.completed = true;
  task.givenCards = chosenCards;

  state.exchangeRecords.push({
    fromName: sender.name,
    fromRole: sender.role,
    toName: receiver.name,
    toRole: receiver.role,
    cards: chosenCards,
    automatic: false,
  });

  appendLog(
    state,
    `${sender.name} (${ROLE_LABELS[sender.role]}) escolheu ${task.count} carta(s) para ${receiver.name}.`
  );

  if (state.exchangeTasks.every((t) => t.completed)) {
    state.status = 'playing';
    state.currentTurnIndex = 0;
    state.turnStartedAt = Date.now();
    state.exchangeStartedAt = null;
    const opener = state.players.find((p) => p.id === state.turnOrder[0]);
    appendLog(
      state,
      `Trocas concluídas! ${opener?.name ?? 'Presidente'} abre a mesa da Rodada ${state.roundNumber}.`
    );
  } else {
    state.exchangeStartedAt = Date.now();
  }

  state.updatedAt = Date.now();
  return state;
}

export function validatePlay(
  state: GameState,
  player: Player,
  cardIds: string[]
): { valid: true; cards: Card[]; rankValue: number } | { valid: false; reason: string } {
  resolvePendingTableClear(state);
  if (state.status !== 'playing') {
    return { valid: false, reason: 'A partida não está em andamento.' };
  }
  if (state.tableClearAt && Date.now() < state.tableClearAt) {
    return { valid: false, reason: 'Aguarde a mesa reiniciar após o Rei...' };
  }
  const currentPid = state.turnOrder[state.currentTurnIndex];
  if (player.id !== currentPid) {
    return { valid: false, reason: 'Não é a sua vez de jogar.' };
  }
  if (cardIds.length === 0 || cardIds.length > 4) {
    return { valid: false, reason: 'Jogue entre 1 e 4 cartas do mesmo valor.' };
  }

  const uniqueIds = Array.from(new Set(cardIds));
  if (uniqueIds.length !== cardIds.length) {
    return { valid: false, reason: 'Cartas duplicadas na seleção.' };
  }

  const cards: Card[] = [];
  for (const id of uniqueIds) {
    const found = player.hand.find((c) => c.id === id);
    if (!found) return { valid: false, reason: 'Carta inválida na sua mão.' };
    cards.push(found);
  }

  const firstRank = cards[0].value;
  if (!cards.every((c) => c.value === firstRank)) {
    return { valid: false, reason: 'Todas as cartas jogadas devem ter o mesmo valor.' };
  }

  if (state.tablePlay) {
    if (cards.length !== state.tablePlay.count) {
      return {
        valid: false,
        reason: `A mesa exige exatamente ${state.tablePlay.count} carta(s).`,
      };
    }
    if (firstRank <= state.tablePlay.rankValue) {
      return {
        valid: false,
        reason: 'Você precisa jogar cartas de valor maior do que está na mesa.',
      };
    }
  }

  return { valid: true, cards, rankValue: firstRank };
}

export function applyPlayCards(
  state: GameState,
  playerId: string,
  cardIds: string[]
): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error('Jogador não encontrado.');

  const check = validatePlay(state, player, cardIds);
  if (!check.valid) throw new Error(check.reason);

  const { cards, rankValue } = check;
  const playedSet = new Set(cards.map((c) => c.id));
  player.hand = player.hand.filter((c) => !playedSet.has(c.id));

  state.tablePlay = {
    playerId: player.id,
    playerName: player.name,
    cards,
    rankValue,
    count: cards.length,
  };
  state.passedPlayerIds = [];

  const labelCount =
    cards.length === 1
      ? '1 carta'
      : cards.length === 2
        ? 'uma dupla'
        : cards.length === 3
          ? 'uma tripla'
          : 'uma quadra';
  appendLog(state, `${player.name} jogou ${labelCount} de ${cards[0].rank}.`);

  const playerFinished = player.hand.length === 0;
  if (playerFinished && !state.finishOrder.includes(player.id)) {
    state.finishOrder.push(player.id);
    appendLog(
      state,
      `${player.name} bateu em ${state.finishOrder.length}º lugar!`
    );
  }

  // Check if round is over (<= 1 player with cards left)
  const remainingPlayers = state.players.filter((p) => p.hand.length > 0);
  if (remainingPlayers.length <= 1) {
    finalizeRound(state);
    state.updatedAt = Date.now();
    return state;
  }

  // Playing K (rankValue === 13) wins the table and holds briefly before clearing
  if (rankValue === 13) {
    const clearAt = Date.now() + KING_CLEAR_DELAY_MS;
    state.tableClearAt = clearAt;
    state.passedPlayerIds = [];
    if (!playerFinished) {
      // Same player opens the new clean table
      state.currentTurnIndex = state.turnOrder.indexOf(player.id);
      appendLog(state, `${player.name} jogou K e abre uma nova mesa!`);
    } else {
      // Opener finished with K -> next active player opens the new clean table
      const nextIdx = findNextActiveIndex(state, state.currentTurnIndex, false);
      state.currentTurnIndex = nextIdx;
      const nextP = state.players.find((p) => p.id === state.turnOrder[nextIdx]);
      appendLog(
        state,
        `${player.name} bateu com K! ${nextP?.name ?? ''} abre a nova mesa.`
      );
    }
    state.turnStartedAt = clearAt;
    state.updatedAt = Date.now();
    return state;
  }

  // Normal play: advance to next active player who hasn't passed
  advanceTurnInTrick(state);
  state.turnStartedAt = Date.now();
  state.updatedAt = Date.now();
  return state;
}

export function applyPassTurn(state: GameState, playerId: string): GameState {
  resolvePendingTableClear(state);
  if (state.status !== 'playing') {
    throw new Error('A partida não está em andamento.');
  }
  if (state.tableClearAt && Date.now() < state.tableClearAt) {
    throw new Error('Aguarde a mesa reiniciar após o Rei...');
  }
  const currentPid = state.turnOrder[state.currentTurnIndex];
  if (playerId !== currentPid) {
    throw new Error('Não é a sua vez.');
  }
  if (!state.tablePlay) {
    throw new Error('Você está abrindo a mesa e não pode passar a vez.');
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!state.passedPlayerIds.includes(playerId)) {
    state.passedPlayerIds.push(playerId);
  }
  appendLog(state, `${player?.name ?? 'Jogador'} passou a vez.`);

  advanceTurnInTrick(state);
  state.turnStartedAt = Date.now();
  state.updatedAt = Date.now();
  return state;
}

export function applyTimeoutTurn(state: GameState): GameState {
  resolvePendingTableClear(state);

  if (state.status === 'exchange') {
    if (
      !state.exchangeStartedAt ||
      Date.now() - state.exchangeStartedAt < EXCHANGE_TIMEOUT_MS
    ) {
      return state;
    }
    const readyTasks = state.exchangeTasks.filter((t) => isTaskReady(state, t));
    if (readyTasks.length === 0) return state;
    for (const task of readyTasks) {
      const sender = state.players.find((p) => p.id === task.fromPlayerId);
      if (!sender) continue;
      const chosenIds = task.mandatory
        ? task.lockedCardIds ?? getBestCardIds(sender.hand, task.count)
        : sortHand(sender.hand).slice(0, task.count).map((c) => c.id);
      applyExchangeChoiceInternal(state, sender.id, chosenIds);
    }
    state.updatedAt = Date.now();
    return state;
  }

  if (state.status !== 'playing') return state;
  if (state.tableClearAt && Date.now() < state.tableClearAt) return state;
  const limit = state.turnTimeLimitSeconds;
  if (limit === null || limit === undefined) return state;
  if (!state.turnStartedAt || Date.now() - state.turnStartedAt < limit * 1000) {
    return state;
  }

  const currentPid = state.turnOrder[state.currentTurnIndex];
  const player = state.players.find((p) => p.id === currentPid);
  if (!player || player.hand.length === 0) return state;

  if (state.tablePlay) {
    appendLog(state, `${player.name} estourou o tempo e passou a vez.`);
    if (!state.passedPlayerIds.includes(player.id)) {
      state.passedPlayerIds.push(player.id);
    }
    advanceTurnInTrick(state);
    state.turnStartedAt = Date.now();
    state.updatedAt = Date.now();
    return state;
  }

  // Opening the table: auto-play lowest card
  const lowestCard = sortHand(player.hand)[0];
  if (lowestCard) {
    appendLog(state, `${player.name} estourou o tempo (jogada automática).`);
    applyPlayCardsInternal(state, player.id, [lowestCard.id]);
    if (state.status === 'playing') {
      state.turnStartedAt = Date.now();
    } else {
      state.turnStartedAt = null;
    }
    state.updatedAt = Date.now();
  }
  return state;
}

function advanceTurnInTrick(state: GameState): void {
  const activeWithCards = state.players.filter((p) => p.hand.length > 0);
  const tableOwnerId = state.tablePlay?.playerId;

  // Check if every other active player (other than tableOwnerId) has passed
  const canAnyoneElsePlay = activeWithCards.some(
    (p) => p.id !== tableOwnerId && !state.passedPlayerIds.includes(p.id)
  );

  if (!canAnyoneElsePlay && state.tablePlay) {
    // Trick won! Clear table and let tableOwner (or next active player if tableOwner finished) open
    const owner = state.players.find((p) => p.id === tableOwnerId);
    state.tablePlay = null;
    state.passedPlayerIds = [];

    if (owner && owner.hand.length > 0) {
      state.currentTurnIndex = state.turnOrder.indexOf(owner.id);
      appendLog(state, `Mesa fechada! ${owner.name} abre a próxima mesa.`);
    } else {
      const ownerOrderIdx = tableOwnerId ? state.turnOrder.indexOf(tableOwnerId) : 0;
      const nextIdx = findNextActiveIndex(state, ownerOrderIdx, false);
      state.currentTurnIndex = nextIdx;
      const nextP = state.players.find((p) => p.id === state.turnOrder[nextIdx]);
      appendLog(
        state,
        `Mesa fechada! ${nextP?.name ?? 'Próximo jogador'} abre a próxima mesa.`
      );
    }
    return;
  }

  // Move to next active player who has cards and hasn't passed
  state.currentTurnIndex = findNextActiveIndex(state, state.currentTurnIndex, true);
}

function findNextActiveIndex(
  state: GameState,
  fromIndex: number,
  skipPassed: boolean
): number {
  const n = state.turnOrder.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    const pid = state.turnOrder[idx];
    const p = state.players.find((pl) => pl.id === pid);
    if (!p || p.hand.length === 0) continue;
    if (skipPassed && state.passedPlayerIds.includes(pid)) continue;
    return idx;
  }
  return fromIndex;
}

function assignRoleForPosition(positionIndex: number, totalPlayers: number): Role {
  if (positionIndex === 0) return 'presidente';
  if (positionIndex === 1) return 'vice_presidente';
  if (positionIndex === totalPlayers - 1) return 'contribuidor';
  if (positionIndex === totalPlayers - 2) return 'vice_contribuidor';
  return 'neutro';
}

function finalizeRound(state: GameState): void {
  const remaining = state.players.filter((p) => p.hand.length > 0);
  for (const p of remaining) {
    if (!state.finishOrder.includes(p.id)) {
      state.finishOrder.push(p.id);
    }
    p.hand = [];
  }

  const n = state.finishOrder.length;
  const ranking: RoundRankingEntry[] = [];

  state.finishOrder.forEach((pid, idx) => {
    const player = state.players.find((p) => p.id === pid);
    if (!player) return;
    const newRole = assignRoleForPosition(idx, n);
    const pointsEarned = Math.max(0, n - 1 - idx);
    player.role = newRole;
    player.score += pointsEarned;

    ranking.push({
      playerId: player.id,
      name: player.name,
      finishPosition: idx + 1,
      newRole,
      pointsEarned,
    });
  });

  state.lastRoundRanking = ranking;
  state.tablePlay = null;
  state.tableClearAt = null;
  state.passedPlayerIds = [];
  state.status = 'round_end';

  const pres = ranking[0];
  const contrib = ranking[ranking.length - 1];
  appendLog(
    state,
    `Fim da Rodada ${state.roundNumber}! Presidente: ${pres?.name ?? '-'} | Contribuidor: ${contrib?.name ?? '-'}.`
  );
}

export function advanceOneBotStep(state: GameState): {
  state: GameState;
  acted: boolean;
} {
  resolvePendingTableClear(state);
  if (state.tableClearAt && Date.now() < state.tableClearAt) {
    return { state, acted: false };
  }
  if (state.status === 'exchange') {
    const botTask = state.exchangeTasks.find((t) => {
      if (!isTaskReady(state, t)) return false;
      const p = state.players.find((pl) => pl.id === t.fromPlayerId);
      return Boolean(p?.isBot);
    });
    if (!botTask) return { state, acted: false };

    const bot = state.players.find((pl) => pl.id === botTask.fromPlayerId)!;
    const chosenIds = botTask.mandatory
      ? botTask.lockedCardIds ?? getBestCardIds(bot.hand, botTask.count)
      : sortHand(bot.hand).slice(0, botTask.count).map((c) => c.id);
    applyExchangeChoiceInternal(state, bot.id, chosenIds);
    state.updatedAt = Date.now();
    return { state, acted: true };
  }

  if (state.status === 'playing') {
    const currentPid = state.turnOrder[state.currentTurnIndex];
    const currentPlayer = state.players.find((p) => p.id === currentPid);
    if (!currentPlayer || !currentPlayer.isBot) return { state, acted: false };

    const chosenIds = chooseBotPlay(state, currentPlayer);
    if (chosenIds) {
      applyPlayCardsInternal(state, currentPlayer.id, chosenIds);
    } else {
      applyPassTurnInternal(state, currentPlayer.id);
    }
    state.turnStartedAt =
      state.status === 'playing' ? (state.tableClearAt ?? Date.now()) : null;
    state.updatedAt = Date.now();
    return { state, acted: true };
  }

  return { state, acted: false };
}

function applyExchangeChoiceInternal(
  state: GameState,
  playerId: string,
  cardIds: string[]
): void {
  const task = state.exchangeTasks.find(
    (t) => t.fromPlayerId === playerId && !t.completed
  );
  if (!task) return;
  const sender = state.players.find((p) => p.id === task.fromPlayerId);
  const receiver = state.players.find((p) => p.id === task.toPlayerId);
  if (!sender || !receiver) return;

  const chosenSet = new Set(cardIds);
  const chosenCards = sender.hand.filter((c) => chosenSet.has(c.id));
  sender.hand = sortHand(sender.hand.filter((c) => !chosenSet.has(c.id)));
  receiver.hand = sortHand([...receiver.hand, ...chosenCards]);
  recordReceivedCards(state, receiver.id, sender.name, sender.role, chosenCards);
  task.completed = true;
  task.givenCards = chosenCards;

  state.exchangeRecords.push({
    fromName: sender.name,
    fromRole: sender.role,
    toName: receiver.name,
    toRole: receiver.role,
    cards: chosenCards,
    automatic: false,
  });

  appendLog(
    state,
    `${sender.name} (${ROLE_LABELS[sender.role]}) escolheu ${task.count} carta(s) para ${receiver.name}.`
  );

  if (state.exchangeTasks.every((t) => t.completed)) {
    state.status = 'playing';
    state.currentTurnIndex = 0;
    state.turnStartedAt = Date.now();
    state.exchangeStartedAt = null;
    const opener = state.players.find((p) => p.id === state.turnOrder[0]);
    appendLog(
      state,
      `Trocas concluídas! ${opener?.name ?? 'Presidente'} abre a mesa da Rodada ${state.roundNumber}.`
    );
  } else {
    state.exchangeStartedAt = Date.now();
  }
}

function applyPlayCardsInternal(
  state: GameState,
  playerId: string,
  cardIds: string[]
): void {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;
  const check = validatePlay(state, player, cardIds);
  if (!check.valid) return;

  const { cards, rankValue } = check;
  const playedSet = new Set(cards.map((c) => c.id));
  player.hand = player.hand.filter((c) => !playedSet.has(c.id));
  state.tablePlay = {
    playerId: player.id,
    playerName: player.name,
    cards,
    rankValue,
    count: cards.length,
  };
  state.passedPlayerIds = [];

  const labelCount =
    cards.length === 1
      ? '1 carta'
      : cards.length === 2
        ? 'uma dupla'
        : cards.length === 3
          ? 'uma tripla'
          : 'uma quadra';
  appendLog(state, `${player.name} jogou ${labelCount} de ${cards[0].rank}.`);

  const playerFinished = player.hand.length === 0;
  if (playerFinished && !state.finishOrder.includes(player.id)) {
    state.finishOrder.push(player.id);
    appendLog(
      state,
      `${player.name} bateu em ${state.finishOrder.length}º lugar!`
    );
  }

  const remainingPlayers = state.players.filter((p) => p.hand.length > 0);
  if (remainingPlayers.length <= 1) {
    finalizeRound(state);
    return;
  }

  if (rankValue === 13) {
    state.tableClearAt = Date.now() + KING_CLEAR_DELAY_MS;
    state.passedPlayerIds = [];
    if (!playerFinished) {
      state.currentTurnIndex = state.turnOrder.indexOf(player.id);
      appendLog(state, `${player.name} jogou K e abre uma nova mesa!`);
    } else {
      const nextIdx = findNextActiveIndex(state, state.currentTurnIndex, false);
      state.currentTurnIndex = nextIdx;
      const nextP = state.players.find((p) => p.id === state.turnOrder[nextIdx]);
      appendLog(
        state,
        `${player.name} bateu com K! ${nextP?.name ?? ''} abre a nova mesa.`
      );
    }
    return;
  }

  advanceTurnInTrick(state);
}

function applyPassTurnInternal(state: GameState, playerId: string): void {
  const player = state.players.find((p) => p.id === playerId);
  if (!state.passedPlayerIds.includes(playerId)) {
    state.passedPlayerIds.push(playerId);
  }
  appendLog(state, `${player?.name ?? 'Jogador'} passou a vez.`);
  advanceTurnInTrick(state);
}

function chooseBotPlay(state: GameState, bot: Player): string[] | null {
  const byValue = new Map<number, Card[]>();
  for (const c of sortHand(bot.hand)) {
    const arr = byValue.get(c.value) ?? [];
    arr.push(c);
    byValue.set(c.value, arr);
  }

  const groups = Array.from(byValue.entries()).sort((a, b) => a[0] - b[0]);

  if (!state.tablePlay) {
    // Opening the table: prefer shedding lowest-value multi-card groups (except saving K if other options exist)
    const nonKing = groups.filter(([v]) => v < 13);
    const pool = nonKing.length > 0 ? nonKing : groups;
    // Prefer larger sets of low cards when opening
    const best = pool[0];
    return best ? best[1].map((c) => c.id) : null;
  }

  const neededCount = state.tablePlay.count;
  const minVal = state.tablePlay.rankValue;

  for (const [val, cards] of groups) {
    if (val > minVal && cards.length >= neededCount) {
      return cards.slice(0, neededCount).map((c) => c.id);
    }
  }

  return null;
}

export function toPublicState(
  state: GameState,
  viewerPlayerId: string | null,
  viewerSecret?: string | null
): PublicGameState {
  const rawViewer = viewerPlayerId
    ? state.players.find((p) => p.id === viewerPlayerId) ?? null
    : null;
  const viewer =
    rawViewer && (!rawViewer.secret || rawViewer.secret === viewerSecret)
      ? rawViewer
      : null;

  const myPendingExchange = viewer
    ? state.exchangeTasks.find(
        (t) => t.fromPlayerId === viewer.id && isTaskReady(state, t)
      ) ?? null
    : null;

  const pendingClear = Boolean(state.tableClearAt && Date.now() < state.tableClearAt);
  const publicTablePlay =
    state.tableClearAt && !pendingClear ? null : state.tablePlay;

  const sanitizedExchangeTasks: ExchangeTask[] = state.exchangeTasks.map((t) => ({
    fromPlayerId: t.fromPlayerId,
    fromRole: t.fromRole,
    toPlayerId: t.toPlayerId,
    toRole: t.toRole,
    count: t.count,
    completed: t.completed,
    mandatory: t.mandatory,
  }));

  const sanitizedExchangeRecords: ExchangeRecord[] = state.exchangeRecords.map(
    (rec) => ({
      fromName: rec.fromName,
      fromRole: rec.fromRole,
      toName: rec.toName,
      toRole: rec.toRole,
      automatic: rec.automatic,
      cards: rec.cards.map((_, idx) => ({
        id: `hidden_${idx}`,
        suit: 'spades',
        rank: 'A',
        value: 0,
        imagePath: '',
      })),
    })
  );

  return {
    roomCode: state.roomCode,
    gameType: state.gameType,
    status: state.status,
    roundNumber: state.roundNumber,
    players: state.players.map((p) => {
      const finishIdx = state.finishOrder.indexOf(p.id);
      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        isHost: p.isHost,
        role: p.role,
        handCount: p.hand.length,
        score: p.score,
        seatIndex: p.seatIndex,
        hasPassed: state.passedPlayerIds.includes(p.id),
        finishPosition: finishIdx === -1 ? null : finishIdx + 1,
      };
    }),
    turnOrder: state.turnOrder,
    currentTurnPlayerId:
      state.status === 'playing'
        ? state.turnOrder[state.currentTurnIndex] ?? null
        : null,
    tablePlay: publicTablePlay,
    tableClearAt: pendingClear ? state.tableClearAt ?? null : null,
    finishOrder: state.finishOrder,
    myHand: viewer ? sortHand(viewer.hand) : [],
    myPendingExchange,
    myReceivedCards:
      viewer && state.receivedCards
        ? state.receivedCards[viewer.id] ?? {}
        : {},
    turnTimeLimitSeconds:
      state.turnTimeLimitSeconds === undefined ? 30 : state.turnTimeLimitSeconds,
    turnStartedAt: state.turnStartedAt ?? null,
    exchangeStartedAt: state.exchangeStartedAt ?? null,
    exchangeTasks: sanitizedExchangeTasks,
    exchangeRecords: sanitizedExchangeRecords,
    lastRoundRanking: state.lastRoundRanking,
    leftoverCardCount: state.leftoverCardCount ?? 0,
    actionLog: state.actionLog,
    updatedAt: state.updatedAt,
  };
}
