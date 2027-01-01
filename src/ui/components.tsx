import DateTimePicker from "@react-native-community/datetimepicker";
import { Image } from "expo-image";
import { router } from "expo-router";
import { NavigationContext, NavigationRouteContext } from "expo-router/react-navigation";
import {
  Children, cloneElement, createContext, isValidElement, useContext, useEffect, useImperativeHandle, useRef, useState,
  type ComponentRef, type ReactNode, type Ref, type RefObject,
} from "react";
import {
  AccessibilityInfo, Keyboard, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type DimensionValue, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewProps, type ViewStyle,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle as SvgCircle, Path, Rect } from "react-native-svg";
import { errorMessage } from "@/lib/errors";
import { LEGAL_URL, PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { capitalize } from "@/lib/format";
import { BlurView } from "expo-blur";
import { fieldDateText, formatFieldDate, parseFieldDate } from "./date";
import { Icon, type IconName } from "./icons";
import { PULSE, SPIN, TRANSITION } from "./motion";
import { useTheme, type Theme } from "./theme";
import { alpha, em, tokens, type TextSize } from "./tokens";

const { radius, text: TEXT, fontWeight: WEIGHT, shadow } = tokens;

// ---------------------------------------------------------------- testo

type Tone = "text" | "muted" | "danger" | "good" | "warn" | "primary" | "brand";
const TONE: Record<Tone, keyof Theme> = {
  text: "foreground", muted: "mutedForeground", danger: "destructive", good: "saving",
  warn: "ring", primary: "primary", brand: "brand",
};

/** font-size e line-height della scala Tailwind; fuori scala line-height 1.5 (preflight). */
export function textStyle(size: number | TextSize = "base"): TextStyle {
  if (typeof size === "string") return TEXT[size];
  const named = Object.values(TEXT).find((s) => s.fontSize === size);
  return named ?? { fontSize: size, lineHeight: size * tokens.lineHeightDefault };
}

/**
 * Testo della web: font di sistema (San Francisco, come `system-ui` in Safari),
 * pesi numerici, line-height in pt e nessuna scala di sistema
 * (riferimento catturato con testo al 100%, vedi design-system.md).
 */
export function Txt({
  size = "base", weight, bold, tone = "text", tracking, style, ...props
}: TextProps & {
  size?: number | TextSize;
  weight?: keyof typeof WEIGHT;
  /** Storico: font-bold. */
  bold?: boolean;
  tone?: Tone;
  tracking?: keyof typeof tokens.tracking;
}) {
  const t = useTheme();
  const ts = textStyle(size);
  // Interlinea più stretta del carattere (leading-none): iOS taglia lo spazio sopra e alza il testo,
  // il browser lo toglie metà sopra e metà sotto. 1.193 è l'altezza naturale di San Francisco.
  const { fontSize = 16, lineHeight = 24 } = StyleSheet.flatten([ts, style]) as TextStyle;
  const top = Math.max(0, (fontSize * 1.193 - lineHeight) / 2);
  return (
    <Text
      allowFontScaling={false}
      {...props}
      style={[
        ts,
        {
          color: t[TONE[tone]] as string,
          fontWeight: WEIGHT[weight ?? (bold ? "bold" : "normal")],
          letterSpacing: tracking ? em(tokens.tracking[tracking], ts.fontSize as number) : undefined,
        },
        top ? { top } : null,
        style,
      ]}
    />
  );
}

export const Label = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => (
  // text-sm leading-none font-medium
  <Txt size="sm" weight="medium" style={[{ lineHeight: TEXT.sm.fontSize }, style]}>{children}</Txt>
);

// ---------------------------------------------------------------- pagina

/** Vero dentro la shell (tab): l'header trasparente di 56dp sta sopra il contenuto. */
export const ShellContext = createContext(false);
/** Altezza dell'header mobile (h-14). */
export const HEADER_HEIGHT = 56;

/**
 * Padding di `<main>` della web: pt-6, px max(1rem, safe-area), pb 6rem + safe-area (spazio sotto
 * la bottom nav fissa). Nella shell il contenuto scorre sotto header e nav, come la pagina sotto
 * l'header sticky e la nav fissa della web, quindi parte sotto barra di stato e header. Fuori
 * dalla shell la barra di stato è un padding di `Screen`, fuori dallo scroll.
 */
export function useContentInsets() {
  const insets = useSafeAreaInsets();
  const shell = useContext(ShellContext);
  return {
    paddingTop: (shell ? insets.top + HEADER_HEIGHT : 0) + 24,
    paddingBottom: insets.bottom + 96,
    paddingLeft: Math.max(16, insets.left),
    paddingRight: Math.max(16, insets.right),
  };
}

/** Logo della web: PNG (logo.png chiaro, logo-light.png scuro) + "Pitock" text-lg bold tracking-tight. */
const LOGO = { light: require("../../assets/logo.png"), dark: require("../../assets/logo-light.png") };
export function Logo({ size = 32, withName = true, color }: { size?: number; withName?: boolean; color?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Image source={LOGO[t.scheme]} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      {withName ? <Txt size="lg" weight="bold" tracking="tight" style={color ? { color } : undefined}>Pitock</Txt> : null}
    </View>
  );
}

const FOOTER_LINKS = [
  { label: "Privacy", url: PRIVACY_URL },
  { label: "Cookie", url: LEGAL_URL.replace(/\/legal$/, "/cookie") },
  { label: "Termini", url: TERMS_URL },
];

/**
 * SiteFooter della web: border-t, text-sm muted; riga a capo con gap-y-2 gap-x-6, px-5 py-4,
 * space-between: logo 24 (nome nel colore muted ereditato) e link Privacy, Cookie, Termini
 * (min-h-11, px-1, gap-x-4) + "© anno Pitock". Nella shell lascia libero lo spazio sotto la
 * bottom nav (pb 4rem + safe-area). Le pagine legali sono fuori dall'app: si aprono sul sito.
 * Senza i link agli store della web: Apple non ammette rimandi ad altre piattaforme.
 */
export function SiteFooter() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const shell = useContext(ShellContext);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.border, paddingBottom: shell ? 64 + insets.bottom : 0 }}>
      <View
        style={{
          flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
          rowGap: 8, columnGap: 24, paddingHorizontal: 20, paddingVertical: 16,
        }}
      >
        <Pressable
          accessibilityRole="link" accessibilityLabel="Pitock" onPress={() => router.navigate("/")}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 4, borderRadius: radius.md }}
        >
          <Logo size={24} color={t.mutedForeground} />
        </Pressable>
        <View accessibilityLabel="Note legali" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16 }}>
          {FOOTER_LINKS.map((link) => (
            <Pressable
              key={link.label} accessibilityRole="link" onPress={() => void Linking.openURL(link.url)}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 4, borderRadius: radius.md }}
            >
              <Txt size="sm" tone="muted">{link.label}</Txt>
            </Pressable>
          ))}
          <Txt size="sm" tone="muted">© {new Date().getFullYear()} Pitock</Txt>
        </View>
      </View>
    </View>
  );
}

export type Scrollable = {
  scrollTo?: (o: { y: number; animated: boolean }) => void;
  scrollToOffset?: (o: { offset: number; animated: boolean }) => void;
};
const scrollBus = new Map<string, Set<() => void>>();
/** Riporta in cima la scena della rotta `routeKey` (tocco sulla voce attiva o sul logo). */
export function scrollToTop(routeKey: string) {
  scrollBus.get(routeKey)?.forEach((top) => top());
}

/**
 * Tocco sulla voce della nav già attiva (o sul logo in Dashboard): lo scroll torna in cima senza
 * animazione, come la nuova navigazione della web. Vale per ScrollView e FlatList.
 */
