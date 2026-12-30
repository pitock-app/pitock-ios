import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

/** Apertura da pitock://auth/callback?code=… dopo la conferma dell'email. Come la web: nessuna UI, fallimento → /login, o Dashboard se la sessione c'è già. */
export default function AuthCallback() {
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const used = useRef(false); // il codice vale una volta sola

  useEffect(() => {
    if (used.current) return;
    used.current = true;
    void (async () => {
      const ok =
        typeof code === "string" && !(await supabase.auth.exchangeCodeForSession(code)).error;
      // Link riusato da utente già entrato: /login è protetta e si resterebbe sulla pagina vuota.
      // La web lì rimanda alla Dashboard (proxy.ts).
      const signedIn = ok || (await supabase.auth.getSession()).data.session !== null;
      router.replace(signedIn ? "/" : "/login");
    })();
  }, [code, router]);

  return null;
}
