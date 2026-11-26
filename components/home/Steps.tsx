
import React from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";

import CircleProgressBar from "./CircleProgressBar";
import { GilroySemiBoldText } from "../Fonts";
import StepsIcon from "../../assets/svgs/home/steps.svg";

const DAILY_STEP_GOAL = 5000;

interface StepsProps {
  steps: number;
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export default function Steps({
  steps,
  loading,
  onRefresh,
}: StepsProps) {
  const percentage = Math.min(
    Math.round((steps / DAILY_STEP_GOAL) * 100),
    100
  );

  const handleRefresh = async () => {
    try {
      await onRefresh();

      Alert.alert("Steps updated", "Your steps have been refreshed.");
    } catch (error) {
      Alert.alert(
        "Unable to load steps",
        error instanceof Error
          ? error.message
          : "Something went wrong."
      );
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <GilroySemiBoldText style={styles.title}>
          Walk
        </GilroySemiBoldText>

        <StepsIcon width={30} height={30} />
      </View>

      <View style={styles.ring}>
        <CircleProgressBar
          value={steps.toLocaleString()}
          unit="Steps"
          percentage={percentage}
          color="#FFFFFF"
          textColor="#FFFFFF"
        />
      </View>

      <TouchableOpacity
        style={styles.connectButton}
        onPress={handleRefresh}
        disabled={loading}
        activeOpacity={0.7}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <GilroySemiBoldText style={styles.buttonText}>
            Refresh Steps
          </GilroySemiBoldText>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#736EEA",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 22,
  },
  title: {
    fontSize: 21,
    color: "#FFFFFF",
  },
  ring: {
    alignItems: "center",
    paddingBottom: 10,
  },
  connectButton: {
    backgroundColor: "#5A55C9",
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 8,
    minHeight: 40,
    justifyContent: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 13,
  },
});
