
import React from "react";
import {
  View,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import Svg, {
  Circle,
} from "react-native-svg";

import {
  CoolJazzText,
  GilroySemiBoldText,
} from "../Fonts";

import ExerciseIcon from "../../assets/svgs/home/exercise.svg";
import { useTheme } from "../../context/ThemeContext";

interface ExerciseProps {
  minutes: number;
  loading: boolean;
}

const DAILY_GOAL = 60;
const RING_SIZE = 150;
const STROKE_WIDTH = 12;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function Exercise({
  minutes,
  loading,
}: ExerciseProps) {
  const { colors } = useTheme();

  const progress = Math.min(
    Math.max(minutes / DAILY_GOAL, 0),
    1
  );

  const strokeDashoffset =
    CIRCUMFERENCE * (1 - progress);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card },
      ]}
    >
      <View style={styles.header}>
        <GilroySemiBoldText
          style={[
            styles.title,
            { color: colors.text },
          ]}
        >
          Exercise
        </GilroySemiBoldText>

        <ExerciseIcon width={32} height={32} />
      </View>

      <View style={styles.ringContainer}>
        {loading ? (
          <ActivityIndicator
            size="large"
            color="#22AED6"
          />
        ) : (
          <>
            <Svg
              width={RING_SIZE}
              height={RING_SIZE}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            >
              {/* Background ring */}
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RADIUS}
                stroke="#DDF3F8"
                strokeWidth={STROKE_WIDTH}
                fill="none"
              />

              {/* Progress ring */}
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RADIUS}
                stroke="#22AED6"
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
                fill="none"
                rotation="-90"
                origin={`${RING_SIZE / 2}, ${RING_SIZE / 2}`}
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
    color: "#22AED6",
  },
  unit: {
    fontSize: 14,
  },
  goalContainer: {
    alignItems: "center",
    marginTop: 4,
  },
  goalText: {
    fontSize: 14,
  },
});
