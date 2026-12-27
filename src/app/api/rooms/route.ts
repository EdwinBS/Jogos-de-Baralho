import { NextResponse } from 'next/server';
import { createInitialState } from '@/games/presidente/engine';
import { createRoom, listRecentRooms } from '@/lib/db';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ rooms: [], dbConfigured: false });
  }
  try {
    const rooms = await listRecentRooms();
    return NextResponse.json({ rooms, dbConfigured: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao listar salas';
    return NextResponse.json({ rooms: [], dbConfigured: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      hostId?: string;
      hostSecret?: string;
      hostName?: string;
      gameType?: string;
    };

    if (!body.hostId || !body.hostName?.trim()) {
      return NextResponse.json(
        { error: 'Informe seu nome para criar a sala.' },
        { status: 400 }
      );
    }

    const code = generateRoomCode();
    const state = createInitialState(
      code,
      body.hostId,
      body.hostName.trim(),
      body.hostSecret
    );
    await createRoom(state);

    return NextResponse.json({ code, state });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao criar sala';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
