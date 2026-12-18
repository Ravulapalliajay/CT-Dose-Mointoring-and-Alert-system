import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../hooks/useAuth";
import { COLORS } from "../components/Theme";

export default function LoginScreen({ navigation }: any) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
    setLoading(true);
    try {
      await login(demoEmail, demoPassword);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.detail ||
          "Demo sign-in failed. Verify backend connection."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    setError("");
    if (!email.trim() || !password) {
      setError("Please enter both your hospital email and password.");
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.detail ||
          "Sign-in failed. Verify your credentials and backend connection."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View style={styles.badgeIcon}>
            <Ionicons name="medkit" size={28} color={COLORS.white} />
          </View>
          <Text style={styles.brand}>CT DoseGuard</Text>
          <Text style={styles.subtitle}>Hospital CT Dose &amp; Alert Portal</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Staff Sign In</Text>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Hospital Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="name@citygeneral.org"
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.label}>Password</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={styles.passwordInput}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              placeholder="Enter password"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity
              onPress={() => setShowPassword((prev) => !prev)}
              style={styles.eyeButton}
              accessibilityLabel={showPassword ? "Hide password" : "Show password"}
            >
              <Ionicons
                name={showPassword ? "eye-off" : "eye"}
                size={20}
                color={COLORS.textMuted}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => navigation.navigate("ForgotPassword")}
            style={styles.forgotLink}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.disabledBtn]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.primaryBtnText}>Sign In</Text>
            )}
          </TouchableOpacity>

          <View style={styles.demoRow}>
            <Text style={styles.demoHeading}>One-Click Demo Logins:</Text>
            <View style={styles.demoBtns}>
              <TouchableOpacity
                style={styles.demoChip}
                disabled={loading}
                onPress={() => handleDemoLogin("admin@citygeneral.org", "Admin@CTDose2026!")}
              >
                <Text style={styles.demoChipText}>Admin</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.demoChip}
                disabled={loading}
                onPress={() => handleDemoLogin("dr.marcus@citygeneral.org", "Doctor@CT2026!")}
              >
                <Text style={styles.demoChipText}>Doctor</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.demoChip}
                disabled={loading}
                onPress={() => handleDemoLogin("tech.alex@citygeneral.org", "Tech@CT2026!")}
              >
                <Text style={styles.demoChipText}>Technician</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.demoChip}
                disabled={loading}
                onPress={() => handleDemoLogin("viewer@citygeneral.org", "Viewer@CT2026!")}
              >
                <Text style={styles.demoChipText}>Viewer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 20 },
  header: { alignItems: "center", marginBottom: 24 },
  badgeIcon: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { marginTop: 12, fontSize: 24, fontWeight: "700", color: COLORS.navy },
  subtitle: { marginTop: 4, fontSize: 13, color: COLORS.textMuted },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 18, fontWeight: "700", color: COLORS.navy, marginBottom: 14 },
  errorBox: {
    backgroundColor: COLORS.criticalBg,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: COLORS.criticalText, fontSize: 13 },
  label: { fontSize: 13, fontWeight: "600", color: COLORS.textDark, marginBottom: 6, marginTop: 8 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
    color: COLORS.textDark,
    backgroundColor: COLORS.white,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    height: 48,
  },
  passwordInput: { flex: 1, paddingHorizontal: 14, fontSize: 15, color: COLORS.textDark },
  eyeButton: { paddingHorizontal: 12 },
  forgotLink: { alignSelf: "flex-end", marginTop: 10, marginBottom: 16 },
  forgotText: { color: COLORS.blue, fontSize: 13, fontWeight: "600" },
  primaryBtn: {
    height: 48,
    borderRadius: 10,
    backgroundColor: COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledBtn: { opacity: 0.6 },
  primaryBtnText: { color: COLORS.white, fontSize: 15, fontWeight: "700" },
  demoRow: { marginTop: 18, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 },
  demoHeading: { fontSize: 12, color: COLORS.textMuted, marginBottom: 8 },
  demoBtns: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  demoChip: {
    backgroundColor: COLORS.sky,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  demoChipText: { fontSize: 12, fontWeight: "600", color: COLORS.navy },
});

