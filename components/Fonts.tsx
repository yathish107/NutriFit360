
import React from "react";
import { Text, TextProps } from "react-native";

type FontProps = TextProps & {
  children: React.ReactNode;
};

export function GilroyBoldText(props: FontProps) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: "Gilroy-Bold" },
        props.style,
      ]}
    />
  );
}

export function GilroySemiBoldText(props: FontProps) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: "Gilroy-SemiBold" },
        props.style,
      ]}
    />
  );
}

export function GilroyMediumText(props: FontProps) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: "Gilroy-Medium" },
        props.style,
      ]}
    />
  );
}

export function GilroyRegularText(props: FontProps) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: "Gilroy-Regular" },
        props.style,
      ]}
    />
  );
}

export function CoolJazzText(props: FontProps) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: "CoolJazz" },
        props.style,
      ]}
    />
  );
}

export function InterText(props: FontProps) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: "Inter" },
        props.style,
      ]}
    />
  );
}
