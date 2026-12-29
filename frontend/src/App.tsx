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
const Docs = lazy(() => import("./pages/Docs.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const About = lazy(() => import("./pages/About.tsx"));
const Organizers = lazy(() => import("./pages/Organizers.tsx"));
const Join = lazy(() => import("./pages/Join.tsx"));
const Contributors = lazy(() => import("./pages/Contributors.tsx"));
const Leaderboard = lazy(() => import("./pages/Leaderboard.tsx"));
const Privacy = lazy(() => import("./pages/Privacy.tsx"));
const Terms = lazy(() => import("./pages/Terms.tsx"));
const Faq = lazy(() => import("./pages/Faq.tsx"));
const TeamFormation = lazy(() => import("./pages/TeamFormation.tsx"));
const LearningRoadmap = lazy(() => import("./pages/LearningRoadmap.tsx"));
const PersonalAnalytics = lazy(() => import("./pages/PersonalAnalytics.tsx"));
const SubmissionAuditor = lazy(() => import("./pages/SubmissionAuditor.tsx"));
const RiskAnalyzer = lazy(() => import("./pages/RiskAnalyzer.tsx"));
const HistoricalIntelligence = lazy(() => import("./pages/HistoricalIntelligence.tsx"));
const PolicyMonitor = lazy(() => import("./pages/PolicyMonitor.tsx"));
const WorkloadIntelligence = lazy(() => import("./pages/WorkloadIntelligence.tsx"));
const TrustIntelligence = lazy(() => import("./pages/TrustIntelligence.tsx"));
const BudgetIntelligence = lazy(() => import("./pages/BudgetIntelligence.tsx"));
const MyRadar = lazy(() => import("./pages/MyRadar.tsx"));
const FeasibilitySimulator = lazy(() => import("./pages/FeasibilitySimulator.tsx"));
const Mentors = lazy(() => import("./pages/Mentors.tsx"));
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
          <Route path="/teams" element={<TeamFormation />} />
          <Route path="/learning" element={<LearningRoadmap />} />
          <Route path="/dashboard/analytics" element={<PersonalAnalytics />} />
          <Route path="/auditor" element={<SubmissionAuditor />} />
          <Route path="/risk-analyzer" element={<RiskAnalyzer />} />
          <Route path="/historical" element={<HistoricalIntelligence />} />
          <Route path="/policy-changes" element={<PolicyMonitor />} />
          <Route path="/workload" element={<WorkloadIntelligence />} />
          <Route path="/trust-intelligence" element={<TrustIntelligence />} />
          <Route path="/budget-intelligence" element={<BudgetIntelligence />} />
          <Route path="/my-radar" element={<MyRadar />} />
          <Route path="/feasibility" element={<FeasibilitySimulator />} />
          <Route path="/mentors" element={<Mentors />} />
          <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
