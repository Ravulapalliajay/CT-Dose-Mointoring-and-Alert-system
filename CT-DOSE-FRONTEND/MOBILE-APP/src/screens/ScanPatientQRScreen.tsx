import React, { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import api from "../services/api";
import { COLORS } from "../components/Theme";

export default function ScanPatientQRScreen({ navigation }: any) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [manualToken, setManualToken] = useState("");

  const extractToken = (raw: string): string => {
    const t = raw.trim();
    if (t.includes("/qr/scan/")) {
      return t.split("/qr/scan/")[1].split(/[?#]/)[0].replace(/\/+$/, "");
    }
    const m = t.match(/(QR-[A-Za-z0-9_-]+)/);
    return m ? m[1] : t;
  };

  const verifyQrToken = async (token: string) => {
    const clean = extractToken(token);
    if (!clean) {
      setError("Please scan or enter a valid QR identifier or protected scan URL.");
      return;
    }
    setError("");
    setVerifying(true);
    try {
      const res = await api.get(`/qr/scan/${encodeURIComponent(clean)}/`);
      navigation.navigate("QRPatientProfile", { qrData: res.data });
    } catch (err: any) {
      if (!err?.response) {
        setError("Network connection failed. Verify that the backend server is reachable.");
      } else {
        setError(
          err.response?.data?.detail ||
            err.response?.data?.message ||
            "Unable to verify QR code."
        );
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (scanned || verifying) return;
    setScanned(true);
    verifyQrToken(data);
  };

  const resetScanner = () => {
    setScanned(false);
    setError("");
    setManualToken("");
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.infoBanner}>
        <Ionicons name="shield-checkmark" size={18} color={COLORS.blue} />
        <Text style={styles.infoText}>
          Patient QR codes contain only a secure access identifier. Record details are verified using your hospital login.
        </Text>
      </View>

      {!permission ? (
        <View style={styles.card}>
          <ActivityIndicator color={COLORS.blue} />
          <Text style={styles.mutedCenter}>Checking camera permission...</Text>
        </View>
      ) : !permission.granted ? (
        <View style={styles.card}>
          <Ionicons name="camera-outline" size={40} color={COLORS.navy} style={styles.iconCenter} />
          <Text style={styles.cardTitle}>Camera Permission Required</Text>
          <Text style={styles.mutedCenter}>
            Grant camera access to scan patient QR cards directly from your device.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
            <Text style={styles.btnText}>Allow Camera Access</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cameraCard}>
          <View style={styles.cameraBox}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
            />
          </View>
          <Text style={styles.scanHint}>
            {verifying
              ? "Verifying QR code with hospital server..."
              : scanned
              ? "QR scanned. Review result or tap below to scan again."
              : "Align the patient QR code inside the camera frame."}
          </Text>
          {scanned && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={resetScanner}>
              <Text style={styles.secondaryText}>Scan Another QR Code</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>Verification Failed</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={resetScanner}>
            <Text style={styles.retryText}>Scan Another QR Code</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Manual QR Identifier Verification</Text>
        <Text style={styles.muted}>
          For testing on simulators without a physical camera, paste a QR identifier below:
        </Text>
        <TextInput
          style={styles.input}
          value={manualToken}
          onChangeText={setManualToken}
          placeholder="QR-..."
          placeholderTextColor="#94A3B8"
          autoCapitalize="none"
        />
        <TouchableOpacity
          style={[styles.primaryBtn, verifying && styles.disabled]}
          disabled={verifying}
          onPress={() => {
            setScanned(true);
            verifyQrToken(manualToken);
          }}
        >
          {verifying ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.btnText}>Verify QR Identifier</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, gap: 14 },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.sky,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  infoText: { flex: 1, fontSize: 12, color: COLORS.navy, fontWeight: "500" },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cameraCard: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cameraBox: { height: 260, borderRadius: 12, overflow: "hidden", backgroundColor: "#000" },
  camera: { flex: 1 },
  scanHint: { textAlign: "center", marginTop: 10, fontSize: 12, color: COLORS.textMuted },
  iconCenter: { alignSelf: "center", marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: COLORS.navy, marginBottom: 6 },
  muted: { fontSize: 12, color: COLORS.textMuted, marginBottom: 10 },
  mutedCenter: { fontSize: 13, color: COLORS.textMuted, textAlign: "center", marginBottom: 12 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    color: COLORS.textDark,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 10,
    backgroundColor: COLORS.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.6 },
  btnText: { color: COLORS.white, fontWeight: "700", fontSize: 14 },
  secondaryBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: 10,
    backgroundColor: COLORS.sky,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: COLORS.navy, fontWeight: "700", fontSize: 13 },
  errorBox: {
    backgroundColor: COLORS.criticalBg,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#FECDD3",
  },
  errorTitle: { fontSize: 14, fontWeight: "700", color: COLORS.criticalText },
  errorText: { fontSize: 13, color: COLORS.criticalText, marginTop: 4 },
  retryBtn: {
    marginTop: 10,
    backgroundColor: COLORS.white,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  retryText: { fontSize: 12, fontWeight: "700", color: COLORS.criticalText },
});

