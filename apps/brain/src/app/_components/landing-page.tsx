import { LandingNav } from "./landing-nav";
import { HeroSection } from "./hero-section";
import { FeaturesSection } from "./features-section";
import { SecuritySection } from "./security-section";
import { ComparisonSection } from "./comparison-section";
import { IntegrationsSection } from "./integrations-section";
import { FloatingPromptsSection } from "./floating-prompts-section";
import { BottomCtaSection } from "./bottom-cta-section";

export function LandingPage() {
  return (
    <div className="bg-background flex min-h-screen flex-col overflow-x-hidden text-foreground">
      <LandingNav />
      <main className="flex-1">
        <HeroSection />
        <FeaturesSection />
        <SecuritySection />
        <ComparisonSection />
        <IntegrationsSection />
        <FloatingPromptsSection />
        <BottomCtaSection />
      </main>
      <footer className="border-t border-line bg-panel px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] font-bold tracking-[0.16em] text-foreground">
              AEGISCLAW
            </span>
            <span className="h-3 w-px bg-line-strong" aria-hidden="true" />
            <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
              BY I2SLTD.TECH
            </span>
          </div>
          <div className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
            SOVEREIGN CUSTODY · SIGNED LEDGER · NO RAW CREDENTIALS
          </div>
        </div>
      </footer>
    </div>
  );
}
