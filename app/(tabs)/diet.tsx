import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
} from "react-native";

import {
  GilroyBoldText,
  GilroySemiBoldText,
  GilroyRegularText,
} from "../../components/Fonts";

import {
  fetchMealsForDate,
  syncMeal,
  deleteMeal as deleteBackendMeal,
} from "../../services/mealApi";

import {
  generateAIDietPlan,
  getCurrentAIDietPlan,
  confirmAIDietPlan,
  getPersonalizedRecipeRecommendations,
  type AIDietPlan,
  type NutritionTargets,
  type FoodPreference,
  type PersonalizedRecipe,
} from "../../services/aiDietApi";

import DietCalendar from "../../components/diet/DietCalendar";

import type { Meal, MealType } from "../../types/appData";


import { getLocalDateString } from "../../services/dateUtils";
import { useTheme } from "../../context/ThemeContext";

const mealTypes: MealType[] = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Snacks",
];

const MEAL_UNLOCK_MINUTES: Record<MealType, number> = {
  Breakfast: 7 * 60,
  Lunch: 12 * 60 + 30,
  Snacks: 16 * 60,
  Dinner: 19 * 60,
};

// Each meal can be added/checked only during its own time window.
const MEAL_LOCK_MINUTES: Record<MealType, number> = {
  Breakfast: 12 * 60 + 30,
  Lunch: 16 * 60,
  Snacks: 19 * 60,
  Dinner: 24 * 60,
};


const getCurrentMinuteOfDay = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

const defaultTargets: NutritionTargets = {
  // 120g protein (480 kcal) + 272.5g carbs (1090 kcal)
  // + 70g fat (630 kcal) = 2200 kcal.
  calories: 2200,
  protein: 120,
  carbs: 272.5,
  fats: 70,
};

