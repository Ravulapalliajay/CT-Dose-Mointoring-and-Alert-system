import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "../hooks/useAuth";
import { COLORS } from "../components/Theme";

export default function UserProfileScreen({ navigation }: any) {
  const { user, logout } = useAuth();

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.first_name?.[0]}
            {user?.last_name?.[0]}
          </Text>
        </View>
        <Text style={styles.name}>{user?.full_name}</Text>
        <Text style={styles.role}>{user?.role}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.label}>Email</Text>
          <Text style={styles.val}>{user?.email}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Hospital</Text>
          <Text style={styles.val}>{user?.hospital_name || "City General Medical Center"}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Department</Text>
          <Text style={styles.val}>{user?.department_name || "Radiology"}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Employee ID</Text>
          <Text style={styles.val}>{user?.employee_id || "—"}</Text>
        </View>
      </View>

      <TouchableOpacity
        style={styles.secondaryBtn}
        onPress={() => navigation.navigate("Settings")}
      >
        <Text style={styles.secondaryText}>Notification &amp; App Settings</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.secondaryBtn}
        onPress={() => navigation.navigate("PatientReports")}
      >
        <Text style={styles.secondaryText}>Patient Dose PDF Reports</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, gap: 12 },
  headerCard: {
    backgroundColor: COLORS.navy,
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: COLORS.white, fontSize: 22, fontWeight: "700" },
  name: { marginTop: 12, fontSize: 18, fontWeight: "700", color: COLORS.white },
  role: { marginTop: 4, fontSize: 12, fontWeight: "600", color: "#93C5FD" },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  label: { fontSize: 13, color: COLORS.textMuted },
  val: { fontSize: 13, fontWeight: "600", color: COLORS.navy },
  secondaryBtn: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  secondaryText: { fontSize: 14, fontWeight: "600", color: COLORS.navy },
  logoutBtn: {
    backgroundColor: COLORS.criticalBg,
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
  },
  logoutText: { fontSize: 14, fontWeight: "700", color: COLORS.criticalText },
});

