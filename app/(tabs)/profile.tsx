
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Modal,
  Switch,
  Alert,
} from "react-native";

import {
  GilroyBoldText,
  GilroySemiBoldText,
  GilroyRegularText,
} from "../../components/Fonts";
import type { UserProfile } from "../../types/appData";
import { loadAppData, saveAppData } from "../../services/storage";
import { useTheme } from "../../context/ThemeContext";
import { useRouter } from "expo-router";
import { logoutUser } from "../../services/auth";
import { syncReminderNotifications } from "../../services/notifications";
import {
  fetchMyAccount,
  fetchMyProfile,
  updateMyProfile,
} from "../../services/profileApi";

const fitnessLevels = [
  "Underweight",
  "Normal",
  "Overweight",
  "Obese",
];

const fitnessGoals = [
  "Weight Loss",
  "Weight Gain",
  "Muscle Building",
  "General Fitness",
];

const fitnessTypes = [
  "Muscular Fitness",
  "Cardio Fitness",
  "Flexibility",
  "Overall Fitness",
];

const initialProfile: UserProfile = {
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
};

export default function ProfileScreen() {
  const router = useRouter();
  const { isDark, setDarkMode: setAppDarkMode } = useTheme();
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [username, setUsername] = useState("");
  const [draftProfile, setDraftProfile] = useState<UserProfile>(initialProfile);
  const profileRef = useRef<UserProfile>(initialProfile);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  const [editing, setEditing] = useState(false);
  const [picker, setPicker] = useState<{
    title: string;
    options: string[];
    selected: string;
    onSelect: (value: string) => void;
  } | null>(null);

  // Load account and profile details from the backend.
  useEffect(() => {
    let isMounted = true;

    const loadProfile = async () => {
      try {
        const appData = await loadAppData();
        const account = await fetchMyAccount();

        // Account identity comes from the authenticated backend account.
        // App preferences remain stored locally.
        const localProfile = {
          ...initialProfile,
          notifications: appData.profile.notifications,
          workoutReminders: appData.profile.workoutReminders,
          mealReminders: appData.profile.mealReminders,
          hydrationReminders: appData.profile.hydrationReminders,
          darkMode: appData.profile.darkMode,
          workoutTime: (appData.profile as any).workoutTime ?? "Morning",
          email: account.email,
          name: account.username,
        } as UserProfile;

        // A new account may not have a personal profile record yet.
        let backendProfile: Awaited<ReturnType<typeof fetchMyProfile>> | null =
          null;

        try {
          backendProfile = await fetchMyProfile();
        } catch (error) {
          const message =
            error instanceof Error ? error.message.toLowerCase() : "";

          if (!message.includes("profile not found")) {
            throw error;
          }
        }

        const loadedProfile: UserProfile = backendProfile
          ? {
              ...localProfile,
              name: backendProfile.name || account.username,
              email: account.email,
              age: backendProfile.age?.toString() || initialProfile.age,
              // Backend height is in centimetres; the UI displays metres.
              height:
                backendProfile.height != null
                  ? (backendProfile.height / 100).toFixed(2)
                  : initialProfile.height,
              weight:
                backendProfile.weight?.toString() || initialProfile.weight,
              gender: backendProfile.gender || initialProfile.gender,
              fitnessGoal:
                backendProfile.fitness_goal || initialProfile.fitnessGoal,
              fitnessLevel:
                backendProfile.fitness_level || initialProfile.fitnessLevel,
              fitnessType:
                backendProfile.activity_type || initialProfile.fitnessType,
              diabetes: backendProfile.diabetes || initialProfile.diabetes,
              hypertension:
                backendProfile.hypertension || initialProfile.hypertension,
            }
          : localProfile;

        if (isMounted) {
          setUsername(account.username);
          profileRef.current = loadedProfile;
          setProfile(loadedProfile);
          setDraftProfile(loadedProfile);

          await saveAppData({
            ...appData,
            profile: loadedProfile,
          });
        }
      } catch (error) {
        console.error("Error loading profile:", error);

        if (isMounted) {
          Alert.alert(
            "Profile Error",
            error instanceof Error
              ? error.message
              : "Could not load your profile."
          );
        }
      }
    };

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, []);

  // Save profile changes in order so quick successive changes are not lost.
  const updateProfile = (changes: Partial<UserProfile>) => {
    const updatedProfile = { ...profileRef.current, ...changes };
    profileRef.current = updatedProfile;
    setProfile(updatedProfile);

    const saveOperation = saveQueue.current.then(async () => {
      const appData = await loadAppData();
      await saveAppData({ ...appData, profile: updatedProfile });
    });

    // Keep the queue usable even if one save fails, while allowing the
    // current caller (such as Save Profile) to detect that failure.
    saveQueue.current = saveOperation.catch((error) => {
      console.error("Error saving profile:", error);
    });

    return saveOperation;
  };

  const displayedProfile = editing ? draftProfile : profile;

  const {
    name,
    email,
    age,
    height,
    weight,
    gender,
    fitnessLevel,
    fitnessGoal,
    fitnessType,
    diabetes,
    hypertension,
    notifications,
    workoutReminders,
    mealReminders,
    hydrationReminders,
    darkMode,
  } = displayedProfile;

  const setEditableField = <K extends keyof UserProfile>(key: K, value: UserProfile[K]) => {
    if (editing) {
      setDraftProfile((current) => ({ ...current, [key]: value }));
    } else {
      void updateProfile({ [key]: value } as Partial<UserProfile>);
    }
  };

  const setName = (value: string) => setEditableField("name", value);
  const setAge = (value: string) => setEditableField("age", value);
  const setHeight = (value: string) => setEditableField("height", value);
  const setWeight = (value: string) => setEditableField("weight", value);
  const setGender = (value: string) => setEditableField("gender", value);
  const setFitnessLevel = (value: string) => setEditableField("fitnessLevel", value);
  const setFitnessGoal = (value: string) => setEditableField("fitnessGoal", value);
  const setFitnessType = (value: string) => setEditableField("fitnessType", value);
  const setDiabetes = (value: string) => setEditableField("diabetes", value);
  const setHypertension = (value: string) => setEditableField("hypertension", value);
  const updateReminderPreference = async (
    key: "notifications" | "workoutReminders" | "mealReminders" | "hydrationReminders",
    value: boolean
  ) => {
    const currentProfile = profileRef.current as UserProfile & {
      workoutTime?: string;
    };
    const candidate = { ...currentProfile, [key]: value };
    const shouldRequestPermission =
      value && (key === "notifications" || candidate.notifications);

    try {
      const permitted = await syncReminderNotifications(candidate, {
        requestPermission: shouldRequestPermission,
      });

      if (shouldRequestPermission && !permitted) {
        Alert.alert(
          "Notifications are disabled",
          "Allow notifications for NutriFit360 in your device settings to receive reminders."
        );
        return;
      }

      await updateProfile({ [key]: value } as Partial<UserProfile>);
    } catch (error) {
      Alert.alert(
        "Reminder update failed",
        error instanceof Error ? error.message : "Please try again."
      );
    }
  };

  const setNotifications = (value: boolean) => {
    void updateReminderPreference("notifications", value);
  };
  const setWorkoutReminders = (value: boolean) => {
    void updateReminderPreference("workoutReminders", value);
  };
  const setMealReminders = (value: boolean) => {
    void updateReminderPreference("mealReminders", value);
  };
  const setHydrationReminders = (value: boolean) => {
    void updateReminderPreference("hydrationReminders", value);
  };
  const setDarkMode = (value: boolean) => {
  setAppDarkMode(value);
  void updateProfile({ darkMode: value });
};

  const heightNumber = Number(height);
  const weightNumber = Number(weight);

  const bmi =
    heightNumber > 0 && weightNumber > 0
      ? (weightNumber / (heightNumber * heightNumber)).toFixed(1)
      : "--";

  const openPicker = (
    title: string,
    options: string[],
    selected: string,
    onSelect: (value: string) => void
  ) => {
    setPicker({ title, options, selected, onSelect });
  };

  const startEditing = () => {
    setDraftProfile(profileRef.current);
    setEditing(true);
  };

  const cancelEditing = () => {
    setDraftProfile(profileRef.current);
    setEditing(false);
    setPicker(null);
  };

  const saveProfile = async () => {
    const candidate = draftProfile;
    const candidateHeight = Number(candidate.height);
    const candidateWeight = Number(candidate.weight);
    const candidateAge = Number(candidate.age);

    if (
      !candidate.name.trim() ||
      !Number.isFinite(candidateAge) ||
      candidateAge <= 0 ||
      !Number.isFinite(candidateHeight) ||
      candidateHeight <= 0 ||
      !Number.isFinite(candidateWeight) ||
      candidateWeight <= 0
    ) {
      Alert.alert(
        "Invalid details",
        "Please enter a valid name, age, height and weight."
      );
      return;
    }

    try {
      const savedProfile = await updateMyProfile({
        name: candidate.name.trim(),
        age: candidateAge,
        // Convert the UI's metres to the backend's centimetres.
        height: candidateHeight * 100,
        weight: candidateWeight,
        gender: candidate.gender,
        fitness_level: candidate.fitnessLevel,
        fitness_goal: candidate.fitnessGoal,
        activity_type: candidate.fitnessType,
        diabetes: candidate.diabetes,
        hypertension: candidate.hypertension,
      });

      const updatedProfile: UserProfile = {
        ...candidate,
        name: savedProfile.name || candidate.name,
        email: profileRef.current.email,
        age: savedProfile.age?.toString() || candidate.age,
        height:
          savedProfile.height != null
            ? (savedProfile.height / 100).toFixed(2)
            : candidate.height,
        weight: savedProfile.weight?.toString() || candidate.weight,
        gender: savedProfile.gender || candidate.gender,
        fitnessLevel:
          savedProfile.fitness_level || candidate.fitnessLevel,
        fitnessGoal:
          savedProfile.fitness_goal || candidate.fitnessGoal,
        fitnessType:
          savedProfile.activity_type || candidate.fitnessType,
        diabetes: savedProfile.diabetes || candidate.diabetes,
        hypertension:
          savedProfile.hypertension || candidate.hypertension,
      };

      // Persist the returned profile locally as well as remotely.
      await updateProfile(updatedProfile);

      setDraftProfile(updatedProfile);
      setEditing(false);

      Alert.alert(
        "Profile saved",
        "Your profile details have been updated successfully."
      );
    } catch (error) {
      console.error("Profile save error:", error);
      Alert.alert(
        "Save failed",
        error instanceof Error
          ? error.message
          : "Please try saving your profile again."
      );
    }
  };

  const profileField = (
    label: string,
    value: string,
    setter: (value: string) => void,
    unit: string,
    keyboardType: "default" | "numeric" = "default"
  ) => (
    <View style={styles.fieldCard}>
      <GilroySemiBoldText style={styles.fieldLabel}>
        {label}
      </GilroySemiBoldText>

      {editing ? (
        <View style={styles.fieldInputRow}>
          <TextInput
            style={styles.fieldInput}
            value={value}
            onChangeText={setter}
            keyboardType={keyboardType}
            placeholder={`Enter ${label.toLowerCase()}`}
          />
          <Text style={styles.fieldUnit}>{unit}</Text>
        </View>
      ) : (
        <View style={styles.fieldInputRow}>
          <GilroyBoldText style={styles.fieldValue}>
            {value}
          </GilroyBoldText>
          <Text style={styles.fieldUnit}>{unit}</Text>
        </View>
      )}
    </View>
  );

  const selectField = (
    label: string,
    value: string,
    options: string[],
    setter: (value: string) => void
  ) => (
    <View style={styles.fieldCard}>
      <GilroySemiBoldText style={styles.fieldLabel}>
        {label}
      </GilroySemiBoldText>

      <TouchableOpacity
        style={styles.selectButton}
        onPress={() => openPicker(label, options, value, setter)}
        disabled={!editing}
        activeOpacity={editing ? 0.7 : 1}
      >
        <GilroySemiBoldText style={styles.selectValue}>
          {value}
        </GilroySemiBoldText>
        <Text style={styles.selectArrow}>⌄</Text>
      </TouchableOpacity>
    </View>
  );

  const healthField = (
    label: string,
    value: string,
    setter: (value: string) => void
  ) => (
    <View style={styles.healthRow}>
      <GilroySemiBoldText style={styles.healthLabel}>
        {label}
      </GilroySemiBoldText>

      <View style={styles.healthOptions}>
        {["Yes", "No"].map((option) => (
          <TouchableOpacity
            key={option}
            style={[
              styles.healthOption,
              value === option && styles.healthOptionActive,
              !editing && styles.healthOptionDisabled,
            ]}
            onPress={() => setter(option)}
            disabled={!editing}
            activeOpacity={editing ? 0.7 : 1}
          >
            <Text
              style={[
                styles.healthOptionText,
                value === option && styles.healthOptionTextActive,
              ]}
            >
              {option}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const settingRow = (
    emoji: string,
    title: string,
    subtitle: string,
    value: boolean,
    setter: (value: boolean) => void
  ) => (
    <View style={styles.settingRow}>
      <View style={styles.settingIcon}>
        <Text style={styles.settingEmoji}>{emoji}</Text>
      </View>

      <View style={styles.settingInfo}>
        <GilroySemiBoldText style={styles.settingTitle}>
          {title}
        </GilroySemiBoldText>
        <GilroyRegularText style={styles.settingSubtitle}>
          {subtitle}
        </GilroyRegularText>
      </View>

      <Switch
        value={value}
        onValueChange={setter}
        trackColor={{ false: "#CCCCCC", true: "#F09E54" }}
        thumbColor="#FFFFFF"
      />
    </View>
  );

  const menuRow = (
    emoji: string,
    title: string,
    subtitle: string,
    action: () => void,
    danger = false
  ) => (
    <TouchableOpacity
      style={styles.menuRow}
      onPress={action}
    >
      <View style={styles.settingIcon}>
        <Text style={styles.settingEmoji}>{emoji}</Text>
      </View>

      <View style={styles.settingInfo}>
        <GilroySemiBoldText
          style={[
            styles.settingTitle,
            danger && { color: "#E15D5D" },
          ]}
        >
          {title}
        </GilroySemiBoldText>

        <GilroyRegularText style={styles.settingSubtitle}>
          {subtitle}
        </GilroyRegularText>
      </View>

      <Text style={styles.menuArrow}>›</Text>
    </TouchableOpacity>
  );

  const handleLogout = () => {
    Alert.alert(
      "Logout",
      "Are you sure you want to logout?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Logout",
          style: "destructive",
          onPress: async () => {
            try {
              await logoutUser();
              router.replace("/(auth)/login");
            } catch (error) {
              console.error("Logout error:", error);
              Alert.alert(
                "Logout Failed",
                "Unable to logout. Please try again."
              );
            }
          },
        },
      ]
    );
  };

  const styles = createStyles(isDark);

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <GilroyBoldText style={styles.pageTitle}>
          My Profile
        </GilroyBoldText>

        {/* Profile banner */}
        <View style={styles.banner}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {name.trim().charAt(0).toUpperCase() || "U"}
            </Text>
          </View>

          <View style={styles.bannerInfo}>
            <GilroyBoldText style={styles.profileName}>
              {name}
            </GilroyBoldText>

            <GilroyRegularText style={styles.profileEmail}>
              {email}
            </GilroyRegularText>

            <Text style={styles.profileTag}>
              @{username || "member"}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.editButton}
            onPress={editing ? cancelEditing : startEditing}
          >
            <Text style={styles.editButtonText}>
              {editing ? "Cancel" : "Edit"}
            </Text>
          </TouchableOpacity>
        </View>

        {editing && (
          <View style={styles.editCard}>
            <GilroySemiBoldText style={styles.fieldLabel}>
              Full Name
            </GilroySemiBoldText>

            <TextInput
              style={styles.textInput}
              value={name}
              onChangeText={setName}
              placeholder="Enter your name"
            />

            <GilroySemiBoldText style={styles.fieldLabel}>
              Email Address
            </GilroySemiBoldText>

            <TextInput
              style={styles.textInput}
              value={email}
              editable={false}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={styles.saveButton}
              onPress={saveProfile}
            >
              <GilroyBoldText style={styles.saveButtonText}>
                Save Profile
              </GilroyBoldText>
            </TouchableOpacity>
          </View>
        )}

        {/* Personal details */}
        <GilroyBoldText style={styles.sectionTitle}>
          Personal Details
        </GilroyBoldText>

        <View style={styles.grid}>
          {profileField("Age", age, setAge, "years", "numeric")}
          {profileField("Height", height, setHeight, "m", "numeric")}
          {profileField("Weight", weight, setWeight, "kg", "numeric")}

          <View style={styles.fieldCard}>
            <GilroySemiBoldText style={styles.fieldLabel}>
              BMI
            </GilroySemiBoldText>

            <GilroyBoldText style={styles.bmiValue}>
              {bmi}
            </GilroyBoldText>

            <Text style={styles.bmiUnit}>kg/m²</Text>
          </View>
        </View>

        <View style={styles.fullCard}>
          {selectField(
            "Gender",
            gender,
            ["Male", "Female", "Other", "Prefer not to say"],
            setGender
          )}

          {selectField(
            "Fitness Level",
            fitnessLevel,
            fitnessLevels,
            setFitnessLevel
          )}

          {selectField(
            "Fitness Goal",
            fitnessGoal,
            fitnessGoals,
            setFitnessGoal
          )}

          {selectField(
            "Fitness Type",
            fitnessType,
            fitnessTypes,
            setFitnessType
          )}
        </View>

        {editing && (
          <TouchableOpacity
            style={styles.saveButton}
            onPress={saveProfile}
          >
            <GilroyBoldText style={styles.saveButtonText}>
              Save Personal Details
            </GilroyBoldText>
          </TouchableOpacity>
        )}

        {/* Health information */}
        <GilroyBoldText style={styles.sectionTitle}>
          Health Information
        </GilroyBoldText>

        <View style={styles.healthCard}>
          {healthField("Diabetes", diabetes, setDiabetes)}
          <View style={styles.separator} />
          {healthField(
            "Hypertension",
            hypertension,
            setHypertension
          )}
        </View>

        {/* Preferences */}
        <GilroyBoldText style={styles.sectionTitle}>
          App Preferences
        </GilroyBoldText>

        <View style={styles.settingsCard}>
          {settingRow(
            "🌙",
            "Dark Mode",
            "Switch between light and dark themes",
            darkMode,
            setDarkMode
          )}

          <View style={styles.separator} />

          {settingRow(
            "🔔",
            "Push Notifications",
            "Receive app notifications",
            notifications,
            setNotifications
          )}
        </View>

        {/* Reminders */}
        <GilroyBoldText style={styles.sectionTitle}>
          Reminders
        </GilroyBoldText>

        <View style={styles.settingsCard}>
          {settingRow(
            "🏋️",
            "Workout Reminders",
            "Get reminded about workouts",
            workoutReminders,
            setWorkoutReminders
          )}

          <View style={styles.separator} />

          {settingRow(
            "🥗",
            "Meal Reminders",
            "Get reminded about meals",
            mealReminders,
            setMealReminders
          )}

          <View style={styles.separator} />

          {settingRow(
            "💧",
            "Hydration Reminders",
            "Remember to drink water",
            hydrationReminders,
            setHydrationReminders
          )}
        </View>

        {/* Account and support */}
        <GilroyBoldText style={styles.sectionTitle}>
          Account & Support
        </GilroyBoldText>

        <View style={styles.settingsCard}>
          {menuRow(
            "❤️",
            "Health Information",
            "Review your health details",
            () =>
              Alert.alert(
                "Health Information",
                "Your health details are available in the Personal Details and Health Information sections."
              )
          )}

          <View style={styles.separator} />

          {menuRow(
            "🔒",
            "Privacy & Security",
            "Manage your privacy preferences",
            () =>
              Alert.alert(
                "Privacy & Security",
                "Privacy settings will be connected during backend integration."
              )
          )}

          <View style={styles.separator} />

          {menuRow(
            "❓",
            "Help & FAQ",
            "Get help using NutriFit360",
            () =>
              Alert.alert(
                "Help & FAQ",
                "Help documentation will be added in a future update."
              )
          )}

          <View style={styles.separator} />

          {menuRow(
            "ℹ️",
            "About NutriFit360",
            "Version 1.0.0",
            () =>
              Alert.alert(
                "NutriFit360",
                "Your complete fitness companion."
              )
          )}
        </View>

        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogout}
        >
          <Text style={styles.logoutText}>↪  Logout</Text>
        </TouchableOpacity>

        <Text style={styles.footer}>
          NutriFit360 · Your complete fitness companion
        </Text>
      </ScrollView>

      {/* Selection modal */}
      <Modal
        visible={picker !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPicker(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.pickerCard}>
            <GilroyBoldText style={styles.pickerTitle}>
              Select {picker?.title}
            </GilroyBoldText>

            {picker?.options.map((option) => (
              <TouchableOpacity
                key={option}
                style={[
                  styles.pickerOption,
                  picker.selected === option &&
                    styles.pickerOptionActive,
                ]}
                onPress={() => {
                  picker.onSelect(option);
                  setPicker(null);
                }}
              >
                <Text
                  style={[
                    styles.pickerOptionText,
                    picker.selected === option &&
                      styles.pickerOptionTextActive,
                  ]}
                >
                  {option}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={styles.pickerCancel}
              onPress={() => setPicker(null)}
            >
              <Text style={styles.pickerCancelText}>Cancel</Text>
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
    backgroundColor: (isDark ? "#121212" : "#E5E5E5"),
  },
  content: {
    padding: 16,
    paddingBottom: 120,
  },
  pageTitle: {
    fontSize: 32,
    color: (isDark ? "#FFFFFF" : "#111111"),
    marginBottom: 18,
  },
  banner: {
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    borderRadius: 16,
    padding: 17,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#F09E54",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    color: (isDark ? "#1E1E1E" : "#FFFFFF"),
    fontSize: 30,
    fontWeight: "bold",
  },
  bannerInfo: {
    flex: 1,
    marginLeft: 13,
  },
  profileName: {
    fontSize: 20,
    color: (isDark ? "#F5F5F5" : "#222222"),
  },
  profileEmail: {
    fontSize: 12,
    color: (isDark ? "#BBBBBB" : "#888888"),
    marginTop: 4,
  },
  profileTag: {
    color: "#E78B3F",
    fontSize: 11,
    marginTop: 6,
  },
  editButton: {
    backgroundColor: (isDark ? "#3A2B20" : "#FFF1E4"),
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
  },
  editButtonText: {
    color: "#D78337",
    fontWeight: "bold",
  },
  editCard: {
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    padding: 17,
    borderRadius: 15,
    marginBottom: 20,
  },
  textInput: {
    borderWidth: 1,
    borderColor: (isDark ? "#444444" : "#DDDDDD"),
    borderRadius: 9,
    padding: 12,
    marginTop: 7,
    marginBottom: 12,
    color: (isDark ? "#F5F5F5" : "#222222"),
  },
  sectionTitle: {
    fontSize: 23,
    color: (isDark ? "#F5F5F5" : "#222222"),
    marginBottom: 12,
    marginTop: 7,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  fieldCard: {
    width: "48%",
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    borderRadius: 13,
    padding: 14,
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 14,
    color: (isDark ? "#CCCCCC" : "#555555"),
  },
  fieldInputRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: 12,
  },
  fieldInput: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: "#F09E54",
    fontSize: 21,
    paddingVertical: 4,
    color: (isDark ? "#F5F5F5" : "#222222"),
  },
  fieldValue: {
    fontSize: 25,
    color: (isDark ? "#F5F5F5" : "#222222"),
  },
  fieldUnit: {
    fontSize: 12,
    color: (isDark ? (isDark ? "#888888" : "#AAAAAA") : "#999999"),
    marginLeft: 5,
  },
  bmiValue: {
    fontSize: 27,
    color: "#F09E54",
    marginTop: 10,
  },
  bmiUnit: {
    fontSize: 11,
    color: (isDark ? (isDark ? "#888888" : "#AAAAAA") : "#999999"),
  },
  fullCard: {
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
  },
  selectButton: {
    borderWidth: 1,
    borderColor: (isDark ? "#383838" : "#EEEEEE"),
    borderRadius: 9,
    padding: 11,
    marginTop: 9,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  selectValue: {
    fontSize: 14,
    color: (isDark ? "#E0E0E0" : "#333333"),
  },
  selectArrow: {
    fontSize: 18,
    color: "#E78B3F",
  },
  healthCard: {
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    borderRadius: 14,
    padding: 15,
    marginBottom: 20,
  },
  healthRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
  },
  healthLabel: {
    fontSize: 15,
    color: (isDark ? "#E0E0E0" : "#333333"),
  },
  healthOptions: {
    flexDirection: "row",
    gap: 8,
  },
  healthOption: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: (isDark ? "#444444" : "#DDDDDD"),
    borderRadius: 8,
  },
  healthOptionActive: {
    backgroundColor: "#F09E54",
    borderColor: "#F09E54",
  },
  healthOptionDisabled: {
    opacity: 0.9,
  },
  healthOptionText: {
    fontSize: 12,
    color: (isDark ? "#BBBBBB" : "#777777"),
  },
  healthOptionTextActive: {
    color: (isDark ? "#1E1E1E" : "#FFFFFF"),
    fontWeight: "bold",
  },
  settingsCard: {
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    borderRadius: 14,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
  },
  settingIcon: {
    width: 42,
    height: 42,
    backgroundColor: (isDark ? "#3A2B20" : "#FFF1E4"),
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  settingEmoji: {
    fontSize: 20,
  },
  settingInfo: {
    flex: 1,
    marginLeft: 12,
  },
  settingTitle: {
    fontSize: 14,
    color: (isDark ? "#E0E0E0" : "#333333"),
  },
  settingSubtitle: {
    fontSize: 11,
    color: (isDark ? (isDark ? "#888888" : "#AAAAAA") : "#999999"),
    marginTop: 4,
  },
  separator: {
    height: 1,
    backgroundColor: (isDark ? "#383838" : "#EEEEEE"),
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
  },
  menuArrow: {
    fontSize: 25,
    color: (isDark ? "#888888" : "#AAAAAA"),
  },
  saveButton: {
    backgroundColor: "#F09E54",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
    marginTop: 15,
  },
  saveButtonText: {
    color: (isDark ? "#1E1E1E" : "#FFFFFF"),
    fontSize: 15,
  },
  logoutButton: {
    backgroundColor: "#FCE8E8",
    borderRadius: 12,
    padding: 15,
    alignItems: "center",
    marginTop: 5,
  },
  logoutText: {
    fontSize: 16,
    color: "#D95353",
    fontWeight: "bold",
  },
  footer: {
    textAlign: "center",
    color: (isDark ? (isDark ? "#888888" : "#AAAAAA") : "#999999"),
    fontSize: 11,
    marginTop: 22,
    marginBottom: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 25,
  },
  pickerCard: {
    backgroundColor: (isDark ? "#1E1E1E" : "#FFFFFF"),
    borderRadius: 17,
    padding: 20,
  },
  pickerTitle: {
    fontSize: 21,
    color: (isDark ? "#F5F5F5" : "#222222"),
    marginBottom: 14,
  },
  pickerOption: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: (isDark ? "#383838" : "#EEEEEE"),
  },
  pickerOptionActive: {
    backgroundColor: (isDark ? "#3A2B20" : "#FFF1E4"),
  },
  pickerOptionText: {
    fontSize: 15,
    color: (isDark ? "#CCCCCC" : "#555555"),
  },
  pickerOptionTextActive: {
    color: "#D78337",
    fontWeight: "bold",
  },
  pickerCancel: {
    backgroundColor: (isDark ? "#383838" : "#EEEEEE"),
    padding: 13,
    borderRadius: 9,
    alignItems: "center",
    marginTop: 15,
  },
  pickerCancelText: {
    color: (isDark ? "#CCCCCC" : "#555555"),
    fontWeight: "bold",
  },
});
