import { ArrowRight, Check, Terminal } from "lucide-react";
import { AnimateOnView } from "~/components/core/animate-on-view";

interface Mission {
  id: string;
  prompt: string;
  tools: string;
  trace: string;
}

const MISSIONS: Mission[] = [
  {
    id: "MB-01",
    prompt:
      "Check my Gmail for all customer emails this month, categorize complaint vs feature request, and log the results in Notion.",
    tools: "GMAIL · NOTION",
    trace: "POLICY PASS → 3 TOOLS → LEDGER VERIFIED",
  },
  {
    id: "MB-02",
    prompt:
      "Pull Reddit threads mentioning a competitor from the last 3 months and report the dominant sentiment shifts.",
    tools: "REDDIT · DOCS",
    trace: "SCOPE CHECK → GUARDIAN → LEDGER VERIFIED",
  },
  {
    id: "MB-03",
    prompt:
      "Summarize this week's #product-feedback channel and open Linear issues for the recurring requests.",
    tools: "SLACK · LINEAR",
    trace: "APPROVAL → 2 WRITES → LEDGER VERIFIED",
  },
  {
    id: "MB-04",
    prompt:
      "Scrape G2 and Capterra reviews for our top five competitors and build a comparison sheet.",
    tools: "BROWSER · SHEETS",
    trace: "POLICY PASS → PARSE → LEDGER VERIFIED",
  },
  {
    id: "MB-05",
    prompt:
      "Pull this sprint's completed tickets from Linear and draft release notes for review.",
    tools: "LINEAR · DOCS",
    trace: "READ ONLY → DRAFT → LEDGER VERIFIED",
  },
  {
    id: "MB-06",
    prompt:
      "Analyze the user_events table, identify drop-off patterns, and publish findings to the team workspace.",
    tools: "SQL · NOTION",
    trace: "GATED → AGGREGATE → LEDGER VERIFIED",
  },
];

export function FloatingPromptsSection() {
  return (
    <section
      id="workflows"
      className="border-b border-line px-4 py-20 sm:px-6 md:py-28 lg:px-8 lg:py-36"
    >
      <div className="mx-auto max-w-7xl">
        <AnimateOnView className="max-w-3xl">
          <div className="mb-4 flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-signal">
            <span>06 / AUTONOMOUS WORKFLOWS</span>
            <span className="h-px w-12 bg-line-strong" aria-hidden="true" />
          </div>
          <h2 className="text-balance text-3xl font-extrabold leading-[1.05] tracking-[-0.05em] text-foreground sm:text-4xl md:text-5xl">
            Give it an objective. Get an attested result.
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            Missions run while you are away. Every action is gated, executed
            under Guardian policy and signed into the ledger — so the output is
            only half the record.
          </p>
        </AnimateOnView>

        <div className="mt-12 grid gap-3 md:mt-16 md:grid-cols-2 xl:grid-cols-3">
          {MISSIONS.map((mission, index) => (
            <AnimateOnView
              key={mission.id}
              className="h-full"
              delay={(index % 3) * 0.08}
              margin="-60px"
            >
              <article className="aegis-clip-sm group flex h-full flex-col border border-line bg-panel transition-colors hover:border-line-strong hover:bg-panel-raised">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.16em] text-signal">
                    <Terminal className="size-3.5" aria-hidden="true" />
                    {mission.id}
                  </div>
                  <span className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
                    MISSION BRIEF
                  </span>
                </div>

                <p className="flex-1 px-4 py-5 font-mono text-[11px] leading-[1.8] text-foreground sm:text-xs">
                  <span className="mr-1.5 text-signal">&gt;</span>
                  {mission.prompt}
                </p>

                <div className="flex items-center justify-between gap-2 border-y border-line px-4 py-2.5 font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
                  <span>{mission.tools}</span>
                  <ArrowRight className="size-3 text-signal" aria-hidden="true" />
                  <span className="text-verified">AUTO</span>
                </div>

                <div className="flex items-center gap-2 px-4 py-3 font-mono text-[10px] tracking-[0.1em] text-muted-foreground">
                  <Check className="size-3 shrink-0 text-verified" aria-hidden="true" />
                  <span className="truncate">{mission.trace}</span>
                </div>
              </article>
            </AnimateOnView>
          ))}
        </div>
      </div>
    </section>
  );
}
