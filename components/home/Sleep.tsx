import React, { useEffect, useState } from "react";
import {
  View,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Alert,
} from "react-native";

import { GilroySemiBoldText, CoolJazzText } from "../Fonts";
import MoonSleepIcon from "../../assets/svgs/home/moonSleep.svg";
import { useTheme } from "../../context/ThemeContext";

import {
  getActiveSleepSession,
  getSleepHoursForDate,
  getSleepTrackingStatus,
  startSleepTracking,
  endSleepTracking,
} from "../../services/sleepTracking";
import { getLocalDateString } from "../../services/dateUtils";

interface SleepProps {
  hours: number;
  loading: boolean;
}

export default function Sleep({ hours, loading }: SleepProps) {
  const { colors } = useTheme();

  const [isTracking, setIsTracking] = useState(false);
  const [localHours, setLocalHours] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [localLoading, setLocalLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Load today's saved sleep total. Completed overnight sleep is assigned
  // to the date on which the user ended the session (wake-up date).
  const loadSleepStatus = async () => {
    try {
      const status = await getSleepTrackingStatus();
      const activeSession = await getActiveSleepSession();

      setIsTracking(status.isTracking);
      setStartTime(activeSession?.startTime ?? null);

      if (status.isTracking) {
        setLocalHours(status.sleepHours);
      } else {
        const todayHours = await getSleepHoursForDate(getLocalDateString());
        setLocalHours(todayHours > 0 ? todayHours : null);
      }
    } catch (error) {
      console.error("Sleep tracking loading error:", error);
    } finally {
      setLocalLoading(false);
    }
  };

  useEffect(() => {
    void loadSleepStatus();
  }, []);

  // Update the displayed duration while a session is active.
  useEffect(() => {
    if (!isTracking || !startTime) return;

    const updateDuration = () => {
      const start = new Date(startTime).getTime();
      const elapsed = Math.max(0, Date.now() - start);
      setLocalHours(Number((elapsed / (1000 * 60 * 60)).toFixed(1)));
    };

    updateDuration();
    const interval = setInterval(updateDuration, 60000);
    return () => clearInterval(interval);
  }, [isTracking, startTime]);

  const handleStartSleep = async () => {
    try {
      setSaving(true);
      await startSleepTracking();
      await loadSleepStatus();
      Alert.alert(
        "Sleep tracking started",
        "Your sleep session has started. End it when you wake up to save today's sleep duration."
      );
    } catch (error) {
      Alert.alert(
        "Unable to start sleep tracking",
        error instanceof Error ? error.message : "Something went wrong."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEndSleep = async () => {
    Alert.alert(
      "End sleep tracking?",
      "Do you want to finish and save this sleep session?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "End Sleep",
          onPress: async () => {
            try {
              setSaving(true);
              const session = await endSleepTracking();
              await loadSleepStatus();

              Alert.alert(
                "Sleep session saved",
                `Your recorded sleep duration is ${session.durationHours.toFixed(1)} hours. It has been saved for ${getLocalDateString()}.`
              );
            } catch (error) {
              Alert.alert(
                "Unable to end sleep tracking",
                error instanceof Error ? error.message : "Something went wrong."
              );
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const displayHours = localHours ?? hours;

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <View style={styles.header}>
        <GilroySemiBoldText style={[styles.title, { color: colors.text }]}>
          Sleep
        </GilroySemiBoldText>

        <MoonSleepIcon
          width={30}
          height={30}
          stroke="#FFA445"
          fill="none"
        />
      </View>

      <View style={styles.valueRow}>
        {localLoading || (loading && localHours === null) ? (
          <ActivityIndicator color="#FFA445" />
        ) : (
          <>
            <CoolJazzText style={styles.value}>
              {displayHours.toFixed(1)}
            </CoolJazzText>
            <CoolJazzText
              style={[styles.unit, { color: colors.secondaryText }]}
            >
              Hours
            </CoolJazzText>
          </>
        )}
      </View>

      <TouchableOpacity
        style={[
          styles.sleepButton,
          isTracking ? styles.endButton : styles.startButton,
        ]}
        onPress={isTracking ? handleEndSleep : handleStartSleep}
        disabled={saving || localLoading}
        activeOpacity={0.7}
      >
        {saving ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <GilroySemiBoldText style={styles.buttonText}>
            {isTracking ? "End Sleep" : "Start Sleep"}
          </GilroySemiBoldText>
        )}
      </TouchableOpacity>

      {isTracking && (
        <CoolJazzText style={styles.trackingText}>
          Sleep tracking is active
        </CoolJazzText>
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
    marginBottom: 16,
  },
  title: {
    fontSize: 21,
  },
  valueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 7,
    minHeight: 38,
  },
  value: {
    fontSize: 32,
    color: "#FFA445",
  },
  unit: {
    fontSize: 15,
  },
  sleepButton: {
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 40,
    marginTop: 14,
  },
  startButton: {
    backgroundColor: "#E99A3D",
  },
  endButton: {
    backgroundColor: "#D65B52",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 13,
  },
  trackingText: {
    color: "#E99A3D",
    fontSize: 11,
    marginTop: 8,
    textAlign: "center",
  },
});
