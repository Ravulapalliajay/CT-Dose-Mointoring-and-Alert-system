import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import api from "../services/api";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function DashboardScreen({ navigation }: any) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setError("");
    try {
      const res = await api.get("/dose/analytics/");
      setData(res.data);
    } catch {
      setError("Could not load dashboard metrics. Pull down to retry.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.blue} />
      </View>
    );
  }

  const kpis = data?.kpis || {};

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadDashboard();
          }}
        />
      }
    >
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* KPI Summary Grid */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Total CT Scans</Text>
          <Text style={styles.kpiValue}>{kpis.total_scans ?? 0}</Text>
        </View>
        <View style={[styles.kpiCard, styles.alertCard]}>
          <Text style={styles.kpiLabel}>Active Alerts</Text>
          <Text style={[styles.kpiValue, { color: COLORS.criticalText }]}>
            {kpis.active_alerts ?? 0}
          </Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Normal / Warn / Crit</Text>
          <Text style={styles.kpiValue}>
            <Text style={{ color: COLORS.normalText }}>{kpis.normal_scans ?? 0}</Text>
            {" / "}
            <Text style={{ color: COLORS.warningText }}>{kpis.warning_scans ?? 0}</Text>
            {" / "}
            <Text style={{ color: COLORS.criticalText }}>{kpis.critical_scans ?? 0}</Text>
          </Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Avg CTDIvol / DLP</Text>
          <Text style={[styles.kpiValue, { fontSize: 15 }]}>
            {kpis.avg_ctdivol ?? 0} mGy • {kpis.avg_dlp ?? 0}
          </Text>
        </View>
      </View>

      {/* Dose Monitoring Summary */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Dose Monitoring Summary</Text>
        {(data?.dose_trends || []).slice(0, 4).map((t: any) => (
          <View key={t.scan_type} style={styles.rowItem}>
            <View>
              <Text style={styles.rowTitle}>{t.scan_type}</Text>
              <Text style={styles.rowSub}>
                {t.scan_count} scans • Avg CTDIvol {t.avg_ctdivol} mGy
              </Text>
            </View>
            <Text style={styles.rowDose}>{t.avg_dlp} mGy·cm</Text>
          </View>
        ))}
      </View>

      {/* High-Priority Review Alerts */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>High-Priority Review Alerts</Text>
          <TouchableOpacity onPress={() => navigation.navigate("Alerts")}>
            <Text style={styles.link}>View All</Text>
          </TouchableOpacity>
        </View>
        {(data?.recent_alerts || []).slice(0, 4).map((a: any) => (
          <TouchableOpacity
            key={a.id}
            style={styles.alertItem}
            onPress={() => navigation.navigate("Alerts")}
          >
            <View style={styles.alertTop}>
              <Text style={styles.rowTitle}>
                {a.alert_id} • {a.patient_code}
              </Text>
              <DoseBadge value={a.category} />
            </View>
            <Text style={styles.rowSub}>
              {a.scan_type}: {a.recorded_ctdivol} mGy / {a.recorded_dlp} mGy·cm
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Recent Patient Scans */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Patient Scans</Text>
          <TouchableOpacity onPress={() => navigation.navigate("ScanHistory")}>
            <Text style={styles.link}>History</Text>
          </TouchableOpacity>
        </View>
        {(data?.recent_scans || []).slice(0, 5).map((s: any) => (
          <TouchableOpacity
            key={s.id}
            style={styles.rowItem}
            onPress={() => navigation.navigate("CTScanDetails", { scanId: s.id })}
          >
            <View>
              <Text style={styles.rowTitle}>
                {s.scan_id} — {s.patient_code}
              </Text>
              <Text style={styles.rowSub}>
                {s.scan_type} ({s.scan_date})
              </Text>
            </View>
            <DoseBadge value={s.alert_info?.category || "NORMAL"} />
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
  errorText: { color: COLORS.criticalText, backgroundColor: COLORS.criticalBg, padding: 12, borderRadius: 10 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpiCard: {
    width: "48%",
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  alertCard: { backgroundColor: "#FFF8F9" },
  kpiLabel: { fontSize: 12, color: COLORS.textMuted, fontWeight: "600" },
  kpiValue: { marginTop: 6, fontSize: 20, fontWeight: "700", color: COLORS.navy },
  section: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginBottom: 10 },
  link: { fontSize: 13, fontWeight: "600", color: COLORS.blue, marginBottom: 10 },
  rowItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  rowTitle: { fontSize: 14, fontWeight: "600", color: COLORS.navy },
  rowSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  rowDose: { fontSize: 13, fontWeight: "700", color: COLORS.blue },
  alertItem: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  alertTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});

