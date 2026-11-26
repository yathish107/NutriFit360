
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Alert,
  Linking,
} from "react-native";

import {
  generateAIWorkoutPlan,
  type AIWorkoutPlan,
} from "../../services/aiWorkoutApi";



import {
  GilroyBoldText,
  GilroySemiBoldText,
  GilroyRegularText,
} from "../../components/Fonts";

import DietCalendar from "../../components/diet/DietCalendar";
import type { WorkoutRecord } from "../../types/appData";
import { getLocalDateString } from "../../services/dateUtils";
import { fetchWorkoutsForDate, syncWorkout } from "../../services/workoutApi";
import { useTheme } from "../../context/ThemeContext";
import { loadAppData, saveAppData } from "../../services/storage";
import { syncReminderNotifications } from "../../services/notifications";
import {
  loadSavedAIWorkoutPlans,
  saveAIWorkoutPlan,
  markAIWorkoutExerciseCompleted,
  type SavedAIWorkoutPlan,
} from "../../services/aiWorkoutStorage";


type Exercise = {
  name: string;
  description: string;
  category: string;
  level: string;
  duration: number;
  calories: number;
  benefits: string[];
  instructions: string[];
  emoji: string;
  aiDayNumber?: number;
};


const ACTIVITY_TARGET_MINUTES = 90;

function getMondayDate(dateString: string) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getWeekdayNumber(dateString: string) {
  const date = new Date(`${dateString}T12:00:00`);
  return ((date.getDay() + 6) % 7) + 1; // Monday=1 ... Sunday=7
}

function getExerciseEmoji(name: string, focus = "") {
  const value = `${name} ${focus}`.toLowerCase();
  if (/run|jog|treadmill|cardio|cycling|bike/.test(value)) return "🏃";
  if (/squat|leg|lunge|calf|deadlift|glute|hamstring/.test(value)) return "🦵";
  if (/chest|bench|push.?up|press|pec/.test(value)) return "🏋️";
  if (/back|row|pull.?up|lat|pulldown/.test(value)) return "🧗";
  if (/shoulder|lateral raise|front raise| deltoid/.test(value)) return "🤸";
  if (/plank|crunch|sit.?up|core|abs/.test(value)) return "🧘";
  if (/stretch|yoga|mobility|flexib/.test(value)) return "🧘‍♀️";
  if (/jump|burpee|rope|hiit/.test(value)) return "⚡";
  if (/bicep|curl|tricep|arm/.test(value)) return "💪";
  return "🎯";
}

function estimateCalories(durationMinutes: number) {
  // Approximation for a moderate workout; actual burn varies by body weight and intensity.
  return Math.max(1, Math.round(durationMinutes * 5));
}


