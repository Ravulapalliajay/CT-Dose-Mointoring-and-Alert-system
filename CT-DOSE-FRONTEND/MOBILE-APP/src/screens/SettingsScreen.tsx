import React, { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import api, { API_BASE_URL } from "../services/api";
import { registerForPushNotificationsAsync } from "../services/notifications";
import { useAuth } from "../hooks/useAuth";
import { COLORS } from "../components/Theme";

export default function SettingsScreen() {
  const { user, refreshUser } = useAuth();
  const [prefs, setPrefs] = useState({
    in_app: user?.notification_preferences?.in_app ?? true,
    email: user?.notification_preferences?.email ?? true,
    push: user?.notification_preferences?.push ?? true,
    critical_only: user?.notification_preferences?.critical_only ?? false,
  });

  const savePreferences = async () => {
    try {
      await api.put("/auth/me/", { notification_preferences: prefs });
      await refreshUser();
      Alert.alert("Saved", "Notification preferences updated.");
    } catch {
      Alert.alert("Error", "Could not save notification preferences.");
    }
  };

  const syncPushToken = async () => {
    const token = await registerForPushNotificationsAsync();
    if (token) {
      Alert.alert("Push Registered", "Expo push notification token synchronized.");
    } else {
      Alert.alert(
        "Push Info",
        "Physical device with notification permissions is required for Expo push tokens."
      );
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Notification Preferences</Text>
        {[
          ["in_app", "In-App Notifications"],
          ["email", "Email Alerts"],
          ["push", "Mobile Push Notifications"],
          ["critical_only", "Critical Alerts Only"],
        ].map(([key, label]) => (
          <View key={key} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Switch
              value={(prefs as any)[key]}
              onValueChange={(val) => setPrefs((p) => ({ ...p, [key]: val }))}
              trackColor={{ true: COLORS.blue }}
            />
          </View>
        ))}

        <TouchableOpacity style={styles.primaryBtn} onPress={savePreferences}>
          <Text style={styles.btnText}>Save Preferences</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} onPress={syncPushToken}>
          <Text style={styles.secondaryText}>Register / Sync Expo Push Token</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Backend Connection</Text>
        <Text style={styles.meta}>Active API Endpoint:</Text>
        <Text style={styles.endpoint}>{API_BASE_URL}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: { fontSize: 16, fontWeight: "700", color: COLORS.navy, marginBottom: 10 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  label: { fontSize: 14, color: COLORS.textDark },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: COLORS.blue,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  btnText: { color: COLORS.white, fontWeight: "700" },
  secondaryBtn: {
    marginTop: 10,
    backgroundColor: COLORS.sky,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  secondaryText: { color: COLORS.navy, fontWeight: "600" },
  meta: { fontSize: 12, color: COLORS.textMuted },
  endpoint: { fontSize: 13, fontWeight: "600", color: COLORS.blue, marginTop: 4 },
});

