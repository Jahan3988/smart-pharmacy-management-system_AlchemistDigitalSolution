"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  Boxes,
  BrainCircuit,
  ClipboardList,
  FileBarChart,
  LayoutDashboard,
  PackageSearch,
  Pill,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  canAccessPath,
  getRoleLabel,
  type AppRole,
} from "@/lib/authorization.mjs";

const navigation = [
  {
    label: "WORKSPACE",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      { label: "Categories", href: "/categories", icon: Boxes },
      { label: "Medicines", href: "/medicines", icon: Pill },
      { label: "Inventory", href: "/inventory", icon: PackageSearch },
    ],
  },
  {
    label: "PROCUREMENT",
    items: [
      { label: "Suppliers", href: "/suppliers", icon: Truck },
      { label: "Purchase orders", href: "/purchase-orders", icon: ClipboardList },
      { label: "AI invoice scanner", href: "/invoice-scanner", icon: BrainCircuit },
    ],
  },
  {
    label: "SALES & RETURNS",
    items: [
      { label: "POS / Sales", href: "/sales", icon: ShoppingCart },
      { label: "Customer receipts", href: "/receipts", icon: ReceiptText },
      { label: "Customer returns", href: "/customer-returns", icon: ArrowDownToLine },
      { label: "Supplier returns", href: "/supplier-returns", icon: ArrowUpFromLine },
    ],
  },
  {
    label: "INSIGHTS",
    items: [
      { label: "Alerts center", href: "/alerts", icon: Bell },
      { label: "Reports", href: "/reports", icon: FileBarChart },
    ],
  },
  {
    label: "ADMINISTRATION",
    items: [
      { label: "User management", href: "/user-management", icon: Users },
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
];

const navigationScrollStorageKey = "app-sidebar-scroll-position";

type AppSidebarProps = {
  mobileOpen: boolean;
  onClose: () => void;
  role: AppRole;
  userName: string;
};

export function AppSidebar({
  mobileOpen,
  onClose,
  role,
  userName,
}: AppSidebarProps) {
  const pathname = usePathname();
  const navigationRef = useRef<HTMLElement>(null);
  const visibleNavigation = navigation
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessPath(role, item.href)),
    }))
    .filter((group) => group.items.length > 0);
  useLayoutEffect(() => {
    const navigationElement = navigationRef.current;
    const savedScrollPosition = window.sessionStorage.getItem(
      navigationScrollStorageKey,
    );
    if (!navigationElement || savedScrollPosition === null) return;

    const scrollPosition = Number(savedScrollPosition);
    if (Number.isFinite(scrollPosition)) {
      navigationElement.scrollTop = scrollPosition;
    }
  }, []);
  const initials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "U";

  return (
    <>
      {mobileOpen && (
        <button
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-black/45 md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-[#12231d] text-white transition-transform duration-200 md:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        )}
      >
        <div className="flex h-[76px] items-center justify-between border-b border-white/[0.08] px-5">
          <Link className="flex items-center gap-3" href="/" onClick={onClose}>
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#0b9a6b] shadow-lg shadow-emerald-950/25">
              <Activity aria-hidden="true" className="size-5 text-white" strokeWidth={2.5} />
            </span>
            <span>
              <span className="block text-[15px] font-semibold tracking-[-0.03em]">Pak Pharmacy</span>
              <span className="mt-0.5 block text-[10px] font-medium tracking-[0.16em] text-[#91a79b]">
                PHARMACY OS
              </span>
            </span>
          </Link>
          <button
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-[#a6b6ad] hover:bg-white/10 md:hidden"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex-1 space-y-6 overflow-y-auto px-3 py-6"
          onScroll={(event) => {
            window.sessionStorage.setItem(
              navigationScrollStorageKey,
              String(event.currentTarget.scrollTop),
            );
          }}
          ref={navigationRef}
        >
          {visibleNavigation.map((group) => (
            <section key={group.label}>
              <h2 className="mb-2 px-3 text-[10px] font-semibold tracking-[0.13em] text-[#81968a]">
                {group.label}
              </h2>
              <ul className="space-y-1">
                {group.items.map(({ label, href, icon: Icon }) => {
                  const active = pathname === href;
                  return (
                    <li key={href}>
                      <Link
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group flex items-center gap-3 rounded-xl px-3 py-[10px] text-[13px] font-medium transition-colors",
                          active
                            ? "bg-[#0b805b] text-white shadow-sm shadow-black/10"
                            : "text-[#bdcbc2] hover:bg-white/[0.07] hover:text-white",
                        )}
                        href={href}
                        onClick={onClose}
                      >
                        <Icon className={cn("size-[17px]", active ? "text-white" : "text-[#91a79b] group-hover:text-white")} strokeWidth={1.8} />
                        <span>{label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        <div className="border-t border-white/[0.08] p-4">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#d5efe3] text-xs font-bold text-[#116543]">
              {initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-white">{userName}</span>
              <span className="mt-1 block truncate text-[10px] text-[#9aada2]">{getRoleLabel(role)}</span>
            </span>
            {role === "admin" && (
              <ShieldCheck aria-label="Administrator role" className="size-4 text-[#69c79e]" />
            )}
          </div>
          <p className="px-1 pt-3 text-[10px] text-[#82968b]">
            {role === "admin" ? "Administrator workspace" : "Sales counter workspace"}
          </p>
        </div>
      </aside>
    </>
  );
}