export function useScrollToTopOnTabPress(ref: RefObject<Scrollable | null>) {
  // Contesti letti direttamente: fuori da una rotta (es. Screen di attesa nel layout radice)
  // sono undefined e l'hook non fa niente, invece di lanciare come useRoute().
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  useEffect(() => {
    if (!navigation || !route) return;
    const top = () => {
      ref.current?.scrollTo?.({ y: 0, animated: false });
      ref.current?.scrollToOffset?.({ offset: 0, animated: false });
    };
    const set = scrollBus.get(route.key) ?? new Set();
    scrollBus.set(route.key, set.add(top));
    // Fuori dalle tab l'evento non arriva mai: il listener resta inerte.
    const off = (navigation as unknown as { addListener: (e: "tabPress", cb: () => void) => () => void })
      .addListener("tabPress", () => navigation.isFocused() && top());
    return () => {
      set.delete(top);
      off();
    };
  }, [navigation, route?.key, ref]); // eslint-disable-line react-hooks/exhaustive-deps
}

const ScreenScroll = createContext<RefObject<ComponentRef<typeof ScrollView> | null> | null>(null);

/** Controllo che `ReceiptFormView` e i form portano a fuoco sul primo errore (TextInput o handle). */
export type Focusable = { focus(): void };

/**
 * `focus()` dei controlli senza tastiera (Select, DateField), come `element.focus()` della web dopo
 * un invio con errori: toglie il fuoco al campo di testo (la tastiera si chiude) e, se il controllo
 * non è tutto visibile nello scroll di `Screen`, lo porta al centro senza animazione. Nessun anello:
 * dopo un tocco Chrome non mostra `:focus-visible` sui select.
 */
function useFocusHandle(ref: Ref<Focusable> | undefined) {
  const scroll = useContext(ScreenScroll);
  const self = useRef<ComponentRef<typeof View>>(null);
  useImperativeHandle(ref, () => ({
    focus() {
      Keyboard.dismiss();
      const sv = scroll?.current;
      const inner = sv?.getInnerViewRef();
      const el = self.current;
      if (!sv || !inner || !el) return;
      sv.measureInWindow((_x, top, _w, height) =>
        el.measureInWindow((_x2, y, _w2, h) => {
          if (y >= top && y + h <= top + height) return;
          el.measureLayout(inner, (_x3, at) => sv.scrollTo({ y: Math.max(0, at - (height - h) / 2), animated: false }));
        }));
    },
  }), [scroll]);
  return self;
}

/**
 * Pagina della web: `<main>` (alto almeno quanto il viewport, come `min-h-dvh`) e SiteFooter
 * sotto, nello stesso scroll. `top`: fuori dalla shell, lascia la barra di stato sopra lo scroll.
 * `variant="auth"`: layout `(auth)` della web, `<main>` min-h-dvh centrato in verticale e in
 * orizzontale, gap-8, px-4 py-10, `<Logo size={40}/>` sopra e figli larghi al più max-w-sm (384).
 * `footer`: SiteFooter solo dove serve (scelta utente: solo nelle impostazioni Account, non come sulla web).
 */
export function Screen({
  children, top, onRefresh, gap = 24, variant = "page", footer = false,
}: {
  children: ReactNode; top?: boolean; onRefresh?: () => Promise<unknown>; gap?: number; variant?: "page" | "auth"; footer?: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const shell = useContext(ShellContext);
  const padding = useContentInsets();
  const statusBar = !shell && top ? insets.top : 0;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTabPress(scroll);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh?.();
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: statusBar }}>
      <ScreenScroll.Provider value={scroll}>
        <ScrollView
          ref={scroll}
          // Come Safari: spazio in fondo pari alla parte coperta e campo attivo in vista. Da solo:
          // con un KeyboardAvoidingView la pagina si sposterebbe due volte.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing} onRefresh={() => void refresh()} progressViewOffset={padding.paddingTop - 24}
              />
            ) : undefined
          }
        >
          {variant === "auth" ? (
            <View
              style={{
                gap: 32, alignItems: "center", justifyContent: "center", paddingTop: 40,
                // centro tra barra di stato e barra di navigazione, come il viewport web
                paddingBottom: 40 + insets.bottom,
                paddingLeft: padding.paddingLeft, paddingRight: padding.paddingRight,
                // dvh della TWA edge-to-edge in basso: lo schermo senza la sola barra di stato
                minHeight: frame.height - statusBar,
              }}
            >
              <Logo size={40} />
              <View style={{ width: "100%", maxWidth: 384, gap: 32 }}>{children}</View>
            </View>
          ) : (
            <View style={{ gap, ...padding, minHeight: frame.height - statusBar }}>{children}</View>
          )}
          {footer && <SiteFooter />}
        </ScrollView>
      </ScreenScroll.Provider>
    </View>
  );
}

// ---------------------------------------------------------------- card

/** `ring-1 ring-foreground/10`: anello esterno di 1px, non un bordo. */
export const ring = (color: string, width = 1) => `0 0 0 ${width}px ${color}`;

/**
 * Card della web: bg-card, ring-1 foreground/10, rounded-xl, py e gap = --card-spacing
 * (16, `size="sm"` 12), testo text-sm. Header e contenuto con px = --card-spacing.
 */
