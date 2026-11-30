"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { KeyRound, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";

interface UserProfile {
  id: string;
  email: string;
  role: string;
}

export function AuthBanner({ onAuthChange }: { onAuthChange?: () => void }) {
  const { setCurrentUser } = useKovaStore();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessCode, setAccessCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const isCheckedRef = useRef(false);

  // Check current session
  const checkSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.user) {
          setUser(json.data.user);
          setCurrentUser(json.data.user);
          setIsChecking(false);
          return;
        }
      }
    } catch {}
    setUser(null);
    setCurrentUser(null);
    setIsChecking(false);
  }, [setCurrentUser]);

  useEffect(() => {
    if (!isCheckedRef.current) {
      isCheckedRef.current = true;
      void checkSession();
    }
  }, [checkSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessCode.trim()) {
      setErrorMsg("Please enter an access code");
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ accessCode: accessCode.trim() }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setUser(json.data.user);
        setCurrentUser(json.data.user);
        setAccessCode("");
        onAuthChange?.();
      } else {
        setErrorMsg(json.error?.message || "Invalid demo access code");
      }
    } catch {
      setErrorMsg("Connection error. Ensure server is running.");
    } finally {
      setIsLoading(false);
    }
  };

  if (isChecking || user) {
    return null;
  }

  return (
    <div className="bg-[#FFF9F2] border-b border-[#A15D16]/30 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[#29241F]">
      <div className="flex items-center gap-2">
        <KeyRound className="w-4 h-4 text-[#A15D16] shrink-0" />
        <div>
          <span className="font-bold text-[#A15D16]">Demo Access Required:</span>{" "}
          <span className="text-[#716B63]">
            Enter your evaluation access code to unlock live backend orders, inventory & analytics.
          </span>
        </div>
      </div>

      <form onSubmit={handleLogin} className="flex items-center gap-2 shrink-0">
        <input
          type="text"
          placeholder="Enter demo access code"
          value={accessCode}
          onChange={(e) => setAccessCode(e.target.value)}
          className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E8E2D9] bg-white text-[#29241F] placeholder-[#A0988E] focus:outline-none focus:border-[#76513B] w-48 font-mono"
        />
        <button
          type="submit"
          disabled={isLoading}
          className="bg-[#76513B] hover:bg-[#5E3F2D] disabled:opacity-50 text-white px-3 py-1.5 rounded-lg font-semibold text-xs flex items-center gap-1 shadow-xs transition-all active:scale-[0.99]"
        >
          {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          <span>Authorize</span>
        </button>
      </form>

      {errorMsg && (
        <div className="w-full text-[11px] text-[#B3423E] font-medium flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
