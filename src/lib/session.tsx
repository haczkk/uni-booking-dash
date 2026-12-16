import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { API_BASE, type SessionUser } from "./api";

const KEY = "pup_user";

interface Ctx {
  user: SessionUser | null;
  ready: boolean;
  signIn: (u: SessionUser) => void;
  signOut: () => void;
}

const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  const signOut = () => {
    sessionStorage.removeItem(KEY);
    setUser(null);
  };

  const signIn = (u: SessionUser) => {
    sessionStorage.setItem(KEY, JSON.stringify(u));
    setUser(u);
  };

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // Only restore session if a valid signed token is present
        if (parsed && parsed.token) {
          setUser(parsed);
        } else {
          sessionStorage.removeItem(KEY);
        }
      }
    } catch {}
    setReady(true);
  }, []);

  // Listen for 401 unauthorized events from api.ts
  useEffect(() => {
    const onUnauthorized = () => {
      signOut();
      toast.error("Your session has expired or access was revoked. Please sign in again.");
    };
    window.addEventListener("pup-unauthorized", onUnauthorized);
    return () => window.removeEventListener("pup-unauthorized", onUnauthorized);
  }, []);

  // Real-Time Session Status Poller (Every 5 seconds)
  useEffect(() => {
    if (!user?.id || !user?.token) return;

    const checkSession = async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/verify-session`, {
          headers: {
            Authorization: `Bearer ${user.token}`,
          },
        });

        // 401 means token is invalid/expired OR account was deactivated/deleted in backend
        if (res.status === 401) {
          signOut();
          toast.error(
            "Your session ended or your account was deactivated by the Super Administrator.",
          );
          window.location.reload();
          return;
        }

        if (!res.ok) return;
        const data = await res.json();

        if (!data.exists || !data.active) {
          signOut();
          toast.error("Your account has been deactivated or removed.");
          window.location.reload();
        }
      } catch (err) {
        // Ignore temporary network disconnects
      }
    };

    const timer = setInterval(checkSession, 5000);
    return () => clearInterval(timer);
  }, [user?.id, user?.token]);

  return (
    <SessionContext.Provider
      value={{
        user,
        ready,
        signIn,
        signOut,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const c = useContext(SessionContext);
  if (!c) throw new Error("useSession outside provider");
  return c;
}

export function usePolling(fn: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    fn();
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