export default function DietScreen() {
  const { isDark } = useTheme();
  const styles = useMemo(() => createStyles(isDark), [isDark]);
  const [aiPlan, setAiPlan] = useState<AIDietPlan | null>(null);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiModalVisible, setAiModalVisible] = useState(false);
  const [isSavingAIPlan, setIsSavingAIPlan] = useState(false);
  const [targets, setTargets] = useState<NutritionTargets>(defaultTargets);
  const [planStartDate, setPlanStartDate] = useState<string | null>(null);
  const [planEndDate, setPlanEndDate] = useState<string | null>(null);
  const [planLocked, setPlanLocked] = useState(false);
  const [isLoadingAIPlan, setIsLoadingAIPlan] = useState(true);
  const [foodPreference, setFoodPreference] =
    useState<FoodPreference>("vegetarian");
  const [recommendedRecipes, setRecommendedRecipes] =
    useState<PersonalizedRecipe[]>([]);
  const [isLoadingRecipes, setIsLoadingRecipes] = useState(true);
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [savingDoneMeal, setSavingDoneMeal] = useState<MealType | null>(null);

  const [selectedDate, setSelectedDate] = useState(
    getLocalDateString()
  );
  const [currentMinuteOfDay, setCurrentMinuteOfDay] = useState(
    getCurrentMinuteOfDay()
  );

  // Refresh the clock while the screen is open so meals unlock automatically.
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentMinuteOfDay(getCurrentMinuteOfDay());
    }, 15000);

    return () => clearInterval(interval);
  }, []);

  // Only today's diet log can be changed. Past dates are read-only.
  const today = getLocalDateString();
  const isReadOnlyDate = selectedDate < today;
  const canModifyMeals = selectedDate === today;

  const formatMealTime = (minutes: number) => {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const suffix = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${String(minute).padStart(2, "0")} ${suffix}`;
  };

  const isMealWindowOpen = (type: MealType) =>
    canModifyMeals &&
    currentMinuteOfDay >= MEAL_UNLOCK_MINUTES[type] &&
    currentMinuteOfDay < MEAL_LOCK_MINUTES[type];

  // Keep the existing helper name for add/save validation.
  const isMealUnlocked = (type: MealType) => isMealWindowOpen(type);

  const getMealWindowLabel = (type: MealType) => {
    const start = MEAL_UNLOCK_MINUTES[type];
    const end = MEAL_LOCK_MINUTES[type];

    if (currentMinuteOfDay < start) {
      return `Opens at ${formatMealTime(start)}`;
    }
    if (currentMinuteOfDay >= end) {
      return "Meal window closed";
    }
    return `Available until ${formatMealTime(end)}`;
  };

  const [meals, setMeals] = useState<Meal[]>([]);
  const [isLoadingMeals, setIsLoadingMeals] = useState(true);
  const [isSavingMeal, setIsSavingMeal] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);

  const [mealName, setMealName] = useState("");
  const [mealType, setMealType] = useState<MealType>("Breakfast");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fats, setFats] = useState("");

  // Restore the active seven-day plan from PostgreSQL when the screen opens.
  useEffect(() => {
    let isActive = true;

    const loadActivePlan = async () => {
      setIsLoadingAIPlan(true);

      try {
        const response = await getCurrentAIDietPlan();

        if (!isActive) return;

        if (response.has_active_plan && response.plan) {
          setAiPlan(response.plan);
          if (response.daily_targets) setTargets(response.daily_targets);
          setPlanStartDate(response.start_date ?? null);
          setPlanEndDate(response.end_date ?? null);
          setPlanLocked(Boolean(response.locked));
          setFoodPreference(
            response.food_preference ??
              response.plan.food_preference ??
              "vegetarian"
          );
        } else {
          setAiPlan(null);
          setPlanStartDate(null);
          setPlanEndDate(null);
          setPlanLocked(false);
          setFoodPreference("vegetarian");
        }
      } catch (error) {
        console.error("Unable to restore active AI diet plan:", error);
      } finally {
        if (isActive) setIsLoadingAIPlan(false);
      }
    };

    loadActivePlan();

    return () => {
      isActive = false;
    };
  }, []);

  const loadPersonalizedRecipes = async () => {
    setIsLoadingRecipes(true);
    setRecipeError(null);

    try {
      const response = await getPersonalizedRecipeRecommendations();
      setRecommendedRecipes(response.recommendations);
    } catch (error) {
      console.error("Unable to load personalized recipes:", error);
      setRecipeError(
        error instanceof Error
          ? error.message
          : "Unable to load personalized recipes."
      );
    } finally {
      setIsLoadingRecipes(false);
    }
  };

  // Recommendations are generated from the saved profile and recent meal history.
  // Refresh after the active-plan status is restored or changes.
  useEffect(() => {
    if (!isLoadingAIPlan) {
      loadPersonalizedRecipes();
    }
  }, [isLoadingAIPlan, planLocked]);

  const handleGenerateDietPlan = async () => {
  if (!canModifyMeals) {
    Alert.alert(
      "Past Date",
      "AI Diet Plan generation is available only for today."
    );
    return;
  }

  if (isGeneratingAI) return;

  setIsGeneratingAI(true);

  try {
    const result = await generateAIDietPlan(foodPreference);

    setAiPlan(result.plan);
    setTargets(result.daily_targets ?? defaultTargets);
    setPlanStartDate(result.start_date);
    setPlanEndDate(result.end_date);
    setPlanLocked(result.locked);
    setFoodPreference(
      result.food_preference ?? result.plan.food_preference ?? foodPreference
    );
    setAiModalVisible(true);
  } catch (error) {
    Alert.alert(
      "AI Diet Planner",
      error instanceof Error
        ? error.message
        : "Unable to generate your diet plan."
    );
  } finally {
    setIsGeneratingAI(false);
  }
};

  const handleSaveAIPlan = async () => {
    if (!canModifyMeals) {
      Alert.alert(
        "Past Date",
        "AI-generated meals can only be added to today's diet tracker."
      );
      return;
    }

    if (!aiPlan?.days?.length || isSavingAIPlan) return;

    // Match the selected calendar date to the corresponding day in the plan.
    // Only that day's meals are added to the tracker.
    const planStart = new Date(`${planStartDate ?? selectedDate}T00:00:00`);
    const trackerDate = new Date(`${selectedDate}T00:00:00`);
    const planDayIndex = Math.floor(
      (trackerDate.getTime() - planStart.getTime()) / (24 * 60 * 60 * 1000)
    );

    if (planDayIndex < 0 || planDayIndex >= aiPlan.days.length) {
      Alert.alert(
        "Plan Date",
        "The selected date is outside your active seven-day diet plan."
      );
      return;
    }

    const selectedDay = aiPlan.days[planDayIndex];

    if (!selectedDay.meals?.length) {
      Alert.alert("AI Diet Planner", "There are no generated meals to save.");
      return;
    }

    const mealsAvailableNow = selectedDay.meals.filter((meal) => {
      const normalized = meal.type.trim().toLowerCase();
      const type: MealType =
        normalized === "breakfast"
          ? "Breakfast"
          : normalized === "lunch"
            ? "Lunch"
            : normalized === "dinner"
              ? "Dinner"
              : "Snacks";
      return isMealUnlocked(type);
    });

    if (mealsAvailableNow.length === 0) {
      Alert.alert(
        "No Meals Available Yet",
        "Your first meal unlocks at 7:00 AM. You can add meals as their scheduled times arrive."
      );
      return;
    }

    setIsSavingAIPlan(true);

    try {
      for (const meal of mealsAvailableNow) {
        const normalizedType = meal.type.trim().toLowerCase();

        const type: MealType =
          normalizedType === "breakfast"
            ? "Breakfast"
            : normalizedType === "lunch"
              ? "Lunch"
              : normalizedType === "dinner"
                ? "Dinner"
                : "Snacks";

        // Stable IDs prevent duplicate AI meals if the save action is repeated.
        const clientId = `ai-${planStartDate ?? selectedDate}-day${planDayIndex + 1}-${normalizedType}`;

        await syncMeal({
          client_id: clientId,
          name: meal.name,
          type,
          calories: Number(meal.calories) || 0,
          protein: Number(meal.protein) || 0,
          carbs: Number(meal.carbs) || 0,
          fats: Number(meal.fats) || 0,
          meal_date: selectedDate,
        });
      }

      const backendMeals = await fetchMealsForDate(selectedDate);

      const formattedMeals: Meal[] = backendMeals.map((meal) => ({
        id: meal.client_id,
        name: meal.name,
        type: meal.type as MealType,
        calories: Number(meal.calories),
        protein: Number(meal.protein),
        carbs: Number(meal.carbs),
        fats: Number(meal.fats),
      }));

      // Lock the seven-day plan only after every meal has saved and the
      // tracker has been refreshed successfully.
      // The first successful tracker save commits the plan for seven days.
      // Remaining meal types can still be added later at their unlock times.
      const confirmedPlan = await confirmAIDietPlan();

      setMeals(formattedMeals);
      setPlanLocked(Boolean(confirmedPlan.locked));
      setPlanStartDate(confirmedPlan.start_date);
      setPlanEndDate(confirmedPlan.end_date);
      setFoodPreference(
        confirmedPlan.food_preference ??
          confirmedPlan.plan.food_preference ??
          foodPreference
      );
      if (confirmedPlan.daily_targets) {
        setTargets(confirmedPlan.daily_targets);
      }
      setAiPlan(confirmedPlan.plan);
      setAiModalVisible(false);

      Alert.alert(
        "Meals Saved",
        `${mealsAvailableNow.length} available meal(s) have been added. Your food preference and seven-day plan are now locked until ${confirmedPlan.end_date}. Other meals will unlock at their scheduled times.`
      );
    } catch (error) {
      Alert.alert(
        "Save Error",
        error instanceof Error
          ? error.message
          : "Some AI meals could not be saved. Check your meal list before retrying."
      );
    } finally {
      setIsSavingAIPlan(false);
    }
  };

// Load meals from PostgreSQL whenever the selected date changes.
useEffect(() => {
  let isActive = true;

  const loadMealsForDate = async () => {
    setIsLoadingMeals(true);

    try {
      const backendMeals = await fetchMealsForDate(selectedDate);

      const formattedMeals: Meal[] = backendMeals.map((meal) => ({
        id: meal.client_id,
        name: meal.name,
        type: meal.type as MealType,
        calories: Number(meal.calories),
        protein: Number(meal.protein),
        carbs: Number(meal.carbs),
        fats: Number(meal.fats),
      }));

      if (isActive) {
        setMeals(formattedMeals);
      }
    } catch (error) {
      console.error("Unable to load meals from backend:", error);

      if (isActive) {
        Alert.alert(
          "Loading Error",
          error instanceof Error
            ? error.message
            : "Unable to load meals from the server."
        );
      }
    } finally {
      if (isActive) {
        setIsLoadingMeals(false);
      }
    }
  };

  loadMealsForDate();

  return () => {
    isActive = false;
  };
}, [selectedDate]);

  // Calculate nutrition totals for the selected date.
  const totals = useMemo(() => {
    return meals
      .filter((meal) =>
        selectedDate < today ||
        currentMinuteOfDay >=
          MEAL_UNLOCK_MINUTES[meal.type as MealType]
      )
      .reduce(
        (sum, meal) => ({
          calories: sum.calories + meal.calories,
          protein: sum.protein + meal.protein,
          carbs: sum.carbs + meal.carbs,
          fats: sum.fats + meal.fats,
        }),
        {
          calories: 0,
          protein: 0,
          carbs: 0,
          fats: 0,
        }
      );
  }, [meals, selectedDate, today, currentMinuteOfDay]);

  // Select the AI-planned day matching the calendar date. This lets users
  // see upcoming meals before their meal window opens.
  const selectedPlanDay = useMemo(() => {
    if (!aiPlan?.days?.length || !planStartDate) return null;

    const planStart = new Date(`${planStartDate}T00:00:00`);
    const trackerDate = new Date(`${selectedDate}T00:00:00`);
    const dayIndex = Math.round(
      (trackerDate.getTime() - planStart.getTime()) / (24 * 60 * 60 * 1000)
    );

    if (dayIndex < 0 || dayIndex >= aiPlan.days.length) return null;
    return aiPlan.days[dayIndex];
  }, [aiPlan, planStartDate, selectedDate]);

  // The backend stores the fourth meal as "Snack" while the tracker
  // displays the section as "Snacks". Normalize both names so the planned
  // snack is found and shown in the Snacks section.
  const getPlannedMeal = (type: MealType) => {
    const sectionType = type === "Snacks" ? "snack" : type.toLowerCase();

    return selectedPlanDay?.meals?.find((meal) => {
      const plannedType = meal.type.trim().toLowerCase();
      return plannedType === sectionType ||
        (sectionType === "snack" && plannedType === "snacks");
    }) ?? null;
  };

  const getPlannedMealClientId = (type: MealType) => {
    const plannedMeal = getPlannedMeal(type);
    if (!plannedMeal) return null;
    return `ai-${planStartDate ?? selectedDate}-day${selectedPlanDay?.day ?? 1}-${plannedMeal.type.trim().toLowerCase()}`;
  };

  const handleDonePlannedMeal = async (type: MealType) => {
    if (!isMealWindowOpen(type)) {
      Alert.alert("Meal Not Available", `${type} can only be marked Done during its scheduled time.`);
      return;
    }

    const plannedMeal = getPlannedMeal(type);
    const clientId = getPlannedMealClientId(type);

    if (!plannedMeal || !clientId) {
      Alert.alert("No Planned Meal", "Generate or load your seven-day AI diet plan first.");
      return;
    }

    if (meals.some((meal) => meal.id === clientId)) return;
    if (savingDoneMeal) return;

    setSavingDoneMeal(type);

    try {
      await syncMeal({
        client_id: clientId,
        name: plannedMeal.name,
        type,
        calories: Number(plannedMeal.calories) || 0,
        protein: Number(plannedMeal.protein) || 0,
        carbs: Number(plannedMeal.carbs) || 0,
        fats: Number(plannedMeal.fats) || 0,
        meal_date: selectedDate,
      });

      const backendMeals = await fetchMealsForDate(selectedDate);
      const formattedMeals: Meal[] = backendMeals.map((meal) => ({
        id: meal.client_id,
        name: meal.name,
        type: meal.type as MealType,
        calories: Number(meal.calories),
        protein: Number(meal.protein),
        carbs: Number(meal.carbs),
        fats: Number(meal.fats),
      }));
      setMeals(formattedMeals);

      // The first completed planned meal commits the generated plan on the backend.
      if (!planLocked) {
        const confirmedPlan = await confirmAIDietPlan();
        setPlanLocked(Boolean(confirmedPlan.locked));
        setPlanStartDate(confirmedPlan.start_date);
        setPlanEndDate(confirmedPlan.end_date);
        setFoodPreference(
          confirmedPlan.food_preference ??
            confirmedPlan.plan.food_preference ??
            foodPreference
        );
        if (confirmedPlan.daily_targets) setTargets(confirmedPlan.daily_targets);
        setAiPlan(confirmedPlan.plan);
      }
    } catch (error) {
      Alert.alert(
        "Unable to Mark Done",
        error instanceof Error ? error.message : "The meal could not be saved. Please try again."
      );
    } finally {
      setSavingDoneMeal(null);
    }
  };

  const progress = (value: number, target: number) =>
    Math.min((value / target) * 100, 100);

  // Save a new meal to AsyncStorage.
const addMeal = async () => {
  if (!canModifyMeals) {
    Alert.alert(
      "Past Date",
      "You can only add meals to today's diet tracker."
    );
    return;
  }

  if (!isMealUnlocked(mealType)) {
    Alert.alert(
      "Meal Not Available Yet",
      `${mealType}: ${getMealWindowLabel(mealType)}.`
    );
    return;
  }

  if (isSavingMeal) {
    return;
  }

  if (!mealName.trim()) {
    Alert.alert("Missing meal name", "Please enter a meal name.");
    return;
  }

  const values = [calories, protein, carbs, fats];

  if (values.some((value) => value.trim() === "")) {
    Alert.alert(
      "Missing nutrition details",
      "Please enter calories, protein, carbohydrates and fats."
    );
    return;
  }

  const numbers = values.map(Number);

  if (
    numbers.some(
      (value) => !Number.isFinite(value) || value < 0
    )
  ) {
    Alert.alert(
      "Invalid values",
      "Please enter valid non-negative numbers."
    );
    return;
  }

  const newMeal: Meal = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: mealName.trim(),
    type: mealType,
    calories: numbers[0],
    protein: numbers[1],
    carbs: numbers[2],
    fats: numbers[3],
  };

  setIsSavingMeal(true);

  try {
    // Save meal to PostgreSQL.
    const savedMeal = await syncMeal({
      client_id: newMeal.id,
      name: newMeal.name,
      type: newMeal.type,
      calories: newMeal.calories,
      protein: newMeal.protein,
      carbs: newMeal.carbs,
      fats: newMeal.fats,
      meal_date: selectedDate,
    });

    // Update the displayed meal list.
    const formattedMeal: Meal = {
      id: savedMeal.client_id,
      name: savedMeal.name,
      type: savedMeal.type as MealType,
      calories: Number(savedMeal.calories),
      protein: Number(savedMeal.protein),
      carbs: Number(savedMeal.carbs),
      fats: Number(savedMeal.fats),
    };

    setMeals((current) => [...current, formattedMeal]);

    setMealName("");
    setCalories("");
    setProtein("");
    setCarbs("");
    setFats("");
    setMealType("Breakfast");

    setModalVisible(false);

    Alert.alert("Success", "Meal saved to your account!");
  } catch (error) {
    console.error("Unable to save meal:", error);

    Alert.alert(
      "Save Error",
      error instanceof Error
        ? error.message
        : "Your meal could not be saved. Please try again."
    );
  } finally {
    setIsSavingMeal(false);
  }
};


  // Remove a meal from the selected date.
const removeMeal = (id: string) => {
  if (!canModifyMeals) {
    Alert.alert(
      "Past Date",
      "Meals from previous dates are read-only and cannot be removed."
    );
    return;
  }

  Alert.alert(
    "Remove meal",
    "Are you sure you want to remove this meal?",
    [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteBackendMeal(id);

            setMeals((current) =>
              current.filter((meal) => meal.id !== id)
            );

            Alert.alert("Success", "Meal removed successfully.");
          } catch (error) {
            console.error("Unable to remove meal:", error);

            Alert.alert(
              "Remove Error",
              error instanceof Error
                ? error.message
                : "Unable to remove this meal. Please try again."
            );
          }
        },
      },
    ]
  );
};

  // Display a nutrition progress bar.
  const renderNutrition = (
    label: string,
    value: number,
    target: number,
    color: string,
    unit: string
  ) => (
    <View style={styles.nutritionItem}>
      <View style={styles.nutritionTop}>
        <GilroySemiBoldText style={styles.nutritionLabel}>
          {label}
        </GilroySemiBoldText>

        <GilroyRegularText style={styles.nutritionValue}>
          {value}{unit} / {target}{unit}
        </GilroyRegularText>
      </View>

      <View style={styles.progressBackground}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${progress(value, target)}%`,
              backgroundColor: color,
            },
          ]}
        />
      </View>
    </View>
  );

  // Display meals grouped by meal type.
  const renderMealSection = (type: MealType) => {
    const sectionMeals = meals.filter(
      (meal) => meal.type === type
    );

    return (
      <View style={styles.mealSection} key={type}>
        <View style={styles.sectionHeader}>
          <GilroyBoldText style={styles.sectionTitle}>
            {type}
          </GilroyBoldText>

          {canModifyMeals && (
            <TouchableOpacity
              disabled={!isMealWindowOpen(type)}
              onPress={() => {
                setMealType(type);
                setModalVisible(true);
              }}
            >
              <Text
                style={[
                  styles.addSmall,
                  !isMealWindowOpen(type) && styles.addSmallDisabled,
                ]}
              >
                {isMealWindowOpen(type) ? "+ Add" : getMealWindowLabel(type)}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {sectionMeals.length === 0 && !getPlannedMeal(type) ? (
          <View style={styles.emptyMeal}>
            <GilroyRegularText style={styles.emptyText}>
              No meal planned yet. Generate your AI diet plan to see what to prepare.
            </GilroyRegularText>
          </View>
        ) : (
          <>
          {sectionMeals.map((meal) => (
            <View style={styles.mealCard} key={meal.id}>
              <View style={styles.mealCardTop}>
                <View style={styles.mealIcon}>
                  <Text style={styles.mealEmoji}>
                    {type === "Breakfast"
                      ? "🍳"
                      : type === "Lunch"
                      ? "🥗"
                      : type === "Dinner"
                      ? "🍲"
                      : "🍎"}
                  </Text>
                </View>

                <View style={styles.mealInfo}>
                  <GilroySemiBoldText style={styles.mealName}>
                    {meal.name}
                  </GilroySemiBoldText>

                  <GilroyRegularText style={styles.mealCalories}>
                    {meal.calories} kcal
                  </GilroyRegularText>
                </View>

                {canModifyMeals && (
                  <TouchableOpacity
                    onPress={() => removeMeal(meal.id)}
                    style={styles.removeButton}
                  >
                    <Text style={styles.removeText}>×</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.macroRow}>
                <Text style={styles.macroText}>
                  Protein: {meal.protein}g
                </Text>

                <Text style={styles.macroText}>
                  Carbs: {meal.carbs}g
                </Text>

                <Text style={styles.macroText}>
                  Fats: {meal.fats}g
                </Text>
              </View>

              <TouchableOpacity
                style={styles.trackerRecipeLink}
                accessibilityRole="link"
                onPress={() => {
                  const searchUrl =
                    "https://www.youtube.com/results?search_query=" +
                    encodeURIComponent(`${meal.name} recipe how to make`);
                  Linking.openURL(searchUrl).catch(() =>
                    Alert.alert(
                      "Unable to open YouTube",
                      "Please check your internet connection and try again."
                    )
                  );
                }}
              >
                <Text style={styles.trackerRecipeLinkText}>
                  ▶  Watch recipe on YouTube
                </Text>
              </TouchableOpacity>
            </View>
          ))}
          {(() => {
            const plannedMeal = getPlannedMeal(type);
            const plannedClientId = getPlannedMealClientId(type);
            const alreadyDone = Boolean(
              plannedClientId && sectionMeals.some((meal) => meal.id === plannedClientId)
            );

            if (!plannedMeal || alreadyDone) {
              return alreadyDone ? (
                <View style={styles.doneMealRow}>
                  <Text style={styles.doneMealTick}>✓</Text>
                  <GilroySemiBoldText style={styles.doneMealText}>Done</GilroySemiBoldText>
                </View>
              ) : null;
            }

            return (
              <View style={styles.plannedMealCard}>
                <View style={styles.plannedMealHeader}>
                  <View style={{ flex: 1 }}>
                    <GilroySemiBoldText style={styles.mealName}>
                      {plannedMeal.name}
                    </GilroySemiBoldText>
                    <GilroyRegularText style={styles.mealCalories}>
                      {plannedMeal.calories} kcal · AI planned
                    </GilroyRegularText>
                  </View>
                  <Text style={styles.plannedMealEmoji}>
                    {type === "Breakfast" ? "🍳" : type === "Lunch" ? "🥗" : type === "Dinner" ? "🍲" : "🍎"}
                  </Text>
                </View>
                {plannedMeal.description ? (
                  <GilroyRegularText style={styles.emptyText}>
                    {plannedMeal.description}
                  </GilroyRegularText>
                ) : null}
                <View style={styles.macroRow}>
                  <Text style={styles.macroText}>Protein: {plannedMeal.protein}g</Text>
                  <Text style={styles.macroText}>Carbs: {plannedMeal.carbs}g</Text>
                  <Text style={styles.macroText}>Fats: {plannedMeal.fats}g</Text>
                </View>
                {!!plannedMeal.youtube_url && (
                  <TouchableOpacity
                    style={styles.trackerRecipeLink}
                    accessibilityRole="link"
                    onPress={() => Linking.openURL(plannedMeal.youtube_url).catch(() =>
                      Alert.alert("Unable to open YouTube", "Please check your internet connection and try again.")
                    )}
                  >
                    <Text style={styles.trackerRecipeLinkText}>▶  Watch how to prepare</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[
                    styles.doneActionButton,
                    (!isMealWindowOpen(type) || savingDoneMeal === type) && styles.doneActionButtonDisabled,
                  ]}
                  disabled={!isMealWindowOpen(type) || savingDoneMeal !== null}
                  onPress={() => handleDonePlannedMeal(type)}
                >
                  {savingDoneMeal === type ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <GilroySemiBoldText style={styles.doneActionButtonText}>
                      {isMealWindowOpen(type) ? "Done" : getMealWindowLabel(type)}
                    </GilroySemiBoldText>
                  )}
                </TouchableOpacity>
              </View>
            );
          })()}
          </>
        )}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <GilroyBoldText style={styles.title}>
          Diet Tracker
        </GilroyBoldText>

        <DietCalendar
          selectedDate={selectedDate}
          setSelectedDate={setSelectedDate}
        />

        <GilroyRegularText style={styles.selectedDate}>
          Selected Date:{" "}
          <Text style={styles.dateBold}>
            {selectedDate.split("-").reverse().join("-")}
          </Text>
        </GilroyRegularText>

        {isReadOnlyDate && (
          <View style={styles.readOnlyNotice}>
            <GilroyRegularText style={styles.readOnlyNoticeText}>
              Viewing past meals · This date is read-only
            </GilroyRegularText>
          </View>
        )}

        {planLocked && planStartDate && planEndDate && (
          <View style={styles.readOnlyNotice}>
            <GilroyRegularText style={styles.readOnlyNoticeText}>
              Seven-day AI plan active · {planStartDate} to {planEndDate}
            </GilroyRegularText>
          </View>
        )}

        {/* Daily calorie summary */}
        <View style={styles.calorieCard}>
          <GilroySemiBoldText style={styles.cardHeading}>
            Daily Calories
          </GilroySemiBoldText>

          <View style={styles.calorieRow}>
            <View>
              <GilroyBoldText style={styles.calorieNumber}>
                {totals.calories}
              </GilroyBoldText>

              <GilroyRegularText style={styles.calorieUnit}>
                kcal consumed
              </GilroyRegularText>
            </View>

            <View style={styles.targetBox}>
              <GilroySemiBoldText style={styles.targetNumber}>
                {targets.calories}
              </GilroySemiBoldText>

              <GilroyRegularText style={styles.targetLabel}>
                Daily goal
              </GilroyRegularText>
            </View>
          </View>

          <View style={styles.calorieTrack}>
            <View
              style={[
                styles.calorieFill,
                {
                  width: `${progress(
                    totals.calories,
                    targets.calories
                  )}%`,
                },
              ]}
            />
          </View>

          <GilroyRegularText style={styles.remainingText}>
            {Math.max(targets.calories - totals.calories, 0)} kcal
            remaining
          </GilroyRegularText>
        </View>

        {/* Nutrition summary */}
        <View style={styles.nutritionCard}>
          <GilroyBoldText style={styles.cardHeading}>
            Nutrition
          </GilroyBoldText>

          {renderNutrition(
            "Protein",
            totals.protein,
            targets.protein,
            "#A5D96A",
            "g"
          )}

          {renderNutrition(
            "Carbohydrates",
            totals.carbs,
            targets.carbs,
            "#65C8D0",
            "g"
          )}

          {renderNutrition(
            "Fats",
            totals.fats,
            targets.fats,
            "#F28B82",
            "g"
          )}
        </View>

        {/* Add and view meal actions */}
        <View style={styles.actionRow}>
          {canModifyMeals && (
            <TouchableOpacity
              style={[
                styles.addMealButton,
                !mealTypes.some(isMealWindowOpen) && styles.addMealButtonDisabled,
              ]}
              disabled={!mealTypes.some(isMealWindowOpen)}
              onPress={() => {
                const availableType = mealTypes.find(isMealWindowOpen);
                if (availableType) setMealType(availableType);
                setModalVisible(true);
              }}
            >
              <Text style={styles.actionIcon}>＋</Text>

              <GilroySemiBoldText style={styles.actionText}>
                Add Meal
              </GilroySemiBoldText>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={canModifyMeals ? styles.viewMealButton : styles.viewMealButtonFull}
            onPress={() =>
              Alert.alert(
                "Selected Date Meals",
                `You have added ${meals.length} meals for ${selectedDate}.`
              )
            }
          >
            <Text style={styles.actionIconDark}>☰</Text>

            <GilroySemiBoldText style={styles.actionTextDark}>
              View Meals
            </GilroySemiBoldText>
          </TouchableOpacity>
        </View>

        {/* Meal sections */}
        <GilroyBoldText style={styles.todayHeading}>
          Meals for Selected Date
        </GilroyBoldText>

        {isLoadingMeals ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color="#F09E54"
            />

            <GilroyRegularText style={styles.loadingText}>
              Loading meals...
            </GilroyRegularText>
          </View>
        ) : (
          mealTypes.map(renderMealSection)
        )}

        {/* AI recommendation */}
        {isLoadingAIPlan && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color="#F09E54" />
            <GilroyRegularText style={styles.loadingText}>
              Checking your saved AI diet plan...
            </GilroyRegularText>
          </View>
        )}

        <View style={styles.preferenceCard}>
          <GilroyBoldText style={styles.preferenceTitle}>
            Food Preference
          </GilroyBoldText>
          <GilroyRegularText style={styles.preferenceSubtitle}>
            {planLocked
              ? "Preference is locked for your active seven-day plan."
              : "Choose the food style for your seven-day AI plan."}
          </GilroyRegularText>
          <View style={styles.preferenceOptions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{
                selected: foodPreference === "vegetarian",
                disabled: planLocked,
              }}
              disabled={planLocked || isLoadingAIPlan || isGeneratingAI}
              onPress={() => setFoodPreference("vegetarian")}
              style={[
                styles.preferenceOption,
                foodPreference === "vegetarian" && styles.preferenceOptionActive,
                planLocked && styles.preferenceOptionDisabled,
              ]}
            >
              <Text style={styles.preferenceEmoji}>🥬</Text>
              <GilroySemiBoldText
                style={[
                  styles.preferenceOptionText,
                  foodPreference === "vegetarian" && styles.preferenceOptionTextActive,
                ]}
              >
                Vegetarian
              </GilroySemiBoldText>
              <GilroyRegularText style={styles.preferenceDescription}>
                Vegetarian meals only
              </GilroyRegularText>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{
                selected: foodPreference === "non_vegetarian",
                disabled: planLocked,
              }}
              disabled={planLocked || isLoadingAIPlan || isGeneratingAI}
              onPress={() => setFoodPreference("non_vegetarian")}
              style={[
                styles.preferenceOption,
                foodPreference === "non_vegetarian" && styles.preferenceOptionActive,
                planLocked && styles.preferenceOptionDisabled,
              ]}
            >
              <Text style={styles.preferenceEmoji}>🍗</Text>
              <GilroySemiBoldText
                style={[
                  styles.preferenceOptionText,
                  foodPreference === "non_vegetarian" && styles.preferenceOptionTextActive,
                ]}
              >
                Non-vegetarian
              </GilroySemiBoldText>
              <GilroyRegularText style={styles.preferenceDescription}>
                Both veg and non-veg
              </GilroyRegularText>
            </TouchableOpacity>
          </View>
          {planLocked && (
            <GilroyRegularText style={styles.preferenceLockedText}>
              You can choose a different preference after {planEndDate ?? "the plan expires"}.
            </GilroyRegularText>
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.recommendationButton,
            (!canModifyMeals || isGeneratingAI) && styles.saveButtonDisabled,
          ]}
          onPress={() => {
            if (planLocked && aiPlan) {
              setAiModalVisible(true);
              return;
            }
            handleGenerateDietPlan();
          }}
          disabled={!canModifyMeals || isGeneratingAI || isLoadingAIPlan}
        >
          {isGeneratingAI ? (
            <ActivityIndicator size="small" color="#F09E54" />
          ) : (
            <Text style={styles.sparkle}>✦</Text>
          )}

          <View style={{ flex: 1 }}>
            <GilroySemiBoldText style={styles.recommendationTitle}>
              {isGeneratingAI
                ? "Generating Your Diet Plan..."
                : planLocked
                  ? "View Your Active 7-Day Diet Plan"
                  : canModifyMeals
                    ? "Generate AI Diet Plan"
                    : "AI Diet Plan unavailable for past dates"}
            </GilroySemiBoldText>

            <Text style={styles.recommendationSubtitle}>
              {planLocked && planEndDate
                ? `Plan locked until ${planEndDate}`
                : canModifyMeals
                  ? "Personalized seven-day meals based on your fitness profile"
                  : "Available only when today's date is selected"}
            </Text>
          </View>

          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>

        {/* Personalized recipe recommendations */}
        <GilroyBoldText style={styles.todayHeading}>
          Recommended Recipes
        </GilroyBoldText>
        <GilroyRegularText style={styles.recipeSubtitle}>
          Suggestions based on your fitness profile and recent meal history.
        </GilroyRegularText>

        {isLoadingRecipes ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color="#F09E54" />
            <GilroyRegularText style={styles.loadingText}>
              Finding recipes for you...
            </GilroyRegularText>
          </View>
        ) : recipeError ? (
          <View style={styles.emptyMeal}>
            <GilroyRegularText style={styles.emptyText}>
              {recipeError}
            </GilroyRegularText>
            <TouchableOpacity
              style={styles.recipeLinkButton}
              onPress={loadPersonalizedRecipes}
            >
              <Text style={styles.recipeLinkText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : recommendedRecipes.length === 0 ? (
          <View style={styles.emptyMeal}>
            <GilroyRegularText style={styles.emptyText}>
              No recipe recommendations are available right now. Please try again later.
            </GilroyRegularText>
          </View>
        ) : (
          recommendedRecipes.map((recipe, index) => (
            <View style={styles.recipeCard} key={`${recipe.name}-${index}`}>
              <Text style={styles.recipeEmoji}>
                {recipe.dietary_type === "vegetarian" ? "🥗" : "🍗"}
              </Text>

              <View style={{ flex: 1 }}>
                <GilroySemiBoldText style={styles.recipeTitle}>
                  {recipe.name}
                </GilroySemiBoldText>
                <GilroyRegularText style={styles.recipeSubtitle}>
                  {recipe.dietary_type === "vegetarian" ? "Vegetarian" : "Non-vegetarian"}
                </GilroyRegularText>
                <GilroyRegularText style={styles.recipeSubtitle}>
                  {recipe.description}
                </GilroyRegularText>
                <GilroyRegularText style={styles.recipeNutrition}>
                  {recipe.calories} kcal  ·  P {recipe.protein}g  ·  C {recipe.carbs}g  ·  F {recipe.fats}g
                </GilroyRegularText>
                <TouchableOpacity
                  style={styles.recipeLinkButton}
                  accessibilityRole="link"
                  onPress={() => {
                    if (!recipe.youtube_url) return;
                    Linking.openURL(recipe.youtube_url).catch(() =>
                      Alert.alert(
                        "Unable to open YouTube",
                        "Please check your internet connection and try again."
                      )
                    );
                  }}
                  disabled={!recipe.youtube_url}
                >
                  <Text style={styles.recipeLinkText}>▶  Watch cooking videos</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Add Meal Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <GilroyBoldText style={styles.modalTitle}>
                Add a Meal
              </GilroyBoldText>

              <TouchableOpacity
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.closeButton}>×</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <GilroySemiBoldText style={styles.inputLabel}>
                Meal name
              </GilroySemiBoldText>

              <TextInput
                style={styles.input}
                placeholder="Enter food name"
                value={mealName}
                onChangeText={setMealName}
              />

              <GilroySemiBoldText style={styles.inputLabel}>
                Meal type
              </GilroySemiBoldText>

              <View style={styles.typeSelector}>
                {mealTypes.map((type) => (
                  <TouchableOpacity
                    key={type}
                    disabled={!isMealUnlocked(type)}
                    onPress={() => setMealType(type)}
                    style={[
                      styles.typeButton,
                      mealType === type && styles.typeButtonActive,
                      !isMealUnlocked(type) && styles.typeButtonDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.typeText,
                        mealType === type && styles.typeTextActive,
                        !isMealUnlocked(type) && styles.typeTextDisabled,
                      ]}
                    >
                      {isMealWindowOpen(type)
                        ? type
                        : `${type} · ${getMealWindowLabel(type)}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <GilroySemiBoldText style={styles.inputLabel}>
                Calories (kcal)
              </GilroySemiBoldText>

              <TextInput
                style={styles.input}
                placeholder="e.g. 250"
                keyboardType="numeric"
                value={calories}
                onChangeText={setCalories}
              />

              <GilroySemiBoldText style={styles.inputLabel}>
                Protein (g)
              </GilroySemiBoldText>

              <TextInput
                style={styles.input}
                placeholder="e.g. 15"
                keyboardType="numeric"
                value={protein}
                onChangeText={setProtein}
              />

              <GilroySemiBoldText style={styles.inputLabel}>
                Carbohydrates (g)
              </GilroySemiBoldText>

              <TextInput
                style={styles.input}
                placeholder="e.g. 30"
                keyboardType="numeric"
                value={carbs}
                onChangeText={setCarbs}
              />

              <GilroySemiBoldText style={styles.inputLabel}>
                Fats (g)
              </GilroySemiBoldText>

              <TextInput
                style={styles.input}
                placeholder="e.g. 8"
                keyboardType="numeric"
                value={fats}
                onChangeText={setFats}
              />

              <TouchableOpacity
                style={[
                  styles.saveButton,
                  isSavingMeal && styles.saveButtonDisabled,
                ]}
                onPress={addMeal}
                disabled={isSavingMeal}
              >
                <GilroyBoldText style={styles.saveButtonText}>
                  {isSavingMeal ? "Saving..." : "Save Meal"}
                </GilroyBoldText>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* AI Generated Diet Plan Modal */}
      <Modal
        visible={aiModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAiModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <GilroyBoldText style={styles.modalTitle}>
                AI Diet Plan
              </GilroyBoldText>

              <TouchableOpacity
                onPress={() => setAiModalVisible(false)}
                disabled={isSavingAIPlan}
              >
                <Text style={styles.closeButton}>×</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {aiPlan?.days?.map((day) => (
                <View key={day.day}>
                  <GilroyBoldText style={styles.todayHeading}>
                    Day {day.day}
                  </GilroyBoldText>

                  {day.meals?.map((meal, index) => (
                    <View key={`${day.day}-${index}`} style={styles.mealCard}>
                      <GilroySemiBoldText style={styles.mealName}>
                        {meal.type}: {meal.name}
                      </GilroySemiBoldText>

                      <GilroyRegularText style={styles.mealCalories}>
                        {meal.calories} kcal
                      </GilroyRegularText>

                      {meal.description ? (
                        <GilroyRegularText style={styles.emptyText}>
                          {meal.description}
                        </GilroyRegularText>
                      ) : null}

                      <TouchableOpacity
                        style={styles.recipeLinkButton}
                        onPress={() => {
                          const url = meal.youtube_url;
                          if (url) {
                            Linking.openURL(url).catch(() =>
                              Alert.alert("Unable to open YouTube", "Please try again.")
                            );
                          } else {
                            Alert.alert(
                              "Recipe link unavailable",
                              "This meal does not have a cooking video link."
                            );
                          }
                        }}
                        disabled={!meal.youtube_url}
                      >
                        <Text style={styles.recipeLinkText}>
                          ▶  Watch recipe on YouTube
                        </Text>
                      </TouchableOpacity>

                      <View style={styles.macroRow}>
                        <Text style={styles.macroText}>
                          Protein: {meal.protein}g
                        </Text>
                        <Text style={styles.macroText}>
                          Carbs: {meal.carbs}g
                        </Text>
                        <Text style={styles.macroText}>
                          Fats: {meal.fats}g
                        </Text>
                      </View>
                    </View>
                  ))}

                  <View style={styles.calorieCard}>
                    <GilroySemiBoldText style={styles.cardHeading}>
                      Daily Total
                    </GilroySemiBoldText>
                    <GilroyBoldText style={styles.calorieNumber}>
                      {day.total_calories} kcal
                    </GilroyBoldText>
                  </View>
                </View>
              ))}

              <GilroyBoldText style={styles.todayHeading}>
                AI Recommendations
              </GilroyBoldText>

              {aiPlan?.recommendations?.map((item, index) => (
                <View key={`recommendation-${index}`} style={styles.emptyMeal}>
                  <GilroyRegularText style={styles.emptyText}>
                    • {item}
                  </GilroyRegularText>
                </View>
              ))}

              {aiPlan?.health_notes?.length ? (
                <>
                  <GilroyBoldText style={styles.todayHeading}>
                    Health Notes
                  </GilroyBoldText>
                  {aiPlan.health_notes.map((item, index) => (
                    <View key={`health-note-${index}`} style={styles.emptyMeal}>
                      <GilroyRegularText style={styles.emptyText}>
                        • {item}
                      </GilroyRegularText>
                    </View>
                  ))}
                </>
              ) : null}

              <GilroyRegularText style={styles.loadingText}>
                Nutrition values are estimates. This plan is general
                information, not medical advice.
              </GilroyRegularText>

              {canModifyMeals ? (
                <TouchableOpacity
                  style={[
                    styles.saveButton,
                    isSavingAIPlan && styles.saveButtonDisabled,
                  ]}
                  onPress={handleSaveAIPlan}
                  disabled={isSavingAIPlan}
                >
                  {isSavingAIPlan ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <GilroyBoldText style={styles.saveButtonText}>
                      Add AI Meals to My Tracker
                    </GilroyBoldText>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.emptyMeal}>
                  <GilroyRegularText style={styles.emptyText}>
                    This is a past date. AI meals cannot be added to historical records.
                  </GilroyRegularText>
                </View>
              )}

              <TouchableOpacity
                style={styles.viewMealButton}
                onPress={() => setAiModalVisible(false)}
                disabled={isSavingAIPlan}
              >
                <GilroySemiBoldText style={styles.actionTextDark}>
                  Close
                </GilroySemiBoldText>
              </TouchableOpacity>
            </ScrollView>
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
    paddingBottom: 120,
  },

  title: {
    fontSize: 32,
    color: isDark ? "#F5F5F5" : "#111111",
    marginBottom: 16,
  },

  selectedDate: {
    fontSize: 14,
    color: isDark ? "#BDBDBD" : "#555555",
    marginBottom: 16,
  },

  dateBold: {
    fontWeight: "bold",
    color: isDark ? "#F5F5F5" : "#111111",
  },

  readOnlyNotice: {
    backgroundColor: isDark ? "#30271F" : "#FFF1E4",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },

  readOnlyNoticeText: {
    color: isDark ? "#F3C18F" : "#A96325",
    fontSize: 13,
  },

  calorieCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },

  cardHeading: {
    fontSize: 22,
    color: isDark ? "#F5F5F5" : "#111111",
    marginBottom: 14,
  },

  calorieRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  calorieNumber: {
    fontSize: 38,
    color: "#F09E54",
  },

  calorieUnit: {
    fontSize: 14,
    color: isDark ? "#BDBDBD" : "#888888",
  },

  targetBox: {
    backgroundColor: isDark ? "#38291D" : "#FFF1E4",
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
  },

  targetNumber: {
    fontSize: 20,
    color: "#E78B3F",
  },

  targetLabel: {
    fontSize: 12,
    color: isDark ? "#BDBDBD" : "#888888",
  },

  calorieTrack: {
    height: 10,
    backgroundColor: isDark ? "#383838" : "#F0E5DB",
    borderRadius: 10,
    marginTop: 18,
    overflow: "hidden",
  },

  calorieFill: {
    height: "100%",
    backgroundColor: "#F09E54",
    borderRadius: 10,
  },

  remainingText: {
    color: isDark ? "#BDBDBD" : "#888888",
    fontSize: 12,
    marginTop: 8,
  },

  nutritionCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },

  nutritionItem: {
    marginBottom: 15,
  },

  nutritionTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },

  nutritionLabel: {
    fontSize: 15,
    color: isDark ? "#F5F5F5" : "#333333",
  },

  nutritionValue: {
    fontSize: 13,
    color: isDark ? "#BDBDBD" : "#777777",
  },

  progressBackground: {
    height: 9,
    backgroundColor: isDark ? "#383838" : "#EEEEEE",
    borderRadius: 10,
    overflow: "hidden",
  },

  progressFill: {
    height: "100%",
    borderRadius: 10,
  },

  actionRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 22,
  },

  addMealButton: {
    flex: 1,
    backgroundColor: "#F09E54",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },

  addMealButtonDisabled: {
    opacity: 0.45,
  },

  viewMealButtonFull: {
    flex: 1,
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },

  viewMealButton: {
    flex: 1,
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },

  actionIcon: {
    fontSize: 19,
    color: "#FFFFFF",
  },

  actionIconDark: {
    fontSize: 19,
    color: isDark ? "#F5F5F5" : "#333333",
  },

  actionText: {
    color: "#FFFFFF",
    fontSize: 15,
  },

  actionTextDark: {
    color: isDark ? "#F5F5F5" : "#333333",
    fontSize: 15,
  },

  todayHeading: {
    fontSize: 25,
    color: isDark ? "#F5F5F5" : "#111111",
    marginBottom: 12,
    marginTop: 6,
  },

  mealSection: {
    marginBottom: 16,
  },

  plannedMealCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginTop: 8,
  },

  plannedMealHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },

  plannedMealEmoji: {
    fontSize: 27,
    marginLeft: 10,
  },

  doneActionButton: {
    backgroundColor: "#F09E54",
    borderRadius: 12,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#E78B3F",
    shadowColor: "#C96F2B",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 3,
  },

  doneActionButtonDisabled: {
    backgroundColor: isDark ? "#493526" : "#FFF0E2",
    borderColor: isDark ? "#765033" : "#F6C79F",
    shadowOpacity: 0,
    elevation: 0,
  },

  doneActionButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.3,
  },

  doneMealRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "#243A2B" : "#EAF5EC",
    borderWidth: 1,
    borderColor: isDark ? "#426B4D" : "#B8DCC0",
    borderRadius: 12,
    padding: 13,
    marginTop: 8,
  },

  doneMealTick: {
    color: "#2E9D55",
    fontSize: 20,
    fontWeight: "bold",
    marginRight: 10,
  },

  doneMealText: {
    color: isDark ? "#B9E7C5" : "#267A42",
    fontSize: 14,
    fontWeight: "700",
  },

  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },

  sectionTitle: {
    fontSize: 19,
    color: isDark ? "#F5F5F5" : "#333333",
  },

  addSmall: {
    color: "#E78B3F",
    fontSize: 15,
    fontWeight: "bold",
  },

  addSmallDisabled: {
    color: isDark ? "#777777" : "#A0A0A0",
    fontSize: 11,
    fontWeight: "500",
  },

  typeButtonDisabled: {
    opacity: 0.45,
  },

  typeTextDisabled: {
    color: isDark ? "#777777" : "#999999",
  },

  mealCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },

  mealCardTop: {
    flexDirection: "row",
    alignItems: "center",
  },

  mealIcon: {
    height: 48,
    width: 48,
    backgroundColor: isDark ? "#38291D" : "#FFF1E4",
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },

  mealEmoji: {
    fontSize: 25,
  },

  mealInfo: {
    flex: 1,
    marginLeft: 12,
  },

  mealName: {
    fontSize: 16,
    color: isDark ? "#F5F5F5" : "#222222",
  },

  mealCalories: {
    color: "#E78B3F",
    fontSize: 13,
    marginTop: 3,
  },

  removeButton: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },

  removeText: {
    fontSize: 25,
    color: isDark ? "#BDBDBD" : "#999999",
  },

  macroRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: isDark ? "#3A3A3A" : "#EEEEEE",
    marginTop: 12,
    paddingTop: 10,
  },

  macroText: {
    fontSize: 12,
    color: isDark ? "#BDBDBD" : "#777777",
  },

  emptyMeal: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    padding: 16,
    borderRadius: 12,
  },

  emptyText: {
    color: isDark ? "#BDBDBD" : "#999999",
    fontSize: 14,
  },

  loadingContainer: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    padding: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    color: isDark ? "#BDBDBD" : "#888888",
    fontSize: 14,
    marginTop: 10,
  },

  recommendationButton: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
    marginBottom: 20,
  },

  sparkle: {
    fontSize: 28,
    color: "#F09E54",
  },

  recommendationTitle: {
    fontSize: 16,
    color: isDark ? "#F5F5F5" : "#222222",
  },

  recommendationSubtitle: {
    fontSize: 12,
    color: isDark ? "#BDBDBD" : "#888888",
    marginTop: 4,
  },

  arrow: {
    fontSize: 28,
    color: "#F09E54",
  },

  preferenceCard: {
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
  },

  preferenceTitle: {
    fontSize: 18,
    color: isDark ? "#F5F5F5" : "#222222",
  },

  preferenceSubtitle: {
    fontSize: 12,
    color: isDark ? "#BDBDBD" : "#888888",
    marginTop: 5,
  },

  preferenceOptions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },

  preferenceOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: isDark ? "#444444" : "#DDDDDD",
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
  },

  preferenceOptionActive: {
    borderColor: "#F09E54",
    backgroundColor: isDark ? "#38291D" : "#FFF1E4",
  },

  preferenceOptionDisabled: {
    opacity: 0.75,
  },

  preferenceEmoji: {
    fontSize: 24,
    marginBottom: 6,
  },

  preferenceOptionText: {
    fontSize: 13,
    color: isDark ? "#E5E5E5" : "#333333",
    textAlign: "center",
  },

  preferenceOptionTextActive: {
    color: "#E78B3F",
  },

  preferenceDescription: {
    fontSize: 10,
    color: isDark ? "#BDBDBD" : "#777777",
    textAlign: "center",
    marginTop: 4,
  },

  preferenceLockedText: {
    fontSize: 11,
    color: "#E78B3F",
    marginTop: 10,
  },

  trackerRecipeLink: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingVertical: 5,
    paddingHorizontal: 2,
  },

  trackerRecipeLinkText: {
    color: "#D9782E",
    fontSize: 13,
    fontWeight: "600",
  },

  recipeLinkButton: {
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: isDark ? "#38291D" : "#FFF1E4",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
  },

  recipeLinkText: {
    color: "#D9782E",
    fontSize: 13,
    fontWeight: "600",
  },

  recipeCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    gap: 14,
  },

  recipeEmoji: {
    fontSize: 34,
  },

  recipeTitle: {
    fontSize: 16,
    color: isDark ? "#F5F5F5" : "#222222",
  },

  recipeSubtitle: {
    fontSize: 12,
    color: isDark ? "#BDBDBD" : "#888888",
    marginTop: 4,
  },

  recipeNutrition: {
    fontSize: 11,
    color: isDark ? "#D0D0D0" : "#666666",
    marginTop: 7,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },

  modalCard: {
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
    marginBottom: 18,
  },

  modalTitle: {
    fontSize: 25,
    color: isDark ? "#F5F5F5" : "#111111",
  },

  closeButton: {
    fontSize: 30,
    color: isDark ? "#BDBDBD" : "#888888",
  },

  inputLabel: {
    fontSize: 14,
    color: isDark ? "#F5F5F5" : "#333333",
    marginBottom: 7,
    marginTop: 10,
  },

  input: {
    backgroundColor: isDark ? "#292929" : "#FFFFFF",
    borderWidth: 1,
    borderColor: isDark ? "#444444" : "#DDDDDD",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: isDark ? "#F5F5F5" : "#222222",
  },

  typeSelector: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  typeButton: {
    borderWidth: 1,
    borderColor: isDark ? "#444444" : "#DDDDDD",
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 9,
  },

  typeButtonActive: {
    backgroundColor: "#F09E54",
    borderColor: "#F09E54",
  },

  typeText: {
    fontSize: 12,
    color: isDark ? "#BDBDBD" : "#555555",
  },

  typeTextActive: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },

  saveButton: {
    backgroundColor: "#F09E54",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 22,
  },

  saveButtonDisabled: {
    opacity: 0.6,
  },

  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
  },
});
