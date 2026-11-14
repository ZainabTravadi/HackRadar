import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
const Index = lazy(() => import("./pages/Index.tsx"));
const Hackathons = lazy(() => import("./pages/Hackathons.tsx"));
const HackathonDetail = lazy(() => import("./pages/HackathonDetail.tsx"));
const SeoHackathons = lazy(() => import("./pages/SeoHackathons.tsx"));
const Submit = lazy(() => import("./pages/Submit.tsx"));
const Api = lazy(() => import("./pages/Api.tsx"));
const Transparency = lazy(() => import("./pages/Transparency.tsx"));
const Roadmap = lazy(() => import("./pages/Roadmap.tsx"));
const Docs = lazy(() => import("./pages/Docs.tsx"));
const Governance = lazy(() => import("./pages/Governance.tsx"));
const Impact = lazy(() => import("./pages/Impact.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const About = lazy(() => import("./pages/About.tsx"));
const Organizers = lazy(() => import("./pages/Organizers.tsx"));
const Join = lazy(() => import("./pages/Join.tsx"));
const Contributors = lazy(() => import("./pages/Contributors.tsx"));
const Leaderboard = lazy(() => import("./pages/Leaderboard.tsx"));
const Privacy = lazy(() => import("./pages/Privacy.tsx"));
const Terms = lazy(() => import("./pages/Terms.tsx"));
const Faq = lazy(() => import("./pages/Faq.tsx"));
import RouteMetadata from "./components/RouteMetadata.tsx";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <>
        <RouteMetadata />
        <Suspense fallback={<div className="container py-16 text-center text-muted-foreground" role="status">Loading page…</div>}>
          <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/hackathons" element={<Hackathons />} />
          <Route path="/hackathons/:filter" element={<SeoHackathons />} />
          <Route path="/h/:slug" element={<HackathonDetail />} />
          <Route path="/about" element={<About />} />
          <Route path="/transparency" element={<Transparency />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/governance" element={<Governance />} />
          <Route path="/impact" element={<Impact />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/join" element={<Join />} />
          <Route path="/contributors" element={<Contributors />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/organizers" element={<Organizers />} />
          <Route path="/submit" element={<Submit />} />
          <Route path="/api" element={<Api />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
