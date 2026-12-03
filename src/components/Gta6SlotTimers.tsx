"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface SlotPassHolder {
  id?: string;
  name?: string;
  partnerName?: string;
  passType?: string;
  slotDate?: string;
  slotNumber?: string | number;
  ps5Allotted?: string;
  checkedIn?: boolean;
}

interface Gta6SlotTimersProps {
  passholders?: SlotPassHolder[];
  userEmail?: string;
  userName?: string;
}

export type DayKey = 'day1' | 'day2' | 'day3';

export interface ScheduleEntry {
  id: string;
  dayKey: DayKey;
  slotDate: string;
  kind: 'slot' | 'break';
  slotNumber?: number;
  blockLabel: string;
  label: string;
  startTime: string;
  endTime: string;
  durationMin: number;
  activeStations: 2 | 4;
  note?: string;
}

interface StationTimer {
  id: string;
  label: string;
  playerNote: string;
  durationSec: number;
  remainingSec: number;
  running: boolean;
  lastTickMs: number | null;
}

type RawSlotRow = readonly [
  id: string,
  kind: 'slot' | 'break',
  blockLabel: string,
  label: string,
  startTime: string,
  endTime: string,
  slotNumber?: number,
  activeStations?: 2 | 4,
  note?: string,
];

const STORAGE_KEY = 'vrgc_gta6_ps5_timers_v2';
const LIVE_TIMER_DOC = doc(db, 'samvitya_ps5_timers', 'live');

const DAY_OPTIONS: Array<{ key: DayKey; label: string; date: string }> = [
  { key: 'day1', label: 'Day 1 • Dec 4', date: '04-12-2026' },
  { key: 'day2', label: 'Day 2 • Dec 5', date: '05-12-2026' },
  { key: 'day3', label: 'Day 3 • Dec 6', date: '06-12-2026' },
];

function buildDaySchedule(dayKey: DayKey, slotDate: string, rows: RawSlotRow[]): ScheduleEntry[] {
  return rows.map(([id, kind, blockLabel, label, startTime, endTime, slotNumber, activeStations, note]) => ({
    id,
    dayKey,
    slotDate,
    kind,
    slotNumber,
    blockLabel,
    label,
    startTime,
    endTime,
    durationMin: kind === 'break' ? 30 : 40,
    activeStations: activeStations ?? 4,
    note,
  }));
}

