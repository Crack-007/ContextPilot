import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { AppProvider, useApp } from "@/store/AppStore";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { SearchDialog } from "@/components/SearchDialog";
import { SourcePreviewModal } from "@/components/SourcePreview";
import { Toasts } from "@/components/Toasts";
import { Button } from "@/components/ui";
import { UiProvider } from "@/store/UiStore";
import Guidance from "@/components/Guidance";
import { LiveBanner } from "@/components/LiveStatus";
import Overview from "@/pages/Overview";
import Projects from "@/pages/Projects";
import ProjectDetail from "@/pages/ProjectDetail";
import KnowledgeGraph from "@/pages/KnowledgeGraph";
import Investigations from "@/pages/Investigations";
import AskContextPilot from "@/pages/AskContextPilot";
import Risks from "@/pages/Risks";
import RovoAgent from "@/pages/RovoAgent";
import Settings from "@/pages/Settings";

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ContextPilot render error", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-base px-4">
          <div className="card max-w-md p-6 text-center">
            <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-xl border border-rose/25 bg-rose/10 text-rose">
              <AlertTriangle className="size-5" />
            </span>
            <h1 className="text-[16px] font-semibold text-ink">Something went wrong in this view</h1>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
              The workspace state is safe. Reload the app to recover. No Atlassian write was attempted as a result of this
              error.
            </p>
            <pre className="mt-3 max-h-24 overflow-auto rounded-md border border-line bg-base p-2 text-left font-mono text-[9px] text-faint">
              {this.state.error.message}
            </pre>
            <Button
              variant="primary"
              size="sm"
              className="mt-4"
              leadingIcon={<RefreshCw className="size-3.5" />}
              onClick={() => window.location.reload()}
            >
              Reload ContextPilot
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CurrentPage() {
  const { route } = useApp();
  switch (route.page) {
    case "projects":
      return <Projects />;
    case "project":
      return <ProjectDetail />;
    case "graph":
      return <KnowledgeGraph />;
    case "investigations":
      return <Investigations />;
    case "ask":
      return <AskContextPilot />;
    case "risks":
      return <Risks />;
    case "rovo":
      return <RovoAgent />;
    case "settings":
      return <Settings />;
    default:
      return <Overview />;
  }
}

function AppFrame() {
  const { route, setSearchOpen, setMobileNavOpen, searchOpen, sourcePreview } = useApp();
  const sequence = useRef<{ key: string; at: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    setAnnouncement(`Navigated to ${route.page}`);
    const timer = window.setTimeout(() => setAnnouncement(""), 1000);
    return () => window.clearTimeout(timer);
  }, [route.page, route.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (event.key === "Escape") {
        setMobileNavOpen(false);
        return;
      }
      if (typing || searchOpen || sourcePreview) return;
      const key = event.key.toLowerCase();
      if (sequence.current && Date.now() - sequence.current.at < 1200 && sequence.current.key === "g") {
        const map: Record<string, string> = { o: "overview", p: "projects", k: "graph", i: "investigations", a: "ask", r: "risks", s: "settings" };
        if (map[key]) {
          event.preventDefault();
          window.location.hash = `#/${map[key]}`;
          sequence.current = null;
          return;
        }
      }
      sequence.current = key === "g" ? { key: "g", at: Date.now() } : null;
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [setSearchOpen, setMobileNavOpen, searchOpen, sourcePreview]);

  return (
    <div className="relative min-h-screen bg-base">
      <a
        href="#main-content"
        className="sr-only z-[200] rounded-md bg-violet px-3 py-2 text-[12px] font-medium text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to main content
      </a>
      <Sidebar />
      <div className="min-w-0 lg:pl-[232px]">
        <TopBar />
        <main id="main-content" className="relative z-[1] mx-auto w-full max-w-[1660px] px-3 py-4 sm:px-4 lg:px-6 lg:py-5">
          <LiveBanner />
          <CurrentPage />
        </main>
      </div>
      <SearchDialog />
      <SourcePreviewModal />
      <Toasts />
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <UiProvider>
          <Guidance />
          <AppFrame />
        </UiProvider>
      </AppProvider>
    </AppErrorBoundary>
  );
}
