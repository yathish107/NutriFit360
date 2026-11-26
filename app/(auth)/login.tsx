import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Link, router } from "expo-router";
import { useTheme } from "../../context/ThemeContext";
import { loginUser } from "../../services/auth";
import { syncReminderNotificationsFromStorage } from "../../services/notifications";

export default function LoginScreen() {
  const { isDark } = useTheme();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const colors = {
    background: isDark ? "#121212" : "#F5F5F5",
    card: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#222222",
    muted: isDark ? "#AAAAAA" : "#888888",
    input: isDark ? "#292929" : "#F3F3F3",
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      await loginUser(email.trim(), password);

      // Ask for notification permission after a successful sign-in and
      // schedule reminders from the user's saved preferences.
      try {
        await syncReminderNotificationsFromStorage(true);
      } catch (notificationError) {
        console.warn("Unable to initialize reminders:", notificationError);
      }

      router.replace("/(tabs)");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Login failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoContainer}>
          <Text style={styles.logo}>NutriFit360</Text>
          <Text style={{ color: colors.muted, marginTop: 8 }}>
            Your fitness journey starts here
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.heading, { color: colors.text }]}>
            Welcome Back!
          </Text>

          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Sign in to continue your fitness journey.
          </Text>

          <Text style={[styles.label, { color: colors.text }]}>
            Email Address
          </Text>

          <TextInput
            style={[
              styles.input,
              { backgroundColor: colors.input, color: colors.text },
            ]}
            placeholder="Enter your email"
            placeholderTextColor={colors.muted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.label, { color: colors.text }]}>
            Password
          </Text>

          <TextInput
            style={[
              styles.input,
              { backgroundColor: colors.input, color: colors.text },
            ]}
            placeholder="Enter your password"
            placeholderTextColor={colors.muted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={styles.button}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Login</Text>
            )}
          </TouchableOpacity>

          <View style={styles.footer}>
            <Text style={{ color: colors.muted }}>
              Don't have an account?{" "}
            </Text>

            <Link href="/(auth)/register" asChild>
              <TouchableOpacity>
                <Text style={styles.link}>Sign Up</Text>
              </TouchableOpacity>
            </Link>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 22,
  },
  logoContainer: {
    alignItems: "center",
    marginBottom: 30,
  },
  logo: {
    fontFamily: "Gilroy-Bold",
    fontSize: 34,
    color: "#F09E54",
  },
  card: {
    padding: 24,
    borderRadius: 20,
    elevation: 4,
  },
  heading: {
    fontFamily: "Gilroy-Bold",
    fontSize: 27,
  },
  subtitle: {
    fontFamily: "Gilroy-Regular",
    fontSize: 14,
    marginTop: 8,
    marginBottom: 25,
  },
  label: {
    fontFamily: "Gilroy-SemiBold",
    fontSize: 14,
    marginBottom: 8,
  },
  input: {
    height: 52,
    borderRadius: 11,
    paddingHorizontal: 15,
    marginBottom: 20,
    fontFamily: "Gilroy-Regular",
  },
  button: {
    height: 53,
    borderRadius: 12,
    backgroundColor: "#F09E54",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  buttonText: {
    color: "#FFFFFF",
    fontFamily: "Gilroy-Bold",
    fontSize: 17,
  },
  error: {
    color: "#E05252",
    fontSize: 13,
    marginBottom: 10,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 25,
    flexWrap: "wrap",
  },
  link: {
    color: "#F09E54",
    fontFamily: "Gilroy-Bold",
  },
});
