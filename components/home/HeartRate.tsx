
import React, { useMemo } from "react";
import {
  View,
  StyleSheet,
  ActivityIndicator,
} from "react-native";

import {
  CoolJazzText,
  GilroySemiBoldText,
} from "../Fonts";

import HeartIcon from "../../assets/svgs/home/heart.svg";
import { useTheme } from "../../context/ThemeContext";

interface HeartRateProps {
  heartRate: number;
  bars: number[];
  loading: boolean;
}

// Demo data only. These are NOT actual heart-rate measurements.
const DEMO_HEART_RATE = 76;
const DEMO_BARS = [68, 72, 75, 71, 78, 82, 76, 73, 80, 85, 79, 74, 77, 81, 76];

export default function HeartRate({
  heartRate,
  bars,
  loading,
}: HeartRateProps) {
  const { colors } = useTheme();

  // Use real readings whenever available.
  // Otherwise, display clearly labelled demo data.
  const isDemo = !loading && !(heartRate > 0 && bars.length > 0);

  const displayHeartRate = isDemo
    ? DEMO_HEART_RATE
    : heartRate;

  const displayBars = isDemo
    ? DEMO_BARS
    : bars.slice(0, 15).reverse();

  const maxValue = Math.max(...displayBars, 1);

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
          Heart
        </GilroySemiBoldText>

        <HeartIcon width={32} height={32} fill="#FF6A5E" />
      </View>

      <View style={styles.graph}>
        {loading ? (
          <ActivityIndicator color="#FF6A5E" />
        ) : (
          displayBars.map((value, index) => (
            <View
              key={index}
              style={[
                styles.bar,
                {
                  height: Math.max(
                    4,
                    (value / maxValue) * 90
                  ),
                },
              ]}
            />
          ))
        )}
      </View>

      <View style={styles.valueRow}>
        <CoolJazzText style={styles.value}>
          {loading ? "--" : displayHeartRate || "--"}
        </CoolJazzText>

        <CoolJazzText
          style={[
            styles.unit,
            { color: colors.secondaryText },
          ]}
        >
          bpm
        </CoolJazzText>
      </View>

      {!loading && isDemo && (
        <View style={styles.demoContainer}>
          <View style={styles.demoDot} />
          <CoolJazzText style={styles.demoText}>
            DEMO DATA
          </CoolJazzText>
        </View>
      )}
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
  graph: {
    height: 110,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 5,
    marginVertical: 16,
  },
  bar: {
    width: 6,
    backgroundColor: "#FF6A5E",
    borderRadius: 5,
  },
  valueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  value: {
    fontSize: 32,
    color: "#FF6A5E",
  },
  unit: {
    fontSize: 15,
  },
  demoContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 6,
  },
  demoDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FF9E59",
  },
  demoText: {
    fontSize: 10,
    color: "#FF9E59",
    letterSpacing: 1,
  },
});
