import { AlertTriangle, Check, CircleX, Minus } from "lucide-react";
import { AnimateOnView } from "~/components/core/animate-on-view";

type Indicator = "lead" | "partial" | "gap" | "neutral";

interface ComparisonRow {
  category: string;
  aegisclaw: string;
  baseline: string;
  baselineIndicator: Indicator;
}

// Every AEGISCLAW cell below maps to a shipped capability in this repository.
const ROWS: ComparisonRow[] = [
  {
    category: "Credential custody",
    aegisclaw: "Provider credentials live only in Guardian; Brain holds one scoped token",
    baseline: "Provider key and user sessions live in the agent runtime",
    baselineIndicator: "gap",
  },
  {
    category: "Tool access",
    aegisclaw: "Brain sees tool names and metadata; Guardian compiles, authorizes and executes",
    baseline: "Agent calls the provider SDK directly with live tool handles",
    baselineIndicator: "gap",
  },
  {
    category: "Authorization",
    aegisclaw: "Risk class → policy ceiling → human approval → single-use signed capability",
    baseline: "Agent effectively self-authorizes after tool selection",
    baselineIndicator: "gap",
  },
  {
    category: "Action binding",
    aegisclaw: "Canonical intent hash binds approval to the exact arguments; payload swaps denied",
    baseline: "No cryptographic binding between approval and executed payload",
    baselineIndicator: "gap",
  },
  {
    category: "Injection defense",
    aegisclaw: "TrustBench 10/10 attacks blocked · approval_bypass_rate 0.00",
    baseline: "No executable attack corpus in the audited baseline",
    baselineIndicator: "gap",
  },
  {
    category: "Audit evidence",
    aegisclaw: "Hash-chained Merkle ledger, deterministic replay, file + HTTP anchoring",
    baseline: "Conversation/action log only",
    baselineIndicator: "gap",
  },
  {
    category: "Memory integrity",
    aegisclaw: "Signed provenance attestations; poisoned writes quarantined",
    baseline: "Unattributed vector memory writes",
    baselineIndicator: "gap",
  },
  {
    category: "Autonomy",
    aegisclaw: "Earned autonomy with auto-revocation; low-risk auto-allow, high-risk gated",
    baseline: "Static allow/deny behavior",
    baselineIndicator: "partial",
  },
  {
    category: "Role separation",
    aegisclaw: "Brain / approver / executor scopes; Brain self-approval returns 403",
    baseline: "One runtime carries reasoning and execution authority",
    baselineIndicator: "gap",
  },
  {
    category: "Policy ceilings",
    aegisclaw: "max_amount, target_domain and require_quorum signed into the capability",
    baseline: "Limits asserted in documentation, not enforced at execution",
    baselineIndicator: "gap",
  },
  {
    category: "Connection flow",
    aegisclaw: "Guardian issues the Connect Link; only a redirect URL reaches the Brain",
    baseline: "Agent runtime starts the provider OAuth/session flow itself",
    baselineIndicator: "gap",
  },
  {
    category: "Revocation",
    aegisclaw: "Revoke one scoped Brain token; provider keys stay sealed in Guardian",
    baseline: "Find and rotate credentials across local config files",
    baselineIndicator: "partial",
  },
  {
    category: "Provider coverage",
    aegisclaw: "Same 1,000+ managed OAuth tools, now behind the custody boundary",
    baseline: "Same tools, with direct runtime access",
    baselineIndicator: "partial",
  },
  {
    category: "Verification",
    aegisclaw: "79 unit tests, frozen cross-language vectors, live scoped-token proof",
    baseline: "No automated suite in the audited checkout",
    baselineIndicator: "gap",
  },
  {
    category: "Identity",
    aegisclaw: "AEGISCLAW by I2sltd.tech",
    baseline: "TrustClaw — upstream baseline",
    baselineIndicator: "neutral",
  },
];

