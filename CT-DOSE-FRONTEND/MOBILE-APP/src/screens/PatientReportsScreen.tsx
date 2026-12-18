import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import api, { API_BASE_URL, getSecureTokens } from "../services/api";
import { COLORS } from "../components/Theme";

export default function PatientReportsScreen({ route }: any) {
  const preselectedPatientId = route?.params?.patientId;
  const [patients, setPatients] = useState<any[]>([]);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    api.get("/patients/", { params: { page_size: 100 } }).then((res) => {
      const list = res.data.results || [];
      if (preselectedPatientId) {
        list.sort((a: any, b: any) =>
          a.id === preselectedPatientId ? -1 : b.id === preselectedPatientId ? 1 : 0
        );
      }
      setPatients(list);
    });
  }, [preselectedPatientId]);

  const downloadPatientReport = async (patient: any) => {
    setDownloadingId(patient.id);
    try {
      const tokens = await getSecureTokens();
      const targetUri = `${FileSystem.documentDirectory}patient_dose_${patient.patient_id}.pdf`;
      const result = await FileSystem.downloadAsync(
        `${API_BASE_URL}/reports/patient/${patient.id}/`,
        targetUri,
        {
          headers: tokens?.access ? { Authorization: `Bearer ${tokens.access}` } : {},
        }
      );
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { mimeType: "application/pdf" });
      } else {
        Alert.alert("Downloaded", `Report saved to ${result.uri}`);
      }
    } catch {
      Alert.alert("Report Error", "Unable to download patient dose PDF report.");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View style={styles.root}>
      <FlatList
        data={patients}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View>
              <Text style={styles.pid}>{item.patient_id}</Text>
              <Text style={styles.name}>{item.full_name}</Text>
              <Text style={styles.meta}>
                {item.total_scans} scans • Cumulative DLP: {item.cumulative_dlp} mGy·cm
              </Text>
            </View>
            <TouchableOpacity
              style={styles.btn}
              disabled={downloadingId === item.id}
              onPress={() => downloadPatientReport(item)}
            >
              {downloadingId === item.id ? (
                <ActivityIndicator color={COLORS.white} size="small" />
              ) : (
                <Text style={styles.btnText}>PDF Report</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  list: { padding: 14, gap: 10 },
  card: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pid: { fontSize: 12, fontWeight: "700", color: COLORS.blue },
  name: { fontSize: 15, fontWeight: "700", color: COLORS.navy, marginTop: 2 },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 3 },
  btn: {
    backgroundColor: COLORS.blue,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnText: { color: COLORS.white, fontSize: 12, fontWeight: "700" },
});

