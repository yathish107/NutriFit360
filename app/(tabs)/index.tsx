
import React, { useCallback, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";

import HomeHeader from "../../components/home/HomeHeader";
import Stats from "../../components/home/Stats";

import {
  GilroyBoldText,
  GilroyRegularText,
} from "../../components/Fonts";

import type {
  AppData,
  Meal,
  MealType,
  WorkoutRecord,
} from "../../types/appData";

import {
  loadAppData,
  saveAppData,
} from "../../services/storage";

import {
  fetchMyAccount,
  fetchMyProfile,
} from "../../services/profileApi";

import { fetchMealsForDate } from "../../services/mealApi";
import { fetchWorkoutsForDate } from "../../services/workoutApi";

import { getLocalDateString } from "../../services/dateUtils";
import { useTheme } from "../../context/ThemeContext";

export default function HomeScreen() {
  const { colors } = useTheme();

  const [appData, setAppData] = useState<AppData | null>(null);
  const [todaysMeals, setTodaysMeals] = useState<Meal[]>([]);
  const [todaysWorkouts, setTodaysWorkouts] = useState<WorkoutRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Refresh Home data whenever the Home tab is opened.
  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function refreshHomeData() {
        setIsLoading(true);

        try {
          // 1. Load existing local app data.
          const savedData = await loadAppData();

          // 2. Get today's date.
          const today = getLocalDateString();

          // 3. Fetch today's meals and workouts from the backend.
          const [backendMeals, backendWorkouts] = await Promise.all([
            fetchMealsForDate(today),
            fetchWorkoutsForDate(today),
          ]);

          // 4. Convert backend meals to the frontend format.
          const mappedMeals: Meal[] = backendMeals.map((item) => ({
            id: String(item.client_id),
            name: item.name,
            type: item.type as MealType,
            calories: Number(item.calories || 0),
            protein: Number(item.protein || 0),
            carbs: Number(item.carbs || 0),
            fats: Number(item.fats || 0),
          }));

          // 5. Convert backend workouts to the frontend format.
          const mappedWorkouts: WorkoutRecord[] = backendWorkouts.map(
            (item) => ({
              id: String(item.client_id),
              name: item.name,
              category: item.category,
              duration: Number(item.duration || 0),
              calories: Number(item.calories || 0),
              date: item.workout_date,
              completedAt: item.completed_at,
            })
          );

          // 6. Get the logged-in account.
          const account = await fetchMyAccount();

          // 7. Get the user's profile from PostgreSQL.
          let backendProfile = null;

          try {
            backendProfile = await fetchMyProfile();
          } catch (error) {
            const message =
              error instanceof Error ? error.message.toLowerCase() : "";

            if (!message.includes("profile not found")) {
              throw error;
            }
          }

          // 8. Update personal details using backend data.
          const updatedProfile = {
            ...savedData.profile,

            name: backendProfile?.name || account.username,
            email: account.email,

            age:
              backendProfile?.age?.toString() ||
              savedData.profile.age,

            height:
              backendProfile?.height != null
                ? (backendProfile.height / 100).toFixed(2)
                : savedData.profile.height,

            weight:
              backendProfile?.weight?.toString() ||
              savedData.profile.weight,

            gender:
              backendProfile?.gender ||
              savedData.profile.gender,

            fitnessGoal:
              backendProfile?.fitness_goal ||
              savedData.profile.fitnessGoal,

            fitnessLevel:
              backendProfile?.fitness_level ||
              savedData.profile.fitnessLevel,

            fitnessType:
              backendProfile?.activity_type ||
              savedData.profile.fitnessType,
          };

          // 9. Preserve existing local app data.
          const updatedData: AppData = {
            ...savedData,
            profile: updatedProfile,
          };

          // 10. Save refreshed profile locally.
          await saveAppData(updatedData);

          // 11. Update Home screen with backend data.
          if (isActive) {
            setAppData(updatedData);
            setTodaysMeals(mappedMeals);
            setTodaysWorkouts(mappedWorkouts);
          }
        } catch (error) {
          console.error("Error loading Home dashboard data:", error);

          if (isActive) {
            Alert.alert(
              "Unable to load Home data",
              error instanceof Error
                ? error.message
                : "Please try again."
            );
          }
        } finally {
          if (isActive) {
            setIsLoading(false);
          }
        }
      }

      void refreshHomeData();

      return () => {
        isActive = false;
      };
    }, [])
  );

  // Logged-in user's name.
  const userName =
    appData?.profile?.name?.trim() || "User";

  // Calories burned from today's backend workouts.
  const caloriesBurned = todaysWorkouts.reduce(
    (total, workout) =>
      total + Number(workout.calories || 0),
    0
  );

  // Exercise duration.
  const exerciseMinutes = todaysWorkouts.reduce(
    (total, workout) =>
      total + Number(workout.duration || 0),
    0
  );

  // Calories consumed from today's backend meals.
  const caloriesConsumed = todaysMeals.reduce(
    (total, meal) =>
      total + Number(meal.calories || 0),
    0
  );

  // Workout goal progress.
  const workoutProgress = Math.min(
    Math.round((exerciseMinutes / 60) * 100),
    100
  );

  // Hydration alert.
  const showHydrationAlert = () => {
    const greetingName =
      userName.toLowerCase() !== "user"
        ? `, ${userName}`
        : "";

    Alert.alert(
      `💧 Stay Hydrated${greetingName}!`,
      "Drink a glass of water now"
    );
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor: colors.background },
      ]}
      edges={["top", "left", "right"]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Greeting section */}
        <HomeHeader name={userName} />

        {/* Today's Summary */}
        <View style={styles.summarySection}>
          <GilroyBoldText
            style={[
              styles.summaryHeading,
              { color: colors.text },
            ]}
          >
            Today's Summary
          </GilroyBoldText>

          <View
            style={[
              styles.summaryCard,
              { backgroundColor: colors.card },
            ]}
          >
            {isLoading ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator
                  size="small"
                  color="#3B82F6"
                />

                <GilroyRegularText
                  style={[
                    styles.loadingText,
                    { color: colors.secondaryText },
                  ]}
                >
                  Loading today's activity...
                </GilroyRegularText>
              </View>
            ) : (
              <>
                <GilroyRegularText
                  style={[
                    styles.summaryText,
                    { color: colors.text },
                  ]}
                >
                  • You've burned {caloriesBurned} kcal
                </GilroyRegularText>

                <GilroyRegularText
                  style={[
                    styles.summaryText,
                    { color: colors.text },
                  ]}
                >
                  • Completed {workoutProgress}% of your daily workout goal
                </GilroyRegularText>

                <GilroyRegularText
                  style={[
                    styles.summaryText,
                    { color: colors.text },
                  ]}
                >
                  • You've consumed {caloriesConsumed} kcal
                </GilroyRegularText>

                <GilroyRegularText
                  style={[
                    styles.summaryText,
                    { color: colors.text },
                  ]}
                >
                  • Logged {todaysMeals.length} meal
                  {todaysMeals.length === 1 ? "" : "s"} and completed{" "}
                  {todaysWorkouts.length} workout
                  {todaysWorkouts.length === 1 ? "" : "s"}
                </GilroyRegularText>
              </>
            )}
          </View>

          {/* Hydration Alert Button */}
          <TouchableOpacity
            style={styles.alertButton}
            onPress={showHydrationAlert}
            activeOpacity={0.7}
          >
            <GilroyBoldText style={styles.alertButtonText}>
              Show Hydration Alert Now
            </GilroyBoldText>
          </TouchableOpacity>
        </View>

        {/* Health Statistics */}
        <Stats />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 40,
  },

  summarySection: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },

  summaryHeading: {
    fontSize: 21,
    fontWeight: "bold",
    marginBottom: 12,
  },

  summaryCard: {
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    elevation: 3,
  },

  summaryText: {
    fontSize: 16,
    lineHeight: 27,
  },

  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  loadingText: {
    fontSize: 15,
  },

  alertButton: {
    backgroundColor: "#3B82F6",
    padding: 14,
    borderRadius: 9,
    alignItems: "center",
    elevation: 3,
  },

  alertButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },
});
