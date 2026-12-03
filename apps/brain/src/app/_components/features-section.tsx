import {
  ArrowRight,
  Ban,
  BrainCircuit,
  Check,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { AnimateOnView } from "~/components/core/animate-on-view";

const BRAIN_ITEMS = [
  { icon: Fingerprint, label: "Scoped session token", detail: "Time-boxed, capability-limited" },
  { icon: BrainCircuit, label: "Conversation context", detail: "Prompts, plans and tool metadata" },
  { icon: ArrowRight, label: "Signed requests", detail: "Outbound only, never raw grants" },
] as const;

const GUARDIAN_ITEMS = [
  { icon: KeyRound, label: "Provider credentials", detail: "Held outside the agent process" },
  { icon: ShieldCheck, label: "Policy + approvals", detail: "Deterministic enforcement per call" },
  { icon: LockKeyhole, label: "Guardian-side execution", detail: "Isolated provider execution" },
  { icon: ScrollText, label: "Signed action ledger", detail: "Every tool call is attributable" },
] as const;

const HANDOFF = ["REQUEST", "POLICY", "EXECUTE", "ATTEST"] as const;

export function FeaturesSection() {
  return (
    <section
      id="custody"
      className="relative border-b border-line px-4 py-20 sm:px-6 md:py-28 lg:px-8 lg:py-36"
    >
      <div className="mx-auto max-w-7xl">
        <AnimateOnView className="max-w-3xl">
          <div className="mb-4 flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-signal">
            <span>02 / CUSTODY BOUNDARY</span>
            <span className="h-px w-12 bg-line-strong" aria-hidden="true" />
          </div>
          <h2 className="text-balance text-3xl font-extrabold leading-[1.05] tracking-[-0.05em] text-foreground sm:text-4xl md:text-5xl">
            Two processes. One hard boundary.
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            The Brain reasons and plans. Guardian owns the keys and the
            consequences. Neither can cross into the other&apos;s custody — the
            handoff is the only path to a provider.
          </p>
        </AnimateOnView>

        <div className="mt-12 grid gap-4 lg:mt-16 lg:grid-cols-[1fr_auto_1fr] lg:gap-0">
          <AnimateOnView className="h-full" delay={0.1} margin="-60px">
            <div className="aegis-clip flex h-full flex-col border border-line bg-panel">
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div className="flex items-center gap-3">
                  <BrainCircuit className="size-5 text-muted-foreground" aria-hidden="true" />
                  <div>
                    <div className="font-mono text-xs font-bold tracking-[0.18em] text-foreground">
                      BRAIN
                    </div>
                    <div className="mt-1 font-mono text-[10px] tracking-widest text-muted-foreground">
                      REASONING PROCESS
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10px] tracking-widest text-muted-foreground">
                  NODE_01
                </span>
              </div>

              <ul className="flex-1 divide-y divide-line">
                {BRAIN_ITEMS.map(({ icon: Icon, label, detail }) => (
                  <li key={label} className="flex items-start gap-3 px-5 py-4">
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-medium text-foreground">{label}</div>
                      <div className="mt-1 font-mono text-[10px] tracking-wide text-faint">
                        {detail}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="m-4 flex items-center gap-2 border border-warning-signal/40 bg-warning-signal/5 px-3 py-2.5 font-mono text-[10px] tracking-[0.12em] text-warning-signal">
                <Ban className="size-3.5 shrink-0" aria-hidden="true" />
                RAW PROVIDER KEYS: NEVER IN THIS PROCESS
              </div>
            </div>
          </AnimateOnView>

          <div className="relative flex items-center justify-center py-2 lg:w-28">
            <div className="hidden h-full w-px bg-line-strong lg:block" aria-hidden="true" />
            <div className="relative z-10 flex items-center gap-2 bg-background px-2 py-2 lg:flex-col lg:px-1">
              <span className="font-mono text-[10px] tracking-[0.14em] text-signal">
                HANDOFF
              </span>
              <ArrowRight className="size-4 rotate-90 text-signal lg:rotate-0" aria-hidden="true" />
              <span className="hidden font-mono text-[10px] tracking-[0.1em] text-muted-foreground lg:block">
                NO BYPASS
              </span>
            </div>
          </div>

          <AnimateOnView className="h-full" delay={0.2} margin="-60px">
            <div className="aegis-clip flex h-full flex-col border border-signal/50 bg-panel-raised">
              <div className="flex items-center justify-between border-b border-signal/30 bg-signal/5 px-5 py-4">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="size-5 text-signal" aria-hidden="true" />
                  <div>
                    <div className="font-mono text-xs font-bold tracking-[0.18em] text-signal">
                      GUARDIAN
                    </div>
                    <div className="mt-1 font-mono text-[10px] tracking-widest text-muted-foreground">
                      ENFORCEMENT PROCESS
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10px] tracking-widest text-muted-foreground">
                  NODE_02
                </span>
              </div>

              <ul className="flex-1 divide-y divide-line">
                {GUARDIAN_ITEMS.map(({ icon: Icon, label, detail }) => (
                  <li key={label} className="flex items-start gap-3 px-5 py-4">
                    <Icon className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-medium text-foreground">{label}</div>
                      <div className="mt-1 font-mono text-[10px] tracking-wide text-faint">
                        {detail}
                      </div>
                    </div>
                    <Check className="ml-auto mt-0.5 size-3.5 shrink-0 text-verified" aria-hidden="true" />
                  </li>
                ))}
              </ul>

              <div className="m-4 flex items-center gap-2 border border-verified/40 bg-verified/5 px-3 py-2.5 font-mono text-[10px] tracking-[0.12em] text-verified">
                <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                EVERY CALL SIGNED AND ATTESTED
              </div>
            </div>
          </AnimateOnView>
        </div>

        <AnimateOnView className="mt-8" delay={0.25} margin="-60px">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-line py-4 font-mono text-[10px] tracking-[0.14em] text-muted-foreground sm:gap-x-5">
            <span className="text-muted-foreground">HANDOFF SEQUENCE</span>
            {HANDOFF.map((step, i) => (
              <span key={step} className="flex items-center gap-3">
                <span className="text-muted-foreground">{step}</span>
                {i < HANDOFF.length - 1 && (
                  <ArrowRight className="size-3 text-signal/60" aria-hidden="true" />
                )}
              </span>
            ))}
          </div>
        </AnimateOnView>
      </div>
    </section>
  );
}
