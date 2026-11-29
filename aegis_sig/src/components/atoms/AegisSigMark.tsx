import { cn } from "@/lib/utils";

interface AegisSigMarkProps {
  size?: number;
  className?: string;
}

/**
 * Custom architectural split-shield + geometric "A" emblem with Acid Lime crossbar.
 */
export function AegisSigMark({ size = 38, className }: AegisSigMarkProps) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-md bg-[#191D19]",
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 100 100"
        width={Math.round(size * 0.78)}
        height={Math.round(size * 0.78)}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Architectural shield outline */}
        <path
          d="M 50 15 L 78 25 L 78 51 C 78 66 66 77.5 50 85.5 C 34 77.5 22 66 22 51 L 22 25 Z"
          stroke="#F4F3ED"
          strokeWidth="5.5"
          strokeLinejoin="miter"
          fill="none"
        />

        {/* Knockout gap carving clean splits where the "A" crosses top apex & lower shield curve */}
        <path
          d="M 50 14 L 80 77 L 71 77 L 50 31.5 L 29 77 L 20 77 Z"
          fill="#191D19"
          stroke="#191D19"
          strokeWidth="6.5"
          strokeLinejoin="miter"
        />

        {/* Bold geometric letter "A" extending past lower shield gap */}
        <path
          d="M 50 15.5 L 78.5 76.5 L 71 76.5 L 50 31.5 L 29 76.5 L 21.5 76.5 Z"
          fill="#F4F3ED"
        />

        {/* Single Acid Lime trapezoidal crossbar inside the "A" */}
        <path
          d="M 42 55.5 L 58 55.5 L 60.8 61.5 L 39.2 61.5 Z"
          fill="#D2F36B"
        />
      </svg>
    </div>
  );
}
