import Link from "next/link";
import { KeyRound, LockKeyhole, Trash2 } from "lucide-react";
import { GuardianRevocationPanel } from "./guardian-revocation-panel";

const LOCAL_ACTIONS = [
  {
    icon: Trash2,
    label: "INSTANCE & LOCAL DATA",
    text: "Delete this Brain instance, its messages, memories and cron jobs.",
    href: "#danger-zone",
    action: "DELETE INSTANCE",
    telegramOnly: false,
  },
  {
    icon: KeyRound,
    label: "TELEGRAM LINK",
    text: "Unlink the Telegram channel configured for this instance.",
    href: "#telegram",
    action: "UNLINK",
    telegramOnly: true,
  },
  {
    icon: LockKeyhole,
    label: "CRON / JOBS",
    text: "Disable or delete scheduled jobs owned by this instance.",
    href: "#cron-jobs",
    action: "MANAGE",
    telegramOnly: false,
  },
] as const;

interface CustodyAccessCardProps {
  telegramConfigured: boolean;
}

export function CustodyAccessCard({
  telegramConfigured,
}: CustodyAccessCardProps) {
  const actions = LOCAL_ACTIONS.filter(
    (action) => !action.telegramOnly || telegramConfigured,
  );

  return (
    <section
      aria-labelledby="custody-access-heading"
      className="aegis-clip border border-line bg-panel"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2
          id="custody-access-heading"
          className="font-mono text-[11px] font-bold tracking-[0.16em] text-foreground"
        >
          CUSTODY &amp; ACCESS
        </h2>
        <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
          LOCAL CONTROL
        </span>
      </div>

      <div className="divide-y divide-line">
        {actions.map(({ icon: Icon, label, text, href, action }) => (
          <div key={label} className="flex items-start gap-3 px-4 py-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[10px] font-semibold tracking-[0.14em] text-signal">
                {label}
              </div>
              <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{text}</p>
              <Link
                href={href}
                className="text-foreground mt-2 inline-flex min-h-11 items-center font-mono text-[10px] tracking-[0.12em] underline decoration-line underline-offset-4 transition-colors hover:decoration-signal"
              >
                {action} ↓
              </Link>
            </div>
          </div>
        ))}
      </div>

      <GuardianRevocationPanel />

      <p className="border-t border-line px-4 py-3 font-mono text-[10px] leading-relaxed tracking-[0.06em] text-muted-foreground">
        The scoped Brain token can be rotated independently of provider
        credentials; Guardian continues to hold provider secrets.
      </p>
    </section>
  );
}
