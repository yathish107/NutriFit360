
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
import { registerUser, loginUser } from "../../services/auth";

export default function RegisterScreen() {
  const { isDark } = useTheme();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const background = isDark ? "#121212" : "#F5F5F5";
  const card = isDark ? "#1E1E1E" : "#FFFFFF";
  const text = isDark ? "#FFFFFF" : "#222222";
  const muted = isDark ? "#AAAAAA" : "#888888";
  const input = isDark ? "#292929" : "#F3F3F3";

  const handleRegister = async () => {
    if (!username.trim() || !email.trim() || !password) {
      setError("Please fill in all fields.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      await registerUser({
        username: username.trim(),
        email: email.trim(),
        password,
      });

      // Automatically log in after successful registration.
      await loginUser(email.trim(), password);

      router.replace("/(tabs)");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Registration failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoContainer}>
          <Text style={styles.logo}>NutriFit360</Text>
          <Text style={{ color: muted, marginTop: 8 }}>
            Start your healthy lifestyle
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: card }]}>
          <Text style={[styles.heading, { color: text }]}>
            Create Account
          </Text>

          <Text style={[styles.subtitle, { color: muted }]}>
            Join NutriFit360 and start your fitness journey.
          </Text>

          <Text style={[styles.label, { color: text }]}>
            Username
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: input, color: text }]}
            placeholder="Enter your username"
            placeholderTextColor={muted}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
          />

          <Text style={[styles.label, { color: text }]}>
            Email Address
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: input, color: text }]}
            placeholder="Enter your email"
            placeholderTextColor={muted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.label, { color: text }]}>
            Password
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: input, color: text }]}
            placeholder="Create a password (8 characters minimum)"
            placeholderTextColor={muted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={styles.button}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Create Account</Text>
            )}
          </TouchableOpacity>

          <View style={styles.footer}>
            <Text style={{ color: muted }}>
              Already have an account?{" "}
            </Text>

            <Link href="/(auth)/login" asChild>
              <TouchableOpacity>
                <Text style={styles.link}>Login</Text>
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
