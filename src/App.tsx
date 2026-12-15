import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import NewModel from "./pages/NewModel";
import Parameters from "./pages/Parameters";
import BroadQuestions from "./pages/BroadQuestions";
import Cases from "./pages/Cases";
import SubProfiles from "./pages/SubProfiles";
import Weights from "./pages/Weights";
import Predict from "./pages/Predict";
import Assets from "./pages/Assets";
import ModelSettings from "./pages/ModelSettings";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/models/new" element={<NewModel />} />
          <Route path="/models/:modelId/parameters" element={<Parameters />} />
          <Route path="/models/:modelId/broad-questions" element={<BroadQuestions />} />
          <Route path="/models/:modelId/cases" element={<Cases />} />
          <Route path="/models/:modelId/sub-profiles" element={<SubProfiles />} />
          <Route path="/models/:modelId/weights" element={<Weights />} />
          <Route path="/models/:modelId/assets" element={<Assets />} />
          <Route path="/models/:modelId/predict" element={<Predict />} />
          <Route path="/models/:modelId/settings" element={<ModelSettings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
