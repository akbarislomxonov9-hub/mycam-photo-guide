import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { Accelerometer } from "expo-sensors";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FocusBracket } from "@/components/FocusBracket";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { filterNames, nextZoom, type Advice } from "@/lib/analyze";
import { readScene } from "@/lib/frame";
import { success, tick } from "@/lib/haptics";
import { applySampleParam, sampleScene, type SampleScene } from "@/lib/sample-data";
import { setShot } from "@/lib/session";
import { symbolProps } from "@/lib/symbols";
import { hairline, scrim, useThemeColors } from "@/lib/theme";

const BRACKET = 72;
const TOP_BAR = 52;
const PANEL = 216;
const SCAN_EVERY_MS = 2500;

function formatZoom(z: number) {
  return `${Number.isInteger(z) ? z : z.toFixed(1)}×`;
}

export default function ViewfinderScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const toast = useToast();
  const { width, height } = useWindowDimensions();

  const params = useLocalSearchParams<{ "lovable-sample-data"?: string; scene?: string }>();
  const sample = applySampleParam(params["lovable-sample-data"]);
  const [sceneOffset, setSceneOffset] = useState(0);
  const sceneIndex = (Number(params.scene) || 0) + sceneOffset;
  const [scene, setScene] = useState<SampleScene | null>(null);

  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>("back");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [zoom, setZoom] = useState(1);
  const [tilt, setTilt] = useState(0);
  const [picking, setPicking] = useState(false);

  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const tiltRef = useRef(0);
  const wasAimed = useRef(false);

  // The viewfinder is 3:4, the shape of the photo, so marks drawn on it sit where they will in the picture.
  const finderHeight = Math.max(240, Math.min((width * 4) / 3, height - insets.top - insets.bottom - TOP_BAR - PANEL));

  const live = !sample && permission?.granted === true && !failed;

  // Sample mode: a sample scene stands in for the camera and is studied the same way.
  useEffect(() => {
    if (!sample) {
      setScene(null);
      return;
    }
    let gone = false;
    setAdvice(null);
    sampleScene(sceneIndex)
      .then(async (next) => {
        if (gone) return;
        setScene(next);
        const read = await readScene(next.uri);
        if (!gone) setAdvice(read);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [sample, sceneIndex]);
  const showing = live || scene !== null;
  const canShoot = scene !== null || (live && ready);

  useEffect(() => {
    let sub: { remove(): void } | undefined;
    let gone = false;
    Accelerometer.isAvailableAsync()
      .then((ok) => {
        if (!ok || gone) return;
        Accelerometer.setUpdateInterval(400);
        sub = Accelerometer.addListener(({ x, y }) => {
          // Only while the phone is held upright; lying flat, "level" means nothing.
          const deg = Math.abs(y) > 0.5 ? Math.round((Math.atan2(x, Math.abs(y)) * 180) / Math.PI) : 0;
          tiltRef.current = deg;
          setTilt((t) => (t === deg ? t : deg));
        });
      })
      .catch(() => {});
    return () => {
      gone = true;
      sub?.remove();
    };
  }, []);

  // Study the scene again and again while the viewfinder is open.
  useEffect(() => {
    if (!live || !ready || !focused) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const scan = async () => {
      if (stopped) return;
      if (!busy.current && camera.current) {
        busy.current = true;
        try {
          const frame = await camera.current.takePictureAsync({ quality: 0.1, shutterSound: false });
          if (frame && !stopped) setAdvice(await readScene(frame.uri, tiltRef.current));
        } catch {
          // A missed frame is fine: the next one comes in a moment.
        } finally {
          busy.current = false;
        }
      }
      if (!stopped) timer = setTimeout(scan, SCAN_EVERY_MS);
    };
    timer = setTimeout(scan, 600);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [live, ready, focused, facing]);

  const aimed = advice?.aimed === true;
  useEffect(() => {
    if (aimed && !wasAimed.current) tick();
    wasAimed.current = aimed;
  }, [aimed]);

  const target = advice?.target ?? { x: 0.5, y: 0.5 };
  const bx = useSharedValue(width / 2 - BRACKET / 2);
  const by = useSharedValue(finderHeight / 2 - BRACKET / 2);
  useEffect(() => {
    bx.value = withSpring(target.x * width - BRACKET / 2, { dampingRatio: 1, duration: 400 });
    by.value = withSpring(target.y * finderHeight - BRACKET / 2, { dampingRatio: 1, duration: 400 });
  }, [target.x, target.y, width, finderHeight, bx, by]);
  const bracketStyle = useAnimatedStyle(() => ({ transform: [{ translateX: bx.value }, { translateY: by.value }] }));

  const recommended = advice ? nextZoom(zoom, advice.zoomFactor) : zoom;
  const zoomChange = advice !== null && recommended !== zoom;

  const takePhoto = useCallback(async () => {
    if (scene) {
      success();
      setShot({ ...scene, advice, zoom, source: "camera" });
      router.push("/result");
      return;
    }
    if (!camera.current || busy.current) return;
    busy.current = true;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.92 });
      if (!photo) throw new Error("no photo");
      success();
      setShot({ uri: photo.uri, width: photo.width, height: photo.height, advice, zoom, source: "camera" });
      router.push("/result");
    } catch {
      toast.show({ message: "Rasm olinmadi. Yana bir bor bosing." });
    } finally {
      busy.current = false;
    }
  }, [advice, zoom, router, toast, scene]);

  const pickPhoto = useCallback(async () => {
    if (picking) return;
    setPicking(true);
    try {
      if (sample) {
        // Sample mode never opens the person's own photos.
        const night = await sampleScene(2);
        setShot({ ...night, advice: await readScene(night.uri), zoom: 1, source: "gallery" });
        router.push("/result");
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      const asset = picked.canceled ? undefined : picked.assets[0];
      if (!asset) return;
      const read = await readScene(asset.uri);
      setShot({ uri: asset.uri, width: asset.width, height: asset.height, advice: read, zoom: 1, source: "gallery" });
      router.push("/result");
    } catch {
      toast.show({ message: "Bu rasmni o‘qib bo‘lmadi. Boshqasini tanlang." });
    } finally {
      setPicking(false);
    }
  }, [picking, router, toast, sample]);

  const notice = advice?.lightText ?? (Math.abs(tilt) >= 3 ? `Gorizont ${Math.abs(tilt)}° qiyshiq — telefonni tekislang` : null);
  const denied = permission !== null && !permission.granted && !permission.canAskAgain;

  return (
    <View className="flex-1 bg-background">
      {focused ? <StatusBar style="light" /> : null}

      <View
        className="flex-row items-center justify-between px-margin"
        style={{ paddingTop: insets.top, minHeight: insets.top + TOP_BAR }}
      >
        <Text className="text-[17px] font-bold tracking-tight text-foreground">MyCam</Text>
        {advice ? (
          <View className="flex-row items-baseline gap-inline" accessibilityLabel={`Ideal darajasi ${advice.score} foiz`}>
            <Text className="text-[13px] text-muted-foreground">Ideal</Text>
            <Text
              className={`text-[22px] font-bold ${aimed ? "text-primary" : "text-foreground"}`}
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {advice.score}
            </Text>
            <Text className="text-[13px] text-muted-foreground">%</Text>
          </View>
        ) : null}
      </View>

      <View style={{ width, height: finderHeight }} className="overflow-hidden bg-card">
        {showing ? (
          <>
            {scene ? (
              <Image source={{ uri: scene.uri }} style={{ flex: 1 }} contentFit="cover" accessibilityLabel="Namuna sahna" />
            ) : (
            <CameraView
              ref={camera}
              style={{ flex: 1 }}
              facing={facing}
              zoom={Math.min(1, (zoom - 1) / 9)}
              ratio="4:3"
              onCameraReady={() => setReady(true)}
              onMountError={() => setFailed(true)}
            />
            )}
            <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height: finderHeight }}>
              {[1 / 3, 2 / 3].map((f) => (
                <View
                  key={`v${f}`}
                  style={{ position: "absolute", left: f * width, top: 0, bottom: 0, width: hairline, backgroundColor: scrim.line }}
                />
              ))}
              {[1 / 3, 2 / 3].map((f) => (
                <View
                  key={`h${f}`}
                  style={{ position: "absolute", top: f * finderHeight, left: 0, right: 0, height: hairline, backgroundColor: scrim.line }}
                />
              ))}
              {advice?.subject && !aimed ? (
                <View
                  style={{
                    position: "absolute",
                    left: advice.subject.x * width - 7,
                    top: advice.subject.y * finderHeight - 7,
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    borderWidth: 2,
                    borderColor: scrim.panel,
                    backgroundColor: colors.foreground,
                  }}
                />
              ) : null}
              <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, bracketStyle]}>
                <FocusBracket size={BRACKET} locked={aimed} />
              </Animated.View>
            </View>
            {notice ? (
              <View pointerEvents="none" className="absolute left-0 right-0 top-item items-center px-margin">
                <View className="rounded-control px-item py-stack" style={{ backgroundColor: scrim.panel }}>
                  <Text className="text-center text-[13px] text-foreground">{notice}</Text>
                </View>
              </View>
            ) : null}
            <View pointerEvents="none" className="absolute bottom-item left-0 right-0 items-center px-margin">
              <View className="rounded-control px-inset py-item" style={{ backgroundColor: scrim.panel }}>
                <Text
                  accessibilityLiveRegion="polite"
                  className={`text-center text-[17px] font-semibold ${aimed ? "text-primary" : "text-foreground"}`}
                >
                  {advice ? advice.aimText : "Sahna o‘rganilmoqda…"}
                </Text>
              </View>
            </View>
          </>
        ) : (
          <View className="flex-1 items-center justify-center gap-item px-group">
            <SymbolView {...symbolProps("camera")} size={40} tintColor={colors.primary} />
            <Text className="text-center text-[22px] font-bold text-foreground">
              {failed || denied ? "Kamera ochilmadi" : "Kameraga ruxsat bering"}
            </Text>
            <Text className="text-center text-[15px] text-muted-foreground">
              {failed || denied
                ? "Kamera ruxsati yo‘q yoki bu qurilmada kamera topilmadi. Galereyadagi rasmni tahlil qilishingiz mumkin."
                : "MyCam sahnani ko‘rib, kamerani qayerga burish, qancha zoom va qaysi filtr kerakligini aytadi."}
            </Text>
            {permission === null ? null : failed || denied ? (
              Platform.OS !== "web" ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => Linking.openSettings()}
                  className="mt-stack min-h-[52px] items-center justify-center rounded-control bg-secondary px-group active:opacity-80"
                >
                  <Text className="text-[17px] font-semibold text-foreground">Sozlamalarni ochish</Text>
                </Pressable>
              ) : null
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => requestPermission()}
                className="mt-stack min-h-[52px] items-center justify-center rounded-control bg-primary px-group active:opacity-80"
              >
                <Text className="text-[17px] font-semibold text-primary-foreground">Davom etish</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View className="flex-1 justify-between px-margin pt-inset" style={{ paddingBottom: insets.bottom + 12 }}>
        <View className="flex-row gap-item">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              zoomChange ? `Zoom ${formatZoom(recommended)} tavsiya etiladi. Qo‘llash` : `Zoom ${formatZoom(zoom)}`
            }
            disabled={!zoomChange}
            onPress={() => {
              tick();
              setZoom(recommended);
            }}
            className="min-h-[64px] flex-1 justify-center rounded-control bg-card px-inset py-stack active:opacity-80"
          >
            <Text className="text-[13px] text-muted-foreground">Zoom</Text>
            <View className="flex-row items-baseline gap-stack">
              <Text
                className={`text-[22px] font-bold ${zoomChange ? "text-primary" : "text-foreground"}`}
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {advice ? formatZoom(recommended) : "—"}
              </Text>
              {zoomChange ? <Text className="text-[13px] text-muted-foreground">bosib qo‘llang</Text> : null}
            </View>
          </Pressable>
          <View className="min-h-[64px] flex-1 justify-center rounded-control bg-card px-inset py-stack">
            <Text className="text-[13px] text-muted-foreground">Filtr</Text>
            <Text className="text-[22px] font-bold text-foreground">{advice ? filterNames[advice.filter] : "—"}</Text>
          </View>
        </View>

        <View className="flex-row items-center justify-between px-inset">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Galereyadan rasm tanlab tahlil qilish"
            onPress={pickPhoto}
            className="h-[56px] w-[56px] items-center justify-center rounded-full bg-card active:opacity-70"
          >
            <SymbolView {...symbolProps("photo.on.rectangle")} size={24} tintColor={colors.foreground} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rasm olish"
            accessibilityState={{ disabled: !canShoot }}
            disabled={!canShoot}
            onPress={takePhoto}
            className="h-[80px] w-[80px] items-center justify-center rounded-full active:opacity-70"
            style={{ borderWidth: 4, borderColor: colors.foreground, opacity: canShoot ? 1 : 0.35 }}
          >
            <View
              style={{
                width: 62,
                height: 62,
                borderRadius: 31,
                backgroundColor: aimed ? colors.primary : colors.foreground,
              }}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Old yoki orqa kameraga almashtirish"
            accessibilityState={{ disabled: !showing }}
            disabled={!showing}
            onPress={() => {
              tick();
              if (scene) {
                setSceneOffset((o) => o + 1);
                return;
              }
              setReady(false);
              setAdvice(null);
              setZoom(1);
              setFacing((f) => (f === "back" ? "front" : "back"));
            }}
            className="h-[56px] w-[56px] items-center justify-center rounded-full bg-card active:opacity-70"
            style={{ opacity: showing ? 1 : 0.35 }}
          >
            <SymbolView {...symbolProps("arrow.triangle.2.circlepath")} size={24} tintColor={colors.foreground} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
