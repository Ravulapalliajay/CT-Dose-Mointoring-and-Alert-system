import React, { useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import api from "../services/api";
import { COLORS } from "../components/Theme";

export default function ForgotPasswordScreen({ navigation }: any) {
  const [step, setStep] = useState<"request" | "confirm">("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const handleRequest = async () => {
    setError("");
    setStatusMsg("");
    try {
      const res = await api.post("/auth/password-reset/", { email: email.trim() });
      setStatusMsg(res.data.detail);
      if (res.data.dev_reset_token) setToken(res.data.dev_reset_token);
      setStep("confirm");
    } catch {
      setError("Unable to send reset request.");
    }
  };

  const handleConfirm = async () => {
    setError("");
    setStatusMsg("");
    try {
      const res = await api.post("/auth/password-reset/confirm/", {
        email: email.trim(),
        token: token.trim(),
        new_password: newPassword,
      });
      setStatusMsg(res.data.detail);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Invalid or expired reset token.");
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Reset Hospital Password</Text>
        <Text style={styles.subtitle}>
          Enter your hospital email to receive a reset token, then set your new password.
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {statusMsg ? <Text style={styles.success}>{statusMsg}</Text> : null}

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        {step === "confirm" && (
          <>
            <Text style={styles.label}>Reset Token</Text>
            <TextInput style={styles.input} value={token} onChangeText={setToken} />
            <Text style={styles.label}>New Password (min 8 chars)</Text>
            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
            />
          </>
        )}

        <TouchableOpacity
          style={styles.btn}
          onPress={step === "request" ? handleRequest : handleConfirm}
        >
          <Text style={styles.btnText}>
            {step === "request" ? "Send Reset Token" : "Confirm New Password"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backText}>Back to Sign In</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 20, justifyContent: "center", flexGrow: 1 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: { fontSize: 20, fontWeight: "700", color: COLORS.navy },
  subtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 4, marginBottom: 14 },
  label: { fontSize: 13, fontWeight: "600", marginTop: 10, marginBottom: 6 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  btn: {
    marginTop: 18,
    height: 46,
    borderRadius: 10,
    backgroundColor: COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: COLORS.white, fontWeight: "700" },
  backBtn: { marginTop: 16, alignItems: "center" },
  backText: { color: COLORS.blue, fontWeight: "600" },
  error: { color: COLORS.criticalText, backgroundColor: COLORS.criticalBg, padding: 10, borderRadius: 8 },
  success: { color: COLORS.normalText, backgroundColor: COLORS.normalBg, padding: 10, borderRadius: 8 },
});

