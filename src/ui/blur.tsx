import { BlurView } from "expo-blur";
import { StyleSheet } from "react-native";
import { useTheme } from "./theme";

/**
 * `backdrop-filter: blur()` con expo-blur: su iOS è un UIVisualEffectView, che sfoca ciò che gli
 * sta sotto (anche dietro un Modal) senza bersagli.
 *
 * `intensity` è la frazione dell'animazione verso UIBlurEffect (expo-blur/ios/BlurEffectView.swift):
 * raggio e tinta crescono insieme. STIMA da tarare sugli screenshot: raggio pieno dei materiali di
 * sistema circa 30 pt (Apple non lo documenta), quindi intensity = raggio CSS / 30 * 100
 * (4 px -> 13, 8 px -> 27, 24 px -> 80). Tinta `systemUltraThinMaterial`: la più leggera.
 */
const SYSTEM_RADIUS = 30;

/** Strato di sfocatura a tutto riquadro, da mettere sotto il fondo semitrasparente (bg-background/80). */
export function Backdrop({ blur }: { blur: number }) {
  const { scheme } = useTheme();
  return (
    <BlurView
      intensity={Math.min(100, Math.round((blur / SYSTEM_RADIUS) * 100))}
      tint={scheme === "dark" ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />
  );
}
