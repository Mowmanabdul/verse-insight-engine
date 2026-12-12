import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { TranslatedAyah, useSurahVerses } from "@/hooks/useQuranData";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useDbInsights } from "@/hooks/useDbInsights";
import { usePersonalNotes } from "@/hooks/usePersonalNotes";
import { useReadingSessions } from "@/hooks/useReadingSessions";
import { useLastRead } from "@/hooks/useLastRead";
import { useIsMobile } from "@/hooks/use-mobile";
import { DEFAULT_RECITER_ID } from "@/hooks/useAudioPlayer";
import { useToast } from "@/hooks/use-toast";
import SurahList from "@/components/SurahList";
import VerseDisplay from "@/components/VerseDisplay";
import ProgressHeader from "@/components/ProgressHeader";
import RightPanelContent, { RightTab } from "@/components/RightPanelContent";
import MobileActionDock from "@/components/MobileActionDock";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Menu, X, Sparkles, Brain, Bookmark, BarChart3, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";

const Index = () => {
  const { user, signOut } = useAuth();
  const { profile, updateStreak } = useProfile(user?.id);
  const { insights, saveInsight, deleteInsight, isInsightSaved } = useDbInsights(user?.id);
  const { notes, upsertNote, deleteNote, getNoteForAyah } = usePersonalNotes(user?.id);
  const { logSession } = useReadingSessions(user?.id);
  const { saveLastRead, getLastRead } = useLastRead(user?.id);
  const isMobile = useIsMobile();
  const { toast } = useToast();

  // Restore last read position
  const lastRead = getLastRead();
  const [selectedSurah, setSelectedSurah] = useState(lastRead?.surahNumber ?? 1);
  const [surahName, setSurahName] = useState(lastRead?.surahName ?? "Al-Faatiha");

  const [selectedAyah, setSelectedAyah] = useState<TranslatedAyah | null>(null);
  const [showSidebar, setShowSidebar] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("qc:sidebar-collapsed") === "1";
  });
  const [rightTab, setRightTab] = useState<RightTab>("insights");
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("qc:right-collapsed") === "1";
  });

  useEffect(() => {
    localStorage.setItem("qc:sidebar-collapsed", sidebarCollapsed ? "1" : "0");
  }, [sidebarCollapsed]);

  useEffect(() => {
    localStorage.setItem("qc:right-collapsed", rightCollapsed ? "1" : "0");
  }, [rightCollapsed]);

  const [readAyahs, setReadAyahs] = useState<Set<number>>(new Set());
  const sessionStartRef = useRef(Date.now());

  const { verses } = useSurahVerses(selectedSurah);

  const handleSurahSelect = (num: number, name: string) => {
    if (readAyahs.size > 0) {
      const duration = Math.round((Date.now() - sessionStartRef.current) / 1000);
      logSession(selectedSurah, surahName, Array.from(readAyahs), duration);
    }
    setSelectedSurah(num);
    setSurahName(name);
    setSelectedAyah(null);
    setShowSidebar(false);
    setReadAyahs(new Set());
    sessionStartRef.current = Date.now();
    saveLastRead(num, name);
  };

  const handleAyahClick = (ayah: TranslatedAyah) => {
    const isDeselect = selectedAyah?.number === ayah.number;
    setSelectedAyah(isDeselect ? null : ayah);

    if (!isDeselect) {
      setReadAyahs((prev) => new Set(prev).add(ayah.numberInSurah));
      updateStreak();
      setRightTab("insights");
      if (isMobile) {
        // On mobile the action dock appears instead of taking over the screen
      } else {
        setShowRightPanel(true);
        setRightCollapsed(false);
      }
    }
  };

  const openMobileTab = (tab: RightTab) => {
    setRightTab(tab);
    setMobileSheetOpen(true);
  };

  useEffect(() => {
    if (!selectedAyah && rightTab === "insights") {
      setMobileSheetOpen(false);
    }
  }, [selectedAyah]);

  // Log session on unmount
  useEffect(() => {
    return () => {
      if (readAyahs.size > 0) {
        const duration = Math.round((Date.now() - sessionStartRef.current) / 1000);
        logSession(selectedSurah, surahName, Array.from(readAyahs), duration);
      }
    };
  }, []);

  // Celebrate the daily goal once per session
  const goalCelebratedRef = useRef(false);
  const dailyGoal = profile?.daily_reading_goal ?? 10;
  useEffect(() => {
    if (readAyahs.size >= dailyGoal && !goalCelebratedRef.current) {
      goalCelebratedRef.current = true;
      toast({
        title: "Daily goal complete",
        description: "BarakAllahu feek — come back tomorrow to keep your streak alive.",
      });
    }
  }, [readAyahs.size, dailyGoal, toast]);

  const handleSaveAyahInsight = (content: string) => {
    if (!selectedAyah) return;
    saveInsight({
      type: "ayah", surahName, surahNumber: selectedSurah,
      ayahNumber: selectedAyah.numberInSurah, arabicText: selectedAyah.text,
      translation: selectedAyah.translation, content,
    });
  };

  const handleSaveReflection = (content: string) => {
    saveInsight({ type: "reflection", surahName, surahNumber: selectedSurah, content });
  };

  const isCurrentAyahSaved = selectedAyah
    ? isInsightSaved("ayah", selectedSurah, selectedAyah.numberInSurah)
    : false;

  const showRight = showRightPanel || selectedAyah;

  const handleCloseAyah = () => {
    setSelectedAyah(null);
    setShowRightPanel(false);
    setMobileSheetOpen(false);
  };

  const adaptedInsights = insights.map((i) => ({
    id: i.id,
    type: i.type as "ayah" | "reflection",
    surahName: i.surah_name,
    surahNumber: i.surah_number,
    ayahNumber: i.ayah_number ?? undefined,
    arabicText: i.arabic_text ?? undefined,
    translation: i.translation ?? undefined,
    content: i.content,
    savedAt: i.created_at,
  }));

  const currentNote = selectedAyah
    ? getNoteForAyah(selectedSurah, selectedAyah.numberInSurah)
    : undefined;

  const handleSaveNote = async (params: {
    ayahNumber: number;
    arabicText: string;
    translation: string;
    content: string;
    existingId?: string;
  }) => {
    await upsertNote({
      surahNumber: selectedSurah,
      surahName,
      ayahNumber: params.ayahNumber,
      arabicText: params.arabicText,
      translation: params.translation,
      content: params.content,
      existingId: params.existingId,
    });
  };

  const panelProps = {
    rightTab, onTabChange: (tab: RightTab) => setRightTab(tab),
    selectedAyah, surahName, surahNumber: selectedSurah, verses,
    insights: adaptedInsights, notes, currentNote,
    onCloseAyah: handleCloseAyah, onSaveAyahInsight: handleSaveAyahInsight,
    onSaveReflection: handleSaveReflection, onDeleteInsight: deleteInsight,
    onSaveNote: handleSaveNote, onDeleteNote: deleteNote,
    isCurrentAyahSaved,
  };

  const navItems: { key: string; label: string; icon: React.ReactNode; active: boolean; onClick?: () => void; to?: string }[] = [
    {
      key: "surahs", label: showSidebar ? "Close" : "Surahs", icon: showSidebar ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />,
      active: showSidebar, onClick: () => setShowSidebar(!showSidebar),
    },
    {
      key: "insights", label: "Insights", icon: <Sparkles className="w-4 h-4" />,
      active: mobileSheetOpen && rightTab === "insights", onClick: () => openMobileTab("insights"),
    },
    {
      key: "memo", label: "Memo", icon: <Brain className="w-4 h-4" />,
      active: mobileSheetOpen && rightTab === "memorize", onClick: () => openMobileTab("memorize"),
    },
    {
      key: "saved", label: "Saved", icon: <Bookmark className="w-4 h-4" />,
      active: mobileSheetOpen && rightTab === "saved", onClick: () => openMobileTab("saved"),
    },
    { key: "dashboard", label: "Progress", icon: <BarChart3 className="w-4 h-4" />, active: false, to: "/dashboard" },
  ];

  return (
    <div className="h-screen flex flex-col bg-background">
      <ProgressHeader
        currentSurah={surahName}
        totalSurahs={114}
        currentSurahNumber={selectedSurah}
        streak={profile?.current_streak ?? 0}
        dailyGoal={profile?.daily_reading_goal ?? 10}
        ayahsReadToday={readAyahs.size}
        userEmail={user?.email}
        displayName={profile?.display_name ?? undefined}
        onSignOut={signOut}
      />

      <div className="flex-1 flex overflow-hidden relative">
        {/* Surah sidebar — collapsible on desktop, drawer on mobile */}
        <div
          className={`${showSidebar ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0 fixed lg:static inset-y-0 left-0 z-40 bg-card border-r border-border transition-[transform,width] duration-200 ease-out ${
            sidebarCollapsed ? "lg:w-12" : "lg:w-72"
          } w-72`}
        >
          {sidebarCollapsed ? (
            <div className="hidden lg:flex flex-col items-center pt-2 gap-2">
              <button
                onClick={() => setSidebarCollapsed(false)}
                className="p-2 rounded-md hover:bg-secondary text-muted-foreground hover:text-primary transition-colors"
                title="Expand surah list"
                aria-label="Expand surah list"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
              <div className="mt-1 writing-vertical text-[10px] text-muted-foreground tracking-wider uppercase select-none"
                   style={{ writingMode: "vertical-rl" }}>
                {surahName}
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              <div className="hidden lg:flex items-center justify-between px-3 py-2 border-b border-border">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Surahs
                </span>
                <button
                  onClick={() => setSidebarCollapsed(true)}
                  className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-primary transition-colors"
                  title="Collapse surah list"
                  aria-label="Collapse surah list"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>
              <SurahList selectedSurah={selectedSurah} onSelectSurah={handleSurahSelect} />
            </div>
          )}
        </div>

        {showSidebar && (
          <div
            className="lg:hidden fixed inset-0 z-30 bg-background/60 backdrop-blur-sm"
            onClick={() => setShowSidebar(false)}
          />
        )}

        {/* Verse display — add bottom padding on mobile for nav bar */}
        <div className="flex-1 flex flex-col min-w-0 pb-14 md:pb-0">
          <VerseDisplay
            surahNumber={selectedSurah}
            reciterId={profile?.preferred_reciter ?? DEFAULT_RECITER_ID}
            onAyahClick={handleAyahClick}
            selectedAyah={selectedAyah?.numberInSurah ?? null}
            notedAyahs={new Set(notes.filter(n => n.surah_number === selectedSurah).map(n => n.ayah_number))}
          />
        </div>

        {/* Mobile action dock — appears when an ayah is selected */}
        <AnimatePresence>
          {isMobile && selectedAyah && !mobileSheetOpen && (
            <MobileActionDock
              key="dock"
              surahName={surahName}
              ayahNumber={selectedAyah.numberInSurah}
              onOpenTab={openMobileTab}
              onClose={handleCloseAyah}
            />
          )}
        </AnimatePresence>

        {/* Mobile slide-up sheet */}
        <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
          <SheetContent
            side="bottom"
            className="md:hidden h-[85vh] rounded-t-2xl p-0 bg-card border-border flex flex-col pb-[env(safe-area-inset-bottom)]"
          >
            <div className="pt-2 pb-1 flex justify-center shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-border" />
            </div>
            <div className="flex-1 min-h-0">
              <RightPanelContent {...panelProps} />
            </div>
          </SheetContent>
        </Sheet>

        {/* Desktop right panel */}
        <div
          className={`hidden md:block transition-[width] duration-200 ease-out overflow-hidden ${
            showRight ? (rightCollapsed ? "w-10" : "w-80 xl:w-96") : "w-0"
          }`}
        >
          <div className="h-full border-l border-border bg-card relative">
            {rightCollapsed ? (
              <div className="flex flex-col items-center pt-2 gap-2 h-full">
                <button
                  onClick={() => setRightCollapsed(false)}
                  className="p-2 rounded-md hover:bg-secondary text-muted-foreground hover:text-primary transition-colors"
                  title="Expand companion panel"
                  aria-label="Expand companion panel"
                >
                  <PanelRightOpen className="w-4 h-4" />
                </button>
                <div
                  className="mt-1 text-[10px] text-muted-foreground tracking-wider uppercase select-none"
                  style={{ writingMode: "vertical-rl" }}
                >
                  Companion
                </div>
              </div>
            ) : (
              <div className="flex flex-col h-full">
                <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Companion
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setRightCollapsed(true)}
                      className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-primary transition-colors"
                      title="Collapse companion panel"
                      aria-label="Collapse companion panel"
                    >
                      <PanelRightClose className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={handleCloseAyah}
                      className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-primary transition-colors"
                      title="Close panel"
                      aria-label="Close panel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0">
                  <RightPanelContent {...panelProps} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile bottom nav bar — static, no overlay */}
      <div className="md:hidden flex items-center justify-around border-t border-border bg-card/95 backdrop-blur-sm px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shrink-0">
        {navItems.map((item) =>
          item.to ? (
            <Link
              key={item.key}
              to={item.to}
              className="flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg min-w-[3rem] text-muted-foreground hover:text-primary active:scale-90 transition-all"
            >
              {item.icon}
              <span className="text-[9px] font-medium">{item.label}</span>
            </Link>
          ) : (
            <button
              key={item.key}
              onClick={item.onClick}
              className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg min-w-[3rem] transition-all active:scale-90 ${
                item.active ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-primary"
              }`}
            >
              {item.icon}
              <span className="text-[9px] font-medium">{item.label}</span>
            </button>
          )
        )}
      </div>
    </div>
  );
};

export default Index;
