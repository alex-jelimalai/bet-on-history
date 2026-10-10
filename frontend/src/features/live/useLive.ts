import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useLiveSeason } from '../../api/queries';
import type { LiveBoard, LiveStrategy, Meta, Signal } from '../../api/types';
import { msgs } from '../../i18n';
import { money, odds, shortDay, timeLocal } from '../../lib/format';
import { teamPick, triggerText } from '../../lib/text';
import type { ToastInput } from '../../components/Toasts';

const HOUR = 3600000;
export const DAY = 24 * HOUR;

/* A note keeps the signal rather than its wording, so it reads in whatever
   language is chosen when the panel opens. */
export interface Note { id: number; sigId: string; sig: Signal; missed: boolean; strat: string; ts: number; read: boolean }

export function alertText(meta: Meta, sig: Signal, missed: boolean, strat: string): { title: string; body: string; sub: string } {
  const L = msgs().live, g = sig.game;
  const fixture = msgs().results.vs(g.home.name, g.away.name);
  return {
    title: missed ? L.missedAlert(fixture) : L.betAlert(fixture),
    body: L.alertBody(teamPick(sig.team.name, sig.pattern.bet), odds(sig.odds), money(sig.stake), shortDay(g.kickoff) + ' ' + timeLocal(g.kickoff)),
    sub: (strat ? strat + ', ' : '') + triggerText(meta, sig.team.name, sig.pattern)
  };
}

/* Everything the live tab and the header share: the demo clock, the board at
   that clock, and the notifications raised from it. Alerts are raised
   client-side the way the mockup's tick() did, because only the client knows
   which alerts it has already shown. */
export function useLive(meta: Meta, toast: (t: ToastInput) => void) {
  const qc = useQueryClient();
  const season = useLiveSeason();
  const demoClock = season.data ? season.data.demoClock : true;
  const [clock, setClockState] = useState(() => Date.now());
  const [lead, setLead] = useState(3 * HOUR);
  const [notes, setNotes] = useState<Note[]>([]);
  const [desktop, setDesktop] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [pulse, setPulse] = useState(0);
  const notified = useRef<Set<string>>(new Set());
  const seeded = useRef(false);
  const noteSeq = useRef(0);
  const lastProcessed = useRef<string>('');

  const strategies = useQuery({ queryKey: ['live-strategies'], queryFn: api.liveStrategies });
  const hasStrategies = (strategies.data?.length ?? 0) > 0;

  /* Without a demo clock the server keeps its own time, so the client only
     tracks it for display and countdowns. */
  const setClock = useCallback((t: number) => setClockState(demoClock ? t : Date.now()), [demoClock]);

  const board = useQuery({
    queryKey: ['board', clock, lead],
    queryFn: () => api.board(clock, lead),
    enabled: hasStrategies,
    placeholderData: keepPreviousData
  });

  const stratName = useCallback((id: number) => {
    const s = (strategies.data ?? []).find((x: LiveStrategy) => x.id === id);
    return s ? s.name : '';
  }, [strategies.data]);

  /* Raise an alert the first time each signal's window opens. A signal whose
     game already kicked off (the demo clock jumped past it) is still logged,
     marked as missed, so fast-forwarding never silently swallows one. */
  const tick = useCallback((b: LiveBoard, at: number) => {
    let fresh = 0;
    const add: Note[] = [];
    /* Strategies outlive the page but notifications do not. On the first
       board after a load, alerts whose moment has passed are recorded as
       seen without a note, so a reload does not replay them as missed; only
       those still due are raised again. */
    if (!seeded.current) {
      seeded.current = true;
      b.signals.forEach((sig: Signal) => {
        if (sig.state !== 'due' && Date.parse(sig.notifyAt) <= at) notified.current.add(sig.id);
      });
    }
    b.signals.forEach((sig: Signal) => {
      if (Date.parse(sig.notifyAt) > at || notified.current.has(sig.id)) return;
      notified.current.add(sig.id);
      const missed = sig.state !== 'due';
      const strat = stratName(sig.strategyId);
      const { title, body } = alertText(meta, sig, missed, strat);
      add.push({ id: ++noteSeq.current, sigId: sig.id, sig, missed, strat, ts: at, read: false });
      if (!missed) {
        fresh++;
        toast({ title, body, sig: sig.id });
        if (desktop && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try { new Notification(title, { body }); } catch { /* some browsers only allow this from a service worker */ }
        }
      }
    });
    if (add.length) setNotes((list) => add.reverse().concat(list));
    if (fresh) setPulse((p) => p + 1);
  }, [desktop, meta, stratName, toast]);

  useEffect(() => {
    if (!board.data || board.isPlaceholderData) return;
    const key = board.data.clock + '|' + lead + '|' + board.dataUpdatedAt;
    if (lastProcessed.current === key) return;
    lastProcessed.current = key;
    tick(board.data, clock);
  }, [board.data, board.isPlaceholderData, board.dataUpdatedAt, clock, lead, tick]);

  /* The clock also runs in real time, so a page left open keeps counting
     down to kick-off and raises alerts on its own. */
  useEffect(() => {
    let lastReal = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const step = now - lastReal;
      lastReal = now;
      setClockState((c) => (demoClock ? c + step : now));
    }, 30000);
    return () => clearInterval(id);
  }, [demoClock]);

  const refresh = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['live-strategies'] });
    qc.invalidateQueries({ queryKey: ['board'] });
  }, [qc]);

  const signals = board.data?.signals ?? [];
  const marks = board.data?.marks ?? {};
  const unread = notes.filter((n) => !n.read).length;
  const due = hasStrategies ? signals.filter((s) => s.state === 'due' && !marks[s.id]).length : 0;

  return {
    season: season.data, demoClock, clock, setClock, lead, setLead,
    strategies: strategies.data ?? [], hasStrategies, board: hasStrategies ? board.data : undefined,
    notes, setNotes, unread, due, desktop, setDesktop, flash, setFlash, pulse, refresh, stratName
  };
}

export type LiveController = ReturnType<typeof useLive>;
