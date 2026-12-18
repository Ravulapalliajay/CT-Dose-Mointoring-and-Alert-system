import React, { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import api from "../services/api";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function ScanHistoryScreen({ navigation }: any) {
  const [scans, setScans] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadScans = useCallback(async () => {
    try {
      const res = await api.get("/scans/", {
        params: { page_size: 100, ...(search.trim() ? { search: search.trim() } : {}) },
      });
      setScans(res.data.results || []);
    } finally {
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => {
    loadScans();
  }, [loadScans]);

  return (
    <View style={styles.root}>
      <View style={styles.searchBar}>
        <TextInput
          style={styles.input}
          value={search}
          onChangeText={setSearch}
          placeholder="Search Scan ID, Patient ID, or scan type..."
          placeholderTextColor="#94A3B8"
        />
      </View>

      <FlatList
        data={scans}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadScans();
            }}
          />
        }
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate("CTScanDetails", { scanId: item.id })}
          >
            <View style={styles.row}>
              <Text style={styles.sid}>{item.scan_id}</Text>
              <DoseBadge value={item.alert_info?.category || "NORMAL"} />
            </View>
            <Text style={styles.meta}>
              {item.patient_code} ({item.patient_name}) • {item.scan_date}
            </Text>
            <Text style={styles.dose}>
              {item.scan_type} | CTDIvol: {item.ctdivol} mGy | DLP: {item.dlp} mGy·cm
            </Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  searchBar: { padding: 14, backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.background,
  },
  list: { padding: 14, gap: 10 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sid: { fontSize: 14, fontWeight: "700", color: COLORS.navy },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  dose: { fontSize: 12, fontWeight: "600", color: COLORS.blue, marginTop: 6 },
});

