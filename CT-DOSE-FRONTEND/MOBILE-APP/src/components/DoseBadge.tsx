import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "./Theme";

export default function DoseBadge({ value }: { value?: string }) {
  const key = (value || "NORMAL").toUpperCase();
  const isCrit =
    key === "CRITICAL" ||
    key === "OPEN" ||
    key === "NEW" ||
    key === "OVER" ||
    key === "EDRL_OVER";
  const isWarn = key === "WARNING" || key === "UNDER_REVIEW";
  const isNeutral = key === "NA" || key === "EDRL_NA" || key === "NO_REFERENCE";

  const bg = isCrit
    ? COLORS.criticalBg
    : isWarn
      ? COLORS.warningBg
      : isNeutral
        ? COLORS.border
        : COLORS.normalBg;
  const fg = isCrit
    ? COLORS.criticalText
    : isWarn
      ? COLORS.warningText
      : isNeutral
        ? COLORS.textMuted
        : COLORS.normalText;

  const label = key === "OPEN" ? "NEW" : key.replace(/_/g, " ");

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color: fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
  },
});

