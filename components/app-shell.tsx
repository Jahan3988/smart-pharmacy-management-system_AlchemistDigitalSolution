"use client";

import { useState } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { Topbar } from "@/components/topbar";
import type { AppRole } from "@/lib/authorization.mjs";

export function AppShell({
  children,
  role,
  userName,
  pharmacyName,
  canSwitchPharmacy,
}: Readonly<{
  children: React.ReactNode;
  role: AppRole;
  userName: string;
  pharmacyName: string;
  canSwitchPharmacy: boolean;
}>) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen">
      <AppSidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        role={role}
        userName={userName}
      />
      <div className="min-h-screen md:pl-[260px]">
        <Topbar
          onMenuClick={() => setMobileOpen(true)}
          role={role}
          userName={userName}
          pharmacyName={pharmacyName}
          canSwitchPharmacy={canSwitchPharmacy}
        />
        {children}
      </div>
    </div>
  );
}
