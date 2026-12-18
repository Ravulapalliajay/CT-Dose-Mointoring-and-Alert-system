import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../hooks/useAuth";
import { COLORS } from "../components/Theme";

import SplashScreen from "../screens/SplashScreen";
import LoginScreen from "../screens/LoginScreen";
import ForgotPasswordScreen from "../screens/ForgotPasswordScreen";
import DashboardScreen from "../screens/DashboardScreen";
import PatientSearchScreen from "../screens/PatientSearchScreen";
import PatientDetailsScreen from "../screens/PatientDetailsScreen";
import CTScanDetailsScreen from "../screens/CTScanDetailsScreen";
import DoseMonitoringScreen from "../screens/DoseMonitoringScreen";
import AlertsScreen from "../screens/AlertsScreen";
import ScanHistoryScreen from "../screens/ScanHistoryScreen";
import PatientReportsScreen from "../screens/PatientReportsScreen";
import UserProfileScreen from "../screens/UserProfileScreen";
import SettingsScreen from "../screens/SettingsScreen";
import ScanPatientQRScreen from "../screens/ScanPatientQRScreen";
import QRPatientProfileScreen from "../screens/QRPatientProfileScreen";

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: COLORS.navy },
        headerTintColor: COLORS.white,
        tabBarActiveTintColor: COLORS.blue,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarIcon: ({ color, size }) => {
          const map: Record<string, keyof typeof Ionicons.glyphMap> = {
            Dashboard: "grid",
            Patients: "people",
            ScanQR: "qr-code",
            Dose: "pulse",
            Alerts: "warning",
            Profile: "person",
          };
          return <Ionicons name={map[route.name] || "ellipse"} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} options={{ title: "CT DoseGuard" }} />
      <Tab.Screen name="Patients" component={PatientSearchScreen} options={{ title: "Patients" }} />
      <Tab.Screen
        name="ScanQR"
        component={ScanPatientQRScreen}
        options={{ title: "Scan Patient QR" }}
      />
      <Tab.Screen name="Dose" component={DoseMonitoringScreen} options={{ title: "Dose Monitor" }} />
      <Tab.Screen name="Alerts" component={AlertsScreen} options={{ title: "Alerts" }} />
      <Tab.Screen name="Profile" component={UserProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SplashScreen />;
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: COLORS.navy },
          headerTintColor: COLORS.white,
        }}
      >
        {!user ? (
          <>
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen
              name="ForgotPassword"
              component={ForgotPasswordScreen}
              options={{ title: "Forgot Password" }}
            />
          </>
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen
              name="PatientDetails"
              component={PatientDetailsScreen}
              options={{ title: "Patient Details" }}
            />
            <Stack.Screen
              name="CTScanDetails"
              component={CTScanDetailsScreen}
              options={{ title: "CT Scan Details" }}
            />
            <Stack.Screen
              name="ScanHistory"
              component={ScanHistoryScreen}
              options={{ title: "Scan History" }}
            />
            <Stack.Screen
              name="PatientReports"
              component={PatientReportsScreen}
              options={{ title: "Patient Dose Reports" }}
            />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ title: "Settings" }}
            />
            <Stack.Screen
              name="QRPatientProfile"
              component={QRPatientProfileScreen}
              options={{ title: "Scanned Patient Record" }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

