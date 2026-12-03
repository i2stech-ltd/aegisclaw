import { Puzzle } from "lucide-react";
import { CompanionTokenCreateButton } from "./companion-token-create-button";
import { CompanionTokenList } from "./companion-token-list";

export function CompanionExtensionSection() {
  return (
    <section
      aria-labelledby="companion-extension-heading"
      className="aegis-clip border border-line bg-panel"
    >
      <div className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <h2
          id="companion-extension-heading"
          className="flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.16em] text-foreground"
        >
          <Puzzle className="size-4 text-signal" aria-hidden="true" />
          BROWSER COMPANION
        </h2>
        <span className="aegis-clip-sm w-fit border border-line px-2 py-1 font-mono text-[9px] tracking-[0.12em] text-muted-foreground">
          TRUST:READ · CHAT:WRITE · NO APPROVAL AUTHORITY
        </span>
      </div>

      <div className="px-4 py-4">
        <p className="text-muted-foreground text-sm leading-relaxed">
          Pair the read-only Chrome or Firefox companion. Its token can show
          your pending approvals and send a page to chat. It cannot approve,
          decline, revoke, or touch provider credentials. Tokens expire after
          seven days and can be revoked here at any time.
        </p>

        <div className="mt-4">
          <CompanionTokenCreateButton />
        </div>
      </div>

      <div className="border-t border-line">
        <CompanionTokenList />
      </div>
    </section>
  );
}
