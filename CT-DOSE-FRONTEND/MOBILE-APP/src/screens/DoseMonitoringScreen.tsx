import React, { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import api from "../services/api";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function DoseMonitoringScreen({ navigation }: any) {
  const [rows, setRows] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [datasetSource, setDatasetSource] = useState<"ALL" | "HOSPITAL_DEMO" | "VATRACK_2023">("ALL");

  const loadDose = useCallback(async () => {
    try {
      const params = datasetSource === "ALL" ? {} : { dataset_source: datasetSource };
      const res = await api.get("/dose/", { params });
      setRows(res.data.results || []);
    } finally {
      setRefreshing(false);
    }
  }, [datasetSource]);

  useEffect(() => {
    loadDose();
  }, [loadDose]);

  return (
    <View style={styles.root}>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>
          DRLs &amp; Table 1 European DRLs (ICRP 135) are protocol-, age-, and weight-specific. Exceedances signal review.
        </Text>
        <View style={styles.filterRow}>
          {(["ALL", "HOSPITAL_DEMO", "VATRACK_2023"] as const).map((src) => (
            <TouchableOpacity
              key={src}
              onPress={() => setDatasetSource(src)}
              style={[styles.filterPill, datasetSource === src && styles.filterPillActive]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  datasetSource === src && styles.filterPillTextActive,
                ]}
              >
                {src === "ALL" ? "All" : src === "HOSPITAL_DEMO" ? "Hospital" : "VATrack 2023"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadDose();
            }}
          />
        }
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate("CTScanDetails", { scanId: item.id })}
          >
            <View style={styles.topRow}>
              <Text style={styles.scanId}>
                {item.scan_id} • {item.patient_code}
              </Text>
              <View style={styles.badgeGroup}>
                {item.edrl_status ? <DoseBadge value={`EDRL_${item.edrl_status}`} /> : null}
                <DoseBadge value={item.overall_status} />
              </View>
            </View>
            <Text style={styles.type}>
              {item.scan_type} ({item.scanner_name})
              {item.age_class ? ` • ${item.age_class}` : ""}
              {item.study_id ? ` • ${item.study_id}` : ""}
            </Text>
            <View style={styles.metrics}>
              <View style={styles.metricBox}>
                <Text style={styles.mLabel}>CTDIvol</Text>
                <Text style={styles.mVal}>{item.ctdivol} mGy</Text>
                <Text style={styles.mRef}>
                  Ref: {item.ctdivol_reference_warning ?? "N/A"} mGy
                  {item.ctdivol_percent_of_ref != null ? ` (${item.ctdivol_percent_of_ref}%)` : ""}
                </Text>
                <View style={{ marginTop: 4 }}>
                  <DoseBadge value={item.ctdivol_status || "NORMAL"} />
                </View>
              </View>
              <View style={styles.metricBox}>
                <Text style={styles.mLabel}>DLP</Text>
                <Text style={styles.mVal}>{item.dlp} mGy·cm</Text>
                <Text style={styles.mRef}>
                  Ref: {item.dlp_reference_warning ?? "N/A"} mGy·cm
                  {item.dlp_percent_of_ref != null ? ` (${item.dlp_percent_of_ref}%)` : ""}
                </Text>
                <View style={{ marginTop: 4 }}>
                  <DoseBadge value={item.dlp_status || "NORMAL"} />
                </View>
              </View>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  banner: { backgroundColor: COLORS.sky, padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border, gap: 8 },
  bannerText: { fontSize: 12, color: COLORS.navy, fontWeight: "500" },
  filterRow: { flexDirection: "row", gap: 8 },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  filterPillActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  filterPillText: { fontSize: 11, fontWeight: "600", color: COLORS.navy },
  filterPillTextActive: { color: COLORS.white },
  list: { padding: 14, gap: 10 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badgeGroup: { flexDirection: "row", gap: 6, alignItems: "center" },
  scanId: { fontSize: 14, fontWeight: "700", color: COLORS.navy },
  type: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  metrics: { flexDirection: "row", gap: 10, marginTop: 10 },
  metricBox: { flex: 1, backgroundColor: COLORS.background, padding: 10, borderRadius: 10 },
  mLabel: { fontSize: 11, color: COLORS.textMuted },
  mVal: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginTop: 2 },
  mRef: { fontSize: 11, color: COLORS.blue, marginTop: 2 },
});

