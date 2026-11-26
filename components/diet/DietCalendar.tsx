
import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from "react-native";

import { Calendar } from "react-native-calendars";
import { getLocalDateString } from "../../services/dateUtils";

import {
  GilroyBoldText,
  GilroyRegularText,
} from "../Fonts";

import { useTheme } from "../../context/ThemeContext";

interface Props {
  selectedDate: string;
  setSelectedDate: (date: string) => void;
}

export default function DietCalendar({
  selectedDate,
  setSelectedDate,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const { isDark, colors } = useTheme();

  const today = getLocalDateString();

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.8}
      >
        <GilroyBoldText style={styles.headerTitle}>
          Calendar
        </GilroyBoldText>

        <GilroyRegularText style={styles.date}>
          {selectedDate === today ? "Today" : selectedDate}
        </GilroyRegularText>

        <Text style={styles.arrow}>
          {expanded ? "⌃" : "⌄"}
        </Text>
      </TouchableOpacity>

      {expanded && (
        <Calendar
          current={selectedDate}
          maxDate={today}
          onDayPress={(day) => {
            // Prevent selecting future dates.
            if (day.dateString > today) {
              return;
            }

            setSelectedDate(day.dateString);
            setExpanded(false);
          }}
          markedDates={{
            [selectedDate]: {
              selected: true,
              selectedColor: "#F09E54",
              selectedTextColor: "#FFFFFF",
            },
          }}
          theme={{
            calendarBackground: colors.card,
            backgroundColor: colors.card,
            monthTextColor: colors.text,
            dayTextColor: colors.text,
            textSectionTitleColor: colors.secondaryText,
            todayTextColor: "#F09E54",
            arrowColor: "#F09E54",
            textDisabledColor: isDark ? "#555555" : "#D0D0D0",
            selectedDayBackgroundColor: "#F09E54",
            selectedDayTextColor: "#FFFFFF",
            dotColor: "#F09E54",
            textDayFontFamily: "Gilroy-SemiBold",
            textMonthFontFamily: "Gilroy-SemiBold",
            textDayHeaderFontFamily: "Gilroy-SemiBold",
          }}
          style={[
            styles.calendar,
            { backgroundColor: colors.card },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  header: {
    backgroundColor: "#F09E54",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 16,
  },
  date: {
    color: "#FFFFFF",
    fontSize: 14,
  },
  arrow: {
    color: "#111111",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 2,
    fontSize: 18,
  },
  calendar: {
    marginTop: 8,
    borderRadius: 10,
    paddingBottom: 10,
  },
});
