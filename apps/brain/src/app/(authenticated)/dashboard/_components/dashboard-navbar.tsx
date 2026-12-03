"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  ClipboardCheck,
  LogOut,
  MessageCircle,
  PanelRight,
  Puzzle,
  Settings,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import Link from "next/link";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { ThemeToggle } from "~/components/core/theme-toggle";
import { AegisBrand } from "~/app/_components/aegis-brand";
import { authClient } from "~/clients/auth/react";
import { NavbarTrustIndicator } from "./navbar-trust-indicator";
import { useTerminalStore } from "./terminal-store";
import { trpc } from "~/clients/trpc";

export function DashboardNavbar() {
  const pathname = usePathname();
  const isChat = pathname === "/dashboard";
  const isSettings = pathname.startsWith("/dashboard/settings");
  const isToolkits = pathname.startsWith("/dashboard/toolkits");
  const isApprovals = pathname.startsWith("/dashboard/approvals");
  const { data: approvalCount } = trpc.trust.pendingApprovalCount.useQuery(
    undefined,
    { refetchOnMount: "always", refetchInterval: 30_000 },
  );
  const pendingCount = approvalCount?.count ?? 0;
  const terminalOpen = useTerminalStore((s) => s.terminalOpen);
  const setTerminalOpen = useTerminalStore((s) => s.setTerminalOpen);
  const router = useRouter();
  const handleToggleTerminal = () => {
    setTerminalOpen(!terminalOpen);
  };

  const handleLogout = async () => {
    await authClient.signOut();
    router.push("/login");
  };

  return (
    <header className="border-border bg-background/95 flex h-14 shrink-0 items-center justify-between border-b px-2 backdrop-blur sm:px-4">
      <div className="flex items-center gap-2 sm:gap-4">
        <AegisBrand size="sm" logoLink="/dashboard" />
        <NavbarTrustIndicator />
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Link href="/dashboard">
              <Button
                variant="ghost"
                size="icon"
                className={`h-8 w-8 sm:h-9 sm:w-9 ${isChat ? "bg-accent" : ""}`}
              >
                <MessageCircle className="h-4 w-4" />
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent>Chat</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Link href="/dashboard/toolkits">
              <Button
                variant="ghost"
                size="icon"
                className={`h-8 w-8 sm:h-9 sm:w-9 ${isToolkits ? "bg-accent" : ""}`}
              >
                <Puzzle className="h-4 w-4" />
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent>Toolkits</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Link href="/dashboard/approvals">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Approvals"
                className={`relative h-8 w-8 sm:h-9 sm:w-9 ${isApprovals ? "bg-accent" : ""}`}
              >
                <ClipboardCheck className="h-4 w-4" />
                {pendingCount > 0 && (
                  <span className="aegis-clip-sm border border-line bg-panel text-signal absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center px-1 font-mono text-[9px] font-bold leading-none">
                    {pendingCount > 99 ? "99+" : pendingCount}
                  </span>
                )}
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent>
            {pendingCount > 0 ? `Approvals · ${pendingCount} pending` : "Approvals"}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Link href="/dashboard/settings">
              <Button
                variant="ghost"
                size="icon"
                className={`h-8 w-8 sm:h-9 sm:w-9 ${isSettings ? "bg-accent" : ""}`}
              >
                <Settings className="h-4 w-4" />
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent>Settings</TooltipContent>
        </Tooltip>

        {isChat && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`hidden h-8 w-8 sm:h-9 sm:w-9 md:inline-flex ${terminalOpen ? "bg-accent" : ""}`}
                onClick={handleToggleTerminal}
              >
                <PanelRight className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {terminalOpen ? "Hide" : "Show"} Terminal
            </TooltipContent>
          </Tooltip>
        )}

        <div className="hidden sm:block">
          <Tooltip>
            <TooltipTrigger asChild>
              <ThemeToggle />
            </TooltipTrigger>
            <TooltipContent>Toggle theme</TooltipContent>
          </Tooltip>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 sm:h-9 sm:w-9"
              onClick={() => handleLogout()}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Logout</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
