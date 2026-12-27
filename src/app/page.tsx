'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  AlertTriangle,
} from 'lucide-react';
import { GAME_CATALOG } from '@/games/registry';
import {
  getOrCreatePlayerId,
  getOrCreatePlayerSecret,
  getSavedPlayerName,
  savePlayerName,
} from '@/lib/playerIdentity';

interface RoomSummary {
  code: string;
  gameType: string;
  status: string;
  roundNumber: number;
  playerCount: number;
  hostId: string;
  hostName: string;
}

const STATUS_LABELS: Record<string, string> = {
  lobby: 'Aguardando jogadores',
  exchange: 'Troca de cartas',
  playing: 'Em andamento',
  round_end: 'Fim de rodada',
};

export default function HomePage() {
  const router = useRouter();
  const [playerId, setPlayerId] = useState('');
  const [playerSecret, setPlayerSecret] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPlayerId(getOrCreatePlayerId());
    setPlayerSecret(getOrCreatePlayerSecret());
    setPlayerName(getSavedPlayerName() || 'Jogador');
    void fetchRooms();
  }, []);

  async function fetchRooms() {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      const data = (await res.json()) as {
        rooms?: RoomSummary[];
        dbConfigured?: boolean;
      };
      setRooms(data.rooms ?? []);
      setDbConfigured(data.dbConfigured !== false);
    } catch {
      // ignore transient error
    } finally {
      setLoadingRooms(false);
    }
  }

  async function handleCreateRoom() {
    const cleanName = playerName.trim();
    if (!cleanName) {
      setError('Digite seu apelido antes de criar uma sala.');
      return;
    }
    setError(null);
    setCreating(true);
    savePlayerName(cleanName);

    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostId: playerId,
          hostSecret: playerSecret,
          hostName: cleanName,
          gameType: 'presidente',
        }),
      });
      const data = (await res.json()) as { code?: string; error?: string };
      if (!res.ok || !data.code) {
        throw new Error(data.error ?? 'Não foi possível criar a sala.');
      }
      router.push(`/sala/${data.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar sala.');
      setCreating(false);
    }
  }

  function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = playerName.trim();
    const code = joinCode.trim().toUpperCase();
    if (!cleanName) {
      setError('Digite seu apelido antes de entrar em uma sala.');
      return;
    }
    if (!code) {
      setError('Digite o código da sala.');
      return;
    }
    savePlayerName(cleanName);
    router.push(`/sala/${code}`);
  }

  async function handleCloseRoom(code: string) {
    try {
      await fetch(`/api/rooms/${code}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close_room', playerId, playerSecret }),
      });
      await fetchRooms();
    } catch {
      // ignore
    }
  }

  return (
    <main className="min-h-screen felt-table text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col gap-6 rounded-2xl border border-emerald-700/40 bg-black/35 p-6 backdrop-blur-md md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative flex h-16 w-12 items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/cards/backs/red.svg"
                alt="Baralho costa vermelha"
                className="h-16 w-11 rounded object-contain -rotate-6 card-shadow"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/cards/fronts/spades/king of spades.svg"
                alt="Rei de Espadas"
                className="absolute left-4 h-16 w-11 rounded bg-white object-contain rotate-6 card-shadow"
              />
            </div>
            <div className="pl-3">
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Jogos de Baralho
              </h1>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:min-w-[260px]">
            <label className="text-xs font-semibold uppercase tracking-wider text-white">
              Seu Apelido na Mesa
            </label>
            <input
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => {
                setPlayerName(e.target.value);
                savePlayerName(e.target.value);
              }}
              placeholder="Ex: Edwin"
              className="rounded-xl border border-emerald-600/50 bg-black/50 px-4 py-2.5 text-sm font-medium text-white placeholder-slate-400 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
            />
          </div>
        </header>

        {!dbConfigured && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-200">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
            <span>
              <strong>Banco de dados não conectado:</strong> defina a variável{' '}
              <code>DATABASE_URL</code> (Neon Postgres) nas configurações do projeto na Vercel.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {/* Games Catalog */}
        <section className="mt-8">
          <div className="text-lg font-bold text-white">
            <h2>Escolha o Jogo</h2>
          </div>

          <div className="mt-4 grid gap-5 max-w-2xl">
            {GAME_CATALOG.map((game) => {
              const isAvailable = game.status === 'available';
              return (
                <div
                  key={game.id}
                  className={`flex flex-col justify-between rounded-2xl border p-6 backdrop-blur-sm transition ${
                    isAvailable
                      ? 'border-amber-400/50 bg-black/40 shadow-lg shadow-black/30'
                      : 'border-white/10 bg-black/25 opacity-70'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-bold text-white">
                        {game.name}
                      </span>
                      <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                        {game.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-200">
                      {game.minPlayers === game.maxPlayers
                        ? `${game.minPlayers} jogadores`
                        : `${game.minPlayers} a ${game.maxPlayers} jogadores`}{' '}
                      • {game.subtitle}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-300">
                      {game.description}
                    </p>

                    {game.id === 'presidente' && (
                      <div className="mt-4 rounded-xl border border-white/10 bg-black/35 p-3.5 max-h-40 overflow-y-auto">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                          Regras do Presidente
                        </h3>
                        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                          <li>
                            • <strong>Mínimo 4 jogadores</strong> (4 a 8 na mesa), baralho completo
                            de <strong>52 cartas</strong> (sem Coringa). Se não dividir igual, as
                            cartas sobressalentes ficam fora da rodada.
                          </li>
                          <li>
                            • <strong>Ordem de força:</strong> A &lt; 2 &lt; 3 &lt; 4 &lt; 5 &lt;
                            6 &lt; 7 &lt; 8 &lt; 9 &lt; 10 &lt; J &lt; Q &lt; <strong>K</strong> (K
                            é a mais forte).
                          </li>
                          <li>
                            • <strong>Abertura de mesa:</strong> jogue 1 carta, dupla, tripla ou
                            quadra de mesmo valor. Os próximos só podem jogar a{' '}
                            <strong>mesma quantidade</strong> com valor maior, ou passar.
                          </li>
                          <li>
                            • Quem jogar <strong>K</strong> (ou vencer a volta) fecha a mesa e abre
                            a próxima.
                          </li>
                          <li>
                            • <strong>Cargos (Rodada 2+):</strong> 1º Presidente, 2º
                            Vice-Presidente, penúltimo Vice-Contribuidor, último Contribuidor.
                          </li>
                          <li>
                            • <strong>Trocas:</strong> Contribuidor confirma a doação de suas{' '}
                            <strong>2 melhores</strong> ao Presidente (que devolve 2 à escolha);
                            Vice-Contribuidor confirma sua <strong>1 melhor</strong> ao
                            Vice-Presidente (que devolve 1 à escolha).
                          </li>
                        </ul>
                      </div>
                    )}
                  </div>

                  {isAvailable ? (
                    <div className="mt-5 flex flex-col gap-2.5">
                      <button
                        type="button"
                        disabled={creating}
                        onClick={handleCreateRoom}
                        className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {creating ? 'Criando sala...' : 'Criar Nova Sala'}
                      </button>

                      <form onSubmit={handleJoinByCode} className="flex gap-2">
                        <input
                          type="text"
                          maxLength={8}
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                          placeholder="Código (ex: A7K9M2)"
                          className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm uppercase tracking-wider text-white placeholder-slate-400 outline-none focus:border-emerald-500"
                        />
                        <button
                          type="submit"
                          className="inline-flex shrink-0 items-center rounded-lg bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-600"
                        >
                          Entrar
                        </button>
                      </form>
                    </div>
                  ) : (
                    <div className="mt-5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-center text-xs font-medium text-slate-400">
                      Disponível em próximas atualizações
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent Rooms */}
        <section className="mt-8">
          <div className="rounded-2xl border border-white/10 bg-black/35 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-white">
                <Users className="h-5 w-5 text-emerald-400" />
                <h3>Salas Recentes</h3>
              </div>
              <button
                type="button"
                onClick={() => void fetchRooms()}
                className="inline-flex items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600"
              >
                {loadingRooms ? 'Atualizando...' : 'Atualizar'}
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {rooms.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                  Nenhuma sala criada ainda. Clique em <strong>Criar Nova Sala</strong> para começar!
                </p>
              ) : (
                rooms.map((room) => (
                  <div
                    key={room.code}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-4 py-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold tracking-wider text-white">
                          {room.code}
                        </span>
                        <span className="rounded-full bg-slate-700 px-2.5 py-0.5 text-xs text-white">
                          {STATUS_LABELS[room.status] ?? room.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-300">
                        Anfitrião: {room.hostName} • {room.playerCount} jogador(es) • Rodada{' '}
                        {room.roundNumber}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {room.hostId === playerId && (
                        <button
                          type="button"
                          onClick={() => void handleCloseRoom(room.code)}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Fechar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (playerName.trim()) savePlayerName(playerName.trim());
                          router.push(`/sala/${room.code}`);
                        }}
                        className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Abrir
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
