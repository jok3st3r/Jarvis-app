import { NextResponse } from 'next/server';
import { RoomServiceClient } from 'livekit-server-sdk';
import { redis } from '@/lib/redis';

// Starts Jarvis's 6 AM morning text. Vercel calls this every morning (see "schedules" in vercel.json).
// It opens an empty LiveKit room carrying today's date; Jarvis joins it, sends the text and leaves
// ("the 6 AM morning text" in jarvis-voice's agent.py).
//
// There's no login here because a timer can't sign in. That's safe: all anyone can do is ask for the one
// text that's already due today, and Jarvis only sends it once per date.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ZONE = 'America/Los_Angeles';
const TRIES = 3;

function pacificNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

function reply(result: string, status = 200) {
  console.log(`Morning text: ${result}`);
  return NextResponse.json({ result }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET() {
  const { day, hour } = pacificNow();
  // Same window as texting/morning_text.py in jarvis-voice: a "morning" text past 11 helps nobody.
  if (hour < 6 || hour >= 11) return reply('not morning-text time');

  // Jarvis marks the date when he takes the job, so the backup run doesn't wake him up for nothing.
  // If this check fails, ask him anyway: he checks the same mark himself.
  try {
    if (await redis(['GET', `jarvis:morning-text:${day}`])) return reply('already sent today');
  } catch (error) {
    console.error('Morning text: could not check the sent mark', error);
  }

  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    return reply('LiveKit keys are missing', 500);
  }
  const rooms = new RoomServiceClient(
    LIVEKIT_URL.replace(/^ws/, 'http'),
    LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET
  );

  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      await rooms.createRoom({
        name: `morning-text-${day}`,
        metadata: JSON.stringify({ morning_text: day }),
        emptyTimeout: 120,
      });
      return reply('asked Jarvis');
    } catch (error) {
      console.error(`Morning text: try ${attempt} failed`, error);
      if (attempt < TRIES) await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
  return reply('could not reach LiveKit', 502);
}
