'use client';

import { useEffect, useState } from 'react';
import { useLocalParticipant, useRoomContext, useVoiceAssistant } from '@livekit/components-react';

// "Trust this phone" shows up once Eli has unlocked private mode in a call. On a trusted phone,
// Jarvis starts every call already unlocked; "Forget" undoes it.
export function TrustPhone() {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const { agentAttributes } = useVoiceAssistant();
  const unlocked = agentAttributes?.jarvis_unlocked === '1';
  const [trusted, setTrusted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    fetch('/api/trust', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setTrusted(Boolean(d.trusted)))
      .catch(() => setTrusted(false));
  }, []);

  const trust = async () => {
    setBusy(true);
    setNote('');
    try {
      const r = await fetch('/api/trust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: room.name,
          identity: localParticipant.identity,
          name: navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Phone',
        }),
      });
      if (r.ok) setTrusted(true);
      else setNote(await r.text());
    } catch {
      setNote('Could not save, try again');
    } finally {
      setBusy(false);
    }
  };

  const forget = async () => {
    if (!window.confirm('Forget this phone? Jarvis will ask for your passphrase here again.')) return;
    setBusy(true);
    try {
      await fetch('/api/trust', { method: 'DELETE' });
      setTrusted(false);
    } finally {
      setBusy(false);
    }
  };

  if (trusted === null) return null;
  if (!trusted && !unlocked) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-36 z-[56] flex justify-center px-4">
      <div className="bg-card/90 border-border pointer-events-auto flex items-center gap-2 rounded-full border px-3 py-1 text-xs shadow-md backdrop-blur">
        {trusted ? (
          <>
            <span>🔓 Trusted phone</span>
            <button className="text-muted-foreground underline" onClick={forget} disabled={busy}>
              Forget
            </button>
          </>
        ) : (
          <button className="font-medium" onClick={trust} disabled={busy}>
            {busy ? 'Saving…' : '🔒 Trust this phone (stay unlocked here)'}
          </button>
        )}
        {note && <span className="text-destructive">{note}</span>}
      </div>
    </div>
  );
}
