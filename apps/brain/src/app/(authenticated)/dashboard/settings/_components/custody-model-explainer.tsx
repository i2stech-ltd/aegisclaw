import { BrainCircuit, KeyRound, ScrollText, ShieldCheck } from "lucide-react";

const FACTS = [
  {
    icon: BrainCircuit,
    label: "BRAIN",
    text: "Holds one scoped session token. Provider credentials never enter this process.",
  },
  {
    icon: KeyRound,
    label: "GUARDIAN CREDENTIALS",
    text: "Provider credentials are held by Guardian and never issued to the agent.",
  },
  {
    icon: ShieldCheck,
    label: "SIGNED ACTIONS",
    text: "Guardian applies policy and approvals, then signs each authorized provider call.",
  },
  {
    icon: ScrollText,
    label: "AUDIT RECORD",
    text: "Guardian maintains the signed, hash-chained action ledger for gated calls.",
  },
] as const;

export function CustodyModelExplainer() {
  return (
    <section
      aria-labelledby="custody-model-heading"
      className="aegis-clip border border-line bg-panel"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2
          id="custody-model-heading"
          className="font-mono text-[11px] font-bold tracking-[0.16em] text-foreground"
        >
          CUSTODY MODEL
        </h2>
        <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
          AEGISCLAW
        </span>
      </div>
      <div className="divide-y divide-line">
        {FACTS.map(({ icon: Icon, label, text }) => (
          <div key={label} className="flex items-start gap-3 px-4 py-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
            <div>
              <div className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
                {label}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