function IndicatorIcon({ type }: { type: Indicator }) {
  if (type === "lead") {
    return <Check className="size-3.5 shrink-0 text-verified" aria-hidden="true" />;
  }
  if (type === "partial") {
    return (
      <AlertTriangle
        className="size-3.5 shrink-0 text-warning-signal"
        aria-hidden="true"
      />
    );
  }
  if (type === "gap") {
    return <CircleX className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />;
  }
  return <Minus className="size-3.5 shrink-0 text-faint" aria-hidden="true" />;
}

export function ComparisonSection() {
  return (
    <section
      id="comparison"
      className="border-b border-line px-4 py-20 sm:px-6 md:py-28 lg:px-8 lg:py-36"
    >
      <div className="mx-auto max-w-7xl">
        <AnimateOnView className="max-w-3xl">
          <div className="mb-4 flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-signal">
            <span>04 / LINEAGE COMPARISON</span>
            <span className="h-px w-12 bg-line-strong" aria-hidden="true" />
          </div>
          <h2 className="text-balance text-3xl font-extrabold leading-[1.05] tracking-[-0.05em] text-foreground sm:text-4xl md:text-5xl">
            Same agent lineage. Better in every detail.
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            AEGISCLAW keeps the agent ergonomics and the full provider catalog.
            What changes is where authority lives — and the proof that survives
            after the action runs.
          </p>
        </AnimateOnView>

        <div className="mt-10 flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-muted-foreground md:hidden">
          <span className="border border-line-strong px-1.5 py-0.5 text-signal" aria-hidden="true">
            →
          </span>
          SWIPE TO COMPARE · AEGISCLAW VS TRUSTCLAW
        </div>

        <AnimateOnView
          className="-mx-4 mt-2 md:mx-0 md:mt-14"
          delay={0.1}
          margin="-60px"
        >
          <div
            role="region"
            aria-label="AEGISCLAW versus TRUSTCLAW comparison"
            tabIndex={0}
            className="overflow-x-auto px-4 md:px-0"
          >
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-y border-line-strong">
                  <th className="w-[19%] py-4 pr-4 font-mono text-[10px] font-medium tracking-[0.16em] text-muted-foreground">
                    VECTOR
                  </th>
                  <th className="aegis-clip-sm w-[40%] bg-signal/10 px-4 py-4 font-mono text-[10px] font-bold leading-relaxed tracking-[0.14em] text-signal sm:text-[11px]">
                    AEGISCLAW
                    <span className="mt-1 block text-[10px] font-medium tracking-[0.12em] text-muted-foreground">
                      BY I2SLTD.TECH
                    </span>
                  </th>
                  <th className="w-[41%] px-4 py-4 font-mono text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    TRUSTCLAW
                    <span className="mt-1 block text-[10px] font-medium tracking-[0.12em] text-muted-foreground">
                      UPSTREAM BASELINE
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr
                    key={row.category}
                    className="border-b border-line transition-colors hover:bg-panel/60"
                  >
                    <th
                      scope="row"
                      className="py-4 pr-4 align-top font-mono text-[11px] font-medium leading-relaxed tracking-[0.08em] text-foreground"
                    >
                      {row.category}
                    </th>
                    <td className="bg-signal/[0.03] px-4 py-4 align-top">
                      <div className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground">
                        <IndicatorIcon type="lead" />
                        <span>{row.aegisclaw}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className="flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground">
                        <IndicatorIcon type={row.baselineIndicator} />
                        <span>{row.baseline}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AnimateOnView>

        <AnimateOnView
          className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[10px] tracking-[0.12em] text-muted-foreground"
          delay={0.2}
          margin="-60px"
        >
          <span className="flex items-center gap-2">
            <span className="size-1.5 bg-verified" aria-hidden="true" />
            TRUSTBENCH 10/10 BLOCKED · APPROVAL_BYPASS_RATE 0.00
          </span>
          <span className="hidden h-3 w-px bg-line-strong sm:block" aria-hidden="true" />
          <span>BASELINE CLAIMS REFER TO THE AUDITED UPSTREAM CHECKOUT</span>
        </AnimateOnView>
      </div>
    </section>
  );
}
