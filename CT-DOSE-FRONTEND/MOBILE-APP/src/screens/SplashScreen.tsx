import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../components/Theme";

export default function SplashScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.logoCircle}>
        <Ionicons name="shield-checkmark" size={44} color="#60A5FA" />
      </View>
      <Text style={styles.title}>CT DoseGuard</Text>
      <Text style={styles.subtitle}>Hospital Radiation Dose Monitoring</Text>
      <ActivityIndicator size="large" color="#60A5FA" style={styles.loader} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  logoCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: COLORS.blue,
  },
  title: {
    marginTop: 20,
    fontSize: 28,
    fontWeight: "700",
    color: COLORS.white,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: "#BFDBFE",
  },
  loader: {
    marginTop: 32,
  },
});

