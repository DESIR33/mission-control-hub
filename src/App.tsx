import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { AppLayout } from "@/components/AppLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PageSkeleton } from "@/components/ui/page-skeleton";

// Lazy-loaded pages
const Index = lazy(() => import("./pages/Index"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const OutlookCallbackPage = lazy(() => import("./pages/OutlookCallbackPage"));
const YouTubeCallbackPage = lazy(() => import("./pages/YouTubeCallbackPage"));
const Tasks = lazy(() => import("./pages/Tasks"));
const TasksPage = lazy(() => import("./pages/tasks/TasksPage"));
const TaskDetailPage = lazy(() => import("./pages/tasks/TaskDetailPage"));
const TaskProjectsPage = lazy(() => import("./pages/tasks/TaskProjectsPage"));
const TaskProjectDetailPage = lazy(() => import("./pages/tasks/TaskProjectDetailPage"));
const SpacesPage = lazy(() => import("./pages/tasks/SpacesPage"));
const SpaceDetailPage = lazy(() => import("./pages/tasks/SpaceDetailPage"));
const MonetizationPage = lazy(() => import("./pages/MonetizationPage"));
const ContentProjectsPage = lazy(() => import("./pages/ContentProjectsPage"));
const VideoQueueFormPage = lazy(() => import("./pages/VideoQueueFormPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const InboxPage = lazy(() => import("./pages/InboxPage"));
const IntegrationsPage = lazy(() => import("./pages/IntegrationsPage"));
const WeeklyReportPage = lazy(() => import("./pages/WeeklyReportPage"));
const AffiliateProgramPage = lazy(() => import("./pages/AffiliateProgramPage"));
const NewAffiliateProgramPage = lazy(() => import("./pages/NewAffiliateProgramPage"));
const EditAffiliateProgramPage = lazy(() => import("./pages/EditAffiliateProgramPage"));
const AddTransactionPage = lazy(() => import("./pages/AddTransactionPage"));
const EditCompanyPage = lazy(() => import("./pages/EditCompanyPage"));
const EditTransactionPage = lazy(() => import("./pages/EditTransactionPage"));
const AddCompanyPage = lazy(() => import("./pages/AddCompanyPage"));
const AddContactPage = lazy(() => import("./pages/AddContactPage"));
const AddProductTransactionPage = lazy(() => import("./pages/AddProductTransactionPage"));
const ProductDetailPage = lazy(() => import("./pages/ProductDetailPage"));
const NewSponsorshipPage = lazy(() => import("./pages/NewSponsorshipPage"));
const EditSponsorshipPage = lazy(() => import("./pages/EditSponsorshipPage"));
const VideoDetailPage = lazy(() => import("./pages/VideoDetailPage"));
const WeeklySprintPage = lazy(() => import("./pages/WeeklySprintPage"));
const CompanyProfilePage = lazy(() => import("./pages/CompanyProfilePage"));
const ContactProfilePage = lazy(() => import("./pages/ContactProfilePage"));
const EditContactPage = lazy(() => import("./pages/EditContactPage"));
const NetworkPage = lazy(() => import("./pages/NetworkPage"));
const YouTubeHubPage = lazy(() => import("./pages/YouTubeHubPage").then(m => ({ default: m.default })));
const GrowthPage = lazy(() => import("./pages/YouTubeHubPage").then(m => ({ default: m.GrowthPage })));
const AIHubPage = lazy(() => import("./pages/AIHubPage"));
const ProposalDetailPage = lazy(() => import("./pages/ProposalDetailPage"));
const TrendScannerPage = lazy(() => import("./pages/TrendScannerPage"));
const ExpenseTrackerPage = lazy(() => import("./pages/ExpenseTrackerPage"));
const AddExpensePage = lazy(() => import("./pages/AddExpensePage"));
const EditExpensePage = lazy(() => import("./pages/EditExpensePage"));
const FinanceCommandCenterPage = lazy(() => import("./pages/FinanceCommandCenterPage"));
const HermesChatPage = lazy(() => import("./pages/HermesChatPage"));
const SubscriberProfilePage = lazy(() => import("./pages/SubscriberProfilePage"));
const SubscriberGuidesPage = lazy(() => import("./pages/SubscriberGuidesPage"));
const SubscriberSequencesPage = lazy(() => import("./pages/SubscriberSequencesPage"));
const SubscriberDashboardPage = lazy(() => import("./pages/SubscriberDashboardPage"));
const SubscribersListPage = lazy(() => import("./pages/SubscribersListPage"));
const OperationsCenterPage = lazy(() => import("./pages/OperationsCenterPage"));
const MemoryCapturePage = lazy(() => import("./pages/MemoryCapturePage"));
const MemoryDashboardPage = lazy(() => import("./pages/MemoryDashboardPage"));
const MemoryReviewPage = lazy(() => import("./pages/MemoryReviewPage"));
const ConversationMemoryExtractPage = lazy(() => import("./pages/ConversationMemoryExtractPage"));
const MemoryScopingPage = lazy(() => import("./pages/MemoryScopingPage"));
const MemoryConsolidationPage = lazy(() => import("./pages/MemoryConsolidationPage"));
const MemoryConflictsPage = lazy(() => import("./pages/MemoryConflictsPage"));
const MemoryKnowledgeGraphPage = lazy(() => import("./pages/MemoryKnowledgeGraphPage"));
const MemorySearchPage = lazy(() => import("./pages/MemorySearchPage"));
const MemoryAnalyticsPage = lazy(() => import("./pages/MemoryAnalyticsPage"));
const SemanticMemoryBrowserPage = lazy(() => import("./pages/SemanticMemoryBrowserPage"));
const MemoryDigestPage = lazy(() => import("./pages/MemoryDigestPage"));
const MemoryDetailPage = lazy(() => import("./pages/MemoryDetailPage"));
const BriefingDetailPage = lazy(() => import("./pages/BriefingDetailPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 rounded-lg bg-foreground flex items-center justify-center animate-pulse">
          <span className="text-background font-bold text-sm">D</span>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 rounded-lg bg-foreground flex items-center justify-center animate-pulse">
          <span className="text-background font-bold text-sm">D</span>
        </div>
      </div>
    );
  }
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Wraps a lazy page in Suspense + ErrorBoundary */
function LazyPage({ children, section }: { children: React.ReactNode; section?: string }) {
  return (
    <ErrorBoundary section={section}>
      <Suspense fallback={<PageSkeleton />}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<PublicRoute><LazyPage section="Auth"><AuthPage /></LazyPage></PublicRoute>} />
            <Route path="/reset-password" element={<LazyPage section="Reset Password"><ResetPasswordPage /></LazyPage>} />
            <Route path="/auth/outlook/callback" element={<LazyPage section="Outlook"><OutlookCallbackPage /></LazyPage>} />
            <Route path="/auth/youtube/callback" element={<LazyPage section="YouTube"><YouTubeCallbackPage /></LazyPage>} />
            <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
              <Route path="/" element={<LazyPage section="Dashboard"><Index /></LazyPage>} />
              <Route path="/hermes" element={<LazyPage section="Hermes"><HermesChatPage /></LazyPage>} />

              {/* Content Pipeline */}
              <Route path="/content" element={<LazyPage section="Content"><ContentProjectsPage /></LazyPage>} />
              <Route path="/content/create" element={<LazyPage section="Create Content"><VideoQueueFormPage /></LazyPage>} />
              <Route path="/content/:id/edit" element={<LazyPage section="Edit Content"><VideoQueueFormPage /></LazyPage>} />
              <Route path="/trends" element={<LazyPage section="Trend Scanner"><TrendScannerPage /></LazyPage>} />

              {/* Content Management (YouTube Hub) */}
              <Route path="/youtube" element={<Navigate to="/youtube/dashboard" replace />} />
              <Route path="/youtube/:section" element={<LazyPage section="YouTube Hub"><YouTubeHubPage /></LazyPage>} />
              <Route path="/analytics/videos/:youtubeVideoId" element={<LazyPage section="Video Detail"><VideoDetailPage /></LazyPage>} />

              {/* Growth */}
              <Route path="/growth" element={<Navigate to="/growth/forecast" replace />} />
              <Route path="/growth/:section" element={<LazyPage section="Growth"><GrowthPage /></LazyPage>} />

              {/* Finance */}
              <Route path="/revenue" element={<Navigate to="/revenue/overview" replace />} />
              <Route path="/revenue/:tab" element={<LazyPage section="Revenue"><MonetizationPage /></LazyPage>} />
              <Route path="/finance" element={<Navigate to="/finance/hub/overview" replace />} />
              <Route path="/finance/hub/:tab" element={<LazyPage section="Finance Command Center"><FinanceCommandCenterPage /></LazyPage>} />
              <Route path="/finance/expenses/new" element={<LazyPage section="Add Expense"><AddExpensePage /></LazyPage>} />
              <Route path="/finance/expenses/:id/edit" element={<LazyPage section="Edit Expense"><EditExpensePage /></LazyPage>} />
              <Route path="/finance/expenses/:tab" element={<LazyPage section="Expenses"><ExpenseTrackerPage /></LazyPage>} />
              <Route path="/affiliate-program/new" element={<LazyPage section="New Affiliate"><NewAffiliateProgramPage /></LazyPage>} />
              <Route path="/affiliate-program/:id" element={<LazyPage section="Affiliate Program"><AffiliateProgramPage /></LazyPage>} />
              <Route path="/affiliate-program/:id/edit" element={<LazyPage section="Edit Affiliate"><EditAffiliateProgramPage /></LazyPage>} />
              <Route path="/affiliate-program/:id/add-transaction" element={<LazyPage section="Add Transaction"><AddTransactionPage /></LazyPage>} />
              <Route path="/affiliate-program/:id/edit-transaction" element={<LazyPage section="Edit Transaction"><EditTransactionPage /></LazyPage>} />
              <Route path="/sponsorship/new" element={<LazyPage section="New Sponsorship"><NewSponsorshipPage /></LazyPage>} />
              <Route path="/sponsorship/:id/edit" element={<LazyPage section="Edit Sponsorship"><EditSponsorshipPage /></LazyPage>} />
              <Route path="/add-transaction" element={<LazyPage section="Add Transaction"><AddProductTransactionPage /></LazyPage>} />
              <Route path="/add-transaction/:id" element={<LazyPage section="Add Transaction"><AddProductTransactionPage /></LazyPage>} />
              <Route path="/products/:id" element={<LazyPage section="Product Detail"><ProductDetailPage /></LazyPage>} />

              {/* Network */}
              <Route path="/network" element={<Navigate to="/network/contacts" replace />} />
              <Route path="/network/:section" element={<LazyPage section="Network"><NetworkPage /></LazyPage>} />
              <Route path="/relationships/new-company" element={<LazyPage section="Add Company"><AddCompanyPage /></LazyPage>} />
              <Route path="/relationships/new-contact" element={<LazyPage section="Add Contact"><AddContactPage /></LazyPage>} />
              <Route path="/relationships/companies/:companyId" element={<LazyPage section="Company Profile"><CompanyProfilePage /></LazyPage>} />
              <Route path="/relationships/companies/:companyId/edit" element={<LazyPage section="Edit Company"><EditCompanyPage /></LazyPage>} />
              <Route path="/relationships/contacts/:contactId" element={<LazyPage section="Contact Profile"><ContactProfilePage /></LazyPage>} />
              <Route path="/contacts/:contactId" element={<LazyPage section="Contact Profile"><ContactProfilePage /></LazyPage>} />
              <Route path="/contacts/:contactId/edit" element={<LazyPage section="Edit Contact"><EditContactPage /></LazyPage>} />

              {/* Subscribers */}
              <Route path="/subscribers" element={<LazyPage section="All Subscribers"><SubscribersListPage /></LazyPage>} />
              <Route path="/subscribers/dashboard" element={<LazyPage section="Subscriber Dashboard"><SubscriberDashboardPage /></LazyPage>} />
              <Route path="/subscribers/guides" element={<LazyPage section="Subscriber Guides"><SubscriberGuidesPage /></LazyPage>} />
              <Route path="/subscribers/sequences" element={<LazyPage section="Subscriber Sequences"><SubscriberSequencesPage /></LazyPage>} />
              <Route path="/subscribers/:subscriberId" element={<LazyPage section="Subscriber Profile"><SubscriberProfilePage /></LazyPage>} />

              {/* Reports */}
              <Route path="/reports" element={<Navigate to="/reports/weekly" replace />} />
              <Route path="/reports/weekly" element={<LazyPage section="Weekly Report"><WeeklyReportPage /></LazyPage>} />

              {/* AI Hub */}
              <Route path="/ai" element={<Navigate to="/ai/chat" replace />} />
              <Route path="/ai/proposals/:proposalId" element={<LazyPage section="Proposal Detail"><ProposalDetailPage /></LazyPage>} />
              <Route path="/ai/:tab" element={<LazyPage section="AI Hub"><AIHubPage /></LazyPage>} />
              <Route path="/memory/capture" element={<LazyPage section="Memory Capture"><MemoryCapturePage /></LazyPage>} />
              <Route path="/memory/review" element={<LazyPage section="Memory Review"><MemoryReviewPage /></LazyPage>} />
              <Route path="/memory/extract" element={<LazyPage section="Memory Extract"><ConversationMemoryExtractPage /></LazyPage>} />
              <Route path="/memory/scoping" element={<LazyPage section="Memory Scoping"><MemoryScopingPage /></LazyPage>} />
              <Route path="/memory/consolidation" element={<LazyPage section="Memory Consolidation"><MemoryConsolidationPage /></LazyPage>} />
              <Route path="/memory/conflicts" element={<LazyPage section="Memory Conflicts"><MemoryConflictsPage /></LazyPage>} />
              <Route path="/memory/graph" element={<LazyPage section="Knowledge Graph"><MemoryKnowledgeGraphPage /></LazyPage>} />
              <Route path="/memory/search" element={<LazyPage section="Memory Search"><MemorySearchPage /></LazyPage>} />
              <Route path="/memory/analytics" element={<LazyPage section="Memory Analytics"><MemoryAnalyticsPage /></LazyPage>} />
              <Route path="/memory/semantic" element={<LazyPage section="Semantic Browser"><SemanticMemoryBrowserPage /></LazyPage>} />
              <Route path="/memory/digest" element={<LazyPage section="Memory Digest"><MemoryDigestPage /></LazyPage>} />
              <Route path="/memory/:memoryId" element={<LazyPage section="Memory Detail"><MemoryDetailPage /></LazyPage>} />
              <Route path="/briefing/:briefingDate" element={<LazyPage section="Daily Briefing"><BriefingDetailPage /></LazyPage>} />
              <Route path="/briefing" element={<LazyPage section="Daily Briefing"><BriefingDetailPage /></LazyPage>} />

              {/* Task routes */}
              <Route path="/tasks/spaces" element={<LazyPage section="Spaces"><SpacesPage /></LazyPage>} />
              <Route path="/tasks/spaces/:spaceId" element={<LazyPage section="Space Detail"><SpaceDetailPage /></LazyPage>} />
              <Route path="/tasks/inbox" element={<LazyPage section="Tasks"><TasksPage defaultView="inbox" /></LazyPage>} />
              <Route path="/tasks/all" element={<LazyPage section="Tasks"><TasksPage defaultView="board" /></LazyPage>} />
              <Route path="/tasks/board" element={<LazyPage section="Tasks"><TasksPage defaultView="board" /></LazyPage>} />
              <Route path="/tasks/calendar" element={<LazyPage section="Tasks"><TasksPage defaultView="calendar" /></LazyPage>} />
              <Route path="/tasks/projects" element={<LazyPage section="Tasks"><TaskProjectsPage /></LazyPage>} />
              <Route path="/tasks/projects/:projectId" element={<LazyPage section="Tasks"><TaskProjectDetailPage /></LazyPage>} />
              <Route path="/tasks/:taskId" element={<LazyPage section="Tasks"><TaskDetailPage /></LazyPage>} />

              {/* Growth Sprints */}
              <Route path="/sprints" element={<LazyPage section="Sprints"><WeeklySprintPage /></LazyPage>} />

              {/* Operations Center */}
              <Route path="/operations" element={<LazyPage section="Operations Center"><OperationsCenterPage /></LazyPage>} />

              {/* Communication */}
              <Route path="/inbox" element={<LazyPage section="Inbox"><InboxPage /></LazyPage>} />
              <Route path="/inbox/*" element={<LazyPage section="Inbox"><InboxPage /></LazyPage>} />
              <Route path="/notifications" element={<LazyPage section="Notifications"><NotificationsPage /></LazyPage>} />

              {/* Integrations */}
              <Route path="/integrations" element={<LazyPage section="Integrations"><IntegrationsPage /></LazyPage>} />

              {/* System */}
              <Route path="/settings" element={<LazyPage section="Settings"><SettingsPage /></LazyPage>} />

              {/* Backward-compatibility redirects */}
              <Route path="/partnerships" element={<Navigate to="/network/contacts" replace />} />
              <Route path="/relationships" element={<Navigate to="/network/contacts" replace />} />
              <Route path="/deals" element={<Navigate to="/network/contacts" replace />} />
              <Route path="/discover" element={<Navigate to="/network/contacts" replace />} />
              <Route path="/collaborations" element={<Navigate to="/network/contacts" replace />} />
              <Route path="/analytics" element={<Navigate to="/youtube/dashboard" replace />} />
              <Route path="/command-center" element={<Navigate to="/youtube/dashboard" replace />} />
              <Route path="/comments" element={<Navigate to="/youtube/comments" replace />} />
              <Route path="/tasks" element={<Navigate to="/tasks/all" replace />} />
              <Route path="/chat" element={<Navigate to="/ai/chat" replace />} />
              <Route path="/ai-bridge" element={<Navigate to="/ai/proposals" replace />} />
              <Route path="/agents" element={<Navigate to="/ai/agents" replace />} />
              <Route path="/memory" element={<LazyPage section="Memory Dashboard"><MemoryDashboardPage /></LazyPage>} />
              <Route path="/monetization" element={<Navigate to="/revenue/overview" replace />} />
              <Route path="/sequences" element={<Navigate to="/inbox" replace />} />
              <Route path="/projects" element={<Navigate to="/content" replace />} />
            </Route>
            <Route path="*" element={<LazyPage section="Not Found"><NotFound /></LazyPage>} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
