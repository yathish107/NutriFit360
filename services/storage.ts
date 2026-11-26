
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AppData } from "../types/appData";

const STORAGE_KEY = "@nutrifit360_app_data";

export const defaultAppData: AppData = {
  mealsByDate: {},
  workouts: [],
  profile: {
    name: "User",
    email: "user@example.com",
    age: "21",
    height: "1.70",
    weight: "65",
    gender: "Male",
    fitnessLevel: "Normal",
    fitnessGoal: "Weight Loss",
    fitnessType: "Muscular Fitness",
    diabetes: "No",
    hypertension: "No",
    notifications: true,
    workoutReminders: true,
    mealReminders: true,
    hydrationReminders: true,
    darkMode: false,
  },
};

function getDefaultAppData(): AppData {
  return {
    ...defaultAppData,
    mealsByDate: {},
    workouts: [],
    profile: { ...defaultAppData.profile },
  };
}

export async function loadAppData(): Promise<AppData> {
  try {
    const savedData = await AsyncStorage.getItem(STORAGE_KEY);

    if (!savedData) {
      return getDefaultAppData();
    }

    const parsedData = JSON.parse(savedData) as Partial<AppData>;

    return {
      ...getDefaultAppData(),
      ...parsedData,
      mealsByDate: parsedData.mealsByDate ?? {},
      workouts: parsedData.workouts ?? [],
      profile: {
        ...defaultAppData.profile,
        ...parsedData.profile,
      },
    };
  } catch (error) {
    console.error("Error loading NutriFit360 data:", error);
    return getDefaultAppData();
  }
}

export async function saveAppData(data: AppData): Promise<void> {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(data)
    );
  } catch (error) {
    console.error("Error saving NutriFit360 data:", error);
    throw error;
  }
}

export async function clearAppData(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error("Error clearing NutriFit360 data:", error);
    throw error;
  }
}
