"use client";

export function BandToggle({
  pressed,
  dense = false,
  onClick,
  children,
}: {
  pressed: boolean;
  dense?: boolean;
  onClick: () => void;
  children: string;
}) {
  const size = dense ? "h-6 gap-1 px-2 text-[11px]" : "h-8 gap-1.5 px-2.5 text-[13px]";
  const tone = pressed
    ? "border-blue bg-blue text-white"
    : "border-black/10 bg-black/[0.04] text-[#3a3a3c]";
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex items-center rounded-full border font-medium leading-none ${size} ${tone}`}
    >
      {pressed ? (
        <svg viewBox="0 0 12 12" className={dense ? "h-2.5 w-2.5" : "h-3 w-3"} aria-hidden="true">
          <path d="M2.2 6.2 4.7 8.6 9.8 3.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
      {children}
    </button>
  );
}
