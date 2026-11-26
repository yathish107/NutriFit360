import React, { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";

import {
  GilroyBoldText,
  GilroySemiBoldText,
  GilroyRegularText,
} from "../../components/Fonts";
import type { Meal, WorkoutRecord } from "../../types/appData";
import {
  fetchProgressSummary,
  fetchAllProgressMeals,
  fetchAllProgressWorkouts,
} from "../../services/progressApi";
import { getLocalDateString } from "../../services/dateUtils";
import { useTheme } from "../../context/ThemeContext";
import {
  loadHealthMetrics,
  loadHealthMetricsForDate,
  type HealthMetrics,
} from "../../services/healthData";
import {
  getSleepHoursForDate,
} from "../../services/sleepTracking";
import {
  getOrCreateDailyDemoHeartRate,
  getDailyDemoHeartRates,
  type DailyDemoHeartRate,
} from "../../services/heartRateTracking";

type Period = "Daily" | "Weekly" | "Monthly";

type DayActivity = {
  date: string;
  day: string;
  duration: number;
  calories: number;
};

function parseLocalDate(dateString: string): Date {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date: Date, amount: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function getPeriodDates(period: Period, today: Date): string[] {
  if (period === "Daily") {
    return [getLocalDateString(today)];
  }

  if (period === "Weekly") {
    const mondayOffset = (today.getDay() + 6) % 7;
    const monday = addDays(today, -mondayOffset);
    return Array.from({ length: 7 }, (_, index) =>
      getLocalDateString(addDays(monday, index))
    );
  }

  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  const daysInMonth = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0
  ).getDate();

  return Array.from({ length: daysInMonth }, (_, index) =>
    getLocalDateString(addDays(firstDay, index))
  );
}

function formatDateLabel(dateString: string): string {
  if (dateString === getLocalDateString()) return "Today";
  if (dateString === getLocalDateString(addDays(new Date(), -1))) {
    return "Yesterday";
  }

  return parseLocalDate(dateString).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

function sumMeals(meals: Meal[]) {
  return meals.reduce(
    (totals, meal) => ({
      calories: totals.calories + Number(meal.calories || 0),
      count: totals.count + 1,
    }),
    { calories: 0, count: 0 }
  );
}

export default function ProgressScreen() {
  const { isDark } = useTheme();
  const styles = createStyles(isDark);

  const [period, setPeriod] = useState<Period>("Weekly");
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>([]);
  const [mealsByDate, setMealsByDate] = useState<Record<string, Meal[]>>({});
  const [loading, setLoading] = useState(true);
  const [healthByDate, setHealthByDate] = useState<Record<string, HealthMetrics>>({});
  const [sleepHoursByDate, setSleepHoursByDate] = useState<Record<string, number>>({});
  const [demoHeartRateByDate, setDemoHeartRateByDate] = useState<Record<string, DailyDemoHeartRate>>({});
  const [healthMetrics, setHealthMetrics] = useState<HealthMetrics>({
  steps: 0,
  calories: 0,
  sleepHours: 0,
  heartRate: 0,
  exerciseMinutes: 0,
  activityMinutes: 0,
  heartRateSamples: [],
});

const refreshProgress = useCallback(async () => {
  setLoading(true);

  try {
    const today = new Date();

    const dates = getPeriodDates(period, today).filter(
      (date) => date <= getLocalDateString(today)
    );

    const startDate = dates[0];
    const endDate = dates[dates.length - 1];

    // Fetch backend data together.
    const [summary, backendMeals, backendWorkouts] =
      await Promise.all([
        fetchProgressSummary(startDate, endDate),
        fetchAllProgressMeals(startDate, endDate),
        fetchAllProgressWorkouts(),
      ]);

    console.log("Backend progress summary:", summary);

    // Convert backend workouts into the existing frontend format.
    const mappedWorkouts = backendWorkouts.map((item) => ({
      id: String(item.client_id),
      name: item.name,
      category: item.category,
      duration: Number(item.duration),
      calories: Number(item.calories),
      date: item.workout_date,
      completedAt: item.completed_at,
    })) as WorkoutRecord[];

    // Group backend meals by date.
    const groupedMeals: Record<string, Meal[]> = {};

    backendMeals.forEach((item) => {
      const meal = {
        id: String(item.client_id),
        name: item.name,
        type: item.type,
        calories: Number(item.calories),
        protein: Number(item.protein),
        carbs: Number(item.carbs),
        fats: Number(item.fats),
      } as Meal;

      if (!groupedMeals[item.meal_date]) {
        groupedMeals[item.meal_date] = [];
      }

      groupedMeals[item.meal_date].push(meal);
    });

    setWorkouts(mappedWorkouts);
    setMealsByDate(groupedMeals);

    // Health Connect historical measurements remain unchanged.
    const chartDates =
      period === "Monthly" ? dates.slice(-7) : dates;

    const results = await Promise.all(
      chartDates.map(async (date) => {
        try {
          const metrics = await loadHealthMetricsForDate(date);
          return [date, metrics] as const;
        } catch (error) {
          console.warn(`Health data unavailable for ${date}:`, error);
          return [date, null] as const;
        }
      })
    );

    const nextHealthByDate: Record<string, HealthMetrics> = {};

    results.forEach(([date, metrics]) => {
      if (metrics) {
        nextHealthByDate[date] = metrics;
      }
    });

    setHealthByDate(nextHealthByDate);

    // Sleep is saved locally per wake-up date. For Weekly/Monthly views,
    // each date remains separate so the screen can show the average per night.
    const sleepEntries = await Promise.all(
      dates.map(async (date) => {
        try {
          return [date, await getSleepHoursForDate(date)] as const;
        } catch (error) {
          console.warn(`Saved sleep data unavailable for ${date}:`, error);
          return [date, 0] as const;
        }
      })
    );
    const nextSleepByDate: Record<string, number> = {};
    sleepEntries.forEach(([date, hours]) => {
      nextSleepByDate[date] = hours;
    });
    setSleepHoursByDate(nextSleepByDate);

    // This project currently uses a clearly labelled demo heart-rate value.
    // Save one demo value per calendar day; do not present it as a sensor reading.
    const todayDate = getLocalDateString(today);
    const todayDemoHeartRate = await getOrCreateDailyDemoHeartRate(todayDate);
    const savedDemoHeartRates = await getDailyDemoHeartRates(dates);
    savedDemoHeartRates[todayDate] = todayDemoHeartRate;
    setDemoHeartRateByDate(savedDemoHeartRates);

    const todayMetrics = nextHealthByDate[todayDate];
    try {
      const metrics = todayMetrics ?? await loadHealthMetrics();
      setHealthMetrics({
        ...metrics,
        sleepHours: nextSleepByDate[todayDate] ?? 0,
        heartRate: todayDemoHeartRate.value,
      });
    } catch (error) {
      console.warn("Today's health data unavailable:", error);
      setHealthMetrics((current) => ({
        ...current,
        sleepHours: nextSleepByDate[todayDate] ?? 0,
        heartRate: todayDemoHeartRate.value,
      }));
    }
} catch (error: any) {
  console.error("Unable to load backend progress:", error);
  console.error("Progress error message:", error?.message);
} finally {
  setLoading(false);
}
}, [period]);


  // Refresh whenever the user opens the Progress tab, so new meals and
  // completed workouts appear without restarting the app.
  useFocusEffect(
    useCallback(() => {
      void refreshProgress();
    }, [refreshProgress])
  );

  const today = new Date();
  const periodDates = useMemo(
    () => getPeriodDates(period, today),
    [period, today.getFullYear(), today.getMonth(), today.getDate()]
  );

  const periodWorkouts = useMemo(
    () => workouts.filter((workout) => periodDates.includes(workout.date)),
    [workouts, periodDates]
  );

  const periodMeals = useMemo(
    () => periodDates.flatMap((date) => mealsByDate[date] ?? []),
    [periodDates, mealsByDate]
  );

  const workoutTotals = useMemo(
    () =>
      periodWorkouts.reduce(
        (totals, workout) => ({
          duration: totals.duration + Number(workout.duration || 0),
          calories: totals.calories + Number(workout.calories || 0),
        }),
        { duration: 0, calories: 0 }
      ),
    [periodWorkouts]
  );

  const mealTotals = useMemo(() => sumMeals(periodMeals), [periodMeals]);

  // Health Connect currently supplies today's measurements. Weekly and
  // Monthly summaries continue to use NutriFit360's saved workout history.
 const displayCalories =
  period === "Daily"
    ? healthMetrics.calories > 0
      ? healthMetrics.calories
      : workoutTotals.calories
    : workoutTotals.calories;

const displayExerciseMinutes =
  period === "Daily"
    ? healthMetrics.exerciseMinutes > 0
      ? healthMetrics.exerciseMinutes
      : workoutTotals.duration
    : workoutTotals.duration;

  const dailyActivities: DayActivity[] = useMemo(() => {
    const dates =
      period === "Monthly"
        ? periodDates
            .filter((date) => date <= getLocalDateString(today))
            .slice(-7)
        : periodDates;

    return dates.map((date) => {
      const health = healthByDate[date];
      const dayWorkouts = workouts.filter((workout) => workout.date === date);

      const savedWorkoutMinutes = dayWorkouts.reduce(
        (total, workout) => total + Number(workout.duration || 0),
        0
      );
      const savedWorkoutCalories = dayWorkouts.reduce(
        (total, workout) => total + Number(workout.calories || 0),
        0
      );

      // Prefer Health Connect values when present. If a date has no
      // corresponding health records, fall back to workouts saved in NutriFit360.
      return {
        date,
        day:
          period === "Monthly"
            ? String(parseLocalDate(date).getDate())
            : parseLocalDate(date).toLocaleDateString(undefined, {
                weekday: "short",
              }),
        duration:
          health && health.exerciseMinutes > 0
            ? health.exerciseMinutes
            : savedWorkoutMinutes,
        calories:
          health && health.calories > 0
            ? health.calories
            : savedWorkoutCalories,
      };
    });
  }, [period, periodDates, healthByDate, workouts, today]);

  const chartMaxDuration = Math.max(
    30,
    ...dailyActivities.map((item) => item.duration)
  );
  const chartMaxCalories = Math.max(
    100,
    ...dailyActivities.map((item) => item.calories)
  );

  const exerciseTarget =
    period === "Daily" ? 60 : period === "Weekly" ? 300 : 1200;
  const calorieBurnTarget =
    period === "Daily"
      ? 500
      : period === "Weekly"
        ? 3500
        : periodDates.length * 500;

  const exercisePercentage = Math.min(
    100,
    Math.round((displayExerciseMinutes / exerciseTarget) * 100)
  );
  const calorieBurnPercentage = Math.min(
    100,
    Math.round((displayCalories / calorieBurnTarget) * 100)
  );
  const overallGoal = Math.round(
    (exercisePercentage + calorieBurnPercentage) / 2
  );

  const recordedSleepValues = periodDates
    .map((date) => sleepHoursByDate[date] ?? 0)
    .filter((hours) => hours > 0);
  const displaySleepHours =
    period === "Daily"
      ? sleepHoursByDate[getLocalDateString(today)] ?? 0
      : recordedSleepValues.length > 0
        ? recordedSleepValues.reduce((sum, hours) => sum + hours, 0) /
          recordedSleepValues.length
        : 0;

  const recordedHeartRates = periodDates
    .map((date) => demoHeartRateByDate[date]?.value ?? 0)
    .filter((value) => value > 0);
  const displayHeartRate =
    recordedHeartRates.length > 0
      ? recordedHeartRates.reduce((sum, value) => sum + value, 0) /
        recordedHeartRates.length
      : healthMetrics.heartRate;

  const stats = [
    {
      title: "Calories Burned",
      value: displayCalories.toLocaleString(),
      unit: "kcal",
      emoji: "🔥",
      color: "#5DBB88",
      target: period === "Daily" ? "From Health Connect" : "From completed workouts",
    },
    {
      title: "Exercise",
      value: displayExerciseMinutes.toLocaleString(),
      unit: "minutes",
      emoji: "🏃",
      color: "#38B5D6",
      target: `Target: ${exerciseTarget} min`,
    },
    {
      title: "Calories Consumed",
      value: mealTotals.calories.toLocaleString(),
      unit: "kcal",
      emoji: "🥗",
      color: "#F2A34D",
      target: `${mealTotals.count} meals recorded`,
    },
    {
      title: "Meals Logged",
      value: mealTotals.count.toLocaleString(),
      unit: "meals",
      emoji: "🍽️",
      color: "#8179E9",
      target: "Saved in Diet",
    },
    {
      title: "Sleep",
      value: displaySleepHours.toFixed(1),
      unit: "hours",
      emoji: "🌙",
      color: "#A58AE8",
      target:
        period === "Daily"
          ? "Today's recorded sleep"
          : "Average per recorded night",
    },
    {
      title: "Heart Rate",
      value: displayHeartRate > 0 ? displayHeartRate.toFixed(0) : "--",
      unit: "bpm",
      emoji: "❤️",
      color: "#F07878",
      target: "Saved demo value · daily",
    },
  ];

  const recentWorkouts = useMemo(
    () =>
      [...workouts]
        .sort(
          (a, b) =>
            new Date(b.completedAt).getTime() -
            new Date(a.completedAt).getTime()
        )
        .slice(0, 5),
    [workouts]
  );

  const recentMeals = useMemo(() => {
    const entries = Object.entries(mealsByDate).flatMap(([date, meals]) =>
      meals.map((meal) => ({ ...meal, date }))
    );
    return entries
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5);
  }, [mealsByDate]);

  if (loading) {
    return (
      <View style={[styles.screen, styles.loadingContainer]}>
        <ActivityIndicator size="large" color="#F09E54" />
        <Text style={styles.loadingText}>Loading your progress...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <GilroyBoldText style={styles.pageTitle}>My Progress</GilroyBoldText>

        <GilroyRegularText style={styles.subtitle}>
          Track your fitness journey and achievements.
        </GilroyRegularText>

        <View style={styles.periodContainer}>
          {(["Daily", "Weekly", "Monthly"] as Period[]).map((item) => (
            <TouchableOpacity
              key={item}
              style={[
                styles.periodButton,
                period === item && styles.periodActive,
              ]}
              onPress={() => setPeriod(item)}
            >
              <Text
                style={[
                  styles.periodText,
                  period === item && styles.periodTextActive,
                ]}
              >
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.goalCard}>
          <View style={styles.goalHeader}>
            <View>
              <GilroySemiBoldText style={styles.goalTitle}>
                Overall Goal Progress
              </GilroySemiBoldText>
              <GilroyRegularText style={styles.goalSubtitle}>
                {period} activity targets
              </GilroyRegularText>
            </View>
            <GilroyBoldText style={styles.goalPercentage}>
              {overallGoal}%
            </GilroyBoldText>
          </View>

          <View style={styles.goalTrack}>
            <View
              style={[styles.goalFill, { width: `${overallGoal}%` }]}
            />
          </View>

          <GilroyRegularText style={styles.goalFooter}>
            {periodWorkouts.length === 0
              ? "Complete a workout to start building your progress."
              : "Keep going! Every completed workout counts."}
          </GilroyRegularText>
        </View>

        <GilroyBoldText style={styles.sectionTitle}>
          Activity Overview
        </GilroyBoldText>

        <View style={styles.statsGrid}>
          {stats.map((item) => (
            <View style={styles.statCard} key={item.title}>
              <View
                style={[
                  styles.statIcon,
                  { backgroundColor: item.color + "20" },
                ]}
              >
                <Text style={styles.statEmoji}>{item.emoji}</Text>
              </View>
              <GilroySemiBoldText style={styles.statTitle}>
                {item.title}
              </GilroySemiBoldText>
              <GilroyBoldText
                style={[styles.statValue, { color: item.color }]}
              >
                {item.value}
              </GilroyBoldText>
              <Text style={styles.statUnit}>{item.unit}</Text>
              <Text style={styles.statTarget}>{item.target}</Text>
            </View>
          ))}
        </View>

        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <View>
              <GilroyBoldText style={styles.chartTitle}>
                {period === "Monthly" ? "Recent Monthly Activity" : "Activity"}
              </GilroyBoldText>
              <GilroyRegularText style={styles.chartSubtitle}>
                Health Connect data and saved workout activity
              </GilroyRegularText>
            </View>
            <Text style={styles.chartIcon}>📊</Text>
          </View>

          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={styles.stepsLegend} />
              <Text style={styles.legendText}>Exercise minutes</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.caloriesLegend} />
              <Text style={styles.legendText}>Calories burned</Text>
            </View>
          </View>

          <View style={styles.chart}>
            {dailyActivities.map((item) => (
              <View style={styles.chartColumn} key={item.date}>
                <View style={styles.bars}>
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height: `${(item.duration / chartMaxDuration) * 100}%`,
                        backgroundColor: "#8179E9",
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height: `${(item.calories / chartMaxCalories) * 100}%`,
                        backgroundColor: "#5DBB88",
                      },
                    ]}
                  />
                </View>
                <Text style={styles.chartDay}>{item.day}</Text>
              </View>
            ))}
          </View>
          {dailyActivities.every((item) => item.duration === 0 && item.calories === 0) && (
            <Text style={styles.emptyChartText}>
              No activity records were found for these dates. Complete a workout or connect a health app to see chart data.
            </Text>
          )}
        </View>

        <GilroyBoldText style={styles.sectionTitle}>
          Fitness Goals
        </GilroyBoldText>

        <View style={styles.goalsCard}>
          <GoalRow
            emoji="🔥"
            title="Calorie Burn Goal"
            current={displayCalories.toLocaleString()}
            target={`${calorieBurnTarget.toLocaleString()} kcal`}
            percentage={calorieBurnPercentage}
            color="#5DBB88"
          />
          <GoalRow
            emoji="🏃"
            title="Exercise Time"
            current={displayExerciseMinutes.toLocaleString()}
            target={`${exerciseTarget} minutes`}
            percentage={exercisePercentage}
            color="#38B5D6"
          />
          <GoalRow
            emoji="🥗"
            title="Calories Consumed"
            current={mealTotals.calories.toLocaleString()}
            target="Recorded intake"
            percentage={mealTotals.calories > 0 ? 100 : 0}
            color="#F2A34D"
          />
          <View style={styles.notTrackedNote}>
            <Text style={styles.notTrackedText}>
              Sleep duration is saved in NutriFit360 for each day you end a
              sleep session. Heart rate is currently a saved demo value (76 bpm),
              not a measurement from a wearable or heart-rate sensor.
            </Text>
          </View>
        </View>

        <GilroyBoldText style={styles.sectionTitle}>
          Recent Activity
        </GilroyBoldText>

        <View style={styles.historyCard}>
          {recentWorkouts.length === 0 ? (
            <Text style={styles.emptyHistoryText}>
              No completed workouts yet. Finish a workout in the Workout tab
              and it will appear here.
            </Text>
          ) : (
            recentWorkouts.map((item, index) => (
              <View
                key={item.id}
                style={[
                  styles.historyItem,
                  index === recentWorkouts.length - 1 &&
                    styles.lastHistoryItem,
                ]}
              >
                <View style={styles.historyIcon}>
                  <Text style={styles.historyEmoji}>🏋️</Text>
                </View>
                <View style={styles.historyInfo}>
                  <GilroySemiBoldText style={styles.historyName}>
                    {item.name}
                  </GilroySemiBoldText>
                  <Text style={styles.historyDate}>
                    {formatDateLabel(item.date)}
                  </Text>
                </View>
                <View style={styles.historyDetails}>
                  <Text style={styles.historyDuration}>
                    {item.duration} min
                  </Text>
                  <Text style={styles.historyCalories}>
                    {item.calories} kcal
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        <GilroyBoldText style={styles.sectionTitle}>
          Recent Meals
        </GilroyBoldText>
        <View style={styles.historyCard}>
          {recentMeals.length === 0 ? (
            <Text style={styles.emptyHistoryText}>
              No meals recorded yet. Add a meal in the Diet tab to see it here.
            </Text>
          ) : (
            recentMeals.map((item, index) => (
              <View
                key={`${item.id}-${item.date}`}
                style={[
                  styles.historyItem,
                  index === recentMeals.length - 1 &&
                    styles.lastHistoryItem,
                ]}
              >
                <View style={styles.historyIcon}>
                  <Text style={styles.historyEmoji}>🥗</Text>
                </View>
                <View style={styles.historyInfo}>
                  <GilroySemiBoldText style={styles.historyName}>
                    {item.name}
                  </GilroySemiBoldText>
                  <Text style={styles.historyDate}>
                    {item.type} · {formatDateLabel(item.date)}
                  </Text>
                </View>
                <View style={styles.historyDetails}>
                  <Text style={styles.historyCalories}>
                    {item.calories} kcal
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerEmoji}>🌟</Text>
          <GilroySemiBoldText style={styles.footerTitle}>
            Stay Consistent!
          </GilroySemiBoldText>
          <Text style={styles.footerText}>
            Small improvements every day lead to big results.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function GoalRow({
  emoji,
  title,
  current,
  target,
  percentage,
  color,
}: {
  emoji: string;
  title: string;
  current: string;
  target: string;
  percentage: number;
  color: string;
}) {
  const { isDark } = useTheme();
  const styles = createStyles(isDark);

  return (
    <View style={styles.goalRow}>
      <View style={styles.goalRowHeader}>
        <Text style={styles.goalEmoji}>{emoji}</Text>
        <View style={{ flex: 1 }}>
          <GilroySemiBoldText style={styles.goalRowTitle}>
            {title}
          </GilroySemiBoldText>
          <Text style={styles.goalRowTarget}>
            {current} / {target}
          </Text>
        </View>
        <GilroyBoldText style={[styles.goalRowPercent, { color }]}>
          {percentage}%
        </GilroyBoldText>
      </View>
      <View style={styles.goalRowTrack}>
        <View
          style={[
            styles.goalRowFill,
            { width: `${percentage}%`, backgroundColor: color },
          ]}
        />
      </View>
    </View>
  );
}

const createStyles = (isDark: boolean) => StyleSheet.create({
  loadingContainer: {
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    color: isDark ? "#BBBBBB" : "#888888",
    marginTop: 12,
    fontSize: 14,
  },
  emptyChartText: {
    color: isDark ? "#BBBBBB" : "#999999",
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
  },
  emptyHistoryText: {
    color: isDark ? "#BBBBBB" : "#999999",
    fontSize: 13,
    paddingVertical: 18,
    lineHeight: 20,
  },
  notTrackedNote: {
    backgroundColor: isDark ? "#292929" : "#F7F7F7",
    borderRadius: 9,
    padding: 11,
    marginTop: 2,
  },
  notTrackedText: {
    color: isDark ? "#BBBBBB" : "#888888",
    fontSize: 11,
    lineHeight: 16,
  },
  screen: {
    flex: 1,
    backgroundColor: isDark ? "#121212" : "#E5E5E5",
  },
  content: {
    padding: 16,
    paddingBottom: 120,
  },
  pageTitle: {
    fontSize: 32,
    color: isDark ? "#FFFFFF" : "#111111",
  },
  subtitle: {
    fontSize: 14,
    color: isDark ? "#BBBBBB" : "#888888",
    marginTop: 5,
    marginBottom: 20,
  },
  periodContainer: {
    flexDirection: "row",
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    padding: 5,
    borderRadius: 12,
    marginBottom: 18,
  },
  periodButton: {
    flex: 1,
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 9,
  },
  periodActive: {
    backgroundColor: "#F09E54",
  },
  periodText: {
    color: isDark ? "#CCCCCC" : "#777777",
    fontSize: 14,
  },
  periodTextActive: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
  goalCard: {
    backgroundColor: "#222222",
    borderRadius: 16,
    padding: 18,
    marginBottom: 22,
  },
  goalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  goalTitle: {
    fontSize: 18,
    color: "#FFFFFF",
  },
  goalSubtitle: {
    fontSize: 12,
    color: "#BBBBBB",
    marginTop: 4,
  },
  goalPercentage: {
    fontSize: 30,
    color: "#F5A45A",
  },
  goalTrack: {
    height: 10,
    backgroundColor: "#555555",
    borderRadius: 10,
    marginTop: 20,
    overflow: "hidden",
  },
  goalFill: {
    height: "100%",
    backgroundColor: "#F5A45A",
    borderRadius: 10,
  },
  goalFooter: {
    color: "#BBBBBB",
    fontSize: 12,
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 24,
    color: isDark ? "#FFFFFF" : "#111111",
    marginBottom: 13,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  statCard: {
    width: "48%",
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  statIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  statEmoji: {
    fontSize: 22,
  },
  statTitle: {
    fontSize: 14,
    color: isDark ? "#DDDDDD" : "#555555",
  },
  statValue: {
    fontSize: 27,
    marginTop: 8,
  },
  statUnit: {
    fontSize: 12,
    color: isDark ? "#BBBBBB" : "#888888",
  },
  statTarget: {
    fontSize: 10,
    color: isDark ? "#999999" : "#AAAAAA",
    marginTop: 8,
  },
  chartCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 22,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  chartTitle: {
    fontSize: 21,
    color: isDark ? "#FFFFFF" : "#222222",
  },
  chartSubtitle: {
    fontSize: 12,
    color: isDark ? "#BBBBBB" : "#999999",
    marginTop: 4,
  },
  chartIcon: {
    fontSize: 25,
  },
  legend: {
    flexDirection: "row",
    gap: 20,
    marginTop: 20,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepsLegend: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#8179E9",
  },
  caloriesLegend: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#5DBB88",
  },
  legendText: {
    fontSize: 12,
    color: isDark ? "#CCCCCC" : "#777777",
  },
  chart: {
    height: 165,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 15,
  },
  chartColumn: {
    flex: 1,
    alignItems: "center",
    height: "100%",
    justifyContent: "flex-end",
  },
  bars: {
    width: "100%",
    height: 130,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-end",
    gap: 3,
  },
  chartBar: {
    width: 10,
    minHeight: 4,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  chartDay: {
    fontSize: 11,
    color: isDark ? "#BBBBBB" : "#888888",
    marginTop: 8,
  },
  goalsCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 15,
    padding: 16,
    marginBottom: 22,
  },
  goalRow: {
    marginBottom: 20,
  },
  goalRowHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  goalEmoji: {
    fontSize: 24,
    marginRight: 12,
  },
  goalRowTitle: {
    fontSize: 15,
    color: isDark ? "#FFFFFF" : "#333333",
  },
  goalRowTarget: {
    fontSize: 11,
    color: isDark ? "#BBBBBB" : "#999999",
    marginTop: 3,
  },
  goalRowPercent: {
    fontSize: 15,
  },
  goalRowTrack: {
    height: 7,
    backgroundColor: isDark ? "#444444" : "#EEEEEE",
    borderRadius: 10,
    marginTop: 10,
    overflow: "hidden",
  },
  goalRowFill: {
    height: "100%",
    borderRadius: 10,
  },
  historyCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 15,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  historyItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? "#333333" : "#EEEEEE",
  },
  lastHistoryItem: {
    borderBottomWidth: 0,
  },
  historyIcon: {
    width: 43,
    height: 43,
    backgroundColor: isDark ? "#3A2A1D" : "#FFF1E4",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  historyEmoji: {
    fontSize: 21,
  },
  historyInfo: {
    flex: 1,
    marginLeft: 12,
  },
  historyName: {
    fontSize: 14,
    color: isDark ? "#FFFFFF" : "#333333",
  },
  historyDate: {
    fontSize: 11,
    color: isDark ? "#BBBBBB" : "#999999",
    marginTop: 4,
  },
  historyDetails: {
    alignItems: "flex-end",
  },
  historyDuration: {
    fontSize: 12,
    color: isDark ? "#CCCCCC" : "#555555",
  },
  historyCalories: {
    fontSize: 11,
    color: "#E78B3F",
    marginTop: 4,
  },
  footer: {
    backgroundColor: isDark ? "#30251C" : "#FFF1E4",
    padding: 20,
    borderRadius: 15,
    alignItems: "center",
    marginBottom: 20,
  },
  footerEmoji: {
    fontSize: 30,
    marginBottom: 8,
  },
  footerTitle: {
    fontSize: 19,
    color: isDark ? "#FFB875" : "#D78337",
  },
  footerText: {
    fontSize: 12,
    color: isDark ? "#BBBBBB" : "#888888",
    textAlign: "center",
    marginTop: 6,
  },
});
