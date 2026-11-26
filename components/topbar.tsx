"use client";

import {
  Building2,
  Bell,
  Command,
  HelpCircle,
  LogOut,
  Menu,
  Search,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/app/actions/auth";
import { getRoleLabel, type AppRole } from "@/lib/authorization.mjs";

type TopbarProps = {
  onMenuClick: () => void;
  role: AppRole;
  userName: string;
  pharmacyName: string;
  canSwitchPharmacy: boolean;
};

export function Topbar({
  onMenuClick,
  role,
  userName,
  pharmacyName,
  canSwitchPharmacy,
}: TopbarProps) {
  const initials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "U";

  return (
    <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-[#e8eeea] bg-white/95 px-4 backdrop-blur md:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          aria-label="Open navigation menu"
          className="md:hidden"
          onClick={onMenuClick}
          size="icon"
          variant="ghost"
        >
          <Menu className="size-5" />
        </Button>
        <div className="hidden h-10 w-[min(34vw,360px)] items-center gap-2 rounded-xl border border-[#e8eeea] bg-[#f8faf9] px-3 sm:flex">
          <Search className="size-4 shrink-0 text-[#94a198]" />
          <input
            aria-label="Search medicines, orders, and suppliers"
            className="min-w-0 flex-1 bg-transparent text-xs text-[#26372e] outline-none placeholder:text-[#9aa69f]"
            placeholder="Search medicines, orders..."
          />
          <span className="hidden items-center gap-1 rounded-md border border-[#e4e9e6] bg-white px-1.5 py-1 text-[10px] text-[#87948c] lg:flex">
            <Command className="size-3" /> K
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        {canSwitchPharmacy && (
          <Link
            aria-label="Switch pharmacy"
            className="rounded-lg px-2 py-2 text-[10px] font-semibold text-[#07875d] hover:bg-[#f1f5f2] lg:hidden"
            href="/select-pharmacy"
          >
            Switch
          </Link>
        )}
        <div className="hidden max-w-[190px] items-center gap-2 rounded-lg bg-[#f7faf8] px-2.5 py-2 lg:flex">
          <Building2 className="size-4 shrink-0 text-[#07875d]" />
          <span className="truncate text-xs font-medium text-[#536159]">{pharmacyName}</span>
          {canSwitchPharmacy && (
            <Link
              aria-label="Switch pharmacy"
              className="ml-1 shrink-0 text-[10px] font-semibold text-[#07875d] hover:underline"
              href="/select-pharmacy"
            >
              Switch
            </Link>
          )}
        </div>
        <Button aria-label="Help and support" className="hidden text-[#77847c] sm:inline-flex" size="icon" variant="ghost">
          <HelpCircle className="size-[18px]" />
        </Button>
        <Button aria-label="Notifications" className="relative text-[#77847c]" size="icon" variant="ghost">
          <Bell className="size-[18px]" />
          <span className="absolute right-[9px] top-[8px] size-2 rounded-full border-2 border-white bg-[#e16d58]" />
        </Button>
        <span className="mx-1 hidden h-8 w-px bg-[#e8eeea] sm:block" />
        <div className="flex items-center gap-2 rounded-xl px-1.5 py-1.5 text-left sm:px-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-[#e3f2e9] text-[11px] font-bold text-[#176a48]">
            {initials}
          </span>
          <span className="hidden sm:block">
            <span className="block max-w-[130px] truncate text-xs font-semibold text-[#2c3b32]">{userName}</span>
            <span className="mt-0.5 block text-[10px] text-[#859188]">{getRoleLabel(role)}</span>
          </span>
        </div>
        <form action={signOutAction}>
          <button
            aria-label="Sign out"
            className="flex size-10 items-center justify-center rounded-xl text-[#77847c] hover:bg-[#f1f5f2] hover:text-[#20372c]"
            title="Sign out"
            type="submit"
          >
            <LogOut className="size-[17px]" />
          </button>
        </form>
      </div>
    </header>
  );
}
