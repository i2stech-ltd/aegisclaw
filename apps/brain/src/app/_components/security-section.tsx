import { AlertTriangle, ShieldCheck } from "lucide-react";
import { AnimateOnView } from "~/components/core/animate-on-view";

const RISKS = [
  {
    id: "R-01",
    label: "UNVETTED SKILLS",
    description:
      "5,700+ community skills of unknown provenance. Malicious packages were discovered within weeks of launch.",
    answer: "AEGISCLAW exposes only a vetted managed tool surface.",
  },
  {
    id: "R-02",
    label: "EXPOSED CREDENTIALS",
    description:
      "API keys sit in plaintext config on the host. Hundreds of instances were found leaking live tokens.",
    answer: "AEGISCLAW never issues a raw key to the agent.",
  },
  {
    id: "R-03",
    label: "UNSAFE EXECUTION",
    description:
      "Scripts run locally with the operator's permissions. One injected email can trigger destructive commands.",
    answer: "AEGISCLAW runs every provider action under Guardian-side execution.",
  },
] as const;

export function SecuritySection() {
  return (
    <section
      id="security"
      className="border-b border-line px-4 py-20 sm:px-6 md:py-28 lg:px-8 lg:py-36"
    >
      <div className="mx-auto max-w-7xl">
        <AnimateOnView className="max-w-3xl">
          <div className="mb-4 flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-signal">
            <span>03 / THREAT MODEL</span>
            <span className="h-px w-12 bg-line-strong" aria-hidden="true" />
          </div>
          <h2 className="text-balance text-3xl font-extrabold leading-[1.05] tracking-[-0.05em] text-foreground sm:text-4xl md:text-5xl">
            Why not vanilla OpenClaw?
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            The capability is real. So is the attack surface. AEGISCLAW keeps the
            autonomy and removes the custody problem.
          </p>
        </AnimateOnView>

        <div className="mt-12 border-t border-line lg:mt-16">
          {RISKS.map((risk, index) => (
            <AnimateOnView
              key={risk.id}
              className="grid gap-4 border-b border-line py-7 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)_minmax(0,1.2fr)] md:items-start md:gap-8"
              delay={index * 0.09}
              margin="-60px"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
                <div>
                  <div className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    {risk.id}
                  </div>
                  <div className="mt-1.5 font-mono text-[11px] font-semibold tracking-[0.14em] text-signal">
                    {risk.label}
                  </div>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-muted-foreground md:text-base">
                {risk.description}
              </p>

              <div className="flex items-start gap-2.5 border-l-2 border-verified/60 pl-3">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-verified" aria-hidden="true" />
                <p className="text-sm font-medium leading-relaxed text-foreground md:text-base">
                  {risk.answer}
                </p>
              </div>
            </AnimateOnView>
          ))}
        </div>
      </div>
    </section>
  );
}
