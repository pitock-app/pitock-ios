import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Backdrop } from "./blur";
import { Button, Txt, ring } from "./components";
import { OVERLAY_IN, OVERLAY_OUT, POPUP_IN, POPUP_OUT, usePresence } from "./motion";
import { useTheme } from "./theme";
import { alpha, tokens } from "./tokens";

/**
 * Overlay dei popup della web: `bg-black/10` + `backdrop-blur-xs` (4px) su ciò che sta sotto il
 * Modal, fade 100ms ease.
 */
export function Overlay({ closing, onPress }: { closing: boolean; onPress?: () => void }) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, closing ? OVERLAY_OUT : OVERLAY_IN]}>
      <Backdrop blur={tokens.blur.xs} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(tokens.palette.black, 0.1) }]} />
      <Pressable accessibilityLabel="Chiudi" style={StyleSheet.absoluteFill} onPress={onPress} />
    </Animated.View>
  );
}

/**
 * Dialog e AlertDialog della web (base-ui): finestra centrata larga 100% - 2rem, bg-popover,
 * ring-1 foreground/10, rounded-xl, p-4, gap-4, ingresso e uscita fade + zoom 95% in 100ms.
 * `alert` (default, come gli usi attuali): intestazione centrata, nessuna X, il tocco fuori non
 * chiude. `dialog`: intestazione a sinistra e X ghost 44 in alto a destra.
 */
export function Dialog({
  open, onClose, title, description, children, variant = "alert",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  variant?: "alert" | "dialog";
}) {
  const t = useTheme();
  const { mounted, closing } = usePresence(open);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", () => setKeyboard(true));
    const hide = Keyboard.addListener("keyboardWillHide", () => setKeyboard(false));
    // Se la finestra non ci sta tutta, si vedono il campo e i pulsanti, che stanno in fondo.
    const shown = Keyboard.addListener("keyboardDidShow", () => scroll.current?.scrollToEnd({ animated: true }));
    return () => { show.remove(); hide.remove(); shown.remove(); };
  }, []);
  const insets = useSafeAreaInsets();
  const alert = variant === "alert";
  return (
    <Modal transparent visible={mounted} animationType="none" onRequestClose={onClose}>
      {/* Il velo copre il viewport, non la barra di stato. */}
      <View style={{ position: "absolute", top: insets.top, left: 0, right: 0, bottom: 0 }}>
        <Overlay closing={closing} onPress={alert ? undefined : onClose} />
      </View>
      {/* Centrato nel viewport della web: sotto la barra di stato e sopra home indicator o tastiera. */}
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ flex: 1 }}>
        <View
          pointerEvents="box-none"
          style={{
            flex: 1, justifyContent: "center", paddingHorizontal: 16, paddingTop: insets.top + 16,
            paddingBottom: (keyboard ? 0 : insets.bottom) + 16,
          }}
        >
          <Animated.View
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
            style={[
              {
                maxHeight: "100%", flexShrink: 1, backgroundColor: t.popover, borderRadius: tokens.radius.xl,
                overflow: "hidden", boxShadow: ring(alpha(t.foreground, 0.1)),
              },
              closing ? POPUP_OUT : POPUP_IN,
            ]}
          >
            <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16 }}>
              <View style={{ gap: alert ? 6 : 8, alignItems: alert ? "center" : "stretch" }}>
                <Txt
                  weight="medium" accessibilityRole="header"
                  style={{ color: t.popoverForeground, textAlign: alert ? "center" : "left", lineHeight: alert ? 24 : 16 }}
                >
                  {title}
                </Txt>
                {description ? (
                  <Txt size="sm" tone="muted" style={{ textAlign: alert ? "center" : "left" }}>
                    {description}
                  </Txt>
                ) : null}
              </View>
              {children}
            </ScrollView>
            {alert ? null : (
              <Button
                variant="ghost" size="icon" icon="x" accessibilityLabel="Chiudi" onPress={onClose}
                style={{ position: "absolute", top: 8, right: 8, width: 44, height: 44 }}
              />
            )}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** DialogFooter: bg-muted/50, border-t, p-4, -mx-4 -mb-4, colonna invertita con gap-2. */
export function DialogFooter({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        marginHorizontal: -16, marginBottom: -16, padding: 16, gap: 8, flexDirection: "column-reverse",
        backgroundColor: alpha(t.soft, 0.5), borderTopWidth: 1, borderTopColor: t.border,
      }}
    >
      {children}
    </View>
  );
}

/**
 * Annulla (outline) sotto, azione sopra, entrambi h-11 a tutta larghezza, come la web.
 * `cancelDisabled`: `AlertDialogCancel disabled` durante l'attesa (opacità .5), come DeleteAccountDialog.
 */
export function DialogActions({
  cancel = "Annulla", confirm, kind = "primary", busy, disabled, cancelDisabled, onCancel, onConfirm,
}: {
  cancel?: string; confirm: string; kind?: "primary" | "danger"; busy?: boolean; disabled?: boolean;
  cancelDisabled?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <DialogFooter>
      <Button variant="outline" style={{ height: 44 }} disabled={cancelDisabled} onPress={onCancel}>{cancel}</Button>
      <Button
        variant={kind === "danger" ? "destructive" : "default"} style={{ height: 44 }}
        busy={busy} disabled={disabled} onPress={onConfirm}
      >
        {confirm}
      </Button>
    </DialogFooter>
  );
}