const MASTER_SCHEDULE: ScheduleEntry[] = [
  ...buildDaySchedule('day1', '04-12-2026', [
    ['d1-s1', 'slot', 'Block 1', 'Slot 1', '10:00 AM', '10:40 AM', 1],
    ['d1-s2', 'slot', 'Block 1', 'Slot 2', '10:42 AM', '11:22 AM', 2],
    ['d1-s3', 'slot', 'Block 1', 'Slot 3', '11:24 AM', '12:04 PM', 3],
    ['d1-s4', 'slot', 'Block 1', 'Slot 4', '12:06 PM', '12:46 PM', 4],
    ['d1-s5', 'slot', 'Block 1', 'Slot 5', '12:48 PM', '1:28 PM', 5],
    ['d1-b1', 'break', 'Break 1', 'BREAK 1 (30m)', '1:28 PM', '1:58 PM', undefined, 4, 'Cooldown & reset before Block 2'],
    ['d1-s6', 'slot', 'Block 2', 'Slot 6', '1:58 PM', '2:38 PM', 6],
    ['d1-s7', 'slot', 'Block 2', 'Slot 7', '2:40 PM', '3:20 PM', 7],
    ['d1-s8', 'slot', 'Block 2', 'Slot 8', '3:22 PM', '4:02 PM', 8],
    ['d1-s9', 'slot', 'Block 2', 'Slot 9', '4:04 PM', '4:44 PM', 9],
    ['d1-s10', 'slot', 'Block 2', 'Slot 10', '4:46 PM', '5:26 PM', 10],
    ['d1-b2', 'break', 'Break 2', 'BREAK 2 (30m)', '5:26 PM', '5:56 PM', undefined, 4, 'Cooldown & reset before Block 3'],
    ['d1-s11', 'slot', 'Block 3', 'Slot 11', '5:56 PM', '6:36 PM', 11],
    ['d1-s12', 'slot', 'Block 3', 'Slot 12', '6:38 PM', '7:18 PM', 12],
    ['d1-s13', 'slot', 'Block 3', 'Slot 13', '7:20 PM', '8:00 PM', 13],
    ['d1-s14', 'slot', 'Block 3', 'Slot 14', '8:02 PM', '8:42 PM', 14],
  ]),
  ...buildDaySchedule('day2', '05-12-2026', [
    ['d2-s1', 'slot', 'Block 1', 'Slot 1', '7:00 AM', '7:40 AM', 1],
    ['d2-s2', 'slot', 'Block 1', 'Slot 2', '7:42 AM', '8:22 AM', 2],
    ['d2-s3', 'slot', 'Block 1', 'Slot 3', '8:24 AM', '9:04 AM', 3],
    ['d2-s4', 'slot', 'Block 1', 'Slot 4', '9:06 AM', '9:46 AM', 4],
    ['d2-s5', 'slot', 'Block 1', 'Slot 5', '9:48 AM', '10:28 AM', 5],
    ['d2-b1', 'break', 'Break 1', 'BREAK 1 (30m)', '10:28 AM', '10:58 AM', undefined, 4, 'Cooldown & reset before Block 2'],
    ['d2-s6', 'slot', 'Block 2', 'Slot 6', '10:58 AM', '11:38 AM', 6],
    ['d2-s7', 'slot', 'Block 2', 'Slot 7', '11:40 AM', '12:20 PM', 7],
    ['d2-s8', 'slot', 'Block 2', 'Slot 8', '12:22 PM', '1:02 PM', 8],
    ['d2-s9', 'slot', 'Block 2', 'Slot 9', '1:04 PM', '1:44 PM', 9],
    ['d2-s10', 'slot', 'Block 2', 'Slot 10', '1:46 PM', '2:26 PM', 10],
    ['d2-b2', 'break', 'Break 2', 'BREAK 2 (30m)', '2:26 PM', '2:56 PM', undefined, 4, 'Cooldown & reset before Block 3'],
    ['d2-s11', 'slot', 'Block 3', 'Slot 11', '2:56 PM', '3:36 PM', 11],
    ['d2-s12', 'slot', 'Block 3', 'Slot 12', '3:38 PM', '4:18 PM', 12],
    ['d2-s13', 'slot', 'Block 3', 'Slot 13', '4:20 PM', '5:00 PM', 13],
    ['d2-s14', 'slot', 'Block 3', 'Slot 14', '5:02 PM', '5:42 PM', 14],
    ['d2-b3', 'break', 'Break 3', 'BREAK 3 (30m)', '5:42 PM', '6:12 PM', undefined, 4, 'Cooldown & reset before Block 4'],
    ['d2-s15', 'slot', 'Block 4', 'Slot 15', '6:12 PM', '6:52 PM', 15],
    ['d2-s16', 'slot', 'Block 4', 'Slot 16', '6:54 PM', '7:34 PM', 16],
    ['d2-s17', 'slot', 'Block 4', 'Slot 17', '7:36 PM', '8:16 PM', 17],
    ['d2-s18', 'slot', 'Block 4', 'Slot 18', '8:18 PM', '8:58 PM', 18],
  ]),
  ...buildDaySchedule('day3', '06-12-2026', [
    ['d3-s1', 'slot', 'Block 1', 'Slot 1', '7:00 AM', '7:40 AM', 1],
    ['d3-s2', 'slot', 'Block 1', 'Slot 2', '7:42 AM', '8:22 AM', 2],
    ['d3-s3', 'slot', 'Block 1', 'Slot 3', '8:24 AM', '9:04 AM', 3],
    ['d3-s4', 'slot', 'Block 1', 'Slot 4', '9:06 AM', '9:46 AM', 4],
    ['d3-s5', 'slot', 'Block 1', 'Slot 5', '9:48 AM', '10:28 AM', 5],
    ['d3-b1', 'break', 'Break 1', 'BREAK 1 (30m)', '10:28 AM', '10:58 AM', undefined, 4, 'Cooldown & reset before Block 2'],
    ['d3-s6', 'slot', 'Block 2', 'Slot 6', '10:58 AM', '11:38 AM', 6],
    ['d3-s7', 'slot', 'Block 2', 'Slot 7', '11:40 AM', '12:20 PM', 7],
    ['d3-s8', 'slot', 'Block 2', 'Slot 8', '12:22 PM', '1:02 PM', 8],
    ['d3-s9', 'slot', 'Block 2', 'Slot 9', '1:04 PM', '1:44 PM', 9],
    ['d3-s10', 'slot', 'Block 2', 'Slot 10', '1:46 PM', '2:26 PM', 10],
    ['d3-b2', 'break', 'Break 2', 'BREAK 2 (30m)', '2:26 PM', '2:56 PM', undefined, 4, 'Cooldown & reset before Block 3'],
    ['d3-s11', 'slot', 'Block 3', 'Slot 11', '2:56 PM', '3:36 PM', 11],
    ['d3-s12', 'slot', 'Block 3', 'Slot 12', '3:38 PM', '4:18 PM', 12],
    ['d3-s13', 'slot', 'Block 3', 'Slot 13', '4:20 PM', '5:00 PM', 13],
    ['d3-s14', 'slot', 'Block 3', 'Slot 14', '5:02 PM', '5:42 PM', 14],
    ['d3-s15', 'slot', 'Block 3', 'Slot 15', '5:44 PM', '6:24 PM', 15],
    ['d3-b3', 'break', 'Break 3', 'BREAK 3 (30m)', '6:24 PM', '6:54 PM', undefined, 4, 'PS5 #3 & #4 packed & returned before 7:00 PM'],
    ['d3-s16', 'slot', 'Block 4', 'Slot 16', '6:54 PM', '7:34 PM', 16, 2, 'PS5 #1 & #2 only'],
    ['d3-s17', 'slot', 'Block 4', 'Slot 17', '7:36 PM', '8:16 PM', 17, 2, 'PS5 #1 & #2 only'],
    ['d3-s18', 'slot', 'Block 4', 'Slot 18', '8:18 PM', '8:58 PM', 18, 2, 'PS5 #1 & #2 only'],
  ]),
];

