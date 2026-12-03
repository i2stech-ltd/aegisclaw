import Link from "next/link";
import { AegisShield } from "./aegis-shield";

interface AegisBrandProps {
  size?: "sm" | "md" | "lg";
  logoLink?: string;
  className?: string;
}

const SIZES = {
  sm: { mark: 22, name: "text-sm", by: "text-[10px]", gap: "gap-2" },
  md: { mark: 28, name: "text-lg", by: "text-[10px]", gap: "gap-2.5" },
  lg: { mark: 44, name: "text-2xl md:text-3xl", by: "text-[10px]", gap: "gap-3" },
} as const;

export function AegisBrand({
  size = "md",
  logoLink,
  className = "",
}: AegisBrandProps) {
  const s = SIZES[size];
  const mark = <AegisShield size={s.mark} className="shrink-0" />;

  return (
    <div className={`flex items-center ${s.gap} ${className}`}>
      {logoLink ? <Link href={logoLink}>{mark}</Link> : mark}
      <div className="flex flex-col leading-none">
        <span
          className={`${s.name} font-extrabold tracking-[-0.065em] text-foreground`}
        >
          AEGIS<span className="text-signal">CLAW</span>
        </span>
        <span className={`${s.by} mt-1 font-mono tracking-[0.18em] text-muted-foreground`}>
          BY I2SLTD.TECH
        </span>
      </div>
    </div>
  );
}
