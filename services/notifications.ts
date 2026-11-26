import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { loadAppData } from "./storage";

export type WorkoutTime = "Morning" | "Evening";

export interface ReminderPreferences {
  notifications?: boolean;
  workoutReminders?: boolean;
  mealReminders?: boolean;
  hydrationReminders?: boolean;
  workoutTime?: WorkoutTime | string;
}

const APP_TAG = "nutrifit360";
const CHANNEL_ID = "nutrifit360-reminders";

const MEAL_REMINDERS = [
  { title: "Breakfast time", body: "Start your day with a nourishing breakfast.", hour: 7, minute: 0 },
  { title: "Lunch time", body: "Take a break and enjoy your lunch.", hour: 12, minute: 30 },
  { title: "Snack time", body: "A healthy snack can keep your energy up.", hour: 16, minute: 0 },
  { title: "Dinner time", body: "It's time for your evening meal.", hour: 19, minute: 0 },
];

const HYDRATION_REMINDERS = [
  { title: "Hydration reminder", body: "Have a glass of water and stay hydrated.", hour: 10, minute: 0 },
  { title: "Hydration reminder", body: "Take a moment to drink some water.", hour: 14, minute: 0 },
  { title: "Hydration reminder", body: "Keep your hydration on track.", hour: 18, minute: 0 },
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "NutriFit360 reminders",
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    sound: "default",
  });
}

async function hasNotificationPermission(requestPermission: boolean) {
  await ensureAndroidChannel();

  let permission = await Notifications.getPermissionsAsync();

  if (!permission.granted && requestPermission) {
    permission = await Notifications.requestPermissionsAsync();
  }

  return permission.granted;
}

async function cancelNutriFit360Reminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  const appReminders = scheduled.filter(
    (item) => item.content.data?.app === APP_TAG
  );

  await Promise.all(
    appReminders.map((item) =>
      Notifications.cancelScheduledNotificationAsync(item.identifier)
    )
  );
}

async function scheduleDaily(
  reminderType: "workout" | "meal" | "hydration",
  title: string,
  body: string,
  hour: number,
  minute: number
) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: "default",
      data: { app: APP_TAG, reminderType },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
    },
  });
}

async function scheduleWeeklyWorkout(
  title: string,
  body: string,
  hour: number,
  minute: number,
  weekday: number
) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: "default",
      data: { app: APP_TAG, reminderType: "workout" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday,
      hour,
      minute,
      ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
    },
  });
}

/**
 * Rebuilds only NutriFit360's local reminders.
 * Existing reminders are cancelled first, so repeated app launches or
 * preference changes never create duplicate schedules.
 */
export async function syncReminderNotifications(
  preferences: ReminderPreferences,
  options: { requestPermission?: boolean } = {}
): Promise<boolean> {
  await cancelNutriFit360Reminders();

  if (!preferences.notifications) return true;

  const permitted = await hasNotificationPermission(
    options.requestPermission ?? false
  );

  if (!permitted) return false;

  if (preferences.workoutReminders) {
    const isEvening = preferences.workoutTime === "Evening";
    // The app's AI workout week is Monday through Saturday; Sunday is rest day.
    // Expo's weekly trigger uses 1=Sunday, 2=Monday, ... 7=Saturday.
    for (let weekday = 2; weekday <= 7; weekday += 1) {
      await scheduleWeeklyWorkout(
        "Workout reminder",
        isEvening
          ? "It's time for your evening workout. Let's get moving!"
          : "It's time for your morning workout. Start strong!",
        isEvening ? 17 : 6,
        0,
        weekday
      );
    }
  }

  if (preferences.mealReminders) {
    for (const meal of MEAL_REMINDERS) {
      await scheduleDaily("meal", meal.title, meal.body, meal.hour, meal.minute);
    }
  }

  if (preferences.hydrationReminders) {
    for (const reminder of HYDRATION_REMINDERS) {
      await scheduleDaily(
        "hydration",
        reminder.title,
        reminder.body,
        reminder.hour,
        reminder.minute
      );
    }
  }

  return true;
}

export async function syncReminderNotificationsFromStorage(
  requestPermission = false
): Promise<boolean> {
  const appData = await loadAppData();
  return syncReminderNotifications(
    appData.profile as ReminderPreferences,
    { requestPermission }
  );
}
