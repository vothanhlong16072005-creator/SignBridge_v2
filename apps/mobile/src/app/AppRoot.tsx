import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { COLORS, SPACING, TYPOGRAPHY } from "@/styles/tokens";

export function AppRoot() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <View style={styles.card}>
          <Text style={styles.title}>SignBridge</Text>
          <Text style={styles.subtitle}>
            Học ngôn ngữ ký hiệu qua quan sát (Android Development Build)
          </Text>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    justifyContent: "center",
    padding: SPACING.lg,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.pageTitle,
    color: COLORS.ink,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.inkMuted,
    marginTop: SPACING.sm,
  },
});
