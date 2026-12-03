import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Box,
  LockKeyhole,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { AnimateOnView } from "~/components/core/animate-on-view";
import { CustodyConsole } from "./custody-console";

const TRUST_STRIP = [
  { label: "OAUTH ONLY", icon: LockKeyhole },
  { label: "GUARDIAN-SIDE EXECUTION", icon: Box },
  { label: "FULL ACTION LOG", icon: ScrollText },
] as const;

const METRICS = [
  { value: "1000+", label: "OAUTH TOOLS" },
  { value: "0", label: "RAW KEYS HELD" },
  { value: "100%", label: "ACTIONS ATTESTED" },
] as const;

export function HeroSection() {
  return (
    <section
      id="platform"
      className="relative overflow-hidden border-b border-line px-4 pb-20 pt-32 sm:px-6 md:pb-28 md:pt-36 lg:px-8 lg:pb-36 lg:pt-44"
    >
      <div className="aegis-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 55% at 82% 38%, color-mix(in srgb, var(--signal) 10%, transparent), transparent 70%)",
        }}
        aria-hidden="true"
      />
      <div
        className="aegis-scanlines pointer-events-none absolute inset-0 opacity-20"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-px bg-line-strong"
        aria-hidden="true"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
        <AnimateOnView
          className="flex flex-col items-start gap-6"
          duration={0.65}
        >
          <div className="flex items-center gap-2.5 font-mono text-[10px] font-medium tracking-[0.18em] text-signal sm:text-[11px]">
            <span className="size-1.5 bg-signal" aria-hidden="true" />
            AUTONOMOUS AGENT // ZERO CREDENTIAL CUSTODY
          </div>

          <AnimateOnView as="h1" delay={0.08} className="text-balance">
            <span className="block text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.065em] text-foreground sm:text-6xl md:text-7xl lg:text-[4.6rem] xl:text-[5.2rem]">
              Your AI works while you sleep.
            </span>
            <span className="mt-2 block text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.065em] text-signal sm:text-6xl md:text-7xl lg:text-[4.6rem] xl:text-[5.2rem]">
              Your secrets never leave.
            </span>
          </AnimateOnView>

          <AnimateOnView
            as="p"
            delay={0.16}
            className="max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg"
          >
            AEGISCLAW runs 1000+ OAuth tools under Guardian-side execution. The
            Brain never holds a provider credential — Guardian enforces policy,
            approvals and a signed action ledger on every call.
          </AnimateOnView>

          <AnimateOnView className="flex flex-col gap-3 sm:flex-row sm:items-center" delay={0.22}>
            <Button
              asChild
              size="lg"
              className="aegis-clip-sm h-12 w-full bg-signal px-7 font-mono text-[11px] font-bold tracking-[0.16em] text-primary-foreground hover:bg-signal-hover sm:w-auto"
            >
              <Link href="/login">
                LAUNCH CONSOLE
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="aegis-clip-sm h-12 w-full border-line-strong bg-transparent px-7 font-mono text-[11px] font-semibold tracking-[0.16em] text-foreground hover:border-signal hover:bg-signal/5 hover:text-signal sm:w-auto"
            >
              <Link href="/#custody">
                INSPECT THE BOUNDARY
                <ArrowDown className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </AnimateOnView>

          <AnimateOnView className="w-full" delay={0.3}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-5">
              {TRUST_STRIP.map(({ label, icon: Icon }) => (
                <div
                  key={label}
                  className="flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] text-muted-foreground"
                >
                  <Icon className="size-3.5 text-verified" aria-hidden="true" />
                  {label}
                </div>
              ))}
            </div>
          </AnimateOnView>

          <AnimateOnView className="hidden w-full md:block" delay={0.36}>
            <div className="mt-2 grid grid-cols-3 divide-x divide-line border-y border-line py-4">
              {METRICS.map((metric) => (
                <div key={metric.label} className="px-4 first:pl-0">
                  <div className="text-2xl font-bold tabular-nums tracking-tight text-foreground lg:text-3xl">
                    {metric.value}
                  </div>
                  <div className="mt-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
                    {metric.label}
                  </div>
                </div>
              ))}
            </div>
          </AnimateOnView>
        </AnimateOnView>

        <div className="relative flex justify-center lg:justify-end">
          <div
            className="pointer-events-none absolute -inset-6 hidden border border-line/60 lg:block"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-3 -top-3 hidden size-8 border-r-2 border-t-2 border-signal lg:block"
            aria-hidden="true"
          />
          <CustodyConsole />
          <div className="absolute -bottom-4 left-2 hidden items-center gap-2 border border-line bg-background px-3 py-2 font-mono text-[10px] tracking-[0.14em] text-muted-foreground lg:flex">
            <ShieldCheck className="size-3.5 text-verified" aria-hidden="true" />
            NO CREDENTIAL PATH EXISTS
          </div>
        </div>
      </div>
    </section>
  );
}
