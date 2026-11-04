import { forwardRef } from "react";
import { motion } from "framer-motion";
import { Sparkles, BookOpen, NotebookPen, Brain, Bookmark, X } from "lucide-react";
import { RightTab } from "@/components/RightPanelContent";

interface MobileActionDockProps {
  surahName: string;
  ayahNumber: number;
  onOpenTab: (tab: RightTab) => void;
  onClose: () => void;
}

const actions: { tab: RightTab; label: string; icon: React.ReactNode }[] = [
  { tab: "insights", label: "Insight", icon: <Sparkles className="w-4 h-4" /> },
  { tab: "reflection", label: "Reflect", icon: <BookOpen className="w-4 h-4" /> },
  { tab: "notes", label: "Note", icon: <NotebookPen className="w-4 h-4" /> },
  { tab: "memorize", label: "Memo", icon: <Brain className="w-4 h-4" /> },
  { tab: "saved", label: "Saved", icon: <Bookmark className="w-4 h-4" /> },
];

const MobileActionDock = forwardRef<HTMLDivElement, MobileActionDockProps>(
  ({ surahName, ayahNumber, onOpenTab, onClose }, ref) => (
  <motion.div
    ref={ref}
    initial={{ y: 24, opacity: 0 }}
    animate={{ y: 0, opacity: 1 }}
    exit={{ y: 24, opacity: 0 }}
    transition={{ type: "spring", stiffness: 380, damping: 30 }}
    className="fixed z-40 md:hidden inset-x-2 bottom-[calc(3.5rem+env(safe-area-inset-bottom))]"
  >
    <div className="flex items-center gap-0.5 rounded-2xl border border-border bg-card/95 backdrop-blur-md px-1.5 py-1.5 shadow-xl shadow-black/10">
      <div className="min-w-0 pl-1.5 pr-1 shrink-0">
        <p className="text-[9px] uppercase tracking-wider text-muted-foreground truncate max-w-24 leading-none">
          {surahName}
        </p>
        <p className="text-[11px] font-semibold text-foreground leading-tight tabular-nums">
          Ayah {ayahNumber}
        </p>
      </div>
      <div className="w-px self-stretch bg-border mx-0.5 shrink-0" />
      <div className="flex items-center flex-1 justify-between">
        {actions.map((a) => (
          <button
            key={a.tab}
            onClick={() => onOpenTab(a.tab)}
            className="flex flex-col items-center justify-center gap-0.5 w-10 h-10 rounded-xl text-muted-foreground hover:text-primary hover:bg-secondary active:scale-90 transition-all"
            aria-label={`Open ${a.label}`}
          >
            {a.icon}
            <span className="text-[8px] font-medium leading-none">{a.label}</span>
          </button>
        ))}
      </div>
      <button
        onClick={onClose}
        className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary active:scale-90 transition-all"
        aria-label="Deselect ayah"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  </motion.div>
  );
);

export default MobileActionDock;
