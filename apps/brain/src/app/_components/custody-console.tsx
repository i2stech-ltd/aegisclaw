import { Check, Fingerprint, KeyRound, LockKeyhole, ShieldCheck, Terminal } from "lucide-react";
import { AegisShield } from "./aegis-shield";

const STEPS = [
  { index: "00", label: "PROMPT", detail: "Operator instruction · no secrets attached", delay: 0.45 },
  { index: "01", label: "BRAIN", detail: "Scoped session token only", delay: 0.75 },
  { index: "02", label: "GUARDIAN", detail: "Policy · approval · signature", delay: 1.05 },
  { index: "03", label: "PROVIDER TOOL", detail: "OAuth grant · Guardian-side execution", delay: 1.35 },
  { index: "04", label: "LEDGER", detail: "Signed, immutable action record", delay: 1.65 },
] as const;

export function CustodyConsole() {
  return (
    <div
      className="w-full max-w-[520px]"
      style={{ animation: "fade-in-right 0.8s ease-out 0.35s both" }}
    >
      <div className="aegis-clip border border-line bg-panel-raised shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between border-b border-line bg-panel px-4 py-3">
          <div className="flex items-center gap-2.5">
            <AegisShield size={20} />
            <span className="font-mono text-[10px] font-semibold tracking-[0.18em] text-foreground">
              CUSTODY_CHAIN
            </span>
            <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
              / LIVE
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-verified">
            <span
              className="size-1.5 bg-verified"
              style={{ animation: "telemetry-blink 1.8s ease-in-out infinite" }}
              aria-hidden="true"
            />
            STREAMING
          </div>
        </div>

        <div className="border-b border-line px-4 py-3">
          <div className="mb-1.5 flex items-center gap-2 font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
            <Terminal className="size-3" aria-hidden="true" />
            MISSION BRIEF
          </div>
          <p className="font-mono text-[11px] leading-relaxed text-muted-foreground sm:text-xs">
            <span className="text-signal">&gt;</span> triage inbox, draft replies,
            log outcomes to Notion
          </p>
        </div>

        <div className="relative px-4 py-5 sm:px-5">
          <div className="aegis-scanlines pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />

          <ol className="relative">
            <div
              className="aegis-flow-line pointer-events-none absolute bottom-4 left-[11px] top-4 w-[2px]"
              style={{ animation: "custody-flow 8s linear infinite" }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute left-[9px] z-10 h-10 w-[6px] bg-signal/80"
              style={{ animation: "custody-sweep 5s ease-in-out infinite" }}
              aria-hidden="true"
            />

            {STEPS.map((step, i) => (
              <li
                key={step.index}
                className="relative flex gap-3 pb-5 pl-8 last:pb-0"
                style={{ animation: `custody-node-in 0.45s ease-out ${step.delay}s both` }}
              >
                <span
                  className={`absolute left-0 top-0.5 flex size-6 items-center justify-center border font-mono text-[9px] ${
                    i === 2
                      ? "border-signal bg-signal/15 text-signal"
                      : i === 4
                        ? "border-verified bg-verified/10 text-verified"
                        : "border-line-strong bg-panel text-muted-foreground"
                  }`}
                  aria-hidden="true"
                >
                  {i === 2 ? (
                    <ShieldCheck className="size-3.5" />
                  ) : i === 4 ? (
                    <Check className="size-3.5" />
                  ) : i === 1 ? (
                    <Fingerprint className="size-3.5" />
                  ) : i === 3 ? (
                    <KeyRound className="size-3.5" />
                  ) : (
                    step.index
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono text-[11px] font-semibold tracking-[0.16em] ${
                        i === 2
                          ? "text-signal"
                          : i === 4
                            ? "text-verified"
                            : "text-foreground"
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {step.index}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
                    {step.detail}
                  </p>

                  {i === 1 && (
                    <div className="mt-2 inline-flex items-center gap-1.5 border border-warning-signal/40 bg-warning-signal/5 px-2 py-1 font-mono text-[10px] tracking-[0.1em] text-warning-signal">
                      <LockKeyhole className="size-3" aria-hidden="true" />
                      RAW CREDENTIALS: DENIED
                    </div>
                  )}

                  {i === 2 && (
                    <div
                      className="mt-2 border border-signal/40 bg-signal/5 p-2.5"
                      style={{ animation: "signal-pulse 3.2s ease-in-out infinite" }}
                    >
                      <div className="grid grid-cols-3 gap-2 font-mono text-[10px] tracking-[0.08em]">
                        <span className="text-verified">POLICY PASS</span>
                        <span className="text-verified">APPROVED</span>
                        <span className="text-verified">SIGNED</span>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-signal/25 pt-2 font-mono text-[10px] text-muted-foreground">
                        <span>GATE LATENCY</span>
                        <span className="tabular-nums text-foreground">42ms</span>
                      </div>
                    </div>
                  )}

                  {i === 4 && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span
                        className="border border-verified px-2 py-1 font-mono text-[10px] font-bold tracking-[0.22em] text-verified"
                        style={{ animation: "stamp-in 0.5s ease-out 2.05s both" }}
                      >
                        VERIFIED
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                        0x8f2a…c91d
                      </span>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="grid grid-cols-3 divide-x divide-line border-t border-line bg-panel font-mono">
          <div className="px-3 py-2.5">
            <div className="text-[10px] tracking-[0.16em] text-muted-foreground">TOOLS USED</div>
            <div className="mt-1 text-xs font-semibold tabular-nums text-foreground">03</div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10px] tracking-[0.16em] text-muted-foreground">KEYS EXPOSED</div>
            <div className="mt-1 text-xs font-semibold tabular-nums text-verified">00</div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10px] tracking-[0.16em] text-muted-foreground">LEDGER ENTRIES</div>
            <div className="mt-1 text-xs font-semibold tabular-nums text-foreground">04</div>
          </div>
        </div>
      </div>
    </div>
  );
}
