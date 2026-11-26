import AsyncStorage from "@react-native-async-storage/async-storage";

const ACTIVE_SLEEP_KEY = "@nutrifit360/active_sleep";
const SLEEP_HISTORY_KEY = "@nutrifit360/sleep_history";

export type SleepSession = {
  startTime: string;
  endTime: string;
  durationHours: number;
};

export type SleepTrackingStatus = {
  isTracking: boolean;
  startTime: string | null;
  sleepHours: number;
};

type ActiveSleepSession = {
  startTime: string;
};

function getLocalDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Invalid date supplied for sleep tracking.");
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function getActiveSleepSession(): Promise<ActiveSleepSession | null> {
  const stored = await AsyncStorage.getItem(ACTIVE_SLEEP_KEY);
  if (!stored) return null;

  try {
    const parsed = JSON.parse(stored) as ActiveSleepSession;
    if (!parsed?.startTime || !Number.isFinite(new Date(parsed.startTime).getTime())) {
      await AsyncStorage.removeItem(ACTIVE_SLEEP_KEY);
      return null;
    }
    return parsed;
  } catch {
    await AsyncStorage.removeItem(ACTIVE_SLEEP_KEY);
    return null;
  }
}

export async function getSleepHistory(): Promise<SleepSession[]> {
  const stored = await AsyncStorage.getItem(SLEEP_HISTORY_KEY);
  if (!stored) return [];

  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((item) =>
        item &&
        typeof item.startTime === "string" &&
        typeof item.endTime === "string" &&
        Number.isFinite(Number(item.durationHours)) &&
        Number(item.durationHours) > 0
      )
      .map((item) => ({
        startTime: item.startTime,
        endTime: item.endTime,
        durationHours: Number(item.durationHours),
      }))
      .sort(
        (a, b) =>
          new Date(b.endTime).getTime() - new Date(a.endTime).getTime()
      );
  } catch {
    return [];
  }
}

/**
 * Returns the total sleep duration attributed to a local calendar date.
 * A completed overnight session is attributed to the date on which it ended
 * (the wake-up date). An active session is included for today's date.
 */
export async function getSleepHoursForDate(date: string): Promise<number> {
  const history = await getSleepHistory();

  const completedHours = history
    .filter((session) => getLocalDateKey(session.endTime) === date)
    .reduce((total, session) => total + session.durationHours, 0);

  const activeSession = await getActiveSleepSession();
  let activeHours = 0;

  if (activeSession && getLocalDateKey(new Date()) === date) {
    const start = new Date(activeSession.startTime).getTime();
    const elapsed = Math.max(0, Date.now() - start);
    activeHours = elapsed / (1000 * 60 * 60);
  }

  return Number((completedHours + activeHours).toFixed(1));
}

export async function getSleepTrackingStatus(): Promise<SleepTrackingStatus> {
  const activeSession = await getActiveSleepSession();

  if (activeSession) {
    const start = new Date(activeSession.startTime).getTime();
    const elapsedHours = Math.max(0, (Date.now() - start) / (1000 * 60 * 60));

    return {
      isTracking: true,
      startTime: activeSession.startTime,
      sleepHours: Number(elapsedHours.toFixed(1)),
    };
  }

  const today = getLocalDateKey(new Date());
  return {
    isTracking: false,
    startTime: null,
    sleepHours: await getSleepHoursForDate(today),
  };
}

export async function startSleepTracking(): Promise<void> {
  const existingSession = await getActiveSleepSession();
  if (existingSession) {
    throw new Error("A sleep session is already active.");
  }

  const session: ActiveSleepSession = {
    startTime: new Date().toISOString(),
  };

  await AsyncStorage.setItem(ACTIVE_SLEEP_KEY, JSON.stringify(session));
}

export async function endSleepTracking(): Promise<SleepSession> {
  const activeSession = await getActiveSleepSession();
  if (!activeSession) {
    throw new Error("No active sleep session was found.");
  }

  const start = new Date(activeSession.startTime).getTime();
  const end = Date.now();

  if (!Number.isFinite(start) || end <= start) {
    throw new Error("Invalid sleep session time.");
  }

  const durationHours = Number(((end - start) / (1000 * 60 * 60)).toFixed(1));
  const completedSession: SleepSession = {
    startTime: activeSession.startTime,
    endTime: new Date(end).toISOString(),
    durationHours,
  };

  const history = await getSleepHistory();
  const updatedHistory = [completedSession, ...history].slice(0, 365);

  await AsyncStorage.setItem(SLEEP_HISTORY_KEY, JSON.stringify(updatedHistory));
  await AsyncStorage.removeItem(ACTIVE_SLEEP_KEY);

  return completedSession;
}
