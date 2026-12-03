import { AnimateOnView } from "~/components/core/animate-on-view";

const PROVIDERS = [
  "Gmail",
  "GitHub",
  "Notion",
  "Figma",
  "Linear",
  "Jira",
  "Discord",
  "Google Drive",
  "Calendar",
  "Todoist",
  "Asana",
  "Trello",
  "Stripe",
  "HubSpot",
  "Airtable",
] as const;

export function IntegrationsSection() {
  return (
    <section
      id="integrations"
      className="relative border-b border-line px-4 py-20 sm:px-6 md:py-28 lg:px-8 lg:py-36"
    >
      <div
        className="aegis-grid pointer-events-none absolute inset-0 opacity-20"
        aria-hidden="true"
      />
      <div className="relative mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
        <AnimateOnView>
          <div className="mb-4 flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-signal">
            <span>05 / MANAGED TOOL SURFACE</span>
            <span className="h-px w-12 bg-line-strong" aria-hidden="true" />
          </div>
          <h2 className="text-balance text-3xl font-extrabold leading-[1.05] tracking-[-0.05em] text-foreground sm:text-4xl md:text-5xl">
            Every tool. One boundary.
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground md:text-lg">
            Connect through OAuth once. Your agent discovers and calls vetted
            tools through Guardian — no keys in your config, no skills from an
            unvetted registry.
          </p>
          <div className="mt-8 flex items-baseline gap-3 border-l-2 border-signal pl-4">
            <span className="text-4xl font-extrabold tabular-nums tracking-tight text-foreground md:text-5xl">
              1000+
            </span>
            <span className="font-mono text-[10px] leading-relaxed tracking-[0.16em] text-muted-foreground">
              OAUTH-CONNECTED
              <br />
              PROVIDER TOOLS
            </span>
          </div>
        </AnimateOnView>

        <AnimateOnView delay={0.12} margin="-60px">
          <div className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-3 lg:grid-cols-4">
            {PROVIDERS.map((provider, i) => (
              <div
                key={provider}
                className="group relative flex min-h-20 flex-col justify-between border-b border-r border-line bg-panel/40 p-3 transition-colors hover:bg-signal/5 sm:min-h-24 sm:p-4"
              >
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-sm font-semibold tracking-tight text-muted-foreground transition-colors group-hover:text-foreground sm:text-base">
                  {provider}
                </span>
                <span className="absolute bottom-0 left-0 h-px w-0 bg-signal transition-all duration-300 group-hover:w-full" aria-hidden="true" />
              </div>
            ))}
            <div className="flex min-h-20 flex-col justify-between border-b border-r border-line bg-signal/10 p-3 sm:min-h-24 sm:p-4">
              <span className="font-mono text-[10px] tabular-nums text-signal">
                +985
              </span>
              <span className="font-mono text-xs font-bold tracking-[0.12em] text-signal">
                MORE TOOLS
              </span>
            </div>
          </div>
        </AnimateOnView>
      </div>
    </section>
  );
}
