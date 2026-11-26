import AsyncStorage from "@react-native-async-storage/async-storage";

const DEMO_HEART_RATE_KEY = "@nutrifit360/demo_heart_rate_by_date";
export const DEMO_HEART_RATE_BPM = 76;

export type DailyDemoHeartRate = {
  date: string;
  value: number;
  source: "demo";
  savedAt: string;
};

async function readRecords(): Promise<Record<string, DailyDemoHeartRate>> {
  const stored = await AsyncStorage.getItem(DEMO_HEART_RATE_KEY);
  if (!stored) return {};

  try {
    const parsed = JSON.parse(stored);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, DailyDemoHeartRate>
      : {};
  } catch {
    return {};
  }
}

/**
 * Creates exactly one clearly-labelled demo heart-rate record per date.
 * This is demonstration data, not a reading from a sensor or wearable.
 */
export async function getOrCreateDailyDemoHeartRate(
  date: string
): Promise<DailyDemoHeartRate> {
  const records = await readRecords();
  const existing = records[date];

  if (
    existing &&
    existing.source === "demo" &&
    Number.isFinite(existing.value) &&
    existing.value > 0
  ) {
    return existing;
  }

  const record: DailyDemoHeartRate = {
    date,
    value: DEMO_HEART_RATE_BPM,
    source: "demo",
    savedAt: new Date().toISOString(),
  };

  records[date] = record;

  // Keep the most recent 365 calendar-day entries.
  const sortedDates = Object.keys(records).sort();
  while (sortedDates.length > 365) {
    const oldestDate = sortedDates.shift();
    if (oldestDate) delete records[oldestDate];
  }

  await AsyncStorage.setItem(DEMO_HEART_RATE_KEY, JSON.stringify(records));
  return record;
}

export async function getDailyDemoHeartRates(
  dates: string[]
): Promise<Record<string, DailyDemoHeartRate>> {
  const records = await readRecords();
  const result: Record<string, DailyDemoHeartRate> = {};

  dates.forEach((date) => {
    const record = records[date];
    if (
      record &&
      record.source === "demo" &&
      Number.isFinite(record.value) &&
      record.value > 0
    ) {
      result[date] = record;
    }
  });

  return result;
}
