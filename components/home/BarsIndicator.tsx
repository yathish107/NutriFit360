
import React from "react";
import { View } from "react-native";

type Props = {
  values: number[];
  color: string;
};

export default function BarsIndicator({
  values,
  color,
}: Props) {
  return (
    <View
      style={{
        height: 100,
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "space-between",
        width: "100%",
      }}
    >
      {values.map((value, index) => (
        <View
          key={index}
          style={{
            width: 5,
            height: value * 4,
            backgroundColor: color,
            borderRadius: 5,
          }}
        />
      ))}
    </View>
  );
}
