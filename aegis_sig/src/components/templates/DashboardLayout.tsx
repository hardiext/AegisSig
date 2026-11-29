
"use client";

import { useState } from "react";
import { AppSidebar } from "@/components/organisms/AppSidebar";
import { AppHeader } from "@/components/organisms/AppHeader";
import { WalletProvider } from "@/features/scanner/context/WalletProvider";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({
  children,
}: DashboardLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const closeMobileSidebar = () => {
    setMobileOpen(false);
  };

  return (
    <WalletProvider>
      <div className="min-h-screen bg-background">
        <AppSidebar
          mobileOpen={mobileOpen}
          onClose={closeMobileSidebar}
        />

        <div className="min-h-screen min-w-0 lg:pl-[248px]">
          <AppHeader
            onMenuClick={() => setMobileOpen(true)}
          />

          <main className="min-w-0 overflow-x-clip p-5 md:p-8">
            {children}
          </main>
        </div>
      </div>
    </WalletProvider>
  );
}