export function Card({
  title, titleStyle, hint, description, action, footer, size = "default", children, style,
}: {
  /** Stringa = CardTitle; un nodo si mostra così com'è (es. h1 text-xl semibold di AuthCard via `titleStyle`). */
  title?: ReactNode;
  titleStyle?: StyleProp<TextStyle>;
  /** Storico: CardDescription. */
  hint?: string;
  /** CardDescription: text-sm muted; un nodo (testo con link) si mostra così com'è. */
  description?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  size?: "default" | "sm";
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const s = size === "sm" ? 12 : 16;
  const desc = description ?? hint;
  return (
    <View
      style={[
        {
          backgroundColor: t.card, borderRadius: radius.xl, paddingTop: s, paddingBottom: footer ? 0 : s,
          gap: s, overflow: "hidden", boxShadow: ring(alpha(t.foreground, 0.1)),
        },
        style,
      ]}
    >
      {title || desc || action ? (
        <View style={{ paddingHorizontal: s, flexDirection: "row", gap: 4, alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 4 }}>
            {typeof title === "string" ? (
              // text-base leading-snug font-medium (sm: text-sm)
              <Txt
                size={size === "sm" ? "sm" : "base"} weight="medium" accessibilityRole="header"
                style={[{ lineHeight: (size === "sm" ? 14 : 16) * tokens.leading.snug, color: t.cardForeground }, titleStyle]}
              >
                {title}
              </Txt>
            ) : title}
            {typeof desc === "string" ? <Txt size="sm" tone="muted">{desc}</Txt> : desc}
          </View>
          {action}
        </View>
      ) : null}
      {children ? <View style={{ paddingHorizontal: s }}>{children}</View> : null}
      {footer ? (
        <View
          style={{
            backgroundColor: alpha(t.soft, 0.5), borderTopWidth: 1, borderTopColor: t.border, padding: s,
            flexDirection: "row", alignItems: "center",
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Riquadro delle impostazioni: `bg-card rounded-xl border p-4` (bordo vero di 1px, non il ring
 * della Card). `plain`: senza bg-card (`rounded-xl border p-4`); `danger`: `border-destructive/40`
 * senza sfondo (zona "Elimina account"). `gap` = classi gap-N del contenitore.
 */
export function Section({
  children, gap = 0, plain, danger, style,
}: { children: ReactNode; gap?: number; plain?: boolean; danger?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          borderWidth: 1, borderColor: danger ? alpha(t.destructive, 0.4) : t.border, borderRadius: radius.xl,
          padding: 16, gap, backgroundColor: plain || danger ? "transparent" : t.card,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ---------------------------------------------------------------- pulsanti

export type ButtonVariant = "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";
export type ButtonSize = "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg";

// h, px, gap, raggio, testo, icona: classi di buttonVariants.size
const SIZE: Record<ButtonSize, { h: number; px: number; gap: number; r: number; text: number | TextSize; icon: number }> = {
  default: { h: 32, px: 10, gap: 6, r: radius.lg, text: "sm", icon: 16 },
  xs: { h: 24, px: 8, gap: 4, r: Math.min(radius.md, 10), text: "xs", icon: 12 },
  sm: { h: 28, px: 10, gap: 4, r: Math.min(radius.md, 12), text: 12.8, icon: 14 },
  lg: { h: 36, px: 10, gap: 6, r: radius.lg, text: "sm", icon: 16 },
  icon: { h: 32, px: 0, gap: 0, r: radius.lg, text: "sm", icon: 16 },
  "icon-xs": { h: 24, px: 0, gap: 0, r: Math.min(radius.md, 10), text: "sm", icon: 12 },
  "icon-sm": { h: 28, px: 0, gap: 0, r: Math.min(radius.md, 12), text: "sm", icon: 16 },
  "icon-lg": { h: 36, px: 0, gap: 0, r: radius.lg, text: "sm", icon: 16 },
};

function buttonLook(t: Theme, variant: ButtonVariant, brand: boolean) {
  const dark = t.scheme === "dark";
  if (brand) return { bg: t.brand, fg: t.brandForeground, border: "transparent" };
  switch (variant) {
    case "default": return { bg: t.primary, fg: t.primaryForeground, border: "transparent" };
    case "outline": return dark
      ? { bg: alpha(t.input, 0.3), fg: t.foreground, border: t.input }
      : { bg: t.background, fg: t.foreground, border: t.border };
    case "secondary": return { bg: t.secondary, fg: t.secondaryForeground, border: "transparent" };
    case "ghost": return { bg: "transparent", fg: t.foreground, border: "transparent" };
    case "destructive": return { bg: alpha(t.destructive, dark ? 0.2 : 0.1), fg: t.destructive, border: "transparent" };
    case "link": return { bg: "transparent", fg: t.primary, border: "transparent" };
  }
}

const LEGACY: Record<"primary" | "brand" | "secondary" | "danger", { variant: ButtonVariant; brand?: boolean }> = {
  primary: { variant: "default" }, brand: { variant: "default", brand: true },
  secondary: { variant: "outline" }, danger: { variant: "destructive" },
};

/**
 * Button della web (base-ui + cva). Pressed = `active:translate-y-px` con `transition-all`
 * 150ms; niente hover né ripple (touch). Disabled: opacità 0.5. `brand` = classi
 * `bg-brand text-brand-foreground` usate dalla web per le azioni principali.
 * Quasi tutti i pulsanti della web hanno `h-11`: passare `style={{ height: 44 }}`.
 * `colors` = classi `bg-* text-*` aggiunte a buttonVariants() (es. ambra di "Correggi"), bordo
 * trasparente; `px` e `radius` = classi `px-*` e `rounded-*` aggiunte alla taglia.
 * API storica: `title` + `kind` (altezza 44).
 */
export function Button({
  title, children, icon, iconRight, onPress, variant: v, size = "default", brand: b, kind, colors, px, radius: r,
  busy, disabled, style, textStyle: ts, accessibilityLabel,
}: {
  title?: string;
  children?: ReactNode;
  icon?: IconName;
  iconRight?: IconName;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  brand?: boolean;
  /** Storico. */
  kind?: keyof typeof LEGACY;
  colors?: { bg: string; fg: string };
  px?: number;
  radius?: number;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const [pressed, setPressed] = useState(false);
  const legacy = kind ? LEGACY[kind] : title !== undefined && !v ? LEGACY.primary : undefined;
  const variant = v ?? legacy?.variant ?? "default";
  const look = colors ? { ...colors, border: "transparent" } : buttonLook(t, variant, b ?? legacy?.brand ?? false);
  const sz = { ...SIZE[size], ...(px === undefined ? null : { px }), ...(r === undefined ? null : { r }) };
  const off = Boolean(busy || disabled);
  const label = title ?? children;
  const iconOf = (name: IconName) => <Icon name={name} size={sz.icon} color={look.fg} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: off, busy: Boolean(busy) }}
      disabled={off}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[{ height: legacy ? 44 : sz.h, width: sz.px ? undefined : sz.h }, style]}
    >
      <Animated.View
        style={[
          {
            flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sz.gap,
            paddingHorizontal: sz.px,
            // bordo trasparente + bg-clip-padding: lo sfondo sta dentro il bordo di 1px
            ...(look.border === "transparent"
              ? { borderWidth: 0, margin: 1, borderRadius: sz.r - 1 }
              : { borderWidth: 1, borderColor: look.border, borderRadius: sz.r }),
            backgroundColor: look.bg, opacity: off ? tokens.opacity.disabled : 1,
            transform: [{ translateY: pressed ? 1 : 0 }],
          },
          TRANSITION.all,
        ]}
      >
        {busy ? <Spinner size={sz.icon} color={look.fg} /> : icon ? iconOf(icon) : null}
        {typeof label === "string" ? (
          <Txt
            size={sz.text} weight="medium" numberOfLines={1}
            style={[{ color: look.fg, textDecorationLine: variant === "link" ? "none" : undefined }, ts]}
          >
            {label}
          </Txt>
        ) : (
          label
        )}
        {iconRight ? iconOf(iconRight) : null}
      </Animated.View>
    </Pressable>
  );
}

// ---------------------------------------------------------------- campi

/**
 * Input e Textarea della web: border-input, rounded-lg, px-2.5, text-base, bg trasparente
 * (dark input/30). Focus: border-ring + anello 3px ring/50. Errore (`invalid`): border
 * destructive + anello 3px destructive/20 (dark /50 e /40). Il colore del bordo ha
 * `transition-colors` 150ms, l'anello no.
 */
export function Input({
  ref, invalid, height = 32, style, inputStyle, onFocus, onBlur, editable = true, multiline, ...props
}: TextInputProps & {
  ref?: Ref<ComponentRef<typeof TextInput>>;
  invalid?: boolean;
  /** h-8 di default; la web usa quasi sempre h-11 (44). */
  height?: number;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}) {
  const t = useTheme();
  const dark = t.scheme === "dark";
  const [focus, setFocus] = useState(false);
  const border = invalid ? (dark ? alpha(t.destructive, 0.5) : t.destructive) : focus ? t.ring : t.input;
  const ringColor = invalid ? alpha(t.destructive, dark ? 0.4 : 0.2) : focus ? alpha(t.ring, 0.5) : undefined;
  return (
    <Animated.View
      style={[
        {
          minHeight: multiline ? 64 : height, height: multiline ? undefined : height, borderWidth: 1, borderColor: border,
          borderRadius: radius.lg, overflow: "hidden",
          backgroundColor: !editable ? alpha(t.input, dark ? 0.8 : 0.5) : dark ? alpha(t.input, 0.3) : "transparent",
          opacity: editable ? 1 : tokens.opacity.disabled,
          // Mai undefined: con overflow hidden, iOS sposta il campo in un altro contenitore quando
          // l'ombra compare, e il campo perde il focus appena ricevuto.
          boxShadow: ringColor ? ring(ringColor, 3) : "0 0 0 0 transparent",
        },
        TRANSITION.colors,
        style,
      ]}
    >
      <TextInput
        ref={ref}
        allowFontScaling={false}
        placeholderTextColor={t.mutedForeground}
        editable={editable}
        multiline={multiline}
        {...props}
        onFocus={(e) => { setFocus(true); onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); onBlur?.(e); }}
        style={[
          // Su iOS il lineHeight in un campo a una riga spinge il testo in basso (manca la
          // correzione della baseline che ha Text): solo nel multilinea.
          multiline ? TEXT.base : { fontSize: TEXT.base.fontSize },
          { flex: 1, color: t.foreground, paddingHorizontal: 10, paddingVertical: multiline ? 8 : 4 },
          inputStyle,
        ]}
      />
    </Animated.View>
  );
}

/** Proprietà che `Field` passa al controllo (come `FieldControlProps` della web). */
export type FieldControl = { invalid: boolean; accessibilityLabel: string };

/**
 * `aria-live` della web: iOS non ha le live region, si annuncia il testo quando compare o cambia
 * (non a ogni render). In coda, perché più errori insieme non si interrompano.
 */
function useAnnounce(message: string | null | undefined) {
  useEffect(() => {
    if (message) AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  }, [message]);
}

/**
 * Field della web (components/form/Field): colonna gap-1.5 con Label, controllo, hint
 * (text-xs muted) ed errore (text-sm destructive, rende il controllo `invalid`).
 * `labelSuffix` = span muted font-normal tra parentesi, a 8 dal testo (Label è flex gap-2).
 * Senza `children` il controllo è un Input alto `height` (h-11 = 44 di default, auth h-10 = 40);
 * con `children` (render prop) si usa Select, DateField o un Input personalizzato.
 * `ref` arriva al TextInput (focus sul primo campo invalido, come react-hook-form).
 */
export function Field({
  ref, label, labelSuffix, labelStyle, hint, error, invalid, height = 44, children, style, ...props
}: Omit<TextInputProps, "style" | "children"> & {
  ref?: Ref<ComponentRef<typeof TextInput>>;
  label: string;
  labelSuffix?: string;
  labelStyle?: StyleProp<TextStyle>;
  hint?: string;
  error?: string | null;
  invalid?: boolean;
  height?: number;
  children?: (control: FieldControl) => ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const bad = Boolean(error) || Boolean(invalid);
  useAnnounce(error);
  return (
    <View style={[{ gap: 6 }, style]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Label style={labelStyle}>{label}</Label>
        {labelSuffix ? (
          <Txt size="sm" tone="muted" style={{ lineHeight: TEXT.sm.fontSize }}>({labelSuffix})</Txt>
        ) : null}
      </View>
      {children ? children({ invalid: bad, accessibilityLabel: label }) : (
        <Input ref={ref} accessibilityLabel={label} height={height} invalid={bad} {...props} />
      )}
      {hint ? <Txt size="xs" tone="muted">{hint}</Txt> : null}
      {error ? <Txt size="sm" tone="danger">{error}</Txt> : null}
    </View>
  );
}

/**
 * Campi affiancati che vanno a capo (gap 12, allineati in basso). I Field e DateField figli
 * diretti si dividono la riga (flex-grow 1, base 100); gli altri figli restano come sono.
 */
export const Row = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
    {Children.map(children, (c) =>
      isValidElement<{ style?: StyleProp<ViewStyle> }>(c) && (c.type === Field || c.type === DateField)
        ? cloneElement(c, { style: [{ flexGrow: 1, flexBasis: 100 }, c.props.style] })
        : c)}
  </View>
);

// ---------------------------------------------------------------- select

export type SelectOption<T extends string = string> = { value: T; label: string; disabled?: boolean };

/**
 * Aspetti dei `<select>` della web. `form` = NativeSelect (border-input rounded-lg px-2.5
 * text-base, bg trasparente, dark input/30); `card` = DimensionFilters (bg-card rounded-xl
 * px-3 text-sm); `compact` = EntryActions/AvoidabilityPicker (bg-card rounded-xl px-2 text-sm
 * w-32); `background` = PriceHistory (bg-background rounded-lg px-3 text-sm). Tutti h-11.
 */
const SELECT_LOOK = {
  form: { r: radius.lg, px: 10, size: "base", width: undefined },
  card: { r: radius.xl, px: 12, size: "sm", width: undefined },
  compact: { r: radius.xl, px: 8, size: "sm", width: 128 },
  background: { r: radius.lg, px: 12, size: "sm", width: undefined },
} as const satisfies Record<string, { r: number; px: number; size: TextSize; width?: number }>;
export type SelectLook = keyof typeof SELECT_LOOK;

// Menu di Safari su iPhone 15 (iOS 26), misurato sul simulatore: voci da 42, pannello largo 250 e alto al massimo 518.
const SELECT_ROW = 42;
const SELECT_WIDTH = 250;
const SELECT_MAX = 518;

/** Pannello di sistema di Safari (menu dei select e calendario): materiale sfocato, angoli da 32, ombra leggera. */
function SystemPanel({ children, style, ...props }: ViewProps) {
  const t = useTheme();
  return (
    <View {...props} accessibilityViewIsModal style={[{ borderRadius: 32, boxShadow: "0 8px 40px 0 rgba(0,0,0,0.08)" }, style]}>
      <View style={{ flexShrink: 1, borderRadius: 32, overflow: "hidden" }}>
        <BlurView
          intensity={100} style={StyleSheet.absoluteFill}
          tint={t.scheme === "dark" ? "systemThickMaterialDark" : "systemThickMaterialLight"}
        />
        {/* Il materiale scuro di RN è grigio neutro; quello di Safari prende il blu della pagina e ha un filo chiaro sul bordo. */}
        {t.scheme === "dark" ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 32, borderWidth: 1, borderColor: "rgb(43,58,83)", backgroundColor: "rgba(17,25,38,0.8)" }]} />
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** Freccia del menulist di Safari iOS 26 (SF Symbol chevron.up.chevron.down, path di WebKit RenderThemeCocoa). */
const SELECT_ARROW =
  "M7.054 0C6.651 0 6.314.16 5.988.476L.45 5.794C.188 6.049 0 6.372 0 6.758c0 .768.62 1.32 1.311 1.32.33 0 .679-.099.968-.381l4.775-4.671 4.768 4.67c.295.276.638.382.968.382.691 0 1.311-.552 1.311-1.32 0-.386-.185-.709-.45-.964L8.112.476C7.786.16 7.45 0 7.054 0zm0 20.163c.396 0 .732-.167 1.058-.48l5.539-5.317c.265-.259.45-.575.45-.968 0-.768-.62-1.317-1.311-1.317-.33 0-.672.109-.968.385l-4.768 4.67-4.775-4.67c-.289-.286-.638-.385-.968-.385C.62 12.081 0 12.63 0 13.398c0 .393.188.709.45.968l5.538 5.317c.326.313.663.48 1.066.48z";

/** Larghezza della freccia: 0,55 em (WebKit). */
const SelectArrow = ({ color, em: size, right }: { color: string; em: number; right: number }) => {
  const width = 0.55 * size * (14.1005 / 14.4618);
  const height = 0.55 * size * (20.1625 / 14.4618);
  return (
    <Svg width={width} height={height} viewBox="0 0 14.1005 20.1625" style={{ position: "absolute", right, top: (42 - height) / 2 }}>
      <Path fill={color} d={SELECT_ARROW} />
    </Svg>
  );
};

/**
 * `<select>` della web. Come Safari su iPhone, al tocco si apre un menu ancorato al campo, con la
 * spunta sulla scelta corrente. È un Modal in JS perché funzioni anche dentro un altro Modal. Si
 * chiude col tocco fuori o con l'escape di VoiceOver, come in Safari.
 * Mostra la prima opzione se `value` non corrisponde a nessuna, come il browser.
 * `ref.focus()`: vedi useFocusHandle (non apre la lista, come `select.focus()`).
 */
export function Select<T extends string>({
  ref, value, options, onChange, look = "form", tone = "text", invalid, disabled, accessibilityLabel, style,
}: {
  ref?: Ref<Focusable>;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  look?: SelectLook;
  /** Colore del testo, come in Txt (classe `text-*` sul `<select>` della web). */
  tone?: Tone;
  invalid?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const dark = t.scheme === "dark";
  const l = SELECT_LOOK[look];
  const shown = options.find((o) => o.value === value) ?? options[0];
  const bg = look === "form" ? (dark ? alpha(t.input, 0.3) : "transparent") : look === "background" ? t.background : t.card;
  // Solo NativeSelect ha aria-invalid (come Input); gli altri select non sono mai invalidi.
  const bad = invalid && look === "form";
  const self = useFocusHandle(ref);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const measure = () => self.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h }));
  const open = () => {
    if (!Keyboard.isVisible()) return measure();
    // Si misura a tastiera chiusa: la pagina può spostarsi.
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      hidden.remove();
      measure();
    });
    Keyboard.dismiss();
  };
  const em = TEXT[l.size].fontSize;
  return (
    <>
      <Pressable
        ref={self}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: shown?.label ?? "" }}
        accessibilityState={{ disabled: Boolean(disabled), expanded: anchor !== null }}
        disabled={disabled}
        onPress={open}
        style={[
          {
            height: 44, width: l.width, minWidth: 0, borderWidth: 1, borderRadius: l.r, backgroundColor: bg,
            borderColor: bad ? (dark ? alpha(t.destructive, 0.5) : t.destructive) : anchor && look === "form" ? t.ring : t.input,
            boxShadow: bad ? ring(alpha(t.destructive, dark ? 0.4 : 0.2), 3) : undefined,
            opacity: disabled ? tokens.opacity.disabled : 1, justifyContent: "center",
          },
          style,
        ]}
      >
        <Txt size={l.size} tone={tone} numberOfLines={1} style={{ marginLeft: l.px, marginRight: l.px + 0.55 * em + 6 }}>
          {shown?.label ?? ""}
        </Txt>
        {/* Colore `label` di sistema (WebKit buttonTextColor), non il colore del testo CSS. */}
        <SelectArrow color={dark ? "#ffffff" : "#000000"} em={em} right={l.px} />
      </Pressable>
      {anchor ? (
        <SelectMenu
          anchor={anchor} value={shown?.value} options={options} title={accessibilityLabel}
          onClose={() => setAnchor(null)}
          onSelect={(v) => {
            setAnchor(null);
            if (v !== value) onChange(v as T);
          }}
        />
      ) : null}
    </>
  );
}

