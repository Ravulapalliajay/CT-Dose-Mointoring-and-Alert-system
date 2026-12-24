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
  const { patient, medical_info, latest_scan, scans = [], dose_records = [], dose_monitoring, additional } = qrData;
  const [downloading, setDownloading] = useState(false);

  const doseRows =
    dose_records.length > 0
      ? dose_records
      : scans.map((s: any) => ({
          scan_id: s.scan_id,
          scan_date: s.scan_date,
          scan_time: s.scan_time,
          scan_type: s.scan_type,
          scanner_model: s.scanner_model || s.scanner_name,
          ctdivol: s.ctdivol,
          dlp: s.dlp,
          dose_status: s.dose_classification || s.alert_info?.category || "NORMAL",
        }));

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
      {/* A. Personal Information */}
      <View style={styles.card}>
        <View style={styles.topRow}>
          <Text style={styles.pid}>{patient.patient_id}</Text>
          <DoseBadge value={qrData.qr_status} />
        </View>
        <Text style={styles.name}>{patient.full_name}</Text>
        <Text style={styles.sectionSub}>A. Personal Information</Text>
        <Text style={styles.meta}>
          Age / DOB: {patient.age !== null && patient.age !== undefined ? `${patient.age} yrs` : "N/A"} {patient.date_of_birth ? `(${patient.date_of_birth})` : ""}
        </Text>
        <Text style={styles.meta}>Gender: {patient.gender || patient.sex || "Not Specified"}</Text>
        <Text style={styles.meta}>Contact: {patient.contact_phone || "Not recorded"}</Text>
        <Text style={styles.meta}>Email: {patient.contact_email || "Not recorded"}</Text>
        <Text style={styles.meta}>Address: {patient.address || "Not recorded"}</Text>
        <Text style={styles.meta}>Hospital: {patient.hospital_name || "City General Medical Center"}</Text>
        <Text style={styles.meta}>Registration Date: {patient.registration_date}</Text>
      </View>

      {/* B. Medical Information */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>B. Medical Information</Text>
        <Text style={styles.meta}>
          MRN: {medical_info?.medical_record_number || patient.hospital_registration_number}
        </Text>
        <Text style={styles.meta}>
          Referring Doctor: {medical_info?.referring_doctor_name || patient.referring_doctor_name || "Unassigned"}
        </Text>
        <Text style={styles.meta}>
          Department: {medical_info?.department_name || patient.department_name || "General Radiology"}
        </Text>
        <Text style={styles.meta}>
          Clinical Indication: {medical_info?.clinical_indication || "Routine diagnostic evaluation"}
        </Text>
        <Text style={styles.meta}>
          Medical History: {medical_info?.previous_medical_history || "None recorded"}
        </Text>
        <Text style={[styles.meta, { color: COLORS.warningText, fontWeight: "600" }]}>
          Allergies: {medical_info?.allergies || "No known allergies recorded"}
        </Text>
      </View>

      {/* Dose Monitoring Dashboard */}
      <View style={styles.card}>
        <View style={styles.topRow}>
          <Text style={styles.sectionTitle}>Dose Monitoring Dashboard</Text>
          <DoseBadge value={dose_monitoring.dose_status || "NORMAL"} />
        </View>
        <View style={styles.doseGrid}>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Total Scans</Text>
            <Text style={styles.doseValue}>{dose_monitoring.total_scans}</Text>
          </View>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Latest CTDIvol</Text>
            <Text style={styles.doseValue}>{dose_monitoring.latest_ctdivol ?? latest_scan?.ctdivol ?? 0} mGy</Text>
          </View>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Latest DLP</Text>
            <Text style={styles.doseValue}>{dose_monitoring.latest_dlp ?? latest_scan?.dlp ?? 0} mGy·cm</Text>
          </View>
        </View>
        <View style={styles.doseGrid}>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Avg CTDIvol</Text>
            <Text style={styles.doseValue}>{dose_monitoring.average_ctdivol} mGy</Text>
          </View>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Avg DLP</Text>
            <Text style={styles.doseValue}>{dose_monitoring.average_dlp} mGy·cm</Text>
          </View>
          <View style={styles.doseBox}>
            <Text style={styles.doseLabel}>Highest Dose</Text>
            <Text style={[styles.doseValue, { color: COLORS.criticalText }]}>
              {dose_monitoring.highest_dlp ?? 0} mGy·cm
            </Text>
          </View>
        </View>
        <Text style={styles.meta}>
          Active Dose Alerts: {dose_monitoring.active_alerts_count} • Review Status: {additional.clinical_review_status}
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

      {/* C. CT Scan Information & D. Radiation Dose Table */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>C &amp; D. CT Scans &amp; Radiation Dose ({scans.length})</Text>
        {doseRows.length === 0 ? (
          <Text style={styles.meta}>No CT scan records recorded yet.</Text>
        ) : (
          scans.map((s: any) => (
            <TouchableOpacity
              key={s.id}
              style={styles.scanRow}
              onPress={() => navigation.navigate("CTScanDetails", { scanId: s.id })}
            >
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.bold}>{s.scan_id} • {s.scan_type}</Text>
                <Text style={styles.meta}>
                  {s.scan_date} {s.scan_time} • {s.body_region}
                </Text>
                <Text style={styles.meta}>
                  Scanner: {s.scanner_model || s.scanner_name} • {s.hospital_name || patient.hospital_name}
                </Text>
                <Text style={styles.meta}>
                  Radiologist: {s.radiologist_display || s.radiologist_name || s.referring_doctor_name || "Duty Radiologist"}
                </Text>
                <Text style={styles.meta}>
                  Desc: {s.scan_description || s.notes || "Diagnostic CT"}
                </Text>
                <Text style={styles.doseSub}>
                  CTDIvol: {s.ctdivol} mGy | DLP: {s.dlp} mGy·cm
                </Text>
              </View>
              <DoseBadge value={s.dose_classification || s.alert_info?.category || "NORMAL"} />
            </TouchableOpacity>
          ))
        )}
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.scanAnotherBtn, { flex: 1, backgroundColor: COLORS.blue }]}
          onPress={() => navigation.navigate("MainTabs")}
        >
          <Text style={styles.scanAnotherText}>Back to Dashboard</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.scanAnotherBtn, { flex: 1 }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.scanAnotherText}>Scan Another QR</Text>
        </TouchableOpacity>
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
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pid: { fontSize: 13, fontWeight: "700", color: COLORS.blue },
  name: { fontSize: 20, fontWeight: "700", color: COLORS.navy, marginTop: 4 },
  sectionSub: { fontSize: 12, fontWeight: "700", color: COLORS.blue, marginTop: 8, marginBottom: 2 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginBottom: 8 },
  bold: { fontSize: 14, fontWeight: "700", color: COLORS.navy },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  doseGrid: { flexDirection: "row", gap: 8, marginTop: 10 },
  doseBox: { flex: 1, backgroundColor: COLORS.sky, padding: 10, borderRadius: 10 },
  doseLabel: { fontSize: 11, color: COLORS.textMuted },
  doseValue: { fontSize: 13, fontWeight: "700", color: COLORS.navy, marginTop: 2 },
  doseSub: { fontSize: 12, fontWeight: "600", color: COLORS.blue, marginTop: 4 },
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
  actionRow: { flexDirection: "row", gap: 10 },
  scanAnotherBtn: {
    backgroundColor: COLORS.navy,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  scanAnotherText: { color: COLORS.white, fontWeight: "700", fontSize: 13 },
});
