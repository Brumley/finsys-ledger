import React, { Component } from 'react';
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { LayoutDashboard, FileText, Receipt, Archive } from "lucide-react";
import Index from "./pages/Index";
import HtmlTemplates from "./pages/HtmlTemplates";
import NotFound from "./pages/NotFound";
import { ThemeProvider } from "./components/theme-provider";
import InvoicingTool from "./pages/InvoicingTool";

const queryClient = new QueryClient();

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMsg: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error && error.message ? error.message : String(error) };
  }
  componentDidCatch(error, errorInfo) {
    // You can also log the error to an error reporting service
    console.error('Unhandled app error:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-red-50 text-red-700 border border-red-300 m-6 p-6 rounded-lg shadow font-semibold">
          <div className="text-lg mb-2 font-bold">Something went wrong in the app.</div>
          <div>Error: <span className="font-mono px-2">{this.state.errorMsg}</span></div>
          <div className="mt-3 text-xs text-gray-500">Check the DevTools console and your Supabase config. If the problem persists, paste the error above to your developer.</div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppLayout({ children }) {
  const location = useLocation();
  const tabs = [
    {
      label: "Contacts",
      path: "/",
      icon: <LayoutDashboard className="w-5 h-5 mr-3" />,
      active: location.pathname === "/",
    },
    {
      label: "Assets",
      path: "/html-templates",
      icon: <FileText className="w-5 h-5 mr-3" />,
      active: location.pathname === "/html-templates",
    },
    {
      label: "Invoicing Tool",
      path: "/invoicing-tool",
      icon: <Receipt className="w-5 h-5 mr-3" />,
      active: location.pathname === "/invoicing-tool",
    },
  ];
  return (
    <div className="flex min-h-screen bg-muted">
      {/* Sidebar */}
      <nav className="w-60 bg-background border-r px-4 py-6 flex flex-col gap-2 shadow-sm">
        <div className="mb-8 px-2 font-bold tracking-tight text-xl flex items-center gap-2 text-primary">
          <span className="inline-block bg-primary rounded-full w-5 h-5 mr-1.5" />
          Accounting Tool for AM
        </div>
        <ul className="space-y-1">
          {tabs.map(tab => (
            <li key={tab.label}>
              <Link to={tab.path} className={`flex items-center text-base p-2 rounded-lg transition hover:bg-primary/10 hover:text-primary font-medium ${tab.active ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
                aria-current={tab.active ? "page" : undefined}>
                {tab.icon}{tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {/* Content */}
      <main className="flex-1 min-h-screen bg-gradient-to-br from-background from-40% to-primary/5">
        {children}
      </main>
    </div>
  );
}

function ComingSoon({ title }) {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="text-center">
        <div className="text-xl font-bold mb-2">{title}</div>
        <div className="text-muted-foreground text-base">This section is coming soon.</div>
      </div>
    </div>
  );
}
function App() {
  return (
    <React.StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
            <TooltipProvider>
              <Toaster />
              <BrowserRouter>
                <Routes>
                  <Route path="/" element={<AppLayout><Index /></AppLayout>} />
                  <Route path="/html-templates" element={<AppLayout><HtmlTemplates /></AppLayout>} />
                  <Route path="/invoicing-tool" element={<AppLayout><InvoicingTool /></AppLayout>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </BrowserRouter>
            </TooltipProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
}

export default App;