/** Menu del `<select>` di Safari iOS: copre il campo, centrato su di esso, voci a 17 pt con la spunta a sinistra. */
function SelectMenu({
  anchor, value, options, title, onSelect, onClose,
}: {
  anchor: { x: number; y: number; w: number; h: number };
  value: string | undefined;
  options: readonly SelectOption[];
  title?: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const label = t.scheme === "dark" ? "#ffffff" : "#000000";
  const wanted = Math.min(options.length * SELECT_ROW + 16, SELECT_MAX);
  const below = height - insets.bottom - anchor.y - 8;
  const above = anchor.y + anchor.h - insets.top - 8;
  const down = below >= wanted || below >= above;
  const maxHeight = Math.min(SELECT_MAX, down ? below : above);
  const selected = options.findIndex((o) => o.value === value);
  // La scelta corrente in terza posizione, senza scorrere oltre l'ultima voce.
  const scrollable = Math.max(0, options.length * SELECT_ROW + 16 - maxHeight);
  const offset = Math.min(Math.max(0, selected - 2) * SELECT_ROW, scrollable);
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Chiudi" style={StyleSheet.absoluteFill} onPress={onClose} />
      <SystemPanel
        accessibilityRole="menu"
        accessibilityLabel={title}
        onAccessibilityEscape={onClose}
        style={{
          position: "absolute", width: SELECT_WIDTH, maxHeight,
          left: Math.min(Math.max(8, anchor.x + (anchor.w - SELECT_WIDTH) / 2), width - 8 - SELECT_WIDTH),
          ...(down ? { top: anchor.y + 2 } : { bottom: height - anchor.y - anchor.h + 2 }),
        }}
      >
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 8 }} contentOffset={{ x: 0, y: offset }}>
          {options.map((o) => (
            <Pressable
              key={o.value}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: o.value === value, disabled: Boolean(o.disabled) }}
              disabled={o.disabled}
              onPress={() => onSelect(o.value)}
              style={({ pressed }) => ({
                minHeight: SELECT_ROW, flexDirection: "row", alignItems: "center", paddingRight: 16, paddingVertical: 8,
                backgroundColor: pressed ? alpha(label, 0.08) : "transparent", opacity: o.disabled ? tokens.opacity.disabled : 1,
              })}
            >
              <View style={{ width: 43, paddingLeft: 10, alignItems: "center" }}>
                {o.value === value ? <Icon name="check" size={16} color={label} /> : null}
              </View>
              <Txt size={17} style={{ flex: 1, color: label, lineHeight: 22 }}>{o.label}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </SystemPanel>
    </Modal>
  );
}

