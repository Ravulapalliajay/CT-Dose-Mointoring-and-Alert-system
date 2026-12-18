import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import api from "../services/api";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function PatientDetailsScreen({ route, navigation }: any) {
  const { patientId } = route.params;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get(`/dose/patient/${patientId}/`)
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [patientId]);

  if (loading || !data) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.blue} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.pid}>{data.patient.patient_id}</Text>
        <Text style={styles.name}>{data.patient.full_name}</Text>
        <Text style={styles.meta}>
          MRN: {data.patient.hospital_registration_number} • Age: {data.patient.age ?? "N/A"} • Sex:{" "}
          {data.patient.sex}
        </Text>

        <View style={styles.summaryGrid}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Total Scans</Text>
            <Text style={styles.statVal}>{data.summary.total_scans}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Cumulative CTDIvol</Text>
            <Text style={styles.statVal}>{data.summary.cumulative_ctdivol} mGy</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Cumulative DLP</Text>
            <Text style={styles.statVal}>{data.summary.cumulative_dlp} mGy·cm</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.reportBtn}
          onPress={() =>
            navigation.navigate("PatientReports", { patientId: data.patient.id })
          }
        >
          <Text style={styles.reportBtnText}>Open Patient Dose PDF Reports</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>CT Scan History</Text>
        {data.scans.map((s: any) => (
          <TouchableOpacity
            key={s.id}
            style={styles.scanRow}
            onPress={() => navigation.navigate("CTScanDetails", { scanId: s.id })}
          >
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.scanId}>{s.scan_id}</Text>
              <Text style={styles.meta}>
                {s.scan_date} {s.scan_time || ""} • {s.scan_type} • {s.scanner_model || s.scanner_name}
              </Text>
              <Text style={styles.doseLine}>
                CTDIvol: {s.ctdivol} mGy ({s.ctdivol_status || "NORMAL"}) | DLP: {s.dlp} mGy·cm ({s.dlp_status || "NORMAL"})
              </Text>
              {(s.reviews || []).map((r: any) => (
                <Text key={r.id} style={styles.meta}>
                  Review ({r.reviewer_name}): {r.comments}
                </Text>
              ))}
            </View>
            <DoseBadge value={s.dose_classification || s.status} />
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 16, gap: 14 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pid: { fontSize: 13, fontWeight: "700", color: COLORS.blue },
  name: { fontSize: 20, fontWeight: "700", color: COLORS.navy, marginTop: 4 },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  summaryGrid: { flexDirection: "row", gap: 8, marginTop: 14 },
  statBox: { flex: 1, backgroundColor: COLORS.sky, padding: 10, borderRadius: 10 },
  statLabel: { fontSize: 11, color: COLORS.textMuted },
  statVal: { fontSize: 14, fontWeight: "700", color: COLORS.navy, marginTop: 4 },
  reportBtn: {
    marginTop: 14,
    backgroundColor: COLORS.navy,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  reportBtnText: { color: COLORS.white, fontWeight: "700", fontSize: 13 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginBottom: 10 },
  scanRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  scanId: { fontSize: 14, fontWeight: "700", color: COLORS.navy },
  doseLine: { fontSize: 12, fontWeight: "600", color: COLORS.blue, marginTop: 2 },
});

