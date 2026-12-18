import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import api from "../services/api";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function CTScanDetailsScreen({ route }: any) {
  const { scanId } = route.params;
  const [scan, setScan] = useState<any>(null);

  useEffect(() => {
    api.get(`/scans/${scanId}/`).then((res) => setScan(res.data));
  }, [scanId]);

  if (!scan) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.blue} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{scan.scan_id}</Text>
          <View style={styles.badgeRow}>
            {scan.edrl_status ? <DoseBadge value={`EDRL_${scan.edrl_status}`} /> : null}
            <DoseBadge value={scan.alert_info?.category || "NORMAL"} />
          </View>
        </View>
        <Text style={styles.sub}>
          Patient: {scan.patient_code} ({scan.patient_name})
        </Text>
        <Text style={styles.sub}>
          Date: {scan.scan_date} at {scan.scan_time}
        </Text>
        {scan.study_id ? <Text style={styles.sub}>Study ID: {scan.study_id}</Text> : null}
        {scan.age_class ? <Text style={styles.sub}>Age Class (Fig 12): {scan.age_class}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Dose Measurements &amp; DRL Comparison</Text>
        <View style={styles.row}>
          <Text style={styles.label}>CTDIvol</Text>
          <View style={styles.badgeRow}>
            <Text style={styles.val}>
              {scan.ctdivol} mGy
              {scan.drl_comparison?.ctdivol_percent_of_ref != null
                ? ` (${scan.drl_comparison.ctdivol_percent_of_ref}%)`
                : ""}
            </Text>
            <DoseBadge value={scan.drl_comparison?.ctdivol_status || scan.ctdivol_status || "NORMAL"} />
          </View>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>DLP ({scan.dlp_source})</Text>
          <View style={styles.badgeRow}>
            <Text style={styles.val}>
              {scan.dlp} mGy·cm
              {scan.drl_comparison?.dlp_percent_of_ref != null
                ? ` (${scan.drl_comparison.dlp_percent_of_ref}%)`
                : ""}
            </Text>
            <DoseBadge value={scan.drl_comparison?.dlp_status || scan.dlp_status || "NORMAL"} />
          </View>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Applicable Ref CTDIvol</Text>
          <Text style={styles.val}>
            {scan.drl_comparison?.ctdivol_warning
              ? `${scan.drl_comparison.ctdivol_warning} mGy`
              : "N/A"}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Applicable Ref DLP</Text>
          <Text style={styles.val}>
            {scan.drl_comparison?.dlp_warning
              ? `${scan.drl_comparison.dlp_warning} mGy·cm`
              : "N/A"}
          </Text>
        </View>
        <Text style={styles.reason}>{scan.drl_comparison?.trigger_reason}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Scanner &amp; Clinical Context</Text>
        <Text style={styles.sub}>Scanner: {scan.scanner_name} ({scan.scanner_manufacturer})</Text>
        <Text style={styles.sub}>Protocol: {scan.protocol_display}</Text>
        {scan.series_description ? (
          <Text style={styles.sub}>Series Description: {scan.series_description}</Text>
        ) : null}
        <Text style={styles.sub}>Body Region: {scan.body_region} ({scan.patient_group})</Text>
        <Text style={styles.sub}>Phases: {scan.number_of_phases}</Text>
        <Text style={styles.sub}>Referring Doctor: {scan.referring_doctor_name || "N/A"}</Text>
        <Text style={styles.sub}>Technician: {scan.technician_name || "N/A"}</Text>
        {scan.notes ? <Text style={styles.notes}>Notes: {scan.notes}</Text> : null}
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
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badgeRow: { flexDirection: "row", gap: 6, alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700", color: COLORS.navy },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginBottom: 8 },
  sub: { fontSize: 13, color: COLORS.textDark, marginTop: 4 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  label: { fontSize: 13, color: COLORS.textMuted },
  val: { fontSize: 13, fontWeight: "700", color: COLORS.navy },
  reason: { marginTop: 10, fontSize: 12, color: COLORS.blue, fontWeight: "500" },
  notes: { marginTop: 8, fontSize: 12, color: COLORS.textMuted, fontStyle: "italic" },
});

