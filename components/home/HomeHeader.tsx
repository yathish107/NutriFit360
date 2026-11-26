
import React from "react";
import { View, Image, StyleSheet } from "react-native";

import {
  GilroyBoldText,
  GilroyRegularText,
  GilroyMediumText,
} from "../Fonts";

import { useTheme } from "../../context/ThemeContext";

interface HomeHeaderProps {
  name: string;
}

export default function HomeHeader({ name }: HomeHeaderProps) {
  const { colors } = useTheme();

  const hour = new Date().getHours();
  const displayName = name.trim() || "User";

  let greeting = "Good Night,";
  let message = "Rest well, recovery is\njust as important! 🛌";
  let image = require("../../assets/images/greetings/night.jpg");

  if (hour >= 6 && hour < 12) {
    greeting = "Good Morning,";
    message = "Fuel your body\nand own the day! 💪";
    image = require("../../assets/images/greetings/morning.jpg");
  } else if (hour >= 12 && hour < 15) {
    greeting = "Good Afternoon,";
    message = "Keep going, your goals\nare in reach! 🥗";
    image = require("../../assets/images/greetings/afternoon.jpg");
  } else if (hour >= 15 && hour <= 22) {
    greeting = "Good Evening,";
    message = "Evening grind!\nLet's get that sweat on. 🔥";
    image = require("../../assets/images/greetings/evening2.jpg");
  }

  return (
    <View style={styles.container}>
      <View style={styles.textContainer}>
        <GilroyBoldText style={[styles.heading, { color: colors.text }]}>
          {greeting}
        </GilroyBoldText>

        <GilroyBoldText style={[styles.heading, { color: colors.text }]}>
          {displayName}!
        </GilroyBoldText>

        {hour >= 22 || hour < 6 ? (
          <GilroyMediumText
            style={[styles.subtitle, { color: colors.secondaryText }]}
          >
            {message}
          </GilroyMediumText>
        ) : (
          <GilroyRegularText
            style={[styles.subtitle, { color: colors.secondaryText }]}
          >
            {message}
          </GilroyRegularText>
        )}
      </View>

      <Image source={image} style={styles.image} resizeMode="cover" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 155,
  },
  textContainer: {
    flex: 1,
  },
  heading: {
    fontSize: 32,
    lineHeight: 39,
  },
  subtitle: {
    fontSize: 18,
    marginTop: 10,
    lineHeight: 25,
  },
  image: {
    width: 140,
    height: 100,
    borderRadius: 50,
    marginLeft: 5,
  },
});
