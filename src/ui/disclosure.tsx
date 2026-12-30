import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { Txt } from "./components";
import { Icon } from "./icons";
import { CSS_EASING, animateIn } from "./motion";
import { useTheme } from "./theme";
import { em, tokens } from "./tokens";

// `animate-in fade-in-0 slide-in-from-top-1 duration-200`: riparte a ogni apertura.
const OPEN = [{ gap: 14 }, animateIn({ duration: 200, y: -4 })];

/**
 * Sezione ripiegabile: il titolo è un pulsante (stato `expanded`), il contenuto resta montato
 * ma nascosto, così i campi del form non perdono i valori. Con `open` + `onOpenChange` si
 * controlla da fuori (es. per aprirla davanti a un errore di validazione).
 */
export function Disclosure({
  title, badge, open: controlled, onOpenChange, defaultOpen = false, children,
}: {
  title: string;
  badge?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const t = useTheme();
  const [inner, setInner] = useState(defaultOpen);
  const open = controlled ?? inner;
  const toggle = () => {
    setInner(!open);
    onOpenChange?.(!open);
  };
  return (
    <View style={{ gap: 14 }}>
      <Pressable
        accessibilityRole="button" accessibilityLabel={badge ? `${title} ${badge}` : title} accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 4 }}
      >
        <Txt
          weight="bold" accessibilityRole="header"
          style={{ flexShrink: 1, fontSize: 22, lineHeight: 28, letterSpacing: em(tokens.tracking.tight, 22) }}
        >
          {title}
        </Txt>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {badge ? <Txt tone="muted" style={{ fontSize: 15 }}>{badge}</Txt> : null}
          <Animated.View
            style={{
              transform: [{ rotate: open ? "180deg" : "0deg" }],
              transitionProperty: "transform", transitionDuration: 150, transitionTimingFunction: CSS_EASING.standard,
            }}
          >
            <Icon name="chevron-down" size={20} color={t.mutedForeground} />
          </Animated.View>
        </View>
      </Pressable>
      <Animated.View style={open ? OPEN : { display: "none" }}>{children}</Animated.View>
    </View>
  );
}
