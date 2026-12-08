import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";

export interface VideoPlayerBoxProps {
  gloss: string;
  meaningVi?: string;
  videoUri?: string | null;
  offlineLabel?: string;
}

export function VideoPlayerBox({
  gloss,
  meaningVi,
  videoUri = null,
  offlineLabel,
}: VideoPlayerBoxProps) {
  const [isSlow, setIsSlow] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);

  const player = useVideoPlayer(videoUri ?? null, (instance) => {
    instance.loop = isLooping;
    instance.playbackRate = isSlow ? 0.5 : 1.0;
  });

  useEffect(() => {
    if (!player) return;
    player.loop = isLooping;
    player.playbackRate = isSlow ? 0.5 : 1.0;
  }, [isLooping, isSlow, player]);

  const handleTogglePlay = () => {
    if (!videoUri) {
      setIsPlaying((prev) => !prev);
      return;
    }
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  };

  return (
    <View
      style={styles.container}
      accessibilityLabel={`Trình phát video ký hiệu ${gloss.toUpperCase()}`}
    >
      <View style={styles.stage}>
        {videoUri ? (
          <VideoView
            player={player}
            style={styles.video}
            contentFit="contain"
            nativeControls={false}
          />
        ) : (
          <View style={styles.placeholder}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {offlineLabel ?? "Video mẫu offline"}
              </Text>
            </View>
            <Text style={styles.gloss}>{gloss.toUpperCase()}</Text>
            {meaningVi ? (
              <Text style={styles.meaning}>{meaningVi}</Text>
            ) : null}
          </View>
        )}

        <View style={styles.statusPill}>
          <Text style={styles.statusText}>
            {isPlaying ? "Đang phát" : "Tạm dừng"} · {isSlow ? "0.5×" : "1.0×"}
          </Text>
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Tạm dừng video" : "Phát video"}
          onPress={handleTogglePlay}
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed && styles.primaryBtnPressed,
          ]}
        >
          <Text style={styles.primaryBtnText}>
            {isPlaying ? "Tạm dừng" : "Phát"}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: isSlow }}
          accessibilityLabel={
            isSlow ? "Chuyển tốc độ thường 1x" : "Tua chậm 0.5x"
          }
          onPress={() => setIsSlow((prev) => !prev)}
          style={[styles.secondaryBtn, isSlow && styles.secondaryBtnActive]}
        >
          <Text
            style={[
              styles.secondaryBtnText,
              isSlow && styles.secondaryBtnTextActive,
            ]}
          >
            {isSlow ? "0.5× Chậm" : "0.5×"}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: isLooping }}
          accessibilityLabel={isLooping ? "Tắt lặp đoạn" : "Bật lặp đoạn"}
          onPress={() => setIsLooping((prev) => !prev)}
          style={[styles.secondaryBtn, isLooping && styles.secondaryBtnActive]}
        >
          <Text
            style={[
              styles.secondaryBtnText,
              isLooping && styles.secondaryBtnTextActive,
            ]}
          >
            Lặp đoạn
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: RADII.video,
    overflow: "hidden",
    backgroundColor: COLORS.cameraSurround,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stage: {
    aspectRatio: 16 / 9,
    width: "100%",
    backgroundColor: COLORS.cameraSurround,
    justifyContent: "center",
    alignItems: "center",
  },
  video: {
    width: "100%",
    height: "100%",
  },
  placeholder: {
    alignItems: "center",
    padding: SPACING.base,
  },
  badge: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  badgeText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.surface,
  },
  gloss: {
    ...TYPOGRAPHY.sectionTitle,
    color: COLORS.surface,
    letterSpacing: 1,
  },
  meaning: {
    ...TYPOGRAPHY.body,
    color: "rgba(255,255,255,0.85)",
    marginTop: SPACING.xs,
  },
  statusPill: {
    position: "absolute",
    top: SPACING.md,
    left: SPACING.md,
    borderRadius: RADII.input,
    backgroundColor: "rgba(20, 32, 31, 0.92)",
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  statusText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.surface,
  },
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
    padding: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.14)",
  },
  primaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    minWidth: 88,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryBtnPressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  primaryBtnText: {
    ...TYPOGRAPHY.label,
    color: COLORS.primaryForeground,
  },
  secondaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  secondaryBtnActive: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.surface,
  },
  secondaryBtnText: {
    ...TYPOGRAPHY.label,
    color: COLORS.surface,
  },
  secondaryBtnTextActive: {
    color: COLORS.ink,
  },
});

