
import React from "react";
import {
  View,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import Svg, { Circle } from "react-native-svg";

import {
  CoolJazzText,
  GilroySemiBoldText,
} from "../Fonts";

import CyclingIcon from "../../assets/svgs/home/cycling.svg";
import { useTheme } from "../../context/ThemeContext";

interface ActivityProps {
  minutes: number;
  loading: boolean;
}

const SIZE = 150;
const CENTER = SIZE / 2;
const OUTER_RADIUS = 67;
const INNER_RADIUS = 52;
const STROKE_WIDTH = 10;
const DAILY_GOAL = 60;
const CIRCUMFERENCE = 2 * Math.PI * OUTER_RADIUS;

export default function Activity({
  minutes,
  loading,
}: ActivityProps) {
  const { colors } = useTheme();

  const progress = Math.min(
    Math.max(minutes / DAILY_GOAL, 0),
    1
  );

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card },
      ]}
    >
      <View style={styles.header}>
        <GilroySemiBoldText
          style={[styles.title, { color: colors.text }]}
        >
          Activity
        </GilroySemiBoldText>

        <CyclingIcon width={32} height={32} fill="#FF9E59" />
      </View>

      <View style={styles.ringContainer}>
        {loading ? (
          <ActivityIndicator size="large" color="#FF9E59" />
        ) : (
          <>
            <Svg width={SIZE} height={SIZE}>
              <Circle
                cx={CENTER}
                cy={CENTER}
                r={OUTER_RADIUS}
                stroke="#FCE9DA"
                strokeWidth={STROKE_WIDTH}
                fill="none"
              />

              <Circle
                cx={CENTER}
                cy={CENTER}
                r={OUTER_RADIUS}
                stroke="#FF9E59"
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={
                  CIRCUMFERENCE * (1 - progress)
                }
                fill="none"
                rotation="-90"
                origin={`${CENTER}, ${CENTER}`}
              />

              <Circle
                cx={CENTER}
                cy={CENTER}
                fill="#FFF4EB"
                stroke="#FFD5B8"
                strokeWidth={2}
              />
            </Svg>

            <View style={styles.centerContent}>
              <CoolJazzText style={styles.value}>
                {minutes}
              </CoolJazzText>

              <CoolJazzText
                style={[
                  styles.unit,
                  { color: colors.secondaryText },
                ]}
              >
                Minutes
              </CoolJazzText>
            </View>
          </>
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
  },
  title: {
    fontSize: 21,
  },
  ringContainer: {
    height: 175,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 12,
  },
  centerContent: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  value: {
    fontSize: 34,
    color: "#FF9E59",
  },
  unit: {
    fontSize: 14,
  },
});