// ---------------------------------------------------------------- tabs

/**
 * TabsList + TabsTrigger della web (variant default): contenitore bg-muted h-8 p-[3px]
 * rounded-lg; voce h-[calc(100%-1px)] rounded-md px-1.5 gap-1.5, attiva bg-background
 * (dark: input/30 con bordo input) + shadow-sm, testo e icona (16) text-sm font-medium.
 * `full` = AddReceiptTabs: lista `h-13 w-full` (52), voci flex-1 `min-h-11 gap-1.5 px-2`.
 */
export function Tabs<T extends string>({
  value, options, labels, icons, full, onChange, style,
}: {
  value: T;
  options: readonly T[];
  labels?: Partial<Record<T, string>>;
  icons?: Partial<Record<T, IconName>>;
  full?: boolean;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const dark = t.scheme === "dark";
  const height = full ? 52 : 32;
  const px = full ? 8 : 6;
  // Lista w-fit con voci flex-1: tutte larghe quanto la più larga (contenuto + padding + bordo).
  const [widest, setWidest] = useState(0);
  return (
    <View
      accessibilityRole="tablist"
      style={[
        { flexDirection: "row", height, padding: 3, borderRadius: radius.lg, backgroundColor: t.soft, alignSelf: full ? "stretch" : "flex-start" },
        style,
      ]}
    >
      {options.map((o) => {
        const on = o === value;
        const fg = on ? t.foreground : t.mutedForeground;
        const icon = icons?.[o];
        return (
          <Pressable
            key={o} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o)}
            style={full ? { flex: 1, height: height - 7, minHeight: 44 } : { flexGrow: 1, height: height - 7, minWidth: widest }}
          >
            <Animated.View
              onLayout={full ? undefined : (e) => {
                const w = e.nativeEvent.layout.width;
                setWidest((prev) => Math.max(prev, w));
              }}
              style={[
                {
                  flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
                  paddingHorizontal: px, paddingVertical: 2, borderRadius: radius.md, borderWidth: 1,
                  borderColor: on && dark ? t.input : "transparent",
                  backgroundColor: on ? (dark ? alpha(t.input, 0.3) : t.background) : "transparent",
                  boxShadow: on ? shadow.sm : undefined,
                },
                TRANSITION.all,
              ]}
            >
              {icon ? <Icon name={icon} size={16} color={fg} /> : null}
              <Txt size="sm" weight="medium" numberOfLines={1} style={{ color: fg }}>
                {labels?.[o] ?? o}
              </Txt>
            </Animated.View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Scelta singola (storico). Con `none` si può anche non scegliere niente. */
export function Choice<T extends string>({
  label, options, value, onChange, none, labels, hideLabel,
}: {
  label: string;
  /** Etichetta solo per i lettori di schermo, come i tab del sito. */
  hideLabel?: boolean;
  options: readonly T[];
  value: T | null;
  onChange: (value: T | null) => void;
  none?: string;
  labels?: Partial<Record<T, string>>;
}) {
  const t = useTheme();
  const all: (T | null)[] = none ? [null, ...options] : [...options];
  return (
    <View style={{ gap: 6 }}>
      {hideLabel ? null : <Label>{label}</Label>}
      <ScrollView
        horizontal
        style={{ backgroundColor: t.soft, borderRadius: radius.full, flexGrow: 0 }}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        contentContainerStyle={{ gap: 4, padding: 4 }}
      >
        {all.map((option) => {
          const selected = option === value;
          return (
            <Pressable
              key={option ?? "_none"}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              hitSlop={4}
              onPress={() => onChange(option)}
              style={{
                minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: radius.full,
                backgroundColor: selected ? t.card : "transparent", boxShadow: selected ? shadow.sm : undefined,
              }}
            >
              <Txt size="sm" weight="medium" tone={selected ? "text" : "muted"}>
                {option === null ? none : (labels?.[option] ?? capitalize(option))}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Larghezza dei campi data non stirati (righe flex-wrap della web). */
export const DATE_INTRINSIC_WIDTH = 172;

/**
 * `<input type="date">` / `type="datetime-local"` di Safari iOS con le classi di Input h-11: testo
 * "1 dic 2026[, 16:01]" (formati medium/short di WebKit LocalizedDateCache), vuoto senza valore,
 * senza icona. Al tocco si apre il calendario di sistema (in datetime con l'ora) e si comporta come in
 * WebKit (WKDateTimeInputControl): ogni scelta vale subito, un campo vuoto prende la data di oggi,
 * "Ripristina" svuota il campo, la spunta e il tocco fuori chiudono soltanto. `value` come l'input web: "aaaa-mm-gg" o "aaaa-mm-ggThh:mm", "" se
 * vuoto. `intrinsic`: larghezza 172; altrimenti si stira. `look="muted"`: PeriodPicker
 * (`bg-muted/60 rounded-xl border-transparent`). Con `label` è già dentro un Field.
 * `ref.focus()`: vedi useFocusHandle (non apre il selettore).
 */
export function DateField({
  ref, label, value, onChange, mode = "date", intrinsic, look = "form", tone, invalid, error, accessibilityLabel, style,
}: {
  ref?: Ref<Focusable>;
  label?: string;
  accessibilityLabel?: string;
  value: string;
  onChange: (value: string) => void;
  mode?: "date" | "datetime";
  intrinsic?: boolean;
  look?: "form" | "muted";
  tone?: Tone;
  invalid?: boolean;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  if (label) {
    return (
      <Field label={label} error={error} invalid={invalid} style={style}>
        {(c) => <DateInput ref={ref} value={value} onChange={onChange} mode={mode} intrinsic={intrinsic} look={look} tone={tone} {...c} />}
      </Field>
    );
  }
  return (
    <DateInput
      ref={ref} value={value} onChange={onChange} mode={mode} intrinsic={intrinsic} look={look} tone={tone} invalid={invalid}
      accessibilityLabel={accessibilityLabel} style={style}
    />
  );
}

function DateInput({
  ref, value, onChange, mode, intrinsic, look, tone, invalid, style, accessibilityLabel,
}: {
  ref?: Ref<Focusable>; value: string; onChange: (value: string) => void; mode: "date" | "datetime"; intrinsic?: boolean;
  look: "form" | "muted"; tone?: Tone; invalid?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const t = useTheme();
  const dark = t.scheme === "dark";
  const c = SAFARI_CONTROL[t.scheme];
  // Data mostrata dal calendario e valore del campo all'apertura; null = chiuso.
  const [picker, setPicker] = useState<{ date: Date; initial: string } | null>(null);
  const pick = (date: Date) => {
    setPicker((p) => p && { ...p, date });
    onChange(formatFieldDate(date, mode));
  };
  const open = () => {
    Keyboard.dismiss();
    const date = parseFieldDate(value, new Date());
    setPicker({ date, initial: value });
    if (!value) onChange(formatFieldDate(date, mode));
  };
  const reset = () => {
    setPicker((p) => p && { ...p, date: parseFieldDate(p.initial, new Date()) });
    onChange("");
  };
  const close = () => setPicker(null);
  const text = fieldDateText(value);
  const muted = look === "muted";
  const border = invalid ? (dark ? alpha(t.destructive, 0.5) : t.destructive) : muted ? "transparent" : t.input;
  const self = useFocusHandle(ref);
  return (
    <>
    <Pressable
      ref={self}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: text || "vuoto" }}
      accessibilityState={{ expanded: picker !== null }}
      onPress={open}
      style={[
        {
          height: 44, width: intrinsic ? DATE_INTRINSIC_WIDTH : undefined, borderWidth: 1, borderColor: border,
          borderRadius: muted ? radius.xl : radius.lg, paddingHorizontal: 10,
          backgroundColor: muted ? alpha(t.soft, 0.6) : dark ? alpha(t.input, 0.3) : "transparent",
          boxShadow: invalid ? ring(alpha(t.destructive, dark ? 0.4 : 0.2), 3) : undefined,
          justifyContent: "center",
        },
        style,
      ]}
    >
      <Txt numberOfLines={1} tone={tone}>{text}</Txt>
    </Pressable>
    {picker ? (
      <Modal transparent visible animationType="fade" onRequestClose={close}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <Pressable accessibilityLabel="Chiudi" onPress={close} style={StyleSheet.absoluteFill} />
          {/* Misure di Safari su iPhone 15: 352×460 con l'ora e 352×413 senza, pulsanti da 48 a 11 dal fondo, ombra larga.
              I giorni di Safari hanno 8 pt di margine ai lati: UIDatePicker non lo espone e, se stretto, abbassa anche le righe. */}
          <SystemPanel onAccessibilityEscape={close} style={{ boxShadow: "0 0 78px 45px rgba(0,0,0,0.094)" }}>
            <DateTimePicker
              display="inline" mode={mode} value={picker.date} locale="it-IT" themeVariant={t.scheme}
              onValueChange={(_e, d) => pick(d)} style={{ minWidth: 352, minHeight: mode === "datetime" ? 392 : 345 }}
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 26, paddingTop: 9, paddingBottom: 11 }}>
              <Pressable
                accessibilityRole="button" onPress={reset}
                style={({ pressed }) => ({
                  height: 48, paddingHorizontal: 16, borderRadius: 24, justifyContent: "center",
                  backgroundColor: alpha(c.label, pressed ? 0.12 : 0.045),
                })}
              >
                <Txt size={17} weight="medium" style={{ color: c.label, lineHeight: 22 }}>Ripristina</Txt>
              </Pressable>
              <Pressable
                accessibilityRole="button" accessibilityLabel="Fine" onPress={close}
                style={({ pressed }) => ({
                  width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center",
                  backgroundColor: c.done, opacity: pressed ? 0.8 : 1,
                })}
              >
                <Icon name="check" size={26} color={CONTROL_MARK} />
              </Pressable>
            </View>
          </SystemPanel>
        </View>
      </Modal>
    ) : null}
    </>
  );
}

// ---------------------------------------------------------------- checkbox e radio

/**
 * Controlli di Safari iOS 26, da WebKit RenderThemeCocoa (*ForVectorBasedControls): 16 pt, bordo
 * 1,5 `secondaryLabel` su `systemBackground`, pieno nel colore di accento (systemBlue o
 * accent-color) con segno bianco (nero sopra un accento di luminanza > 0,5: non è il caso qui).
 */
const SAFARI_CONTROL = {
  light: { border: "rgba(60,60,67,0.6)", fill: "#ffffff", accent: "#007aff", label: "#000000", done: "#0083f7" },
  dark: { border: "rgba(235,235,245,0.6)", fill: "#000000", accent: "#0a84ff", label: "#ffffff", done: "#0091ff" },
} as const;
const CONTROL_MARK = "#ffffff";

function useControlColors(brand: boolean) {
  const t = useTheme();
  const c = SAFARI_CONTROL[t.scheme];
  return { ...c, accent: brand ? t.brand : c.accent };
}

const CHECKMARK =
  "M28.174 68.652c2.832 0 4.98-1.074 6.494-3.32L70.02 11.28c1.074-1.66 1.562-3.173 1.562-4.638C71.582 2.784 68.652.001 64.697.001c-2.685 0-4.345.977-6.006 3.564L28.027 52.1 12.354 32.52c-1.514-1.856-3.174-2.686-5.47-2.686C2.882 29.834 0 32.666 0 36.572c0 1.71.537 3.223 2.002 4.932l19.824 24.121c1.71 2.05 3.71 3.027 6.348 3.027z";

/**
 * `<input type="checkbox">` (solo il disegno: la riga premibile è della schermata, come `<label>`).
 * `size={20}` + `brand` = FallbackToggle (`size-5 accent-brand`). Raggio 5,5/16; spunta larga
 * 0,581875×lato con 0,24375×lato sopra.
 */
export function Checkbox({ checked, size = 16, brand = false }: { checked: boolean; size?: number; brand?: boolean }) {
  const c = useControlColors(brand);
  const s = size;
  const r = (s * 5.5) / 16;
  const scale = (0.581875 * s) / 71.582;
  return (
    <Svg width={s} height={s} viewBox={`0 0 ${s} ${s}`}>
      {checked ? (
        <>
          <Rect x={0} y={0} width={s} height={s} rx={r} fill={c.accent} />
          <Path d={CHECKMARK} fill={CONTROL_MARK} transform={`translate(${(s - 71.582 * scale) / 2} ${s * 0.24375}) scale(${scale})`} />
        </>
      ) : (
        <Rect x={0.75} y={0.75} width={s - 1.5} height={s - 1.5} rx={r - 0.75} fill={c.fill} stroke={c.border} strokeWidth={1.5} />
      )}
    </Svg>
  );
}

/**
 * `<input type="radio">`, 16×16 (`size-4`), `brand` = `accent-brand` (AiModeSwitch). Acceso: disco
 * accento con punto bianco rientrato di 7/20 per lato. Spento: bordo 1,5.
 */
export function Radio({ checked, size = 16, brand = false }: { checked: boolean; size?: number; brand?: boolean }) {
  const c = useControlColors(brand);
  const r = size / 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {checked ? (
        <>
          <SvgCircle cx={r} cy={r} r={r} fill={c.accent} />
          <SvgCircle cx={r} cy={r} r={size * 0.15} fill={CONTROL_MARK} />
        </>
      ) : (
        <SvgCircle cx={r} cy={r} r={r - 0.75} fill={c.fill} stroke={c.border} strokeWidth={1.5} />
      )}
    </Svg>
  );
}

// ---------------------------------------------------------------- progresso

/**
 * Progress della web (base-ui): traccia bg-muted h-1 rounded-full, indicatore bg-primary con
 * `transition-all` (150ms). `quota` = PlatformQuotaBar: h-2, indicatore rounded-full bg-brand
 * (bg-destructive se `"exhausted"`), senza transizione. `value` in percentuale (0-100).
 */
export function Progress({
  value, quota, accessibilityLabel, style,
}: { value: number; quota?: "ok" | "exhausted"; accessibilityLabel?: string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const pct = Math.min(100, Math.max(0, value));
  return (
    <View
      accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={[{ height: quota ? 8 : 4, width: "100%", borderRadius: radius.full, backgroundColor: t.soft, overflow: "hidden" }, style]}
    >
      <Animated.View
        style={[
          {
            height: "100%", width: `${pct}%`,
            backgroundColor: quota ? (quota === "exhausted" ? t.destructive : t.brand) : t.primary,
            borderRadius: quota ? radius.full : 0,
          },
          quota ? null : TRANSITION.all,
        ]}
      />
    </View>
  );
}

// ---------------------------------------------------------------- avvisi

/**
 * Riquadro ambra della web (confidenza bassa, quadratura righe/totale): `flex items-start gap-2
 * rounded-lg border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900`, dark
 * `bg-amber-950/40 text-amber-100`; icona triangle-alert 16 mt-0.5 nel colore del testo.
 */
export function Callout({ children, icon = "triangle-alert" }: { children: ReactNode; icon?: IconName }) {
  const t = useTheme();
  const p = tokens.palette;
  const dark = t.scheme === "dark";
  const fg = dark ? p.amber100 : p.amber900;
  return (
    <View
      accessibilityRole="text"
      style={{
        flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: radius.lg, borderWidth: 1,
        borderColor: alpha(p.amber600, 0.4), backgroundColor: dark ? alpha(p.amber950, 0.4) : p.amber50, padding: 12,
      }}
    >
      <View style={{ marginTop: 2 }}><Icon name={icon} size={16} color={fg} /></View>
      {typeof children === "string" ? <Txt size="sm" style={{ flex: 1, color: fg }}>{children}</Txt> : <View style={{ flex: 1 }}>{children}</View>}
    </View>
  );
}

// ---------------------------------------------------------------- tabelle

/**
 * `<details>` con `<summary>` di Safari: il marker è il carattere ▶ (▼ da aperto) del font di
 * sistema, col testo a 1,086 em. Default = ChartCard "Dati del grafico" (text-sm
 * muted, min-h-11 centrato); ChatChart: `size="xs" minHeight={0}`; Riconciliazione: `muted={false}
 * weight="semibold" minHeight={0} gap={8}`.
 */
export function Details({
  summary, children, size = "sm", muted = true, weight = "normal", minHeight = 44, gap = 0, defaultOpen = false,
}: {
  summary: string;
  children: ReactNode;
  size?: TextSize;
  muted?: boolean;
  weight?: keyof typeof WEIGHT;
  minHeight?: number;
  gap?: number;
  defaultOpen?: boolean;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const fs = TEXT[size].fontSize;
  const color = muted ? t.mutedForeground : t.foreground;
  return (
    <View style={{ gap: open ? gap : 0 }}>
      <Pressable
        accessibilityRole="button" accessibilityLabel={summary} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={{ minHeight, flexDirection: "row", alignItems: "center" }}
      >
        {/* U+FE0E: glifo di testo, non emoji. */}
        <Txt size={size} weight={weight} numberOfLines={1} style={{ color, width: fs * 1.086 }}>{open ? "\u25BC\uFE0E" : "\u25B6\uFE0E"}</Txt>
        <Txt size={size} weight={weight} style={{ color, flexShrink: 1 }}>{summary}</Txt>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/**
 * DataTable della web (ChartCard): text-sm; intestazioni font-medium py-2 con border-b; righe
 * py-1.5 border-b tranne l'ultima; prima colonna a sinistra (intestazione di riga, normale),
 * le altre pl-4 a destra in cifre tabellari. Come una tabella auto, ogni colonna dopo la prima
 * è larga quanto la sua cella più larga; la prima prende il resto. Quando non ci sta scorre in
 * orizzontale (`overflow-auto` della web).
 * shortcut: la prima colonna non scende sotto FIRST_COLUMN_MIN e le intestazioni delle altre non
 * vanno a capo, mentre la web scende fino alla parola più lunga; servirebbe misurare le parole.
 */
const FIRST_COLUMN_MIN = 96;

export function DataTable({
  headers, rows, size = "sm",
}: { headers: string[]; rows: { key: string; cells: ReactNode[] }[]; size?: TextSize }) {
  const t = useTheme();
  const [widths, setWidths] = useState<number[]>([]);
  const [viewport, setViewport] = useState(0);
  const needed = widths.reduce((sum, w) => sum + (w ?? 0), FIRST_COLUMN_MIN);
  const measure = (i: number, w: number) =>
    setWidths((prev) => (w > (prev[i] ?? 0) ? Object.assign([...prev], { [i]: w }) : prev));
  const cell = (content: ReactNode, i: number, head: boolean) => (
    <View
      key={i}
      onLayout={i > 0 ? (e) => measure(i, e.nativeEvent.layout.width) : undefined}
      style={i === 0 ? { flex: 1 } : { paddingLeft: 16, minWidth: widths[i], alignItems: "flex-end" }}
    >
      {typeof content === "string" || typeof content === "number" ? (
        <Txt
          size={size} weight={head ? "medium" : "normal"}
          style={i > 0 ? { textAlign: "right", fontVariant: ["tabular-nums"] } : undefined}
        >
          {content}
        </Txt>
      ) : content}
    </View>
  );
  return (
    <ScrollView
      horizontal onLayout={(e) => setViewport(e.nativeEvent.layout.width)}
      style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1, flexDirection: "column" }}
    >
      <View accessibilityRole="list" style={viewport && needed > viewport ? { width: needed } : null}>
        <View style={{ flexDirection: "row", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.border }}>
          {headers.map((h, i) => cell(h, i, true))}
        </View>
        {rows.map((r, n) => (
          <View
            key={r.key}
            style={{ flexDirection: "row", paddingVertical: 6, borderBottomWidth: n === rows.length - 1 ? 0 : 1, borderBottomColor: t.border }}
          >
            {r.cells.map((c, i) => cell(c, i, false))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------- stati

/** Loader2 con animate-spin (1s linear infinite). */
export const Spinner = ({ size = 16, color }: { size?: number; color: string }) => (
  <Animated.View style={[{ width: size, height: size }, SPIN]}>
    <Icon name="loader-circle" size={size} color={color} />
  </Animated.View>
);

/** Skeleton della web: bg-muted, rounded-md, animate-pulse. */
export function Skeleton({
  width = "100%", height, radius: r = radius.md, style,
}: { width?: DimensionValue; height: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: t.soft }, PULSE, style]} />;
}

/** `(app)/loading.tsx` della web: titolo, sottotitolo e due blocchi. */
export function Loading({ label = "Caricamento…" }: { label?: string }) {
  useAnnounce(label);
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ gap: 16 }}>
      <Skeleton width={192} height={32} />
      <Skeleton width={288} height={16} style={{ maxWidth: "100%" }} />
      <Skeleton height={160} radius={radius.xl} />
      <Skeleton height={160} radius={radius.xl} />
    </View>
  );
}

/** Errore in linea: `text-destructive text-sm`. */
export function ErrorText({ error }: { error: unknown }) {
  const message = !error ? null : typeof error === "string" ? error : errorMessage(error);
  useAnnounce(message);
  return message ? <Txt size="sm" tone="danger" accessibilityRole="alert">{message}</Txt> : null;
}

/**
 * ErrorState della web: riquadro border-destructive/30 rounded-xl px-6 py-12, icona in
 * cerchio destructive/10, titolo text-lg semibold, testo muted text-sm, "Riprova" outline h-11.
 */
export function ErrorState({
  title = "Qualcosa è andato storto", description = "Si è verificato un errore imprevisto. Riprova tra poco.", onRetry,
}: { title?: string; description?: string; onRetry?: () => void }) {
  const t = useTheme();
  useAnnounce(`${title}. ${description}`);
  return (
    <View
      accessibilityRole="alert"
      style={{
        borderWidth: 1, borderColor: alpha(t.destructive, 0.3), borderRadius: radius.xl, paddingHorizontal: 24,
        paddingVertical: 48, gap: 12, alignItems: "center", justifyContent: "center",
      }}
    >
      <Circle icon="triangle-alert" bg={alpha(t.destructive, 0.1)} fg={t.destructive} />
      <Txt size="lg" weight="semibold" accessibilityRole="header" style={{ textAlign: "center" }}>{title}</Txt>
      <Txt size="sm" tone="muted" style={{ textAlign: "center", maxWidth: 384 }}>{description}</Txt>
      {onRetry ? <Button variant="outline" icon="rotate-cw" style={{ height: 44 }} onPress={onRetry}>Riprova</Button> : null}
    </View>
  );
}

/** Storico: errore con "Riprova" (testo dell'errore reale come descrizione). */
export const ErrorCard = ({ error, retry }: { error: unknown; retry: () => unknown }) => (
  <ErrorState description={typeof error === "string" ? error : errorMessage(error)} onRetry={() => void retry()} />
);

/** Riga con testo a sinistra e valore a destra; si può premere se c'è `onPress`. */
export function Line({
  title, detail, value, tone, onPress,
}: { title: string; detail?: string; value?: string; tone?: Tone; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessible
      accessibilityRole={onPress ? "button" : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={{
        flexDirection: "row", gap: 12, alignItems: "center", minHeight: onPress ? 44 : 0,
        paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: t.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Txt size="sm">{title}</Txt>
        {detail ? <Txt size="xs" tone="muted">{detail}</Txt> : null}
      </View>
      {value ? <Txt size="sm" weight="semibold" tone={tone}>{value}</Txt> : null}
      {onPress ? <Icon name="chevron-right" size={16} color={t.mutedForeground} /> : null}
    </Pressable>
  );
}

/**
 * PageHeader della web: h1 text-2xl font-bold tracking-tight, descrizione muted text-sm mt-1,
 * azioni a destra (gap-2). Il mb-6 della web è il `gap` di Screen.
 */
export const PageHeader = ({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
    <View>
      <Txt size="2xl" weight="bold" tracking="tight" accessibilityRole="header">{title}</Txt>
      {description ? <Txt size="sm" tone="muted" style={{ marginTop: 4 }}>{description}</Txt> : null}
    </View>
    {actions ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{actions}</View> : null}
  </View>
);

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline" | "ghost" | "brand";

/**
 * Badge della web: h-5, rounded-4xl, bordo 1 trasparente, px-2 py-0.5, text-xs font-medium,
 * icona 12. `brand` = `bg-brand text-brand-foreground` (StatusBadge "estratto").
 * `colors` = classi `bg-* text-*` aggiunte (badge pieni della coda), bordo trasparente.
 * API storica: `kind` brand/outline/danger (default outline).
 */
export function Badge({
  label, variant, kind = "outline", colors, icon, spin,
}: {
  label: string;
  variant?: BadgeVariant;
  colors?: { bg: string; fg: string };
  kind?: "brand" | "outline" | "danger";
  icon?: IconName;
  /** Icona Loader2 animate-spin (stato "in elaborazione"). */
  spin?: boolean;
}) {
  const t = useTheme();
  const v: BadgeVariant = variant ?? (kind === "danger" ? "destructive" : kind);
  const look = colors ? { ...colors, border: "transparent" } : {
    default: { bg: t.primary, fg: t.primaryForeground, border: "transparent" },
    secondary: { bg: t.secondary, fg: t.secondaryForeground, border: "transparent" },
    destructive: { bg: alpha(t.destructive, t.scheme === "dark" ? 0.2 : 0.1), fg: t.destructive, border: "transparent" },
    outline: { bg: "transparent", fg: t.foreground, border: t.border },
    ghost: { bg: "transparent", fg: t.foreground, border: "transparent" },
    brand: { bg: t.brand, fg: t.brandForeground, border: "transparent" },
  }[v];
  return (
    <View
      style={{
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, alignSelf: "flex-start",
        height: 20, borderRadius: radius["4xl"], borderWidth: 1, borderColor: look.border, backgroundColor: look.bg,
        paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden",
      }}
    >
      {spin ? <Spinner size={12} color={look.fg} /> : icon ? <Icon name={icon} size={12} color={look.fg} /> : null}
      <Txt size="xs" weight="medium" numberOfLines={1} style={{ color: look.fg }}>{label}</Txt>
    </View>
  );
}

/**
 * Cerchio `size-12 rounded-full` con icona `size-6` (EmptyState, ErrorState, FileDropzone):
 * `bg-muted text-muted-foreground` se non si passano `bg` e `fg`.
 */
export function Circle({ icon, bg, fg }: { icon: IconName; bg?: string; fg?: string }) {
  const t = useTheme();
  return (
    <View style={{ width: 48, height: 48, borderRadius: radius.full, backgroundColor: bg ?? t.soft, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={24} color={fg ?? t.mutedForeground} />
    </View>
  );
}

/**
 * EmptyState della web: bordo tratteggiato rounded-xl px-6 py-12 gap-3, icona 24 in cerchio
 * bg-muted 48, titolo text-lg semibold, testo muted text-sm max-w-sm, azione.
 */
export function EmptyState({
  icon, title, description, action,
}: { icon?: IconName; title: string; description?: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        borderWidth: 1, borderStyle: "dashed", borderColor: t.border, borderRadius: radius.xl,
        paddingHorizontal: 24, paddingVertical: 48, gap: 12, alignItems: "center", justifyContent: "center",
      }}
    >
      {icon ? <Circle icon={icon} /> : null}
      <Txt size="lg" weight="semibold" accessibilityRole="header" style={{ textAlign: "center" }}>{title}</Txt>
      {description ? <Txt size="sm" tone="muted" style={{ textAlign: "center", maxWidth: 384 }}>{description}</Txt> : null}
      {action}
    </View>
  );
}
