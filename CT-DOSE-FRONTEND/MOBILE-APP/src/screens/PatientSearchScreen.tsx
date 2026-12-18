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
import { COLORS } from "../components/Theme";

export default function PatientSearchScreen({ navigation }: any) {
  const [patients, setPatients] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadPatients = useCallback(async () => {
    try {
      const res = await api.get("/patients/", {
        params: { page_size: 100, ...(query.trim() ? { search: query.trim() } : {}) },
      });
      setPatients(res.data.results || []);
    } finally {
      setRefreshing(false);
    }
  }, [query]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  return (
    <View style={styles.root}>
      <View style={styles.searchBox}>
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder="Search Patient ID, name, or MRN..."
          placeholderTextColor="#94A3B8"
        />
      </View>

      <FlatList
        data={patients}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadPatients();
            }}
          />
        }
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate("PatientDetails", { patientId: item.id })}
          >
            <View style={styles.row}>
              <Text style={styles.pid}>{item.patient_id}</Text>
              <Text style={styles.scans}>{item.total_scans} scans</Text>
            </View>
            <Text style={styles.name}>{item.full_name}</Text>
            <Text style={styles.meta}>
              MRN: {item.hospital_registration_number} • Cumulative DLP: {item.cumulative_dlp} mGy·cm
            </Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  searchBox: { padding: 14, backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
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
  row: { flexDirection: "row", justifyContent: "space-between" },
  pid: { fontSize: 13, fontWeight: "700", color: COLORS.blue },
  scans: { fontSize: 12, fontWeight: "600", color: COLORS.navy },
  name: { fontSize: 16, fontWeight: "700", color: COLORS.navy, marginTop: 4 },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
});

