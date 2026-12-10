import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { MobileProvider, useMobile } from "@/app/MobileContext";
import { AccountScreen } from "@/screens/AccountScreen";
import { DictionaryScreen } from "@/screens/DictionaryScreen";
import { LearnScreen } from "@/screens/LearnScreen";
import { LessonScreen } from "@/screens/LessonScreen";
import { LiveRoomScreen } from "@/screens/LiveRoomScreen";
import { ReverseSearchModal } from "@/screens/ReverseSearchModal";
import { SignDetailScreen } from "@/screens/SignDetailScreen";
import { StudioScreen } from "@/screens/StudioScreen";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

type SignDetail = z.infer<typeof contracts.signDetail>;
type TabKey = "learn" | "dictionary" | "studio" | "account";

type RouteState =
  | { kind: "tab"; tab: TabKey }
  | { kind: "lesson"; lessonId: string | null; standaloneSign: SignDetail | null }
  | { kind: "sign_detail"; signId: string }
  | { kind: "reverse_search" }
  | { kind: "live_room" };

function MobileNavigator() {
  const { theme, locale, colors } = useMobile();
  const [route, setRoute] = useState<RouteState>({ kind: "tab", tab: "learn" });
  const [dictQuery, setDictQuery] = useState("");
  const [dictTopic, setDictTopic] = useState("");

  const activeTab: TabKey =
    route.kind === "tab"
      ? route.tab
      : route.kind === "sign_detail" || route.kind === "reverse_search"
        ? "dictionary"
        : "learn";

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.canvas }]}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <View style={styles.body}>
        {route.kind === "tab" && route.tab === "learn" ? (
          <LearnScreen
            onOpenLesson={(lessonId) =>
              setRoute({ kind: "lesson", lessonId, standaloneSign: null })
            }
            onOpenSign={(signId) => setRoute({ kind: "sign_detail", signId })}
          />
        ) : null}

        {route.kind === "tab" && route.tab === "dictionary" ? (
          <DictionaryScreen
            query={dictQuery}
            topic={dictTopic}
            onChangeQuery={setDictQuery}
            onChangeTopic={setDictTopic}
            onSelectSign={(signId) => setRoute({ kind: "sign_detail", signId })}
            onOpenReverseSearch={() => setRoute({ kind: "reverse_search" })}
          />
        ) : null}

        {route.kind === "tab" && route.tab === "studio" ? (
          <StudioScreen onOpenLiveRoom={() => setRoute({ kind: "live_room" })} />
        ) : null}

        {route.kind === "live_room" ? (
          <LiveRoomScreen onExit={() => setRoute({ kind: "tab", tab: "studio" })} />
        ) : null}

        {route.kind === "tab" && route.tab === "account" ? (
          <AccountScreen />
        ) : null}

        {route.kind === "sign_detail" ? (
          <SignDetailScreen
            signId={route.signId}
            onBackToResults={() =>
              setRoute({ kind: "tab", tab: "dictionary" })
            }
            onPracticeSign={(sign) =>
              setRoute({ kind: "lesson", lessonId: null, standaloneSign: sign })
            }
          />
        ) : null}

        {route.kind === "reverse_search" ? (
          <ReverseSearchModal
            onClose={() => setRoute({ kind: "tab", tab: "dictionary" })}
            onSelectSignDetail={(signId) =>
              setRoute({ kind: "sign_detail", signId })
            }
          />
        ) : null}

        {route.kind === "lesson" ? (
          <LessonScreen
            lessonId={route.lessonId}
            standaloneSign={route.standaloneSign}
            onExit={() => setRoute({ kind: "tab", tab: "learn" })}
          />
        ) : null}
      </View>

      {route.kind === "tab" ? (
        <View
          style={[
            styles.tabBar,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
          accessibilityRole="tablist"
        >
          {(
            [
              { key: "learn", label: locale === "en" ? "Learn" : "Học" },
              { key: "dictionary", label: locale === "en" ? "Dictionary" : "Từ điển" },
              { key: "studio", label: "Studio" },
              { key: "account", label: locale === "en" ? "Profile" : "Cá nhân" },
            ] as const
          ).map((item) => {
            const selected = activeTab === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setRoute({ kind: "tab", tab: item.key })}
                style={[
                  styles.tabBtn,
                  selected && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: selected ? colors.primaryForeground : colors.inkMuted },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function AppRoot() {
  return (
    <SafeAreaProvider>
      <MobileProvider>
        <MobileNavigator />
      </MobileProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  body: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  tabBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.pill,
    justifyContent: "center",
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: COLORS.primary,
  },
  tabText: {
    ...TYPOGRAPHY.label,
    color: COLORS.inkMuted,
  },
  tabTextActive: {
    color: COLORS.primaryForeground,
  },
});