export default function WorkoutScreen() {
  const { isDark } = useTheme();
  const styles = createStyles(isDark);

  const [selectedDate, setSelectedDate] = useState(getLocalDateString());

  const [selectedExercise, setSelectedExercise] =
    useState<Exercise | null>(null);

  const [completedWorkouts, setCompletedWorkouts] = useState<WorkoutRecord[]>(
    []
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // AI workout planner
  const [showAIPlanner, setShowAIPlanner] = useState(false);
  const [workoutMode, setWorkoutMode] = useState<"gym" | "home" | "both">("gym");
  const [workoutTime, setWorkoutTime] = useState<"Morning" | "Evening">("Morning");
  const [planDays] = useState(6);
  const [aiPlan, setAiPlan] = useState<AIWorkoutPlan | null>(null);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [savedAIPlans, setSavedAIPlans] = useState<SavedAIWorkoutPlan[]>([]);
  const [activeSavedPlanId, setActiveSavedPlanId] = useState<string | null>(null);

  const [activeWorkout, setActiveWorkout] =
    useState<Exercise | null>(null);

  const [showSession, setShowSession] = useState(false);
  // Synchronous guards prevent rapid repeated taps before React state updates.
  const savingWorkoutKeysRef = useRef<Set<string>>(new Set());
  const savingAIExerciseKeysRef = useRef<Set<string>>(new Set());

  // Restore the user's preferred workout reminder time from local app data.
  useEffect(() => {
    let isActive = true;

    loadAppData()
      .then((appData) => {
        const savedTime = (appData.profile as any).workoutTime;
        if (isActive) {
          setWorkoutTime(savedTime === "Evening" ? "Evening" : "Morning");
        }
      })
      .catch((error) => {
        console.warn("Unable to restore workout reminder time:", error);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const handleWorkoutTimeChange = async (value: "Morning" | "Evening") => {
    try {
      const appData = await loadAppData();
      const updatedProfile = {
        ...appData.profile,
        workoutTime: value,
      };

      await saveAppData({
        ...appData,
        profile: updatedProfile as typeof appData.profile,
      });

      setWorkoutTime(value);

      // Rebuild the schedule using the selected workout time. This does not
      // request permission; the Profile reminder switches handle that.
      await syncReminderNotifications(updatedProfile);
    } catch (error) {
      Alert.alert(
        "Unable to save workout time",
        error instanceof Error ? error.message : "Please try again."
      );
    }
  };

  // Load AI workout plans saved in the signed-in user account.
  useEffect(() => {
    let isActive = true;
    loadSavedAIWorkoutPlans()
      .then((plans) => {
        if (!isActive) return;
        setSavedAIPlans(plans);

        const today = getLocalDateString();
        const weekStart = getMondayDate(today);
        const currentWeekPlan = plans.find(
          (item) => (item.plan as any).weekly_lock?.week_start === weekStart
        );
        // Never restore last week's plan as if it were this week's plan.
        const planToRestore = currentWeekPlan;

        if (planToRestore) {
          setAiPlan(planToRestore.plan);
          setActiveSavedPlanId(planToRestore.id);
          setWorkoutMode(
            planToRestore.plan.location === "home" ||
              planToRestore.plan.location === "both"
              ? planToRestore.plan.location
              : "gym"
          );
        }
      })
      .catch((error) => {
        console.error("Unable to load saved AI workout plans:", error);
      });
    return () => {
      isActive = false;
    };
  }, []);

  // Load the saved workouts whenever the selected calendar date changes.

useEffect(() => {
  let isActive = true;

  async function loadWorkoutsForDate() {
    setIsLoading(true);

    try {
      const backendWorkouts = await fetchWorkoutsForDate(selectedDate);

      const dateWorkouts: WorkoutRecord[] = backendWorkouts.map(
        (workout) => ({
          id: workout.client_id,
          name: workout.name,
          category: workout.category,
          duration: workout.duration,
          calories: workout.calories,
          date: workout.workout_date,
          completedAt: workout.completed_at,
        })
      );

      if (isActive) {
        setCompletedWorkouts(dateWorkouts);
      }
    } catch (error) {
      console.error("Unable to load workouts:", error);

      if (isActive) {
        Alert.alert(
          "Error",
          error instanceof Error
            ? error.message
            : "Unable to load workouts from the server."
        );
      }
    } finally {
      if (isActive) {
        setIsLoading(false);
      }
    }
  }

  loadWorkoutsForDate();

  return () => {
    isActive = false;
  };
}, [selectedDate]);


  const totalMinutes = completedWorkouts.reduce(
    (sum, workout) => sum + workout.duration,
    0
  );

  const totalCalories = completedWorkouts.reduce(
    (sum, workout) => sum + (workout.calories || estimateCalories(workout.duration)),
    0
  );

  const currentWeekStart = getMondayDate(getLocalDateString());
  const todayDate = getLocalDateString();
  const isSelectedDateToday = selectedDate === todayDate;
  const todayDayNumber = getWeekdayNumber(todayDate);
  const isWorkoutCompleted = (name: string, dayNumber = todayDayNumber) => {
    const normalizedName = name.trim().toLowerCase();
    const completedInWorkoutHistory = completedWorkouts.some(
      (workout) => workout.name.trim().toLowerCase() === normalizedName
    );
    const completedInAIPlan = Boolean(
      savedAIPlans
        .find((item) => item.id === activeSavedPlanId)
        ?.completedExercises.includes(`${dayNumber}::${name}`)
    );
    return completedInWorkoutHistory || completedInAIPlan;
  };
  const currentWeekSavedPlan = savedAIPlans.find(
    (item) => (item.plan as any).weekly_lock?.week_start === currentWeekStart
  );
  const hasCurrentWeekPlan = Boolean(currentWeekSavedPlan || (
    aiPlan && activeSavedPlanId &&
    (aiPlan as any).weekly_lock?.week_start === currentWeekStart
  ));


const finishWorkout = async () => {
  if (!activeWorkout || isSaving) return;

  // Completion is permitted only on the actual local calendar day.
  if (selectedDate !== getLocalDateString()) {
    Alert.alert(
      "Workout is read-only",
      "You can mark a workout as completed only on its scheduled day."
    );
    return;
  }

  const workoutToSave = activeWorkout;
  const workoutKey = `${todayDate}::${workoutToSave.name.trim().toLowerCase()}`;

  // Lock immediately, not only after the API responds, so double taps cannot
  // create duplicate completion requests for the same exercise today.
  if (savingWorkoutKeysRef.current.has(workoutKey)) return;
  savingWorkoutKeysRef.current.add(workoutKey);
  setIsSaving(true);

  try {
    const alreadyCompleted = isWorkoutCompleted(workoutToSave.name, workoutToSave.aiDayNumber ?? todayDayNumber);

    if (alreadyCompleted) {
      Alert.alert(
        "Already completed",
        "You have already completed this workout today."
      );
      return;
    }

    const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const savedWorkout = await syncWorkout({
      client_id: clientId,
      name: workoutToSave.name,
      category: workoutToSave.category,
      duration: workoutToSave.duration,
      calories: workoutToSave.calories,
      workout_date: todayDate,
      completed_at: new Date().toISOString(),
    });

    const newWorkout: WorkoutRecord = {
      id: savedWorkout.client_id,
      name: savedWorkout.name,
      category: savedWorkout.category,
      duration: savedWorkout.duration,
      calories: savedWorkout.calories,
      date: savedWorkout.workout_date,
      completedAt: savedWorkout.completed_at,
    };

    setCompletedWorkouts((previous) => [...previous, newWorkout]);

    // The backend sync endpoint also marks the matching AI-plan exercise
    // complete for today's plan day. Refresh the plan progress for both views.
    try {
      const refreshedPlans = await loadSavedAIWorkoutPlans();
      setSavedAIPlans(refreshedPlans);
    } catch (refreshError) {
      console.warn("Workout saved, but AI plan progress refresh failed:", refreshError);
    }

    setShowSession(false);
    setActiveWorkout(null);
    Alert.alert(
      "Workout completed!",
      `${workoutToSave.name} was saved successfully${workoutToSave.aiDayNumber ? " and your weekly AI plan was updated" : ""}.`
    );
  } catch (error) {
    console.error("Unable to save workout:", error);
    Alert.alert(
      "Save failed",
      error instanceof Error
        ? error.message
        : "Your workout could not be saved. Please try again."
    );
  } finally {
    savingWorkoutKeysRef.current.delete(workoutKey);
    setIsSaving(false);
  }
};


  const handleGenerateAIPlan = async () => {
    if (isGeneratingPlan) return;
    if (hasCurrentWeekPlan) {
      Alert.alert(
        "This week's plan is locked",
        "You can follow your saved plan for the rest of this week. A new plan becomes available next Monday."
      );
      return;
    }

    setIsGeneratingPlan(true);

    try {
      const generatedPlan = await generateAIWorkoutPlan({
        days: planDays,
        workout_location: workoutMode,
      });
      // Save immediately so another plan cannot be generated in the same week.
      const saved = await saveAIWorkoutPlan(generatedPlan);
      setSavedAIPlans((previous) => [
        saved,
        ...previous.filter((item) => item.id !== saved.id),
      ]);
      setAiPlan(saved.plan);
      setActiveSavedPlanId(saved.id);
      Alert.alert(
        "Weekly plan created",
        "Your personalized plan is saved and locked for this week. A different plan can be generated next Monday."
      );
    } catch (error) {
      Alert.alert(
        "Unable to generate workout",
        error instanceof Error
          ? error.message
          : "Please check your connection and try again."
      );
    } finally {
      setIsGeneratingPlan(false);
    }
  };



  const handleMarkAIExerciseCompleted = async (
    dayNumber: number,
    exerciseName: string
  ) => {
    if (!activeSavedPlanId) {
      Alert.alert("Save your plan first", "Save this AI plan to track completed exercises.");
      return;
    }

    if (selectedDate !== getLocalDateString() || dayNumber !== getWeekdayNumber(getLocalDateString())) {
      Alert.alert(
        "Not available today",
        "Exercises can only be marked completed on their scheduled calendar day. Other days are read-only."
      );
      return;
    }

    const activePlan = savedAIPlans.find((item) => item.id === activeSavedPlanId);
    const exerciseKey = `${dayNumber}::${exerciseName}`;
    if (activePlan?.completedExercises.includes(exerciseKey)) return;
    if (savingAIExerciseKeysRef.current.has(exerciseKey)) return;

    savingAIExerciseKeysRef.current.add(exerciseKey);
    try {
      const updated = await markAIWorkoutExerciseCompleted(
        activeSavedPlanId,
        exerciseKey
      );
      setSavedAIPlans((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (error) {
      Alert.alert(
        "Progress not saved",
        error instanceof Error ? error.message : "Please try again."
      );
    } finally {
      savingAIExerciseKeysRef.current.delete(exerciseKey);
    }
  };


  const openExerciseVideo = async (url?: string) => {
    if (!url) {
      Alert.alert("Video unavailable", "A tutorial link was not provided for this exercise.");
      return;
    }

    const isYouTube =
      url.includes("youtube.com/") || url.includes("youtu.be/");

    if (!isYouTube) {
      Alert.alert("Invalid video link", "This exercise does not have a valid YouTube link.");
      return;
    }

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Unable to open video", "Please try again later.");
    }
  };

  const startWorkout = (exercise: Exercise) => {
    if (isWorkoutCompleted(exercise.name, exercise.aiDayNumber ?? todayDayNumber)) {
      Alert.alert(
        "Exercise already completed",
        "This exercise is locked for today. You can view it, but you cannot complete it again."
      );
      return;
    }
    if (selectedDate !== getLocalDateString()) {
      Alert.alert(
        "Workout is read-only",
        "You can start and complete this workout only on its scheduled day."
      );
      return;
    }
    setSelectedExercise(null);
    setActiveWorkout(exercise);
    setShowSession(true);
  };

  const toWorkoutExercise = (
    exercise: AIWorkoutPlan["days"][number]["exercises"][number],
    focus: string,
    dayDuration: number,
    dayNumber: number
  ): Exercise => {
    const duration = Number((exercise as any).duration_minutes) || Math.max(1, Math.round(dayDuration / 3));
    return {
      name: exercise.name,
      description: `${focus} · ${exercise.equipment || "Bodyweight"} · ${exercise.sets} sets of ${exercise.reps}`,
      category: focus || "Personalized",
      level: aiPlan?.level || "Personalized",
      duration,
      calories: estimateCalories(duration),
      benefits: [aiPlan?.goal || "Personalized fitness", focus || "Training"],
      instructions: exercise.instructions?.length
        ? exercise.instructions
        : ["Use a controlled range of motion.", "Stop if you feel pain or dizziness."],
      emoji: getExerciseEmoji(exercise.name, focus),
      aiDayNumber: dayNumber,
    };
  };

  const selectedPlanDay = (() => {
    if (!aiPlan?.days?.length) return null;
    const dateValue = new Date(`${selectedDate}T12:00:00`);
    const dayNumber = ((dateValue.getDay() + 6) % 7) + 1;
    return aiPlan.days.find((day) => day.day === dayNumber) ?? null;
  })();

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <GilroyBoldText style={styles.pageTitle}>
          Workout Tracker
        </GilroyBoldText>

        <DietCalendar
          selectedDate={selectedDate}
          setSelectedDate={setSelectedDate}
        />

        <GilroyRegularText style={styles.dateText}>
          Selected Date:{" "}
          {selectedDate.split("-").reverse().join("-")}
        </GilroyRegularText>

        {/* Personalized AI workout planner */}
        <TouchableOpacity
          style={styles.aiCard}
          activeOpacity={0.85}
          onPress={() => setShowAIPlanner(true)}
        >
          <Text style={styles.aiIcon}>✦</Text>

          <View style={{ flex: 1 }}>
            <GilroySemiBoldText style={styles.aiTitle}>
              {hasCurrentWeekPlan ? "Your Weekly AI Workout Plan" : "Create My AI Workout Plan"}
            </GilroySemiBoldText>
            <Text style={styles.aiSubtitle}>
              {hasCurrentWeekPlan ? "Plan locked for this week · New plan next Monday" : "Personalized training · Gym first · Home alternatives"}
            </Text>
          </View>

          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>

        {/* Activity summary */}
        <View style={styles.summaryCard}>
          <GilroyBoldText style={styles.summaryTitle}>
            Workout Summary
          </GilroyBoldText>

          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryEmoji}>⏱️</Text>
              <GilroyBoldText style={styles.summaryValue}>
                {totalMinutes}
              </GilroyBoldText>
              <GilroyRegularText style={styles.summaryLabel}>
                Minutes
              </GilroyRegularText>
            </View>

            <View style={styles.summaryItem}>
              <Text style={styles.summaryEmoji}>🔥</Text>
              <GilroyBoldText style={styles.summaryValue}>
                {totalCalories}
              </GilroyBoldText>
              <GilroyRegularText style={styles.summaryLabel}>
                Calories
              </GilroyRegularText>
            </View>

            <View style={styles.summaryItem}>
              <Text style={styles.summaryEmoji}>🏆</Text>
              <GilroyBoldText style={styles.summaryValue}>
                {completedWorkouts.length}
              </GilroyBoldText>
              <GilroyRegularText style={styles.summaryLabel}>
                Completed
              </GilroyRegularText>
            </View>
          </View>

          <Text style={styles.calorieEstimateNote}>Calories are estimated from completed workout minutes.</Text>

          <View style={styles.summaryTrack}>
            <View
              style={[
                styles.summaryFill,
                {
                  width: `${Math.min(
                    (totalMinutes / ACTIVITY_TARGET_MINUTES) * 100,
                    100
                  )}%`,
                },
              ]}
            />
          </View>

          <Text style={styles.targetText}>
            {Math.max(ACTIVITY_TARGET_MINUTES - totalMinutes, 0)} minutes to reach
            your 90-minute daily activity target
          </Text>
        </View>

        {/* Profile-personalized AI exercises for the selected weekday */}
        <GilroyBoldText style={styles.sectionTitle}>
          Today's Workout
        </GilroyBoldText>

        {!aiPlan || !selectedPlanDay ? (
          <View style={styles.historyCard}>
            <GilroyRegularText style={styles.emptyHistory}>
              Your personalized weekly workout will appear here after you create and save this week’s plan.
            </GilroyRegularText>
            <TouchableOpacity
              style={styles.startButton}
              onPress={() => setShowAIPlanner(true)}
            >
              <GilroyBoldText style={styles.startButtonText}>
                Generate My Weekly Plan
              </GilroyBoldText>
            </TouchableOpacity>
          </View>
        ) : (selectedPlanDay as any).is_rest_day ? (
          <View style={styles.historyCard}>
            <GilroyBoldText style={styles.aiDayTitle}>
              Sunday: Rest and Recovery
            </GilroyBoldText>
            <Text style={styles.aiPlanMeta}>
              Today is your scheduled recovery day. Rest, hydrate and allow your muscles to recover.
            </Text>
          </View>
        ) : (
          <View>
            <View style={styles.aiDayCard}>
              <GilroyBoldText style={styles.aiDayTitle}>
                {(selectedPlanDay as any).weekday || `Day ${selectedPlanDay.day}`}: {selectedPlanDay.focus}
              </GilroyBoldText>
              <Text style={styles.aiPlanMeta}>
                {selectedPlanDay.duration_minutes ?? 0} minutes planned
                {(selectedPlanDay as any).daily_target_minutes
                  ? ` · Daily target ${(selectedPlanDay as any).daily_target_minutes} min`
                  : ""}
              </Text>
            </View>

            {selectedPlanDay.exercises.map((exercise, index) => {
              const exerciseItem = toWorkoutExercise(
                exercise,
                selectedPlanDay.focus,
                selectedPlanDay.duration_minutes ?? 0,
                selectedPlanDay.day
              );
              const completed =
                isWorkoutCompleted(exercise.name, selectedPlanDay.day) ||
                Boolean(
                  savedAIPlans
                    .find((item) => item.id === activeSavedPlanId)
                    ?.completedExercises.includes(`${selectedPlanDay.day}::${exercise.name}`)
                );
              return (
                <TouchableOpacity
                  key={`${exercise.name}-${index}`}
                  style={styles.exerciseCard}
                  activeOpacity={0.85}
                  onPress={() => {
                    if (completed) {
                      Alert.alert(
                        "Exercise already completed",
                        "This exercise is locked for today. You can view its completed status, but you cannot complete it again."
                      );
                      return;
                    }
                    setSelectedExercise(exerciseItem);
                  }}
                >
                  <View style={styles.exerciseEmojiBox}>
                    <Text style={styles.exerciseEmoji}>{exerciseItem.emoji}</Text>
                  </View>
                  <View style={styles.exerciseInfo}>
                    <GilroySemiBoldText style={styles.exerciseName}>
                      {exercise.name}
                    </GilroySemiBoldText>
                    <Text style={styles.exerciseDescription}>
                      {exercise.equipment || "Equipment as listed in your plan"}
                    </Text>
                    <View style={styles.exerciseMeta}>
                      <Text style={styles.metaText}>
                        {exercise.sets} sets · {exercise.reps} reps
                      </Text>
                      <Text style={styles.metaText}>
                        ⏱ {(exercise as any).duration_minutes ?? 0} min
                      </Text>
                    </View>
                    <Text style={styles.levelText}>
                      {aiPlan.level || "Personalized"} · {selectedPlanDay.focus}
                    </Text>
                    <TouchableOpacity
                      onPress={() => openExerciseVideo(exercise.youtube_url || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${exercise.name} exercise tutorial`)}`)}
                      style={styles.inlineYoutubeButton}
                    >
                      <Text style={styles.inlineYoutubeText}>▶ YouTube tutorial</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.exerciseRight}>
                    {completed ? (
                      <Text style={styles.completedMark}>✓</Text>
                    ) : (
                      <Text style={styles.cardArrow}>›</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
            <Text style={styles.aiPlanMeta}>
              Open an exercise to view instructions and start tracking it.
            </Text>
          </View>
        )}

        {/* Workout history */}
        <GilroyBoldText style={styles.sectionTitle}>
          Workout History
        </GilroyBoldText>

        <View style={styles.historyCard}>
          {isLoading ? (
            <GilroyRegularText style={styles.emptyHistory}>
              Loading workout history...
            </GilroyRegularText>
          ) : completedWorkouts.length === 0 ? (
            <GilroyRegularText style={styles.emptyHistory}>
              No completed workouts yet. Start an exercise to
              build your workout history.
            </GilroyRegularText>
          ) : (
            completedWorkouts.map((workout) => (
              <View key={workout.id} style={styles.historyRow}>
                <Text style={styles.historyCheck}>✓</Text>
                <GilroySemiBoldText style={styles.historyName}>
                  {workout.name}
                </GilroySemiBoldText>
                <Text style={styles.historyDone}>Completed</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* AI workout planner modal */}
      <Modal
        visible={showAIPlanner}
        animationType="slide"
        transparent
        onRequestClose={() => setShowAIPlanner(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.aiPlannerModal}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.modalHeader}>
                <GilroyBoldText style={styles.modalTitle}>
                  AI Workout Planner
                </GilroyBoldText>
                <TouchableOpacity onPress={() => setShowAIPlanner(false)}>
                  <Text style={styles.closeButton}>×</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.aiPlannerIntro}>
                Your plan is generated from your saved profile, fitness goal,
                fitness level and health information. It will not use one
                generic routine for every user.
              </Text>

              <GilroyBoldText style={styles.detailHeading}>
                Where will you train?
              </GilroyBoldText>
              <View style={styles.aiChoiceRow}>
                {([
                  ["gym", "Gym (Recommended)"],
                  ["home", "Home"],
                  ["both", "Both"],
                ] as const).map(([value, label]) => (
                  <TouchableOpacity
                    key={value}
                    style={[
                      styles.aiChoice,
                      workoutMode === value && styles.aiChoiceActive,
                    ]}
                    onPress={() => !hasCurrentWeekPlan && setWorkoutMode(value)}
                    disabled={hasCurrentWeekPlan}
                  >
                    <Text
                      style={[
                        styles.aiChoiceText,
                        workoutMode === value && styles.aiChoiceTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <GilroyBoldText style={styles.detailHeading}>
                When do you prefer to work out?
              </GilroyBoldText>
              <View style={styles.aiChoiceRow}>
                {([
                  ["Morning", "Morning · 6:00 AM"],
                  ["Evening", "Evening · 5:00 PM"],
                ] as const).map(([value, label]) => (
                  <TouchableOpacity
                    key={value}
                    style={[
                      styles.aiChoice,
                      workoutTime === value && styles.aiChoiceActive,
                    ]}
                    onPress={() => handleWorkoutTimeChange(value)}
                  >
                    <Text
                      style={[
                        styles.aiChoiceText,
                        workoutTime === value && styles.aiChoiceTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <GilroyBoldText style={styles.detailHeading}>
                Weekly schedule
              </GilroyBoldText>
              <Text style={styles.aiPlanMeta}>
                Six training days from Monday to Saturday, with Sunday reserved for rest. Daily activity target: 90 minutes; the planned workout itself stays within your personalized session duration.
              </Text>

              {hasCurrentWeekPlan ? (
                <View style={styles.savedPlanStatus}>
                  <Text style={styles.savedPlanStatusText}>
                    ✓ This week's plan is locked. You can generate a different weekly plan next Monday.
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.startButton, isGeneratingPlan && { opacity: 0.65 }]}
                  onPress={handleGenerateAIPlan}
                  disabled={isGeneratingPlan}
                >
                  <GilroyBoldText style={styles.startButtonText}>
                    {isGeneratingPlan ? "Creating your plan..." : "Generate My Personalized Plan"}
                  </GilroyBoldText>
                </TouchableOpacity>
              )}

              {aiPlan && (
                <View style={styles.aiGeneratedPlan}>
                  {activeSavedPlanId ? (
                    <View style={styles.savedPlanStatus}>
                      <Text style={styles.savedPlanStatusText}>
                        ✓ Saved plan · Progress is being tracked
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.savedPlanStatus}>
                      <Text style={styles.savedPlanStatusText}>
                        Your generated plan is ready. Saving it locks the weekly schedule.
                      </Text>
                    </View>
                  )}
                  <GilroyBoldText style={styles.aiPlanTitle}>
                    Your Personalized Training Plan
                  </GilroyBoldText>
                  {aiPlan.goal ? (
                    <Text style={styles.aiPlanMeta}>Goal: {aiPlan.goal}</Text>
                  ) : null}
                  {aiPlan.level ? (
                    <Text style={styles.aiPlanMeta}>Level: {aiPlan.level}</Text>
                  ) : null}
                  {aiPlan.location ? (
                    <Text style={styles.aiPlanMeta}>Training: {aiPlan.location}</Text>
                  ) : null}
                  {(aiPlan as any).weekly_lock?.profile_changed ? (
                    <View style={styles.savedPlanStatus}>
                      <Text style={styles.savedPlanStatusText}>
                        Your profile has changed since this plan was created. This week's saved plan stays the same; generate a refreshed plan next week.
                      </Text>
                    </View>
                  ) : null}
                  {(aiPlan as any).weekly_lock?.week_start ? (
                    <Text style={styles.aiPlanMeta}>
                      Locked for {(aiPlan as any).weekly_lock.week_start} to {(aiPlan as any).weekly_lock.week_end}
                    </Text>
                  ) : null}

                  {aiPlan.days.map((day, dayIndex) => (
                    <View key={`${day.day}-${dayIndex}`} style={styles.aiDayCard}>
                      <GilroyBoldText style={styles.aiDayTitle}>
                        {(day as any).weekday || `Day ${day.day}`}: {day.focus}
                      </GilroyBoldText>
                      {day.duration_minutes ? (
                        <Text style={styles.aiPlanMeta}>
                          Approx. {day.duration_minutes} minutes
                        </Text>
                      ) : null}

                      {day.exercises.length === 0 ? (
                        <Text style={styles.aiPlanMeta}>
                          Rest day · Recovery and gentle mobility if comfortable
                        </Text>
                      ) : null}
                      {day.exercises.map((exercise, exerciseIndex) => (
                        <View
                          key={`${exercise.name}-${exerciseIndex}`}
                          style={styles.aiExerciseCard}
                        >
                          <GilroySemiBoldText style={styles.aiExerciseName}>
                            {exercise.name}
                          </GilroySemiBoldText>
                          <Text style={styles.aiPlanMeta}>
                            {(exercise as any).duration_minutes
                              ? `${(exercise as any).duration_minutes} min · `
                              : ""}
                            {exercise.sets} sets · {exercise.reps} reps
                            {exercise.rest_seconds
                              ? ` · ${exercise.rest_seconds}s rest`
                              : ""}
                          </Text>
                          {exercise.equipment ? (
                            <Text style={styles.aiPlanMeta}>
                              Equipment: {exercise.equipment}
                            </Text>
                          ) : null}
                          {exercise.instructions?.map((instruction, index) => (
                            <Text
                              key={`${index}-${instruction}`}
                              style={styles.aiInstruction}
                            >
                              {index + 1}. {instruction}
                            </Text>
                          ))}
                          {exercise.home_alternative ? (
                            <Text style={styles.aiAlternative}>
                              Home alternative: {exercise.home_alternative}
                            </Text>
                          ) : null}
                          {activeSavedPlanId && (() => {
                            const isCompleted = Boolean(
                              savedAIPlans
                                .find((item) => item.id === activeSavedPlanId)
                                ?.completedExercises.includes(`${day.day}::${exercise.name}`)
                            );
                            const canCompleteToday =
                              selectedDate === todayDate &&
                              day.day === todayDayNumber &&
                              (aiPlan as any).weekly_lock?.week_start === currentWeekStart;
                            return (
                              <View style={styles.exerciseCompleteRow}>
                                <View
                                  style={[
                                    styles.exerciseCheck,
                                    isCompleted && styles.exerciseCheckDone,
                                  ]}
                                >
                                  {isCompleted ? (
                                    <Text style={styles.exerciseCheckMark}>✓</Text>
                                  ) : null}
                                </View>
                                <TouchableOpacity
                                  disabled={isCompleted || !canCompleteToday}
                                  onPress={() => handleMarkAIExerciseCompleted(day.day, exercise.name)}
                                >
                                  <Text style={[
                                    styles.exerciseCompleteText,
                                    (!canCompleteToday || isCompleted) && { opacity: 0.65 },
                                  ]}>
                                    {isCompleted
                                      ? "Completed · Locked"
                                      : canCompleteToday
                                        ? "Mark exercise as completed"
                                        : "Read-only · Available on its scheduled day"}
                                  </Text>
                                </TouchableOpacity>
                              </View>
                            );
                          })()}
                          <TouchableOpacity
                            style={styles.youtubeButton}
                            onPress={() =>
                              openExerciseVideo(
                                exercise.youtube_url ||
                                  `https://www.youtube.com/results?search_query=${encodeURIComponent(`${exercise.name} exercise tutorial`)}`
                              )
                            }
                          >
                            <Text style={styles.youtubeButtonText}>
                              ▶  Watch YouTube Tutorial
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ))}

                  {aiPlan.recommendations?.length ? (
                    <>
                      <GilroyBoldText style={styles.detailHeading}>
                        Recommendations
                      </GilroyBoldText>
                      {aiPlan.recommendations.map((item, index) => (
                        <Text key={index} style={styles.aiInstruction}>
                          • {item}
                        </Text>
                      ))}
                    </>
                  ) : null}

                  {aiPlan.safety_notes?.length ? (
                    <>
                      <GilroyBoldText style={styles.detailHeading}>
                        Safety Notes
                      </GilroyBoldText>
                      {aiPlan.safety_notes.map((item, index) => (
                        <Text key={index} style={styles.aiInstruction}>
                          • {item}
                        </Text>
                      ))}
                    </>
                  ) : null}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Exercise details modal */}
      <Modal
        visible={selectedExercise !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedExercise(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.detailModal}>
            <ScrollView showsVerticalScrollIndicator={false}>
              {selectedExercise && (
                <>
                  <View style={styles.modalHeader}>
                    <GilroyBoldText style={styles.modalTitle}>
                      {selectedExercise.name}
                    </GilroyBoldText>

                    <TouchableOpacity
                      onPress={() => setSelectedExercise(null)}
                    >
                      <Text style={styles.closeButton}>×</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.detailEmoji}>
                    {selectedExercise.emoji}
                  </Text>

                  <Text style={styles.detailDescription}>
                    {selectedExercise.description}
                  </Text>

                  <View style={styles.detailStats}>
                    <Text style={styles.detailStat}>
                      ⏱ {selectedExercise.duration} minutes
                    </Text>
                    <Text style={styles.detailStat}>
                      🔥 {selectedExercise.calories} kcal
                    </Text>
                  </View>

                  <GilroyBoldText style={styles.detailHeading}>
                    Benefits
                  </GilroyBoldText>

                  <View style={styles.benefitRow}>
                    {selectedExercise.benefits.map((benefit) => (
                      <Text style={styles.benefitChip} key={benefit}>
                        {benefit}
                      </Text>
                    ))}
                  </View>

                  <GilroyBoldText style={styles.detailHeading}>
                    Instructions
                  </GilroyBoldText>

                  {selectedExercise.instructions.map(
                    (instruction, index) => (
                      <View
                        style={styles.instructionRow}
                        key={index}
                      >
                        <Text style={styles.instructionNumber}>
                          {index + 1}
                        </Text>
                        <Text style={styles.instructionText}>
                          {instruction}
                        </Text>
                      </View>
                    )
                  )}

                  <TouchableOpacity
                    style={[styles.startButton, !isSelectedDateToday && { opacity: 0.55 }]}
                    onPress={() => startWorkout(selectedExercise)}
                    disabled={!isSelectedDateToday}
                  >
                    <GilroyBoldText style={styles.startButtonText}>
                      {isSelectedDateToday ? "Start Workout" : "Read-only · Scheduled day only"}
                    </GilroyBoldText>
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Workout session modal */}
      <Modal
        visible={showSession}
        animationType="slide"
        transparent
        onRequestClose={() => setShowSession(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sessionModal}>
            <Text style={styles.sessionEmoji}>💪</Text>

            <GilroyBoldText style={styles.sessionTitle}>
              Workout Session
            </GilroyBoldText>

            <GilroySemiBoldText style={styles.sessionName}>
              {activeWorkout?.name}
            </GilroySemiBoldText>

            <Text style={styles.sessionInfo}>
              Planned duration: {activeWorkout?.duration} minutes
            </Text>

            <Text style={styles.sessionInfo}>
              Estimated calories: {activeWorkout?.calories} kcal
            </Text>

            <Text style={styles.sessionNote}>
              Complete your exercise at a comfortable pace.
              Stop if you feel pain or discomfort.
            </Text>

            {activeWorkout && isWorkoutCompleted(activeWorkout.name, activeWorkout.aiDayNumber ?? todayDayNumber) ? (
              <Text style={styles.sessionNote}>
                This exercise has already been completed today and is locked.
              </Text>
            ) : null}

            <TouchableOpacity
              style={styles.startButton}
              onPress={finishWorkout}
              disabled={
                isSaving ||
                selectedDate !== getLocalDateString() ||
                Boolean(activeWorkout && isWorkoutCompleted(activeWorkout.name, activeWorkout.aiDayNumber ?? todayDayNumber))
              }
            >
              <GilroyBoldText style={styles.startButtonText}>
                {isSaving
                  ? "Saving..."
                  : selectedDate !== getLocalDateString()
                    ? "Scheduled day ended"
                    : activeWorkout && isWorkoutCompleted(activeWorkout.name, activeWorkout.aiDayNumber ?? todayDayNumber)
                      ? "Completed · Locked"
                      : "Mark as Completed"}
              </GilroyBoldText>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setShowSession(false);
                setActiveWorkout(null);
              }}
            >
              <Text style={styles.cancelText}>Cancel Session</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (isDark: boolean) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: isDark ? "#121212" : "#E5E5E5",
  },
  content: {
    padding: 16,
    paddingBottom: 130,
    gap: 5,
  },
  pageTitle: {
    fontSize: 32,
    color: isDark ? "#FFFFFF" : "#111111",
    marginBottom: 16,
  },
  dateText: {
    fontSize: 14,
    color: isDark ? "#BBBBBB" : "#555555",
    marginTop: 5,
    marginBottom: 16,
  },
  aiCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  aiIcon: {
    fontSize: 30,
    color: "#F09E54",
  },
  aiTitle: {
    fontSize: 16,
    color: isDark ? "#FFFFFF" : "#222222",
  },
  aiSubtitle: {
    fontSize: 12,
    color: isDark ? "#BBBBBB" : "#888888",
    marginTop: 4,
  },
  arrow: {
    fontSize: 27,
    color: "#F09E54",
  },
  summaryCard: {
    backgroundColor: "#171717",
    padding: 18,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    marginTop: 18,
    marginBottom: 28,
    borderRadius: 14,
  },
  summaryTitle: {
    fontSize: 22,
    color: "#FFFFFF",
    marginBottom: 18,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  summaryItem: {
    alignItems: "center",
    flex: 1,
  },
  summaryEmoji: {
    fontSize: 23,
  },
  summaryValue: {
    fontSize: 25,
    color: "#FFFFFF",
    marginTop: 6,
  },
  summaryLabel: {
    fontSize: 12,
    color: "#BBBBBB",
    marginTop: 3,
  },
  summaryTrack: {
    height: 8,
    backgroundColor: "#444444",
    borderRadius: 10,
    marginTop: 20,
    overflow: "hidden",
  },
  summaryFill: {
    height: "100%",
    backgroundColor: "#F09E54",
    borderRadius: 10,
  },
  targetText: {
    color: "#BBBBBB",
    fontSize: 12,
    marginTop: 9,
  },
  sectionTitle: {
    fontSize: 26,
    color: isDark ? "#FFFFFF" : "#111111",
    marginBottom: 16,
    marginTop: 12,
  },
  categoryScroll: {
    marginBottom: 16,
    flexGrow: 0,
  },
  categoryButton: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginRight: 9,
  },
  categoryActive: {
    backgroundColor: "#F09E54",
  },
  categoryText: {
    fontSize: 13,
    color: isDark ? "#DDDDDD" : "#555555",
  },
  categoryTextActive: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
  exerciseCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 13,
    marginBottom: 15,
    flexDirection: "row",
    alignItems: "center",
  },
  exerciseEmojiBox: {
    height: 65,
    width: 65,
    borderRadius: 13,
    backgroundColor: "#FFF1E4",
    justifyContent: "center",
    alignItems: "center",
  },
  exerciseEmoji: {
    fontSize: 32,
  },
  exerciseInfo: {
    flex: 1,
    marginLeft: 12,
  },
  exerciseName: {
    fontSize: 17,
    color: isDark ? "#FFFFFF" : "#222222",
  },
  exerciseDescription: {
    fontSize: 11,
    color: isDark ? "#BBBBBB" : "#888888",
    lineHeight: 16,
    marginTop: 4,
  },
  exerciseMeta: {
    flexDirection: "row",
    gap: 10,
    marginTop: 7,
  },
  metaText: {
    fontSize: 11,
    color: isDark ? "#BBBBBB" : "#666666",
  },
  levelText: {
    fontSize: 11,
    color: "#E78B3F",
    marginTop: 5,
  },
  inlineYoutubeButton: {
    alignSelf: "flex-start",
    marginTop: 7,
    paddingVertical: 3,
  },
  inlineYoutubeText: {
    color: "#D92D2D",
    fontSize: 11,
    fontWeight: "700",
  },
  calorieEstimateNote: {
    color: "#BBBBBB",
    fontSize: 10,
    marginTop: 8,
  },
  exerciseRight: {
    paddingLeft: 5,
  },
  cardArrow: {
    fontSize: 25,
    color: "#F09E54",
  },
  completedMark: {
    fontSize: 22,
    color: "#36A66B",
    fontWeight: "bold",
  },
  savedPlansSection: {
    marginTop: 18,
    marginBottom: 4,
  },
  savedPlanCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 13,
    padding: 13,
    marginTop: 9,
    gap: 8,
  },
  savedPlanName: {
    color: isDark ? "#FFFFFF" : "#222222",
    fontSize: 14,
  },
  savedPlanMeta: {
    color: isDark ? "#BBBBBB" : "#777777",
    fontSize: 11,
    marginTop: 4,
    textTransform: "capitalize",
  },
  savedPlanProgress: {
    color: "#E78B3F",
    fontSize: 11,
    marginTop: 4,
  },
  savedPlanViewButton: {
    backgroundColor: "#F09E54",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  savedPlanViewText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  savedPlanDeleteButton: {
    width: 30,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  savedPlanDeleteText: {
    color: "#D9534F",
    fontSize: 22,
  },
  saveAIPlanButton: {
    backgroundColor: "#269B68",
    borderRadius: 10,
    padding: 13,
    alignItems: "center",
    marginBottom: 15,
  },
  saveAIPlanButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  savedPlanStatus: {
    backgroundColor: isDark ? "#183B2B" : "#E8F7EF",
    borderRadius: 9,
    padding: 11,
    marginBottom: 14,
  },
  savedPlanStatusText: {
    color: isDark ? "#9FE0B9" : "#237A4B",
    fontSize: 12,
    fontWeight: "600",
  },
  exerciseCompleteRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 9,
  },
  exerciseCheck: {
    width: 21,
    height: 21,
    borderWidth: 1.5,
    borderColor: "#E78B3F",
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  exerciseCheckDone: {
    backgroundColor: "#269B68",
    borderColor: "#269B68",
  },
  exerciseCheckMark: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  exerciseCompleteText: {
    color: isDark ? "#DDDDDD" : "#555555",
    fontSize: 12,
  },
  aiPlannerModal: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 35,
    maxHeight: "94%",
  },
  aiPlannerIntro: {
    color: isDark ? "#CCCCCC" : "#666666",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 12,
  },
  aiChoiceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  aiChoice: {
    borderWidth: 1,
    borderColor: isDark ? "#555555" : "#DDDDDD",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  dayChoice: {
    borderWidth: 1,
    borderColor: isDark ? "#555555" : "#DDDDDD",
    borderRadius: 10,
    minWidth: 46,
    alignItems: "center",
    paddingVertical: 10,
  },
  aiChoiceActive: {
    backgroundColor: "#F09E54",
    borderColor: "#F09E54",
  },
  aiChoiceText: {
    color: isDark ? "#DDDDDD" : "#444444",
    fontSize: 12,
    fontWeight: "600",
  },
  aiChoiceTextActive: {
    color: "#FFFFFF",
  },
  aiGeneratedPlan: {
    marginTop: 22,
  },
  aiPlanTitle: {
    fontSize: 21,
    color: isDark ? "#FFFFFF" : "#222222",
    marginBottom: 8,
  },
  aiPlanMeta: {
    color: isDark ? "#BBBBBB" : "#666666",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  aiDayCard: {
    backgroundColor: isDark ? "#292929" : "#F7F7F7",
    borderRadius: 13,
    padding: 13,
    marginTop: 16,
    marginBottom: 4,
  },
  aiDayTitle: {
    color: isDark ? "#FFFFFF" : "#222222",
    fontSize: 17,
  },
  aiExerciseCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  aiExerciseName: {
    color: isDark ? "#FFFFFF" : "#222222",
    fontSize: 15,
  },
  aiInstruction: {
    color: isDark ? "#CCCCCC" : "#555555",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  aiAlternative: {
    color: isDark ? "#FFB875" : "#B86A24",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  youtubeButton: {
    backgroundColor: "#D92D2D",
    borderRadius: 8,
    padding: 11,
    alignItems: "center",
    marginTop: 12,
  },
  youtubeButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  historyCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    padding: 16,
    borderRadius: 14,
    marginBottom: 20,
  },
  emptyHistory: {
    color: isDark ? "#BBBBBB" : "#888888",
    fontSize: 14,
    lineHeight: 21,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? "#333333" : "#EEEEEE",
  },
  historyCheck: {
    color: "#36A66B",
    fontSize: 18,
    marginRight: 10,
  },
  historyName: {
    flex: 1,
    color: isDark ? "#FFFFFF" : "#333333",
    fontSize: 15,
  },
  historyDone: {
    fontSize: 12,
    color: "#36A66B",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  detailModal: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 35,
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 25,
    color: isDark ? "#FFFFFF" : "#111111",
    flex: 1,
  },
  closeButton: {
    fontSize: 30,
    color: "#888888",
  },
  detailEmoji: {
    fontSize: 65,
    textAlign: "center",
    marginVertical: 18,
  },
  detailDescription: {
    fontSize: 14,
    color: isDark ? "#CCCCCC" : "#666666",
    lineHeight: 21,
  },
  detailStats: {
    flexDirection: "row",
    gap: 18,
    marginTop: 16,
    marginBottom: 16,
  },
  detailStat: {
    fontSize: 13,
    color: "#E78B3F",
  },
  detailHeading: {
    fontSize: 19,
    color: isDark ? "#FFFFFF" : "#222222",
    marginTop: 15,
    marginBottom: 10,
  },
  benefitRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  benefitChip: {
    backgroundColor: isDark ? "#3A2A1D" : "#FFF1E4",
    color: isDark ? "#FFB875" : "#D78337",
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 7,
    overflow: "hidden",
    fontSize: 12,
  },
  instructionRow: {
    flexDirection: "row",
    marginBottom: 12,
    alignItems: "flex-start",
  },
  instructionNumber: {
    backgroundColor: "#FFF1E4",
    color: "#D78337",
    overflow: "hidden",
    borderRadius: 15,
    width: 25,
    height: 25,
    textAlign: "center",
    textAlignVertical: "center",
    marginRight: 10,
    fontSize: 13,
  },
  instructionText: {
    flex: 1,
    fontSize: 13,
    color: isDark ? "#CCCCCC" : "#555555",
    lineHeight: 20,
  },
  startButton: {
    backgroundColor: "#F09E54",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 22,
  },
  startButtonText: {
    fontSize: 16,
    color: "#FFFFFF",
  },
  sessionModal: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 25,
    alignItems: "center",
    paddingBottom: 35,
  },
  sessionEmoji: {
    fontSize: 55,
    marginBottom: 12,
  },
  sessionTitle: {
    fontSize: 25,
    color: isDark ? "#FFFFFF" : "#111111",
  },
  sessionName: {
    fontSize: 20,
    color: "#E78B3F",
    marginTop: 10,
  },
  sessionInfo: {
    fontSize: 14,
    color: isDark ? "#CCCCCC" : "#666666",
    marginTop: 10,
  },
  sessionNote: {
    fontSize: 13,
    color: isDark ? "#BBBBBB" : "#888888",
    textAlign: "center",
    lineHeight: 20,
    marginTop: 20,
  },
  cancelButton: {
    padding: 14,
    marginTop: 8,
  },
  cancelText: {
    color: isDark ? "#BBBBBB" : "#888888",
    fontSize: 14,
  },
});