const DEFAULT_STATIONS: StationTimer[] = [1, 2, 3, 4].map((n) => ({
  id: `ps5-${n}`,
  label: `PS5 #${n}`,
  playerNote: '',
  durationSec: 40 * 60,
  remainingSec: 40 * 60,
  running: false,
  lastTickMs: null,
}));

const STATION_PRESETS = [
  { label: '40m Slot', min: 40 },
  { label: '80m Double', min: 80 },
  { label: '2m Handover', min: 2 },
  { label: '30m Break', min: 30 },
];

function parseTimeToSecOfDay(timeStr: string): number {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'AM' && hours === 12) hours = 0;
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  return (hours * 60 + mins) * 60;
}

function getTodayDateString(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  return `${dd}-${mm}-${yyyy}`;
}

function detectInitialScheduleId(): { dayKey: DayKey; slotId: string } {
  const today = getTodayDateString();
  const matchedDay = DAY_OPTIONS.find((d) => d.date === today)?.key ?? 'day1';
  const now = new Date();
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const dayEntries = MASTER_SCHEDULE.filter((e) => e.dayKey === matchedDay);
  const active = dayEntries.find((e) => {
    const start = parseTimeToSecOfDay(e.startTime);
    const end = parseTimeToSecOfDay(e.endTime);
    return nowSec >= start && nowSec <= end;
  });
  if (active) return { dayKey: matchedDay, slotId: active.id };
  const upcoming = dayEntries.find((e) => parseTimeToSecOfDay(e.startTime) > nowSec);
  return { dayKey: matchedDay, slotId: upcoming?.id ?? dayEntries[0].id };
}

