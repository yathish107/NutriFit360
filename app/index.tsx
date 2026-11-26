import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";

import { useTheme } from "../context/ThemeContext";
import { getToken } from "../services/api";
import { fetchMyAccount, fetchMyProfile } from "../services/profileApi";
import { loadAppData, saveAppData } from "../services/storage";
import { syncReminderNotifications } from "../services/notifications";

type Destination = "/(auth)/login" | "/(tabs)";

export default function Index() {
  const { isDark } = useTheme();
  const [destination, setDestination] = useState<Destination | null>(null);

  useEffect(() => {
    let isActive = true;

    async function checkAuthentication() {
      const token = await getToken();

      if (!token) {
        if (isActive) setDestination("/(auth)/login");
        return;
      }

      try {
        const appData = await loadAppData();

        try {
          const account = await fetchMyAccount();
          let cachedProfile: any = {
            ...appData.profile,
            name: account.username,
            email: account.email,
          };

          try {
            const backendProfile = await fetchMyProfile();
            cachedProfile = {
              ...cachedProfile,
              name: backendProfile.name || account.username,
              age: backendProfile.age?.toString() ?? cachedProfile.age,
              height:
                backendProfile.height != null
                  ? (backendProfile.height / 100).toFixed(2)
                  : cachedProfile.height,
              weight: backendProfile.weight?.toString() ?? cachedProfile.weight,
              gender: backendProfile.gender ?? cachedProfile.gender,
              fitnessGoal:
                backendProfile.fitness_goal ?? cachedProfile.fitnessGoal,
              fitnessLevel:
                backendProfile.fitness_level ?? cachedProfile.fitnessLevel,
              fitnessType:
                backendProfile.activity_type ?? cachedProfile.fitnessType,
              diabetes: backendProfile.diabetes ?? cachedProfile.diabetes,
              hypertension:
                backendProfile.hypertension ?? cachedProfile.hypertension,
            };
          } catch (profileError) {
            const message =
              profileError instanceof Error
                ? profileError.message.toLowerCase()
                : "";

            // A profile is optional until the user completes profile setup.
            if (!message.includes("profile not found")) {
              if (!(await getToken())) {
                throw new Error("Your session has expired. Please log in again.");
              }
              console.warn("Profile refresh unavailable; using cached data:", profileError);
            }
          }

          await saveAppData({
            ...appData,
            profile: cachedProfile,
          });

          try {
            await syncReminderNotifications(cachedProfile, {
              requestPermission: true,
            });
          } catch (notificationError) {
            console.warn("Reminder scheduling failed:", notificationError);
          }
        } catch (authError) {
          const message =
            authError instanceof Error ? authError.message.toLowerCase() : "";

          // apiRequest removes an expired/invalid token after a 401 response.
          if (
            message.includes("session has expired") ||
            message.includes("401") ||
            !(await getToken())
          ) {
            if (isActive) setDestination("/(auth)/login");
            return;
          }

          // Keep the saved session when the server is temporarily unreachable.
          console.warn("Could not validate session online; opening cached app:", authError);
          try {
            await syncReminderNotifications(appData.profile, {
              requestPermission: true,
            });
          } catch (notificationError) {
            console.warn("Reminder scheduling failed:", notificationError);
          }
        }
      } catch (error) {
        console.error("Authentication restoration failed:", error);
        if (isActive) setDestination("/(auth)/login");
        return;
      }

      if (isActive) setDestination("/(tabs)");
    }

    checkAuthentication();

    return () => {
      isActive = false;
    };
  }, []);

  if (destination) {
    return <Redirect href={destination} />;
  }

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: isDark ? "#121212" : "#E5E5E5",
      }}
    >
      <ActivityIndicator size="large" color="#F09E54" />
    </View>
  );
}
