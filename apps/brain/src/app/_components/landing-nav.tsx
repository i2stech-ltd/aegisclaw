"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import { ThemeToggle } from "~/components/core/theme-toggle";
import { AegisBrand } from "./aegis-brand";

const NAV_LINKS = [
  { label: "Platform", href: "/#platform", index: "01" },
  { label: "Custody", href: "/#custody", index: "02" },
  { label: "Integrations", href: "/#integrations", index: "03" },
  { label: "Workflows", href: "/#workflows", index: "04" },
] as const;

export function LandingNav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-line bg-background">
      <div className="absolute inset-x-0 top-0 h-px w-16 bg-signal" aria-hidden="true" />
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <AegisBrand size="md" logoLink="/" />

        <nav className="hidden items-center gap-7 xl:flex" aria-label="Primary">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="group font-mono text-[10px] tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
            >
              <span className="mr-1.5 text-faint group-hover:text-signal">
                {item.index}
              </span>
              {item.label.toUpperCase()}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle className="size-9 rounded-none border border-line text-muted-foreground hover:border-line-strong hover:text-foreground" />
          <Button
            asChild
            size="sm"
            className="aegis-clip-sm h-9 bg-signal px-4 font-mono text-[10px] font-bold tracking-[0.14em] text-primary-foreground hover:bg-signal-hover sm:px-5"
          >
            <Link href="/login">
              LAUNCH CONSOLE
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      <nav
        aria-label="Section navigation"
        className="flex h-11 items-stretch border-t border-line bg-panel/80 xl:hidden"
      >
        <div className="mx-auto flex w-full max-w-7xl items-stretch overflow-x-auto px-4 sm:px-6 lg:px-8">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="group flex shrink-0 items-center gap-1.5 border-r border-line px-2.5 font-mono text-[10px] tracking-[0.12em] text-muted-foreground transition-colors last:border-r-0 hover:bg-signal/5 hover:text-foreground focus-visible:bg-signal/10 focus-visible:text-signal sm:px-3 sm:tracking-[0.14em]"
            >
              <span className="hidden text-faint group-hover:text-signal sm:inline">
                {item.index}
              </span>
              {item.label.toUpperCase()}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
