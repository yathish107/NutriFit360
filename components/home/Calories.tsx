
import React from "react";
import { View, StyleSheet, ActivityIndicator } from "react-native";

import CircleProgressBar from "./CircleProgressBar";
import { GilroySemiBoldText } from "../Fonts";
import CaloriesIcon from "../../assets/svgs/home/calories.svg";
import { useTheme } from "../../context/ThemeContext";

interface CaloriesProps {
  calories: number;
  loading: boolean;
}

export default function Calories({ calories, loading }: CaloriesProps) {
  const { colors } = useTheme();

  const percentage = Math.min(
    Math.round((calories / 500) * 100),
    100
  );

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <View style={styles.header}>
        <GilroySemiBoldText
          style={[styles.title, { color: colors.text }]}
        >
          Calories
        </GilroySemiBoldText>

        <CaloriesIcon width={32} height={32} fill="#41B576" />
      </View>

      <View style={styles.ring}>
        {loading ? (
          <ActivityIndicator color="#3CB87F" />
        ) : (
          <CircleProgressBar
            value={String(calories)}
            unit="kcal"
            percentage={percentage}
            color="#3CB87F"
            textColor={colors.text}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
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
  },
  ring: {
    alignItems: "center",
    paddingBottom: 10,
    minHeight: 80,
  },
});
