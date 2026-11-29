import {
  Construction,
  Droplets,
  HelpCircle,
  Lamp,
  Sparkles,
  Trash2,
  Waves,
  Zap,
} from "lucide-react";
import {
  STATUS_STYLES,
  type ComplaintCategory,
  type ComplaintStatus,
} from "@/lib/constants";

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.Submitted;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${style.badge}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {status}
    </span>
  );
}

export function CategoryIcon({
  category,
  className = "w-4 h-4",
}: {
  category: ComplaintCategory;
  className?: string;
}) {
  switch (category) {
    case "Water Supply":
      return <Droplets className={className} />;
    case "Road Damage":
      return <Construction className={className} />;
    case "Garbage Disposal":
      return <Trash2 className={className} />;
    case "Streetlight Problems":
      return <Lamp className={className} />;
    case "Drainage Problems":
      return <Waves className={className} />;
    case "Electricity Problems":
      return <Zap className={className} />;
    case "Public Sanitation":
      return <Sparkles className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
}

export function CategoryBadge({ category }: { category: ComplaintCategory }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
      <CategoryIcon category={category} className="w-3.5 h-3.5 text-blue-600" />
      {category}
    </span>
  );
}