function reconcileStations(rawStations: StationTimer[], nowMs: number): StationTimer[] {
  return rawStations.map((s) => {
    if (!s.running || !s.lastTickMs) return s;
    const elapsed = Math.min(s.remainingSec, Math.max(0, Math.floor((nowMs - s.lastTickMs) / 1000)));
    const nextRem = Math.max(0, s.remainingSec - elapsed);
    return {
      ...s,
      remainingSec: nextRem,
      running: nextRem > 0,
      lastTickMs: nextRem > 0 ? nowMs : null,
    };
  });
}

function formatMMSS(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function playBeepAlert() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.25, 0.5].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime + offset);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.2);
    });
  } catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}

function matchesSlotNumber(rawSlot: string | number | undefined, targetSlot: number): boolean {
  if (rawSlot === undefined || rawSlot === null) return false;
  const nums = String(rawSlot).match(/\d+/g);
  return nums ? nums.some((n) => parseInt(n, 10) === targetSlot) : false;
}

function formatStationAssignment(
  passholders: SlotPassHolder[],
  entry: ScheduleEntry,
  stationLabel: string
): string {
  if (entry.kind === 'break') return entry.note || 'Break / Console Cooldown';
  if (!entry.slotNumber) return '';
  const matches = passholders.filter(
    (p) =>
      (p.slotDate || '').trim() === entry.slotDate &&
      (p.ps5Allotted || '').trim().toUpperCase() === stationLabel.toUpperCase() &&
      matchesSlotNumber(p.slotNumber, entry.slotNumber!)
  );
  return matches
    .map((p) => {
      const players = p.partnerName ? `${p.name || 'Player'} + ${p.partnerName}` : p.name || 'Player';
      return p.passType ? `${players} (${p.passType})` : players;
    })
    .join(' | ');
}

