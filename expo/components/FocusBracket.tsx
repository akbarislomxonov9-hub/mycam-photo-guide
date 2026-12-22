import { View } from "react-native";

import { useThemeColors } from "@/lib/theme";

const ARM = 18;
const STROKE = 3;

/** The viewfinder's focus bracket: marks where the subject should sit, and turns yellow when it does. */
export function FocusBracket({ size = 72, locked }: { size?: number; locked: boolean }) {
  const colors = useThemeColors();
  const color = locked ? colors.primary : colors.foreground;
  const corner = { position: "absolute" as const, width: ARM, height: ARM, borderColor: color };
  return (
    <View style={{ width: size, height: size }}>
      <View style={[corner, { left: 0, top: 0, borderLeftWidth: STROKE, borderTopWidth: STROKE, borderTopLeftRadius: 6 }]} />
      <View style={[corner, { right: 0, top: 0, borderRightWidth: STROKE, borderTopWidth: STROKE, borderTopRightRadius: 6 }]} />
      <View style={[corner, { left: 0, bottom: 0, borderLeftWidth: STROKE, borderBottomWidth: STROKE, borderBottomLeftRadius: 6 }]} />
      <View
        style={[corner, { right: 0, bottom: 0, borderRightWidth: STROKE, borderBottomWidth: STROKE, borderBottomRightRadius: 6 }]}
      />
    </View>
  );
}
