"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Coffee,
  ChefHat,
  BarChart3,
  ChevronDown,
  User,
  LogOut,
} from "lucide-react";
import { useKovaStore } from "@/features/pos/hooks/use-kova-store";

export type WorkspaceId = "pos" | "kitchen" | "dashboard";

interface WorkspaceDropdownProps {
  activeWorkspace: WorkspaceId;
}

const WORKSPACE_ITEMS: Array<{
  id: WorkspaceId;
  label: string;
  href: string;
  icon: typeof Coffee;
}> = [
  { id: "pos", label: "Point of Sale", href: "/pos", icon: Coffee },
  { id: "kitchen", label: "Kitchen", href: "/kitchen", icon: ChefHat },
  { id: "dashboard", label: "Management", href: "/dashboard", icon: BarChart3 },
];

/** Discreet account and workspace switcher shared across dedicated operational screens. */
export function WorkspaceDropdown({ activeWorkspace }: WorkspaceDropdownProps) {
  const { currentUser } = useKovaStore();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // Reload clears client state even on network hiccup
    }
    window.location.reload();
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title={currentUser?.email || "Account & Workspaces"}
        className="flex items-center gap-1.5 p-1.5 rounded-xl border border-[#E8E2D9] bg-[#FAF9F6] hover:bg-[#F2EEE9] text-[#716B63] hover:text-[#29241F] transition-colors focus:outline-none focus:ring-2 focus:ring-[#76513B]/20 cursor-pointer"
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-label="Account and workspace options"
      >
        <div className="w-6 h-6 rounded-lg bg-[#76513B] text-white flex items-center justify-center">
          <User className="w-3.5 h-3.5" />
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#716B63] transition-transform duration-150 motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full mt-2 w-52 bg-white rounded-xl shadow-lg border border-[#E8E2D9] py-1.5 z-50 origin-top-right transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] animate-in fade-in zoom-in-95 motion-reduce:animate-none"
          role="menu"
        >
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#A0988E]">
            Switch workspace
          </div>

          {WORKSPACE_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeWorkspace;
            return (
              <Link
                key={item.id}
                href={item.href}
                prefetch={true}
                onClick={() => setIsOpen(false)}
                className={`flex items-center justify-between px-3 py-1.5 text-xs font-medium hover:bg-[#F7F5F0] rounded-lg mx-1 transition-colors ${
                  isActive ? "text-[#29241F]" : "text-[#716B63] hover:text-[#29241F]"
                }`}
                role="menuitem"
              >
                <span className="flex items-center gap-2">
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      isActive ? "text-[#76513B]" : "text-[#716B63]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {isActive && <span className="w-1.5 h-1.5 rounded-full bg-[#326B53]" />}
              </Link>
            );
          })}

          <div className="my-1 border-t border-[#F2EEE9]" />

          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              void handleLogout();
            }}
            className="w-[calc(100%-0.5rem)] flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#716B63] hover:text-[#B3423E] hover:bg-[#FFF5F5] rounded-lg mx-1 transition-colors cursor-pointer text-left"
            role="menuitem"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}
