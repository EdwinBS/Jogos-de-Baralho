'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Play,
  Send,
  SkipForward,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import type { PublicGameState, PublicPlayer } from '@/games/presidente/types';
import { EXCHANGE_TIMEOUT_MS, ROLE_LABELS } from '@/games/presidente/engine';
import {
  getOrCreatePlayerId,
  getOrCreatePlayerSecret,
  getSavedPlayerName,
  savePlayerName,
} from '@/lib/playerIdentity';
import { PlayingCard } from '@/components/PlayingCard';
import { RoleBadge } from '@/components/RoleBadge';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = (params.code ?? '').toUpperCase();

  const [playerId, setPlayerId] = useState('');
  const [playerSecret, setPlayerSecret] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [needsNamePrompt, setNeedsNamePrompt] = useState(false);

  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [flyingCardIds, setFlyingCardIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const submittingRef = useRef(false);
  const latestUpdatedAtRef = useRef(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const timeoutFiredForTurnRef = useRef<string | null>(null);

  useEffect(() => {
    const id = getOrCreatePlayerId();
    const secret = getOrCreatePlayerSecret();
    const savedName = getSavedPlayerName();
    setPlayerId(id);
    setPlayerSecret(secret);
    if (savedName) {
      setPlayerName(savedName);
    } else {
      setNeedsNamePrompt(true);
    }
  }, []);

  const fetchState = useCallback(async () => {
    if (!playerId || !roomCode || submittingRef.current) return;
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}?playerId=${encodeURIComponent(playerId)}&secret=${encodeURIComponent(playerSecret)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as { state?: PublicGameState; error?: string };
      if (submittingRef.current) return;
      if (!res.ok || !data.state) {
        setGameState(null);
        setError(
          res.status === 404
            ? 'A sala foi fechada (pelo anfitrião ou após 10 min sem interação).'
            : (data.error ?? 'Sala não encontrada.')
        );
        setLoading(false);
        return;
      }
      if (data.state.updatedAt >= latestUpdatedAtRef.current) {
        latestUpdatedAtRef.current = data.state.updatedAt;
        setGameState(data.state);
      }
      setLoading(false);
    } catch {
      setLoading(false);
    }
  }, [playerId, playerSecret, roomCode]);

  const sendAction = useCallback(
    async (payload: Record<string, unknown>) => {
      submittingRef.current = true;
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch(`/api/rooms/${roomCode}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, playerId, playerSecret }),
        });
        const data = (await res.json()) as {
          state?: PublicGameState;
          error?: string;
        };
        if (!res.ok || !data.state) {
          throw new Error(data.error ?? 'Erro ao executar ação.');
        }
        latestUpdatedAtRef.current = data.state.updatedAt;
        setGameState(data.state);
        setSelectedCardIds([]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro na ação.');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [playerId, playerSecret, roomCode]
  );

  // Initial load + polling every 1.4s
  useEffect(() => {
    if (!playerId) return;
    void fetchState();
    const timer = setInterval(() => {
      void fetchState();
    }, 1400);
    return () => clearInterval(timer);
  }, [playerId, fetchState]);

  // Auto-join if in lobby and not seated yet
  const me = useMemo(
    () => gameState?.players.find((p) => p.id === playerId) ?? null,
    [gameState, playerId]
  );

  useEffect(() => {
    if (
      gameState &&
      gameState.status === 'lobby' &&
      !me &&
      playerId &&
      playerName.trim() &&
      !needsNamePrompt &&
      !submitting
    ) {
      void sendAction({ action: 'join', playerName: playerName.trim() });
    }
  }, [gameState, me, playerId, playerName, needsNamePrompt, submitting, sendAction]);

  const isHost = Boolean(me?.isHost);
  const isMyTurn =
    gameState?.status === 'playing' && gameState.currentTurnPlayerId === playerId;

  // Paced bot thinking: host (or first human) advances one bot step every 750ms
  const botDriverId = useMemo(() => {
    if (!gameState) return null;
    const hostHuman = gameState.players.find((p) => p.isHost && !p.isBot);
    if (hostHuman) return hostHuman.id;
    return gameState.players.find((p) => !p.isBot)?.id ?? null;
  }, [gameState]);

  const hasPendingBotStep = useMemo(() => {
    if (!gameState) return false;
    if (gameState.status === 'exchange') {
      return gameState.exchangeTasks.some((t) => {
        if (t.completed) return false;
        if (
          !t.mandatory &&
          gameState.exchangeTasks.some(
            (m) => m.mandatory && !m.completed && m.toPlayerId === t.fromPlayerId
          )
        ) {
          return false;
        }
        const sender = gameState.players.find((p) => p.id === t.fromPlayerId);
        return Boolean(sender?.isBot);
      });
    }
    if (gameState.status === 'playing' && gameState.currentTurnPlayerId) {
      const curr = gameState.players.find(
        (p) => p.id === gameState.currentTurnPlayerId
      );
      return Boolean(curr?.isBot);
    }
    return false;
  }, [gameState]);

  // Pre-select locked cards for mandatory contributor donations
  useEffect(() => {
    if (
      gameState?.status === 'exchange' &&
      gameState.myPendingExchange?.mandatory &&
      gameState.myPendingExchange.lockedCardIds
    ) {
      setSelectedCardIds(gameState.myPendingExchange.lockedCardIds);
    }
  }, [gameState?.status, gameState?.myPendingExchange]);

  useEffect(() => {
    if (!hasPendingBotStep || botDriverId !== playerId || submitting) return;
    const waitForKingMs = gameState?.tableClearAt
      ? Math.max(0, gameState.tableClearAt - Date.now() + 80)
      : 0;
    const delay = Math.max(750, waitForKingMs);
    const timer = setTimeout(() => {
      void sendAction({ action: 'bot_step' });
    }, delay);
    return () => clearTimeout(timer);
  }, [hasPendingBotStep, botDriverId, playerId, submitting, sendAction, gameState?.tableClearAt]);

  // Refresh right after a King clears the table
  useEffect(() => {
    if (!gameState?.tableClearAt) return;
    const waitMs = Math.max(60, gameState.tableClearAt - Date.now() + 60);
    const timer = setTimeout(() => {
      void fetchState();
    }, waitMs);
    return () => clearTimeout(timer);
  }, [gameState?.tableClearAt, fetchState]);

  // Turn & Exchange countdown timer
  useEffect(() => {
    if (!gameState) {
      setSecondsLeft(null);
      return;
    }

    let limitMs = 0;
    let startedAt: number | null = null;
    let turnKey = '';

    if (gameState.status === 'exchange' && gameState.exchangeStartedAt) {
      limitMs = EXCHANGE_TIMEOUT_MS;
      startedAt = gameState.exchangeStartedAt;
      const completedCount = gameState.exchangeTasks.filter((t) => t.completed).length;
      turnKey = `ex_${gameState.roundNumber}_${startedAt}_${completedCount}`;
    } else if (
      gameState.status === 'playing' &&
      gameState.turnTimeLimitSeconds !== null &&
      gameState.turnStartedAt
    ) {
      limitMs = gameState.turnTimeLimitSeconds * 1000;
      startedAt = gameState.turnStartedAt;
      turnKey = `${gameState.roundNumber}_${startedAt}_${gameState.currentTurnPlayerId}`;
    } else {
      setSecondsLeft(null);
      return;
    }

    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.ceil((limitMs - (Date.now() - startedAt!)) / 1000)
      );
      setSecondsLeft(remaining);
      if (
        remaining === 0 &&
        botDriverId === playerId &&
        !submittingRef.current &&
        timeoutFiredForTurnRef.current !== turnKey
      ) {
        timeoutFiredForTurnRef.current = turnKey;
        void sendAction({ action: 'timeout_turn' });
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [gameState, botDriverId, playerId, sendAction]);

  async function handlePlaySelected() {
    if (selectedCardIds.length === 0 || submitting) return;
    const ids = [...selectedCardIds];
    setFlyingCardIds(ids);
    await new Promise((r) => setTimeout(r, 180));
    setFlyingCardIds([]);
    await sendAction({ action: 'play', cardIds: ids });
  }

  const opponents = useMemo(() => {
    if (!gameState) return [];
    const idx = gameState.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return gameState.players;
    return [
      ...gameState.players.slice(idx + 1),
      ...gameState.players.slice(0, idx),
    ];
  }, [gameState, playerId]);

  const selectedCards = useMemo(() => {
    if (!gameState) return [];
    const set = new Set(selectedCardIds);
    return gameState.myHand.filter((c) => set.has(c.id));
  }, [gameState, selectedCardIds]);

  const isTableClearing = Boolean(gameState?.tableClearAt);

  const playValidation = useMemo(() => {
    if (!gameState || !isMyTurn) return { canPlay: false, hint: '' };
    if (isTableClearing) {
      return { canPlay: false, hint: '' };
    }
    if (selectedCards.length === 0) {
      return {
        canPlay: false,
        hint: gameState.tablePlay
          ? `Selecione ${gameState.tablePlay.count} carta(s) maior(es) que ${gameState.tablePlay.cards[0]?.rank}`
          : 'Selecione 1, 2, 3 ou 4 cartas do mesmo valor para abrir a mesa',
      };
    }
    const firstVal = selectedCards[0].value;
    if (!selectedCards.every((c) => c.value === firstVal)) {
      return { canPlay: false, hint: 'Todas as cartas devem ter o mesmo valor.' };
    }
    if (selectedCards.length > 4) {
      return { canPlay: false, hint: 'Máximo de 4 cartas por jogada.' };
    }
    if (gameState.tablePlay) {
      if (selectedCards.length !== gameState.tablePlay.count) {
        return {
          canPlay: false,
          hint: `A mesa exige exatamente ${gameState.tablePlay.count} carta(s).`,
        };
      }
      if (firstVal <= gameState.tablePlay.rankValue) {
        return {
          canPlay: false,
          hint: `Precisa ser maior que ${gameState.tablePlay.cards[0]?.rank}.`,
        };
      }
    }
    return { canPlay: true, hint: 'Jogada válida!' };
  }, [gameState, isMyTurn, selectedCards, isTableClearing]);

  function toggleCardSelection(cardId: string) {
    if (!gameState) return;
    if (gameState.status === 'exchange' && gameState.myPendingExchange) {
      if (gameState.myPendingExchange.mandatory) {
        return;
      }
      const maxCount = gameState.myPendingExchange.count;
      setSelectedCardIds((prev) => {
        if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
        if (prev.length >= maxCount) {
          return [...prev.slice(1), cardId];
        }
        return [...prev, cardId];
      });
      return;
    }

    if (!isMyTurn) return;
    const clicked = gameState.myHand.find((c) => c.id === cardId);
    if (!clicked) return;

    setSelectedCardIds((prev) => {
      if (prev.includes(cardId)) {
        return prev.filter((id) => id !== cardId);
      }
      // If previous selection has a different rank, start fresh with clicked card
      const prevCards = gameState.myHand.filter((c) => prev.includes(c.id));
      if (prevCards.length > 0 && prevCards[0].value !== clicked.value) {
        return [cardId];
      }
      return [...prev, cardId];
    });
  }

  function handleCopyLink() {
    if (typeof window === 'undefined') return;
    void navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleLeaveWithoutClosing() {
    router.push('/');
  }

  async function handleCloseRoom() {
    if (!isHost) return;
    setSubmitting(true);
    try {
      await fetch(`/api/rooms/${roomCode}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close_room', playerId, playerSecret }),
      });
    } catch {
      // ignore network error
    }
    router.push('/');
  }

  if (needsNamePrompt) {
    return (
      <main className="min-h-screen felt-table flex items-center justify-center p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!playerName.trim()) return;
            savePlayerName(playerName.trim());
            setNeedsNamePrompt(false);
          }}
          className="w-full max-w-md rounded-2xl border border-emerald-600/40 bg-black/60 p-6 backdrop-blur-md"
        >
          <h1 className="text-xl font-bold text-white">Entrar na Sala {roomCode}</h1>
          <p className="mt-1 text-sm text-slate-300">
            Escolha seu apelido para sentar à mesa.
          </p>
          <input
            type="text"
            autoFocus
            maxLength={20}
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="Seu apelido"
            className="mt-4 w-full rounded-xl border border-white/20 bg-black/50 px-4 py-2.5 text-white outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            className="mt-4 w-full rounded-lg bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-700"
          >
            Entrar na Mesa
          </button>
        </form>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="min-h-screen felt-table flex items-center justify-center text-emerald-200">
        Carregando sala {roomCode}...
      </main>
    );
  }

  if (!gameState) {
    return (
      <main className="min-h-screen felt-table flex flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-lg font-semibold text-rose-300">
          {error ?? 'Sala não encontrada.'}
        </p>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-600"
        >
          Voltar ao Início
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen felt-table flex flex-col text-slate-100">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/40 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={handleLeaveWithoutClosing}
            className="inline-flex items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600"
          >
            Sair
          </button>
          {isHost && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCloseRoom()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Fechar Sala
            </button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white">Presidente</span>
              <span className="rounded-md bg-slate-700 px-2 py-0.5 font-mono text-xs font-bold text-white">
                {gameState.roomCode}
              </span>
              {gameState.roundNumber > 0 && (
                <span className="rounded-md bg-slate-700 px-2 py-0.5 text-xs font-semibold text-white">
                  Rodada {gameState.roundNumber}
                </span>
              )}
              {gameState.status !== 'lobby' && gameState.leftoverCardCount > 0 && (
                <span className="rounded-md bg-slate-700 px-2 py-0.5 text-xs font-semibold text-white">
                  {gameState.leftoverCardCount} carta(s) fora da rodada
                </span>
              )}
              {secondsLeft !== null &&
                (gameState.status === 'playing' || gameState.status === 'exchange') && (
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold text-white ${
                    secondsLeft <= 5 ? 'bg-red-600' : 'bg-slate-700'
                  }`}
                >
                  Tempo: {secondsLeft}s
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600"
          >
            {copied ? 'Link copiado!' : 'Convidar (Copiar Link)'}
          </button>
        </div>
      </header>

      {error && (
        <div className="mx-auto mt-3 w-full max-w-4xl px-4">
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/20 px-4 py-2 text-sm text-rose-200">
            {error}
          </div>
        </div>
      )}

      {/* LOBBY VIEW */}
      {gameState.status === 'lobby' && (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-8">
          <div className="rounded-3xl border border-emerald-600/40 bg-black/45 p-6 backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Users className="h-5 w-5 text-emerald-400" />
                  Sala de Espera ({gameState.players.length}/8 jogadores)
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Mínimo obrigatório de <strong>4 jogadores</strong>. Adicione amigos pelo link ou
                  complete com Bots.
                </p>
              </div>

              {isHost && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submitting || gameState.players.length >= 8}
                    onClick={() => void sendAction({ action: 'add_bot' })}
                    className="inline-flex items-center rounded-lg bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-50"
                  >
                    + Bot
                  </button>
                  <button
                    type="button"
                    disabled={
                      submitting || !gameState.players.some((p) => p.isBot)
                    }
                    onClick={() => void sendAction({ action: 'remove_bot' })}
                    className="inline-flex items-center rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                  >
                    Remover Bot
                  </button>
                </div>
              )}
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {gameState.players.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-4 ${
                    p.id === playerId
                      ? 'border-amber-400/60 bg-amber-500/10'
                      : 'border-white/10 bg-black/35'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white truncate">{p.name}</span>
                    {p.isBot && <Bot className="h-4 w-4 text-sky-400 shrink-0" />}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.isHost && (
                      <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Anfitrião
                      </span>
                    )}
                    {p.id === playerId && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Você
                      </span>
                    )}
                    {p.isBot && (
                      <span className="rounded-full bg-slate-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Bot IA
                      </span>
                    )}
                  </div>
                </div>
              ))}

              {Array.from({ length: Math.max(0, 4 - gameState.players.length) }).map(
                (_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/15 p-4 text-center text-xs text-slate-400"
                  >
                    <UserPlus className="h-5 w-5 mb-1 opacity-50" />
                    Vaga obrigatória
                  </div>
                )
              )}
            </div>

            {/* Turn Time Limit Setting */}
            <div className="mt-6 rounded-2xl border border-white/15 bg-black/35 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Tempo máximo por jogada
                  </h3>
                  <p className="text-xs text-slate-300">
                    Escolha entre 15 e 120 segundos, ou marque Tempo ilimitado.
                  </p>
                </div>

                {isHost ? (
                  <div className="flex flex-wrap items-center gap-4">
                    <div
                      className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 transition ${
                        gameState.turnTimeLimitSeconds === null
                          ? 'border-slate-600 bg-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                          : 'border-white/20 bg-black/50 text-white'
                      }`}
                    >
                      <input
                        type="range"
                        min={15}
                        max={120}
                        step={5}
                        disabled={submitting || gameState.turnTimeLimitSeconds === null}
                        value={gameState.turnTimeLimitSeconds ?? 30}
                        onChange={(e) =>
                          void sendAction({
                            action: 'set_turn_time',
                            turnTimeLimitSeconds: Number(e.target.value),
                          })
                        }
                        className="w-28 accent-emerald-500 disabled:cursor-not-allowed"
                      />
                      <input
                        type="number"
                        min={15}
                        max={120}
                        disabled={submitting || gameState.turnTimeLimitSeconds === null}
                        value={gameState.turnTimeLimitSeconds ?? 30}
                        onChange={(e) => {
                          const val = Math.min(120, Math.max(15, Number(e.target.value) || 15));
                          void sendAction({
                            action: 'set_turn_time',
                            turnTimeLimitSeconds: val,
                          });
                        }}
                        className="w-14 bg-transparent text-center text-sm font-bold outline-none disabled:cursor-not-allowed"
                      />
                      <span className="text-xs font-semibold">seg</span>
                    </div>

                    <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-semibold text-white select-none">
                      <input
                        type="checkbox"
                        disabled={submitting}
                        checked={gameState.turnTimeLimitSeconds === null}
                        onChange={(e) =>
                          void sendAction({
                            action: 'set_turn_time',
                            turnTimeLimitSeconds: e.target.checked ? null : 30,
                          })
                        }
                        className="h-4 w-4 rounded accent-emerald-600"
                      />
                      Tempo ilimitado
                    </label>
                  </div>
                ) : (
                  <span className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white">
                    {gameState.turnTimeLimitSeconds === null
                      ? 'Tempo ilimitado'
                      : `${gameState.turnTimeLimitSeconds} segundos`}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              {isHost ? (
                <button
                  type="button"
                  disabled={submitting || gameState.players.length < 4}
                  onClick={() => void sendAction({ action: 'start_round' })}
                  className="inline-flex items-center rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {gameState.players.length < 4
                    ? `Faltam ${4 - gameState.players.length} jogador(es)`
                    : 'Iniciar Rodada 1'}
                </button>
              ) : (
                <p className="text-sm text-emerald-200">
                  Aguardando o anfitrião iniciar a partida...
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TABLE VIEW (Exchange / Playing / Round End) */}
      {gameState.status !== 'lobby' && (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between gap-4 px-4 py-4">
          {/* Opponents Row */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:flex xl:flex-wrap xl:justify-center">
            {opponents.map((opp) => (
              <OpponentSeat
                key={opp.id}
                player={opp}
                isTurn={gameState.currentTurnPlayerId === opp.id}
              />
            ))}
          </div>

          {/* Center Table Area */}
          <div className="w-full">
            <div className="flex flex-col items-center justify-center rounded-3xl border border-emerald-500/30 bg-black/25 p-6 min-h-[220px]">
              {gameState.status === 'exchange' && (
                <div className="w-full max-w-xl text-center">
                  <h2 className="text-lg font-bold text-amber-300">
                    Troca de Cartas da Rodada {gameState.roundNumber}
                  </h2>

                  {/* Automatic donations summary */}
                  <div className="mt-3 space-y-2">
                    {gameState.exchangeRecords.map((rec, i) => (
                      <div
                        key={i}
                        className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-white">{rec.fromName}</span>
                        <span className="text-slate-400">
                          ({ROLE_LABELS[rec.fromRole]})
                        </span>
                        <span>→</span>
                        <span className="font-semibold text-amber-300">{rec.toName}</span>
                        <div className="flex gap-1 ml-2">
                          {rec.cards.map((c) => (
                            <PlayingCard key={c.id} faceDown size="xs" />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {gameState.myPendingExchange ? (
                    <div className="mt-4 rounded-xl border border-amber-400/50 bg-amber-500/15 p-3">
                      <p className="text-sm font-semibold text-amber-200">
                        {gameState.myPendingExchange.mandatory
                          ? `Suas ${gameState.myPendingExchange.count} melhor(es) carta(s) já estão selecionadas para doação obrigatória ao ${ROLE_LABELS[gameState.myPendingExchange.toRole]}.`
                          : `Escolha ${gameState.myPendingExchange.count} carta(s) da sua mão abaixo para doar ao ${ROLE_LABELS[gameState.myPendingExchange.toRole]}!`}
                      </p>
                      <button
                        type="button"
                        disabled={
                          submitting ||
                          selectedCardIds.length !== gameState.myPendingExchange.count
                        }
                        onClick={() =>
                          void sendAction({
                            action: 'exchange',
                            cardIds: selectedCardIds,
                          })
                        }
                        className="mt-3 inline-flex items-center rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Confirmar Doação ({selectedCardIds.length}/
                        {gameState.myPendingExchange.count})
                      </button>
                    </div>
                  ) : (
                    <p className="mt-4 text-sm text-emerald-200">
                      Aguardando os jogadores concluírem a troca de cartas...
                    </p>
                  )}
                </div>
              )}

              {gameState.status === 'playing' && (
                <>
                  {gameState.tablePlay ? (
                    <div className="flex flex-col items-center">
                      <div className="mb-2 text-xs font-semibold text-white">
                        Jogado por {gameState.tablePlay.playerName}
                      </div>
                      <div
                        key={gameState.tablePlay.cards.map((c) => c.id).join('_')}
                        className="flex items-center justify-center gap-2"
                      >
                        {gameState.tablePlay.cards.map((c) => (
                          <PlayingCard
                            key={c.id}
                            card={c}
                            size="md"
                            animateIn={
                              gameState.tablePlay?.playerId === playerId
                                ? 'from-hand'
                                : 'from-opponent'
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center text-center">
                      <div className="mb-3 opacity-80">
                        <PlayingCard faceDown size="sm" />
                      </div>
                      <p className="text-sm font-bold text-amber-300">
                        Mesa Livre!
                      </p>
                      <p className="text-xs text-slate-300 mt-1">
                        Quem tem a vez abre jogando 1 carta, dupla, tripla ou quadra do mesmo valor.
                      </p>
                    </div>
                  )}
                </>
              )}

              {gameState.status === 'round_end' && (
                <div className="w-full max-w-lg text-center">
                  <div className="inline-flex items-center gap-2 text-xl font-extrabold text-amber-300">
                    <Trophy className="h-6 w-6" />
                    Fim da Rodada {gameState.roundNumber}
                  </div>
                  <div className="mt-4 space-y-2">
                    {gameState.lastRoundRanking.map((entry) => (
                      <div
                        key={entry.playerId}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-4 py-2 text-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-amber-300">
                            {entry.finishPosition}º
                          </span>
                          <span className="font-semibold text-white">{entry.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <RoleBadge role={entry.newRole} />
                          <span className="text-xs text-emerald-300">
                            +{entry.pointsEarned} pts
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {isHost ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void sendAction({ action: 'start_round' })}
                      className="mt-5 inline-flex items-center rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Iniciar Rodada {gameState.roundNumber + 1}
                    </button>
                  ) : (
                    <p className="mt-4 text-xs text-emerald-200">
                      Aguardando o anfitrião iniciar a próxima rodada...
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Player's Own Hand & Controls */}
          {!me && (
            <div className="rounded-2xl border border-white/15 bg-black/45 p-4 text-center text-sm text-white">
              Você está assistindo esta partida porque ela já começou. Clique em <strong>Sair</strong> para criar ou entrar em outra sala.
            </div>
          )}

          {me && (
            <section
              className={`rounded-3xl border p-4 transition ${
                isMyTurn
                  ? 'border-amber-400/70 bg-black/50 shadow-lg shadow-amber-500/10'
                  : 'border-white/15 bg-black/40'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-bold text-white">{me.name} (Você)</span>
                  <RoleBadge role={me.role} />
                  <span className="text-xs text-slate-300">
                    • {me.score} pts • {me.handCount} carta(s)
                  </span>
                  {isMyTurn && (
                    <span className="rounded-full bg-emerald-600 px-3 py-0.5 text-xs font-bold text-white">
                      SUA VEZ
                    </span>
                  )}
                  {me.finishPosition && (
                    <span className="rounded-full bg-emerald-600 px-3 py-0.5 text-xs font-bold text-white">
                      Bateu em {me.finishPosition}º
                    </span>
                  )}
                </div>

                {gameState.status === 'playing' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-300 mr-1">
                      {isMyTurn ? playValidation.hint : 'Aguardando outro jogador...'}
                    </span>

                    <button
                      type="button"
                      disabled={submitting || !playValidation.canPlay}
                      onClick={() => void handlePlaySelected()}
                      className="inline-flex items-center rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      Jogar ({selectedCardIds.length})
                    </button>

                    <button
                      type="button"
                      disabled={submitting || !isMyTurn || !gameState.tablePlay || isTableClearing}
                      onClick={() => void sendAction({ action: 'pass' })}
                      className="inline-flex items-center rounded-lg bg-slate-700 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-40"
                    >
                      Passar
                    </button>
                  </div>
                )}
              </div>

              {gameState.myHand.length > 0 ? (
                <div className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2 pt-3 pb-1">
                  {gameState.myHand.map((card) => {
                    const received = gameState.myReceivedCards?.[card.id];
                    return (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        size="md"
                        selected={selectedCardIds.includes(card.id)}
                        flyingOut={flyingCardIds.includes(card.id)}
                        receivedFromRole={received?.fromRole}
                        receivedFromName={received?.fromName}
                        onClick={
                          isMyTurn ||
                          (gameState.status === 'exchange' &&
                            Boolean(gameState.myPendingExchange) &&
                            !gameState.myPendingExchange?.mandatory)
                            ? () => toggleCardSelection(card.id)
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              ) : (
                <p className="py-4 text-center text-sm text-emerald-300">
                  Você já terminou suas cartas nesta rodada!
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}

function OpponentSeat({
  player,
  isTurn,
}: {
  player: PublicPlayer;
  isTurn: boolean;
}) {
  const miniBacks = Math.min(player.handCount, 5);

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl border px-3.5 py-2.5 min-w-[170px] transition ${
        isTurn
          ? 'border-amber-400 bg-amber-500/15 shadow-md shadow-amber-400/20'
          : 'border-white/10 bg-black/40'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-sm text-white truncate flex items-center gap-1">
          {player.isBot && <Bot className="h-3.5 w-3.5 text-sky-400 shrink-0" />}
          {player.name}
        </span>
        <span className="text-xs font-mono text-slate-300">{player.score}p</span>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <RoleBadge role={player.role} />
        {player.finishPosition ? (
          <span className="text-[11px] font-bold text-white">
            {player.finishPosition}º
          </span>
        ) : player.hasPassed ? (
          <span className="text-[11px] font-semibold text-rose-300">Passou</span>
        ) : isTurn ? (
          <span className="text-[11px] font-bold text-amber-300 animate-pulse">
            Jogando...
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <div className="flex -space-x-4">
          {Array.from({ length: miniBacks }).map((_, i) => (
            <PlayingCard key={i} faceDown size="xs" />
          ))}
        </div>
        <span className="text-xs font-semibold text-slate-300">
          {player.handCount} {player.handCount === 1 ? 'carta' : 'cartas'}
        </span>
      </div>
    </div>
  );
}
