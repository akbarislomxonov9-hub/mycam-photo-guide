import { Image } from "expo-image";
import * as MediaLibrary from "expo-media-library/legacy";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FocusBracket } from "@/components/FocusBracket";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { filterNames } from "@/lib/analyze";
import { success } from "@/lib/haptics";
import { readScene } from "@/lib/frame";
import { applySampleParam, sampleScene } from "@/lib/sample-data";
import { getShot, setShot, type Shot } from "@/lib/session";
import { scrim, space, useThemeColors } from "@/lib/theme";

function formatZoom(z: number) {
  return `${Number.isInteger(z) ? z : z.toFixed(1)}×`;
}

function Row({ label, value, detail, last }: { label: string; value: string; detail?: string; last?: boolean }) {
  return (
    <View className={`min-h-[56px] justify-center py-item ${last ? "" : "border-b-hairline border-border"}`}>
      <Text className="text-[13px] text-muted-foreground">{label}</Text>
      <Text className="text-[17px] font-semibold text-foreground">{value}</Text>
      {detail ? <Text className="text-[13px] text-muted-foreground">{detail}</Text> : null}
    </View>
  );
}

export default function ResultScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const params = useLocalSearchParams<{ "lovable-sample-data"?: string; scene?: string; source?: string }>();
  const sample = applySampleParam(params["lovable-sample-data"]);
  const sceneIndex = params.scene === undefined ? -1 : Number(params.scene) || 0;
  const sampleSource = params.source === "gallery" ? "gallery" : "camera";
  const [shot, setLocalShot] = useState<Shot | null>(() => (sample && sceneIndex >= 0 ? null : getShot()));

  // Sample mode: a link straight to this screen shows a sample scene's result.
  useEffect(() => {
    if (shot || !sample || sceneIndex < 0) return;
    let gone = false;
    sampleScene(sceneIndex)
      .then(async (scene) => {
        const next: Shot = { ...scene, advice: await readScene(scene.uri), zoom: 1, source: sampleSource };
        if (gone) return;
        setShot(next);
        setLocalShot(next);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [shot, sample, sceneIndex, sampleSource]);

  if (!shot) return sample && sceneIndex >= 0 ? <View className="flex-1 bg-background" /> : <Redirect href="/" />;

  const { advice } = shot;
  const fromCamera = shot.source === "camera";
  const imageWidth = Math.min(width, 560) - space.margin * 2;
  const imageHeight = Math.min(imageWidth * (shot.height / Math.max(1, shot.width)), imageWidth * 1.4);
  const canSave = fromCamera && Platform.OS !== "web";

  const save = async () => {
    if (saving || saved) return;
    setSaving(true);
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        toast.show({ message: "Galereyaga saqlash uchun ruxsat kerak." });
        return;
      }
      await MediaLibrary.saveToLibraryAsync(shot.uri);
      setSaved(true);
      success();
      toast.show({ message: "Rasm galereyaga saqlandi." });
    } catch {
      toast.show({ message: "Saqlab bo‘lmadi. Yana urinib ko‘ring." });
    } finally {
      setSaving(false);
    }
  };

  const zoomValue = !advice
    ? formatZoom(shot.zoom)
    : fromCamera
      ? formatZoom(shot.zoom)
      : advice.zoomFactor > 1
        ? `${formatZoom(advice.zoomFactor)} yaqinroq oling`
        : advice.zoomFactor < 1
          ? "Biroz uzoqroqdan oling"
          : "Masofa mos";

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: fromCamera ? "Rasm tayyor" : "Rasm tahlili",
          headerBackTitle: "Kamera",
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.foreground },
          headerStyle: Platform.OS === "web" ? { backgroundColor: colors.background } : undefined,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingHorizontal: space.margin,
          paddingTop: space.item,
          paddingBottom: insets.bottom + space.group,
          alignSelf: "center",
          width: Math.min(width, 560),
        }}
      >
        <View
          className="overflow-hidden rounded-card bg-card"
          style={{ width: imageWidth, height: imageHeight, borderWidth: 1, borderColor: scrim.line }}
        >
          <Image
            source={{ uri: shot.uri }}
            style={{ width: imageWidth, height: imageHeight }}
            contentFit="cover"
            transition={200}
            accessibilityLabel={fromCamera ? "Olingan rasm" : "Tanlangan rasm"}
          />
          {!fromCamera && advice ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: advice.target.x * imageWidth - 36,
                top: advice.target.y * imageHeight - 36,
              }}
            >
              <FocusBracket locked={advice.aimed} />
            </View>
          ) : null}
        </View>

        {advice ? (
          <>
            <View className="mt-group flex-row items-baseline gap-stack">
              <Text className="text-[48px] font-bold text-primary" style={{ lineHeight: 58, fontVariant: ["tabular-nums"] }}>
                {advice.score}
              </Text>
              <Text className="text-[17px] text-muted-foreground">% ideal</Text>
            </View>

            <View className="mt-item">
              <Row label="Kadr" value={advice.aimText} />
              <Row label="Zoom" value={zoomValue} />
              <Row
                label="Filtr"
                value={filterNames[advice.filter]}
                detail={`${advice.filterReason}. Tahrirlashda shu filtrni tanlang.`}
              />
              <Row label="Yorug‘lik" value={advice.lightText ?? "Yaxshi"} last />
            </View>
          </>
        ) : (
          <Text className="mt-group text-[17px] text-muted-foreground">
            Sahna hali o‘rganilmagan edi, shuning uchun bu rasmga maslahat yo‘q.
          </Text>
        )}

        <View className="mt-group gap-item">
          {canSave ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saved || saving }}
              disabled={saved || saving}
              onPress={save}
              className="min-h-[52px] items-center justify-center rounded-control bg-primary px-inset active:opacity-80"
              style={{ opacity: saved ? 0.6 : 1 }}
            >
              <Text className="text-[17px] font-semibold text-primary-foreground">
                {saved ? "Saqlandi" : "Galereyaga saqlash"}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            className={`min-h-[52px] items-center justify-center rounded-control px-inset active:opacity-80 ${canSave ? "bg-secondary" : "bg-primary"}`}
          >
            <Text className={`text-[17px] font-semibold ${canSave ? "text-foreground" : "text-primary-foreground"}`}>
              {fromCamera ? "Yana rasm olish" : "Kameraga qaytish"}
            </Text>
          </Pressable>
          {fromCamera && !canSave ? (
            <Text className="text-center text-[13px] text-muted-foreground">Galereyaga saqlash telefonda ishlaydi.</Text>
          ) : null}
        </View>
      </ScrollView>
    </>
  );
}