export default function Gta6SlotTimers({
  passholders = [],
  userEmail = '',
  userName = '',
}: Gta6SlotTimersProps) {
  const initialDetect = useMemo(() => detectInitialScheduleId(), []);
  const [selectedDay, setSelectedDay] = useState<DayKey>(initialDetect.dayKey);
  const [selectedSlotId, setSelectedSlotId] = useState<string>(initialDetect.slotId);
  const [stations, setStations] = useState<StationTimer[]>(DEFAULT_STATIONS);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [now, setNow] = useState<Date>(() => new Date());
  const [hydrated, setHydrated] = useState(false);
  const [lastUpdatedBy, setLastUpdatedBy] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'synced' | 'offline'>('connecting');

  const stationsRef = useRef<StationTimer[]>(stations);
  stationsRef.current = stations;
  const noteSyncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const actorLabel = userName?.trim() || userEmail?.trim() || 'Club Member';

  const dayEntries = useMemo(
    () => MASTER_SCHEDULE.filter((e) => e.dayKey === selectedDay),
    [selectedDay]
  );

  const selectedIndex = useMemo(
    () => Math.max(0, dayEntries.findIndex((e) => e.id === selectedSlotId)),
    [dayEntries, selectedSlotId]
  );

  const selectedEntry = dayEntries[selectedIndex] ?? dayEntries[0];

  const pushSharedTimerState = useCallback(
    async (nextStations: StationTimer[], nextDay: DayKey, nextSlotId: string) => {
      try {
        await setDoc(
          LIVE_TIMER_DOC,
          {
            stations: nextStations,
            selectedDay: nextDay,
            selectedSlotId: nextSlotId,
            updatedAtMs: Date.now(),
            updatedBy: actorLabel,
          },
          { merge: true }
        );
        setSyncStatus('synced');
        setLastUpdatedBy(actorLabel);
      } catch {
        setSyncStatus('offline');
      }
    },
    [actorLabel]
  );

  // Restore localStorage fallback once, then subscribe to shared Firestore live timer
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          stations?: StationTimer[];
          selectedDay?: DayKey;
          selectedSlotId?: string;
        };
        if (parsed.selectedDay) setSelectedDay(parsed.selectedDay);
        if (parsed.selectedSlotId) setSelectedSlotId(parsed.selectedSlotId);
        if (Array.isArray(parsed.stations) && parsed.stations.length === 4) {
          setStations(reconcileStations(parsed.stations, Date.now()));
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setHydrated(true);
    }

    const unsubscribe = onSnapshot(
      LIVE_TIMER_DOC,
      (snap) => {
        setSyncStatus('synced');
        if (!snap.exists()) return;
        const data = snap.data() as {
          stations?: StationTimer[];
          selectedDay?: DayKey;
          selectedSlotId?: string;
          updatedBy?: string;
        };
        if (data.selectedDay) setSelectedDay(data.selectedDay);
        if (data.selectedSlotId) setSelectedSlotId(data.selectedSlotId);
        if (data.updatedBy) setLastUpdatedBy(data.updatedBy);
        if (Array.isArray(data.stations) && data.stations.length === 4) {
          setStations(reconcileStations(data.stations, Date.now()));
        }
      },
      () => setSyncStatus('offline')
    );

    return () => {
      unsubscribe();
      if (noteSyncTimeoutRef.current) clearTimeout(noteSyncTimeoutRef.current);
    };
  }, []);

  // Persist local fallback
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ stations, selectedDay, selectedSlotId })
      );
    } catch {
      // Ignore storage errors
    }
  }, [stations, selectedDay, selectedSlotId, hydrated]);

  // 1-second tick for both wall clock and active timers
  useEffect(() => {
    const interval = setInterval(() => {
      const nowDate = new Date();
      setNow(nowDate);
      const nowMs = nowDate.getTime();
      setStations((prev) => {
        let changed = false;
        let finishedAny = false;
        const next = prev.map((s) => {
          if (!s.running) return s;
          changed = true;
          const elapsed = s.lastTickMs ? Math.max(1, Math.floor((nowMs - s.lastTickMs) / 1000)) : 1;
          const nextRem = Math.max(0, s.remainingSec - elapsed);
          if (nextRem === 0 && s.remainingSec > 0) finishedAny = true;
          return {
            ...s,
            remainingSec: nextRem,
            running: nextRem > 0,
            lastTickMs: nextRem > 0 ? nowMs : null,
          };
        });
        if (finishedAny && soundEnabled) playBeepAlert();
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [soundEnabled]);

  const commitStations = (
    nextStations: StationTimer[],
    nextDay = selectedDay,
    nextSlotId = selectedSlotId,
    debounceSync = false
  ) => {
    setStations(nextStations);
    if (debounceSync) {
      if (noteSyncTimeoutRef.current) clearTimeout(noteSyncTimeoutRef.current);
      noteSyncTimeoutRef.current = setTimeout(() => {
        void pushSharedTimerState(nextStations, nextDay, nextSlotId);
      }, 450);
    } else {
      void pushSharedTimerState(nextStations, nextDay, nextSlotId);
    }
  };

  const handleDayChange = (dayKey: DayKey) => {
    setSelectedDay(dayKey);
    const first = MASTER_SCHEDULE.find((e) => e.dayKey === dayKey);
    const nextSlotId = first ? first.id : selectedSlotId;
    if (first) setSelectedSlotId(nextSlotId);
    void pushSharedTimerState(stationsRef.current, dayKey, nextSlotId);
  };

  const applyScheduleSlot = (entry: ScheduleEntry, mode: 'full' | 'sync_clock', autoStart: boolean) => {
    const nowMs = Date.now();
    const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const endSec = parseTimeToSecOfDay(entry.endTime);
    const fullSec = entry.durationMin * 60;
    const clockRemaining = endSec > nowSec ? Math.min(fullSec, endSec - nowSec) : fullSec;
    const targetSec = mode === 'sync_clock' ? clockRemaining : fullSec;

    const nextStations = stationsRef.current.map((s, idx) => {
      const isDisabled = idx >= entry.activeStations;
      const autoNote = isDisabled
        ? 'Console retired (Day 3 Block 4: PS5 #1 & #2 only)'
        : formatStationAssignment(passholders, entry, s.label);
      return {
        ...s,
        playerNote: autoNote,
        durationSec: fullSec,
        remainingSec: isDisabled ? 0 : targetSec,
        running: !isDisabled && autoStart && targetSec > 0,
        lastTickMs: !isDisabled && autoStart && targetSec > 0 ? nowMs : null,
      };
    });
    commitStations(nextStations, entry.dayKey, entry.id);
  };

  const handleDetectCurrentSlot = () => {
    const detected = detectInitialScheduleId();
    setSelectedDay(detected.dayKey);
    setSelectedSlotId(detected.slotId);
    const entry = MASTER_SCHEDULE.find((e) => e.id === detected.slotId);
    if (entry) applyScheduleSlot(entry, 'sync_clock', false);
  };

  const handleNextSlot = () => {
    if (selectedIndex + 1 < dayEntries.length) {
      const nextEntry = dayEntries[selectedIndex + 1];
      setSelectedSlotId(nextEntry.id);
      applyScheduleSlot(nextEntry, 'full', false);
    }
  };

  const updateStation = (
    id: string,
    updater: (s: StationTimer) => StationTimer,
    debounceSync = false
  ) => {
    const nextStations = stationsRef.current.map((s) => (s.id === id ? updater(s) : s));
    commitStations(nextStations, selectedDay, selectedSlotId, debounceSync);
  };

  const setPresetAll = (minutes: number, autoStart: boolean) => {
    const nowMs = Date.now();
    const sec = minutes * 60;
    const nextStations = stationsRef.current.map((s, idx) =>
      idx >= selectedEntry.activeStations
        ? s
        : {
            ...s,
            durationSec: sec,
            remainingSec: sec,
            running: autoStart,
            lastTickMs: autoStart ? nowMs : null,
          }
    );
    commitStations(nextStations);
  };

  const pauseAll = () => {
    const nextStations = stationsRef.current.map((s) => ({
      ...s,
      running: false,
      lastTickMs: null,
    }));
    commitStations(nextStations);
  };

  const nowSecOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const slotStartSec = parseTimeToSecOfDay(selectedEntry.startTime);
  const slotEndSec = parseTimeToSecOfDay(selectedEntry.endTime);
  const isLiveInSelectedWindow =
    getTodayDateString() === selectedEntry.slotDate &&
    nowSecOfDay >= slotStartSec &&
    nowSecOfDay <= slotEndSec;

  return (
    <div className="space-y-5">
      {/* Schedule Selector & Live Wall Clock */}
      <div className="bg-[#130822]/90 border border-rose-500/25 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white tracking-wide flex flex-wrap items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              Master Schedule Slot Timers
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  syncStatus === 'synced'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : syncStatus === 'offline'
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                      : 'bg-white/10 border-white/15 text-slate-300'
                }`}
              >
                {syncStatus === 'synced'
                  ? `Shared Live${lastUpdatedBy ? ` • ${lastUpdatedBy}` : ''}`
                  : syncStatus === 'offline'
                    ? 'Local Fallback'
                    : 'Syncing...'}
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Exact sheet timings (40m play • 2m handover • 30m breaks). Any club member can update &amp; sync live.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs font-mono text-amber-300 font-bold">
              NOW: {formatClock(now)}
            </div>
            <button
              type="button"
              onClick={handleDetectCurrentSlot}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30 transition cursor-pointer"
            >
              Auto-Detect Slot
            </button>
          </div>
        </div>

        {/* Day Pills + Slot Dropdown + Load Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-black/30 p-1 rounded-xl border border-white/10">
            {DAY_OPTIONS.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => handleDayChange(d.key)}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  selectedDay === d.key
                    ? 'bg-rose-500 text-white shadow'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <select
            value={selectedEntry.id}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedSlotId(nextId);
              const found = MASTER_SCHEDULE.find((item) => item.id === nextId);
              if (found) applyScheduleSlot(found, 'full', false);
            }}
            className="flex-1 min-w-[240px] bg-black/45 border border-white/15 rounded-xl px-3 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-rose-400"
          >
            {dayEntries.map((entry) => (
              <option key={entry.id} value={entry.id} className="bg-[#130822] text-white">
                {entry.blockLabel} • {entry.label} ({entry.startTime} - {entry.endTime})
                {entry.activeStations === 2 ? ' [PS5 #1-#2]' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => applyScheduleSlot(selectedEntry, 'full', true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-black uppercase tracking-wider hover:brightness-110 transition cursor-pointer"
          >
            Load &amp; Start ({selectedEntry.durationMin}m)
          </button>
          <button
            type="button"
            onClick={() => applyScheduleSlot(selectedEntry, 'sync_clock', true)}
            title="Set timer to exact remaining time until this slot's scheduled end time"
            className="px-3.5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold hover:bg-amber-500/30 transition cursor-pointer"
          >
            Sync to End ({selectedEntry.endTime})
          </button>
          <button
            type="button"
            disabled={selectedIndex + 1 >= dayEntries.length}
            onClick={handleNextSlot}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-slate-200 text-xs font-bold hover:bg-white/15 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next Slot →
          </button>
        </div>

        {/* Selected Slot Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/10 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-200">
            <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/30 text-rose-200 font-bold">
              {selectedEntry.slotDate}
            </span>
            <span className="font-bold text-white">
              {selectedEntry.blockLabel} — {selectedEntry.label}
            </span>
            <span className="text-amber-300 font-mono font-bold">
              {selectedEntry.startTime} – {selectedEntry.endTime}
            </span>
            {selectedEntry.note && (
              <span className="text-rose-300 font-semibold">• {selectedEntry.note}</span>
            )}
          </div>
          {isLiveInSelectedWindow && (
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold">
              LIVE WINDOW ({formatMMSS(slotEndSec - nowSecOfDay)} left)
            </span>
          )}
        </div>
      </div>

      {/* Global Quick Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#130822]/90 border border-white/10 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPresetAll(40, true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold hover:bg-emerald-500/30 transition cursor-pointer"
          >
            Start All 40m
          </button>
          <button
            type="button"
            onClick={() => setPresetAll(2, true)}
            className="px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold hover:bg-amber-500/30 transition cursor-pointer"
          >
            2m Handover All
          </button>
          <button
            type="button"
            onClick={() => setPresetAll(30, true)}
            className="px-3.5 py-2 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold hover:bg-sky-500/30 transition cursor-pointer"
          >
            30m Break All
          </button>
          <button
            type="button"
            onClick={() => setPresetAll(selectedEntry.durationMin, false)}
            className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-slate-200 text-xs font-bold hover:bg-white/15 transition cursor-pointer"
          >
            Reset All
          </button>
          <button
            type="button"
            onClick={pauseAll}
            className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-slate-200 text-xs font-bold hover:bg-white/15 transition cursor-pointer"
          >
            Pause All
          </button>
        </div>
        <button
          type="button"
          onClick={() => setSoundEnabled((v) => !v)}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
            soundEnabled
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-white/5 border-white/15 text-slate-400'
          }`}
        >
          {soundEnabled ? 'Sound: ON' : 'Sound: OFF'}
        </button>
      </div>

      {/* 4 Station Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {stations.map((s, idx) => {
          const isRetired = idx >= selectedEntry.activeStations;
          const isFinished = !isRetired && s.remainingSec === 0;
          const isWarning = !isRetired && !isFinished && s.remainingSec <= 5 * 60;
          const hasDoubleRun = /double/i.test(s.playerNote);
          const progressPct =
            s.durationSec > 0 ? Math.min(100, Math.max(0, (s.remainingSec / s.durationSec) * 100)) : 0;

          return (
            <div
              key={s.id}
              className={`rounded-2xl p-5 border transition ${
                isRetired
                  ? 'bg-[#130822]/40 border-white/5 opacity-60'
                  : isFinished
                    ? 'bg-red-950/50 border-red-500 animate-pulse'
                    : isWarning
                      ? 'bg-amber-950/35 border-amber-400/70'
                      : 'bg-[#130822]/90 border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-rose-500/20 to-amber-500/20 border border-rose-400/30 text-sm font-black text-white">
                    {s.label}
                  </span>
                  {isRetired ? (
                    <span className="px-2 py-0.5 rounded-full bg-slate-700/60 text-slate-300 text-[11px] font-bold uppercase">
                      Retired
                    </span>
                  ) : s.running ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold uppercase">
                      Running
                    </span>
                  ) : isFinished ? (
                    <span className="px-2 py-0.5 rounded-full bg-red-500/30 text-red-200 text-[11px] font-bold uppercase">
                      Time Up!
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-slate-300 text-[11px] font-bold uppercase">
                      Paused
                    </span>
                  )}
                  {hasDoubleRun && !isRetired && (
                    <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-200 text-[10px] font-bold uppercase">
                      Double Run
                    </span>
                  )}
                </div>
                <span className="text-xs text-slate-400 font-mono">
                  Preset: {Math.round(s.durationSec / 60)}m
                </span>
              </div>

              {/* Player Note */}
              <input
                type="text"
                value={s.playerNote}
                disabled={isRetired}
                onChange={(e) =>
                  updateStation(s.id, (cur) => ({ ...cur, playerNote: e.target.value }), true)
                }
                placeholder="Player name / pass type (auto-filled from slot or type manually)"
                className="w-full mb-3 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400 disabled:opacity-60"
              />

              {/* Big Digital Countdown */}
              <div
                className={`text-5xl font-black font-mono tracking-wider text-center py-3 rounded-xl bg-black/40 border border-white/5 mb-3 ${
                  isRetired
                    ? 'text-slate-500'
                    : isFinished
                      ? 'text-red-400'
                      : isWarning
                        ? 'text-amber-300'
                        : 'text-white'
                }`}
              >
                {formatMMSS(s.remainingSec)}
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2 rounded-full bg-black/50 overflow-hidden mb-4">
                <div
                  className={`h-full transition-all duration-500 ${
                    isFinished
                      ? 'bg-red-500'
                      : isWarning
                        ? 'bg-amber-400'
                        : 'bg-gradient-to-r from-rose-500 to-amber-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isRetired}
                  onClick={() =>
                    updateStation(s.id, (cur) => {
                      if (cur.running) {
                        return { ...cur, running: false, lastTickMs: null };
                      }
                      const rem = cur.remainingSec > 0 ? cur.remainingSec : cur.durationSec;
                      return { ...cur, remainingSec: rem, running: true, lastTickMs: Date.now() };
                    })
                  }
                  className={`flex-1 min-w-[96px] py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    s.running
                      ? 'bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                      : 'bg-emerald-500 text-white hover:bg-emerald-400'
                  }`}
                >
                  {s.running ? 'Pause' : 'Start'}
                </button>

                <button
                  type="button"
                  disabled={isRetired}
                  onClick={() =>
                    updateStation(s.id, (cur) => ({
                      ...cur,
                      remainingSec: cur.durationSec,
                      running: false,
                      lastTickMs: null,
                    }))
                  }
                  className="py-2.5 px-3 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-slate-200 hover:bg-white/15 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Reset
                </button>

                <button
                  type="button"
                  disabled={isRetired}
                  onClick={() =>
                    updateStation(s.id, (cur) => ({
                      ...cur,
                      durationSec: cur.durationSec + 5 * 60,
                      remainingSec: cur.remainingSec + 5 * 60,
                    }))
                  }
                  className="py-2.5 px-3 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-slate-200 hover:bg-white/15 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  +5m
                </button>
              </div>

              {/* Per-Station Presets */}
              <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                {STATION_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isRetired}
                    onClick={() =>
                      updateStation(s.id, (cur) => ({
                        ...cur,
                        durationSec: preset.min * 60,
                        remainingSec: preset.min * 60,
                        running: false,
                        lastTickMs: null,
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-[11px] font-semibold text-slate-300 hover:text-white hover:border-rose-400/40 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
