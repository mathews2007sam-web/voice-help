import Link from "next/link";

export function Logo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dims =
    size === "sm" ? "h-8 w-8" : size === "lg" ? "h-12 w-12" : "h-10 w-10";
  const textSize =
    size === "sm" ? "text-lg" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <Link href="/" className="inline-flex items-center gap-2.5 group">
      <div
        className={`${dims} rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center shadow-sm ring-1 ring-blue-700/20 group-hover:shadow-md transition`}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="w-6 h-6 text-white"
          aria-hidden="true"
        >
          <rect
            x="12"
            y="5"
            width="8"
            height="13"
            rx="4"
            fill="currentColor"
          />
          <path
            d="M8.5 14.5C8.5 18.6421 11.8579 22 16 22C20.1421 22 23.5 18.6421 23.5 14.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M16 22V26.5M12 26.5H20"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="flex flex-col leading-tight">
        <span className={`${textSize} font-bold tracking-tight text-slate-900`}>
          Voice<span className="text-blue-600">Help</span>
        </span>
        {size === "lg" && (
          <span className="text-xs font-medium text-slate-500">
            Civic Voice Assistant
          </span>
        )}
      </div>
    </Link>
  );
}
