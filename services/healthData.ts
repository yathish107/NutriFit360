
import * as HealthKit from "@appeeky/expo-healthkit";

export type HealthMetrics = {
  steps: number;
  calories: number;
  sleepHours: number;
  heartRate: number;
  exerciseMinutes: number;
  activityMinutes: number;
  heartRateSamples: number[];
};

type SleepInterval = {
  start: number;
  end: number;
};

// Cache the authorization request during this app session.
let authorizationPromise: Promise<void> | null = null;

async function ensureHealthPermissions(): Promise<void> {
  if (!authorizationPromise) {
    authorizationPromise = (async () => {
      const authorizationGranted = await HealthKit.requestAuthorization({
        toRead: [
          HealthKit.QuantityType.stepCount,
          HealthKit.QuantityType.activeEnergyBurned,
          HealthKit.QuantityType.heartRate,
          HealthKit.CategoryType.sleepAnalysis,
          HealthKit.WorkoutType.workout,
        ],
      });

      if (!authorizationGranted) {
        throw new Error(
          "Health Connect permissions were not granted."
        );
      }
    })();
  }

  try {
    await authorizationPromise;
  } catch (error) {
    authorizationPromise = null;
    throw error;
  }
}

// Get the start and end of a selected local calendar day.
const getDayRange = (dateString: string) => {
  const [year, month, day] = dateString.split("-").map(Number);

  const from = new Date(year, month - 1, day);
  const to = new Date(year, month - 1, day + 1);

  return { from, to };
};

// Merge overlapping sleep intervals to avoid double counting.
const calculateSleepMilliseconds = (
  sleepSamples: Awaited<
    ReturnType<typeof HealthKit.queryCategorySamples>
  >,
  from: Date,
  to: Date
): number => {
  const asleepValues = [1, 3, 4, 5, 6];

  const intervals: SleepInterval[] = sleepSamples
    .filter((sample) =>
      asleepValues.includes(Number(sample.value))
    )
    .map((sample) => {
      const sampleStart = new Date(sample.startDate).getTime();
      const sampleEnd = new Date(sample.endDate).getTime();

      return {
        start: Math.max(sampleStart, from.getTime()),
        end: Math.min(sampleEnd, to.getTime()),
      };
    })
    .filter(
      (interval) =>
        Number.isFinite(interval.start) &&
        Number.isFinite(interval.end) &&
        interval.end > interval.start
    )
    .sort((a, b) => a.start - b.start);

  if (intervals.length === 0) {
    return 0;
  }

  let totalMilliseconds = 0;
  let currentStart = intervals[0].start;
  let currentEnd = intervals[0].end;

  for (let i = 1; i < intervals.length; i++) {
    const interval = intervals[i];

    if (interval.start <= currentEnd) {
      currentEnd = Math.max(currentEnd, interval.end);
    } else {
      totalMilliseconds += currentEnd - currentStart;
      currentStart = interval.start;
      currentEnd = interval.end;
    }
  }

  totalMilliseconds += currentEnd - currentStart;

  return totalMilliseconds;
};

// Load health metrics for a particular date.
export async function loadHealthMetricsForDate(
  dateString: string
): Promise<HealthMetrics> {
  if (!HealthKit.isAvailable()) {
    throw new Error("Health Connect is not available.");
  }

  const { from, to } = getDayRange(dateString);

  // Request permissions only once during the app session.
  await ensureHealthPermissions();

  const [
    stepResult,
    calorieResult,
    heartSamples,
    sleepSamples,
    workouts,
  ] = await Promise.all([
    HealthKit.queryStatistics({
      type: HealthKit.QuantityType.stepCount,
      unit: HealthKit.Unit.count,
      from,
      to,
      options: HealthKit.StatisticsOption.cumulativeSum,
    }),

    HealthKit.queryStatistics({
      type: HealthKit.QuantityType.activeEnergyBurned,
      unit: HealthKit.Unit.kilocalorie,
      from,
      to,
      options: HealthKit.StatisticsOption.cumulativeSum,
    }),

    HealthKit.queryQuantitySamples({
      type: HealthKit.QuantityType.heartRate,
      unit: HealthKit.Unit.countPerMinute,
      from,
      to,
      limit: 500,
      ascending: true,
    }),

    HealthKit.queryCategorySamples({
      type: HealthKit.CategoryType.sleepAnalysis,
      from: new Date(from.getTime() - 12 * 60 * 60 * 1000),
      to,
      limit: 500,
      ascending: true,
    }),

    HealthKit.queryWorkouts({
      from,
      to,
      limit: 500,
      ascending: true,
    }),
  ]);

  const sleepMilliseconds = calculateSleepMilliseconds(
    sleepSamples,
    from,
    to
  );

  const heartValues = heartSamples
    .map((sample) => Number(sample.value))
    .filter(
      (value) =>
        Number.isFinite(value) && value > 0
    );

  const averageHeartRate = heartValues.length
    ? Math.round(
        heartValues.reduce(
          (sum, value) => sum + value,
          0
        ) / heartValues.length
      )
    : 0;

  const workoutMinutes = workouts.reduce(
    (total, workout) => {
      const duration = Number(workout.duration);

      if (!Number.isFinite(duration) || duration <= 0) {
        return total;
      }

      return total + duration / 60;
    },
    0
  );

  return {
    steps: Math.round(stepResult.sum ?? 0),

    calories: Math.round(calorieResult.sum ?? 0),

    sleepHours: Number(
      (sleepMilliseconds / 3600000).toFixed(1)
    ),

    heartRate: averageHeartRate,

    heartRateSamples: heartValues.slice(-15),

    exerciseMinutes: Math.round(workoutMinutes),

    activityMinutes: Math.round(workoutMinutes),
  };
}

// Load today's health metrics.
export async function loadHealthMetrics(): Promise<HealthMetrics> {
  const today = new Date();

  const todayString = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");

  return loadHealthMetricsForDate(todayString);
}
