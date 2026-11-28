import { NextResponse } from 'next/server';
import { RoomServiceClient } from 'livekit-server-sdk';
import {
  TRUST_COOKIE,
  TRUST_MAX_AGE,
  forgetDevice,
  isTrustedDevice,
  readTrustCookie,
  trustDevice,
} from '@/lib/trust';

export const revalidate = 0;

// Is this device trusted?
export async function GET(req: Request) {
  const trusted = await isTrustedDevice(req.headers.get('cookie'));
  return NextResponse.json({ trusted }, { headers: { 'Cache-Control': 'no-store' } });
}

// Trust this device. Only works during a call where Jarvis says Eli typed his passphrase:
// we ask LiveKit directly, so the button can't be faked.
export async function POST(req: Request) {
  const { room, identity, name } = (await req.json().catch(() => ({}))) as {
    room?: string;
    identity?: string;
    name?: string;
  };
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!room || !identity || !url || !key || !secret) {
    return new NextResponse('Missing details', { status: 400 });
  }
  try {
    const svc = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret);
    const people = await svc.listParticipants(room);
    const callerHere = people.some((p) => p.identity === identity);
    const unlocked = people.some((p) => p.attributes?.jarvis_unlocked === '1');
    if (!callerHere || !unlocked) {
      return new NextResponse('Unlock private mode first (type your passphrase)', { status: 403 });
    }
  } catch (e) {
    console.error('Trust check failed:', e);
    return new NextResponse('Could not check with Jarvis, try again', { status: 503 });
  }
  const id = await trustDevice(name || 'Eli phone');
  if (!id) return new NextResponse('Could not save, try again', { status: 503 });
  const res = NextResponse.json({ trusted: true });
  res.cookies.set(TRUST_COOKIE, id, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: TRUST_MAX_AGE,
  });
  return res;
}

// Forget this device: Jarvis goes back to asking for the passphrase here.
export async function DELETE(req: Request) {
  const id = readTrustCookie(req.headers.get('cookie'));
  if (id) await forgetDevice(id).catch(() => {});
  const res = NextResponse.json({ trusted: false });
  res.cookies.set(TRUST_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
