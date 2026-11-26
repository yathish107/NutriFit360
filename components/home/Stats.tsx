
import React, {
  useCallback,
  useRef,
  useState,
} from "react";

import {
  View,
  StyleSheet,
  AppState,
} from "react-native";

import { useFocusEffect } from "expo-router";

import Steps from "./Steps";
import Calories from "./Calories";
import Sleep from "./Sleep";
import Exercise from "./Exercise";
import HeartRate from "./HeartRate";
import Activity from "./Activity";

import { GilroyBoldText } from "../Fonts";
import { useTheme } from "../../context/ThemeContext";

import {
  loadHealthMetrics,
  type HealthMetrics,
} from "../../services/healthData";

import { fetchWorkoutSummary } from "../../services/workoutApi";
import { getLocalDateString } from "../../services/dateUtils";

const EMPTY_METRICS: HealthMetrics = {
  steps: 0,
  calories: 0,
  sleepHours: 0,
  heartRate: 0,
  exerciseMinutes: 0,
  activityMinutes: 0,
  heartRateSamples: [],
};

const REFRESH_INTERVAL = 60 * 1000;

export default function Stats() {
  const { colors } = useTheme();

  const [metrics, setMetrics] =
    useState<HealthMetrics>(EMPTY_METRICS);

  const [exerciseMinutes, setExerciseMinutes] = useState(0);

  const [loading, setLoading] = useState(true);

  // Prevent multiple dashboard requests at the same time.
  const refreshPromiseRef = useRef<Promise<void> | null>(null);

  // Track whether the Home dashboard is currently active.
  const isScreenActiveRef = useRef(false);

  // Refresh Health Connect and backend workout data.
  const refreshHealthMetrics = useCallback(async (): Promise<void> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    if (isScreenActiveRef.current) {
      setLoading(true);
    }

    const request = (async () => {
      try {
        const today = getLocalDateString();

        // Fetch both sources independently.
        const [healthResult, workoutResult] =
          await Promise.allSettled([
            loadHealthMetrics(),
            fetchWorkoutSummary(today),
          ]);

        if (!isScreenActiveRef.current) {
          return;
        }

        // Update Health Connect metrics.
        if (healthResult.status === "fulfilled") {
          setMetrics(healthResult.value);
        } else {
          console.error(
            "Health Connect refresh error:",
            healthResult.reason
          );
        }

        // Update Exercise duration from completed backend workouts.
        if (workoutResult.status === "fulfilled") {
          const duration = Number(
            workoutResult.value.total_duration
          );

          setExerciseMinutes(
            Number.isFinite(duration)
              ? Math.max(0, duration)
              : 0
          );
        } else {
          console.error(
            "Workout summary refresh error:",
            workoutResult.reason
          );
        }
      } finally {
        if (isScreenActiveRef.current) {
          setLoading(false);
        }
      }
    })();

    refreshPromiseRef.current = request;

    try {
      await request;
    } finally {
      if (refreshPromiseRef.current === request) {
        refreshPromiseRef.current = null;
      }
    }
  }, []);

  // Automatic synchronization while Home is active.
  useFocusEffect(
    useCallback(() => {
      let interval: ReturnType<typeof setInterval> | null = null;

      isScreenActiveRef.current = true;

      const refreshSafely = async () => {
        try {
          await refreshHealthMetrics();
        } catch (error) {
          console.error(
            "Automatic dashboard refresh error:",
            error
          );
        }
      };

      // Fetch immediately when Home opens.
      refreshSafely();

      // Refresh every 60 seconds.
      interval = setInterval(() => {
        refreshSafely();
      }, REFRESH_INTERVAL);

      // Refresh when the app returns to the foreground.
      const subscription = AppState.addEventListener(
        "change",
        (nextAppState) => {
          if (nextAppState === "active") {
            refreshSafely();
          }
        }
      );

      return () => {
        isScreenActiveRef.current = false;

        if (interval) {
          clearInterval(interval);
        }

        subscription.remove();
      };
    }, [refreshHealthMetrics])
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background },
      ]}
    >
      <GilroyBoldText
        style={[styles.heading, { color: colors.text }]}
      >
        Statistics
      </GilroyBoldText>

      <View style={styles.columns}>
        <View style={styles.column}>
          <Steps
            steps={metrics.steps}
            loading={loading}
            onRefresh={refreshHealthMetrics}
          />

          <Sleep
            hours={metrics.sleepHours}
            loading={loading}
          />

          <HeartRate
            heartRate={metrics.heartRate}
            bars={metrics.heartRateSamples}
            loading={loading}
          />
        </View>

        <View style={styles.column}>
          <Calories
            calories={metrics.calories}
            loading={loading}
          />

          <Exercise
            minutes={exerciseMinutes}
            loading={loading}
          />

          <Activity
            minutes={metrics.activityMinutes}
            loading={loading}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  heading: {
    fontSize: 34,
    marginBottom: 16,
  },
  columns: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  column: {
    width: "48%",
  },
});
