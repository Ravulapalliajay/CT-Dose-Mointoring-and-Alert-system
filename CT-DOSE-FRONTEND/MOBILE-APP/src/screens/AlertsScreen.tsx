import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";
import DoseBadge from "../components/DoseBadge";
import { COLORS } from "../components/Theme";

export default function AlertsScreen() {
  const { user } = useAuth();
  const canAck = ["ADMIN", "DOCTOR", "TECHNICIAN"].includes(user?.role || "");
  const canReview = ["ADMIN", "DOCTOR"].includes(user?.role || "");

  const [alerts, setAlerts] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [comment, setComment] = useState("");
  const [closureReason, setClosureReason] = useState("");

  const loadAlerts = useCallback(async () => {
    try {
      const res = await api.get("/alerts/", { params: { page_size: 100 } });
      setAlerts(res.data.results || []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const acknowledge = async (id: number) => {
    try {
      await api.patch(`/alerts/${id}/acknowledge/`, {});
      Alert.alert("Acknowledged", "Alert status updated.");
      loadAlerts();
      if (selected?.id === id) setSelected(null);
    } catch {
      Alert.alert("Error", "Could not acknowledge alert.");
    }
  };

  const submitReview = async () => {
    if (!selected || !comment.trim()) return;
    try {
      await api.post(`/alerts/${selected.id}/review/`, {
        review_status: "JUSTIFIED_CLINICAL",
        alert_status: "REVIEWED",
        comments: comment.trim(),
      });
      setComment("");
      Alert.alert("Saved", "Clinical review comment added.");
      setSelected(null);
      loadAlerts();
    } catch {
      Alert.alert("Error", "Could not save clinical review.");
    }
  };

  const closeAlert = async () => {
    if (!selected || !closureReason.trim()) return;
    try {
      await api.post(`/alerts/${selected.id}/close/`, {
        closure_reason: closureReason.trim(),
      });
      setClosureReason("");
      Alert.alert("Closed", "Alert closed with documented reason.");
      setSelected(null);
      loadAlerts();
    } catch {
      Alert.alert("Error", "Could not close alert.");
    }
  };

  return (
    <View style={styles.root}>
      <FlatList
        data={alerts}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadAlerts();
            }}
          />
        }
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => setSelected(item)}>
            <View style={styles.topRow}>
              <Text style={styles.aid}>{item.alert_id}</Text>
              <View style={styles.badges}>
                <DoseBadge value={item.category} />
                <DoseBadge value={item.status} />
              </View>
            </View>
            <Text style={styles.meta}>
              Patient {item.patient_code} • {item.scan_code} ({item.scan_type})
            </Text>
            <Text style={styles.dose}>
              CTDIvol: {item.recorded_ctdivol} mGy ({item.ctdivol_status || "NORMAL"}) | DLP:{" "}
              {item.recorded_dlp} mGy·cm ({item.dlp_status || "NORMAL"})
            </Text>
            <Text style={styles.reason}>{item.trigger_reason}</Text>
          </TouchableOpacity>
        )}
      />

      <Modal visible={Boolean(selected)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Alert {selected?.alert_id}</Text>
            <Text style={styles.meta}>
              Patient {selected?.patient_code} • {selected?.scan_type}
            </Text>
            <Text style={styles.reason}>{selected?.trigger_reason}</Text>

            {canAck && selected?.status === "OPEN" && (
              <TouchableOpacity
                style={styles.ackBtn}
                onPress={() => acknowledge(selected.id)}
              >
                <Text style={styles.btnText}>Acknowledge Alert</Text>
              </TouchableOpacity>
            )}

            {canReview && (
              <>
                <Text style={styles.inputLabel}>Add Clinical Review Comment</Text>
                <TextInput
                  style={styles.input}
                  value={comment}
                  onChangeText={setComment}
                  placeholder="Enter clinical justification..."
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={submitReview}>
                  <Text style={styles.btnText}>Submit Review Comment</Text>
                </TouchableOpacity>

                {selected?.status !== "CLOSED" && (
                  <>
                    <Text style={styles.inputLabel}>Close Alert (Documented Reason)</Text>
                    <TextInput
                      style={styles.input}
                      value={closureReason}
                      onChangeText={setClosureReason}
                      placeholder="Documented closure reason..."
                    />
                    <TouchableOpacity style={styles.closeBtn} onPress={closeAlert}>
                      <Text style={styles.btnText}>Close Alert</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setSelected(null)}
            >
              <Text style={styles.cancelText}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  list: { padding: 14, gap: 10 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badges: { flexDirection: "row", gap: 6 },
  aid: { fontSize: 15, fontWeight: "700", color: COLORS.navy },
  meta: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  dose: { fontSize: 12, fontWeight: "600", color: COLORS.blue, marginTop: 6 },
  reason: { fontSize: 12, color: COLORS.textDark, marginTop: 6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,41,66,0.5)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  modalTitle: { fontSize: 18, fontWeight: "700", color: COLORS.navy },
  inputLabel: { fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 4 },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  ackBtn: {
    marginTop: 12,
    backgroundColor: COLORS.navy,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: COLORS.blue,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  closeBtn: {
    marginTop: 8,
    backgroundColor: "#334155",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  btnText: { color: COLORS.white, fontWeight: "700", fontSize: 13 },
  cancelBtn: { marginTop: 12, paddingVertical: 10, alignItems: "center" },
  cancelText: { color: COLORS.textMuted, fontWeight: "600" },
});

