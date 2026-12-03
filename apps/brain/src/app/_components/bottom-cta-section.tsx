import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "~/components/ui/button";
import { AnimateOnView } from "~/components/core/animate-on-view";

export function BottomCtaSection() {
  return (
    <section id="initialize" className="relative overflow-hidden px-4 py-20 sm:px-6 md:py-32 lg:px-8">
      <div className="aegis-grid pointer-events-none absolute inset-0 opacity-30" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 70% at 50% 100%, color-mix(in srgb, var(--signal) 12%, transparent), transparent 72%)",
        }}
        aria-hidden="true"
      />

      <AnimateOnView className="relative mx-auto max-w-4xl" margin="-60px">
        <div className="aegis-clip relative border border-line-strong bg-panel/90 px-6 py-12 text-center sm:px-12 md:py-20">
          <div
            className="absolute left-0 top-0 h-1 w-24 bg-signal"
            aria-hidden="true"
          />
          <div className="mb-5 font-mono text-[10px] tracking-[0.22em] text-signal">
            07 / INITIALIZE
          </div>
          <h2 className="text-balance text-3xl font-extrabold leading-[1.02] tracking-[-0.055em] text-foreground sm:text-5xl md:text-6xl">
            Initialize your agent.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
            Custody starts at boot. Connect OAuth tools, define policy, and let
            the signed ledger do the talking.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              className="aegis-clip-sm h-12 w-full bg-signal px-8 font-mono text-[11px] font-bold tracking-[0.16em] text-primary-foreground hover:bg-signal-hover sm:w-auto"
            >
              <Link href="/login">
                LAUNCH CONSOLE
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Link
              href="/#custody"
              className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground underline decoration-line-strong underline-offset-4 transition-colors hover:text-signal"
            >
              READ THE CUSTODY MODEL
            </Link>
          </div>
          <div className="mt-10 flex items-center justify-center gap-2 border-t border-line pt-6 font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-verified" aria-hidden="true" />
            GUARDIAN-ENFORCED BY DEFAULT · NO CREDENTIAL HANDOFF
          </div>
        </div>
      </AnimateOnView>
    </section>
  );
}
