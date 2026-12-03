interface AegisShieldProps {
  size?: number;
  className?: string;
}

export function AegisShield({ size = 32, className }: AegisShieldProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M24 2 44 9V25C44 35 36.5 42 24 46 11.5 42 4 35 4 25V9L24 2Z"
        fill="var(--panel-raised)"
        stroke="var(--signal)"
        strokeWidth="2"
        strokeLinejoin="miter"
      />
      <path
        d="M24 8 38 13V25C38 32 32.5 37 24 40 15.5 37 10 32 10 25V13L24 8Z"
        stroke="var(--line-strong)"
        strokeWidth="1"
      />
      <path
        d="M16 31 24 14 32 31M19.5 25H28.5"
        stroke="var(--signal)"
        strokeWidth="2.4"
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
      <path d="M20 35H28" stroke="var(--verified)" strokeWidth="2" />
    </svg>
  );
}
