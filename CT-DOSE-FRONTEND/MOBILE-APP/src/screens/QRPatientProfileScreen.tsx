import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { API_BASE_URL, getSecureTokens } from "../services/api";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function QRPatientProfileScreen({ route, navigation }: any) {
  const { qrData } = route.params;
  const { patient, latest_scan, scans, dose_monitoring, additional } = qrData;
  const [downloading, setDownloading] = useState(false);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const tokens = await getSecureTokens();
      const targetUri = `${FileSystem.documentDirectory}patient_dose_${patient.patient_id}.pdf`;
      const result = await FileSystem.downloadAsync(
        `${API_BASE_URL}${additional.patient_report_endpoint}`,
        targetUri,
        { headers: tokens?.access ? { Authorization: `Bearer ${tokens.access}` } : {} }
      );
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { mimeType: "application/pdf" });
      } else {
        Alert.alert("Saved", `PDF downloaded to ${result.uri}`);
      }
    } catch {
      Alert.alert("Error", "Could not download patient dose PDF report.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* Patient Information */}
      <View style={styles.card}>
        <View style={styles.topRow}>
          <Text style={styles.pid}>{patient.patient_id}</Text>
          <DoseBadge value={qrData.qr_status} />
        </View>
        <Text style={styles.name}>{patient.full_name}</Text>
        <Text style={styles.meta}>MRN: {patient.hospital_registration_number}</Text>
        <Text style={styles.meta}>Registration Date: {patient.registration_date}</Text>
        <Text style={styles.meta}>
          Referring Doctor: {patient.referring_doctor_name || "Unassigned"}
        </Text>
      </View>

      {/* Latest CT Scan Information */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Latest CT Scan Information</Text>
        {latest_scan ? (
          <>
            <View style={styles.topRow}>
              <Text style={styles.bold}>{latest_scan.scan_id}</Text>
              <DoseBadge value={latest_scan.alert_info?.category || "NORMAL"} />
            </View>
            <Text style={styles.meta}>
              {latest_scan.scan_date} • {latest_scan.scan_type} ({latest_scan.body_region})
            </Text>
            <Text style={styles.meta}>CT Scanner: {latest_scan.scanner_name}</Text>
            <View style={styles.doseGrid}>
              <View style={styles.doseBox}>
                <Text style={styles.doseLabel}>CTDIvol</Text>
                <Text style={styles.doseValue}>{latest_scan.ctdivol} mGy</Text>
              </View>
              <View style={styles.doseBox}>
                <Text style={styles.doseLabel}>DLP</Text>
                <Text style={styles.doseValue}>{latest_scan.dlp} mGy·cm</Text>
              </View>
            </View>
          </>
        ) : (
          <Text style={styles.meta}>No CT scans recorded for this patient yet.</Text>
        )}
      </View>

      {/* Dose Monitoring Summary & Alerts */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Dose Monitoring &amp; Alerts</Text>
        <View style={styles.doseGrid}>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Total Scans</Text>
            <Text style={styles.doseValue}>{dose_monitoring.total_scans}</Text>
          </View>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Cumulative CTDIvol</Text>
            <Text style={styles.doseValue}>{dose_monitoring.cumulative_ctdivol} mGy</Text>
          </View>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Cumulative DLP</Text>
            <Text style={styles.doseValue}>{dose_monitoring.cumulative_dlp} mGy·cm</Text>
          </View>
        </View>
        <Text style={styles.meta}>
          Active Dose Alerts: {dose_monitoring.active_alerts_count}
        </Text>
        {(dose_monitoring.alerts || []).slice(0, 3).map((a: any) => (
          <View key={a.id} style={styles.alertItem}>
            <View style={styles.topRow}>
              <Text style={styles.bold}>{a.alert_id}</Text>
              <DoseBadge value={a.category} />
            </View>
            <Text style={styles.meta}>{a.trigger_reason}</Text>
          </View>
        ))}
      </View>

      {/* Additional Information & Historical Scans */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Additional Information</Text>
        <Text style={styles.meta}>Assigned Doctor: {additional.assigned_doctor}</Text>
        <Text style={styles.meta}>
          Clinical Review Status: {additional.clinical_review_status}
        </Text>
        <Text style={styles.meta}>
          Report Available: {additional.report_available ? "Yes (PDF Ready)" : "No scans yet"}
        </Text>

        {additional.report_available && (
          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={downloading}
            onPress={handleDownloadPdf}
          >
            {downloading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.btnText}>Download Patient Dose PDF Report</Text>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* Historical Scan List */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Historical CT Scans ({scans.length})</Text>
        {scans.map((s: any) => (
          <TouchableOpacity
            key={s.id}
            style={styles.scanRow}
            onPress={() => navigation.navigate("CTScanDetails", { scanId: s.id })}
          >
            <View>
              <Text style={styles.bold}>{s.scan_id}</Text>
              <Text style={styles.meta}>
                {s.scan_date} • {s.scan_type}
              </Text>
              <Text style={styles.doseSub}>
                CTDIvol: {s.ctdivol} mGy | DLP: {s.dlp} mGy·cm
              </Text>
            </View>
            <DoseBadge value={s.alert_info?.category || "NORMAL"} />
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={styles.scanAnotherBtn} onPress={() => navigation.goBack()}>
        <Text style={styles.scanAnotherText}>Scan Another QR Code</Text>
      </TouchableOpacity>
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
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pid: { fontSize: 13, fontWeight: "700", color: COLORS.blue },
  name: { fontSize: 20, fontWeight: "700", color: COLORS.navy, marginTop: 4 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginBottom: 8 },
  bold: { fontSize: 14, fontWeight: "700", color: COLORS.navy },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  doseGrid: { flexDirection: "row", gap: 8, marginTop: 10 },
  doseBox: { flex: 1, backgroundColor: COLORS.sky, padding: 10, borderRadius: 10 },
  doseLabel: { fontSize: 11, color: COLORS.textMuted },
  doseValue: { fontSize: 14, fontWeight: "700", color: COLORS.navy, marginTop: 2 },
  doseSub: { fontSize: 12, fontWeight: "600", color: COLORS.blue, marginTop: 2 },
  alertItem: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  primaryBtn: {
    marginTop: 12,
    backgroundColor: COLORS.blue,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  btnText: { color: COLORS.white, fontWeight: "700", fontSize: 13 },
  scanRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  scanAnotherBtn: {
    backgroundColor: COLORS.navy,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  scanAnotherText: { color: COLORS.white, fontWeight: "700", fontSize: 14 },
});

