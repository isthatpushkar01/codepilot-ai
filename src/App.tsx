import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { GlobalLoader } from './components/common/GlobalLoader';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { PublicLayout } from './components/layout/PublicLayout';

// Public Pages
const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const FeaturesPage = lazy(() =>
  import('./pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage }))
);
const DocumentationPage = lazy(() =>
  import('./pages/DocumentationPage').then((m) => ({ default: m.DocumentationPage }))
);
const HelpCenterPage = lazy(() =>
  import('./pages/HelpCenterPage').then((m) => ({ default: m.HelpCenterPage }))
);

// Auth Pages
const LoginPage = lazy(() =>
  import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const SignUpPage = lazy(() =>
  import('./pages/auth/SignUpPage').then((m) => ({ default: m.SignUpPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const CheckEmailPage = lazy(() =>
  import('./pages/auth/CheckEmailPage').then((m) => ({ default: m.CheckEmailPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const VerifyPendingPage = lazy(() =>
  import('./pages/auth/VerifyPendingPage').then((m) => ({ default: m.VerifyPendingPage }))
);
const VerifyCallbackPage = lazy(() =>
  import('./pages/auth/VerifyCallbackPage').then((m) => ({ default: m.VerifyCallbackPage }))
);

// Protected Workspace Pages
const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const RepositoriesPage = lazy(() =>
  import('./pages/RepositoriesPage').then((m) => ({ default: m.RepositoriesPage }))
);
const GitHubConnectPage = lazy(() =>
  import('./pages/GitHubConnectPage').then((m) => ({ default: m.GitHubConnectPage }))
);
const ZipUploadPage = lazy(() =>
  import('./pages/ZipUploadPage').then((m) => ({ default: m.ZipUploadPage }))
);
const RepositoryExplorerPage = lazy(() =>
  import('./pages/RepositoryExplorerPage').then((m) => ({ default: m.RepositoryExplorerPage }))
);
const AstExplorerPage = lazy(() =>
  import('./pages/AstExplorerPage').then((m) => ({ default: m.AstExplorerPage }))
);
const AstGraphPage = lazy(() =>
  import('./pages/AstGraphPage').then((m) => ({ default: m.AstGraphPage }))
);
const MultiAgentCenterPage = lazy(() =>
  import('./pages/MultiAgentCenterPage').then((m) => ({ default: m.MultiAgentCenterPage }))
);
const AgentDetailPage = lazy(() =>
  import('./pages/AgentDetailPage').then((m) => ({ default: m.AgentDetailPage }))
);
const RefactoringStudioPage = lazy(() =>
  import('./pages/RefactoringStudioPage').then((m) => ({ default: m.RefactoringStudioPage }))
);
const CodeDiffViewerPage = lazy(() =>
  import('./pages/CodeDiffViewerPage').then((m) => ({ default: m.CodeDiffViewerPage }))
);
const CodeQualityPage = lazy(() =>
  import('./pages/CodeQualityPage').then((m) => ({ default: m.CodeQualityPage }))
);
const BugDetectionPage = lazy(() =>
  import('./pages/BugDetectionPage').then((m) => ({ default: m.BugDetectionPage }))
);
const SecurityAnalysisPage = lazy(() =>
  import('./pages/SecurityAnalysisPage').then((m) => ({ default: m.SecurityAnalysisPage }))
);
const BugSecurityPage = lazy(() =>
  import('./pages/BugSecurityPage').then((m) => ({ default: m.BugSecurityPage }))
);
const TestingCenterPage = lazy(() =>
  import('./pages/TestingCenterPage').then((m) => ({ default: m.TestingCenterPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const ReportPreviewPage = lazy(() =>
  import('./pages/ReportPreviewPage').then((m) => ({ default: m.ReportPreviewPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const UserProfilePage = lazy(() =>
  import('./pages/UserProfilePage').then((m) => ({ default: m.UserProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, pendingVerificationEmail } = useAuth();
  if (loading) return <GlobalLoader variant="fullscreen" message="Authenticating your account..." />;
  if (!user) {
    if (pendingVerificationEmail) {
      return <Navigate to="/auth/verify-pending" replace />;
    }
    return <Navigate to="/auth/login" replace />;
  }
  if (user.emailVerified === false) {
    return <Navigate to="/auth/verify-pending" replace />;
  }
  return <DashboardLayout>{children}</DashboardLayout>;
}

function DualLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <GlobalLoader variant="fullscreen" message="Initializing CodePilot AI..." />;
  return user && user.emailVerified !== false ? (
    <DashboardLayout>{children}</DashboardLayout>
  ) : (
    <PublicLayout>{children}</PublicLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <WorkspaceProvider>
              <BrowserRouter>
                <Suspense fallback={<GlobalLoader variant="fullscreen" message="Initializing CodePilot AI..." />}>
                  <Routes>
                    {/* Public Entry & Marketing Routes */}
                    <Route path="/" element={<PublicLayout><LandingPage /></PublicLayout>} />
                    <Route path="/landing" element={<PublicLayout><LandingPage /></PublicLayout>} />
                    <Route path="/features" element={<PublicLayout><FeaturesPage /></PublicLayout>} />
                    <Route path="/documentation" element={<DualLayout><DocumentationPage /></DualLayout>} />
                    <Route path="/help" element={<DualLayout><HelpCenterPage /></DualLayout>} />

                    {/* Auth Enclave Routes */}
                    <Route path="/auth/login" element={<LoginPage />} />
                    <Route path="/auth/signup" element={<SignUpPage />} />
                    <Route path="/auth/verify-pending" element={<VerifyPendingPage />} />
                    <Route path="/auth/verify-callback" element={<VerifyCallbackPage />} />
                    <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/auth/check-email" element={<CheckEmailPage />} />
                    <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

                    {/* Protected Workspace Routes */}
                    <Route path="/overview" element={<ProtectedRoute><OverviewPage /></ProtectedRoute>} />
                    <Route path="/repositories" element={<ProtectedRoute><RepositoriesPage /></ProtectedRoute>} />
                    <Route path="/github" element={<ProtectedRoute><GitHubConnectPage /></ProtectedRoute>} />
                    <Route path="/repositories/github" element={<ProtectedRoute><GitHubConnectPage /></ProtectedRoute>} />
                    <Route path="/repositories/upload" element={<ProtectedRoute><ZipUploadPage /></ProtectedRoute>} />
                    <Route path="/repositories/explorer" element={<ProtectedRoute><RepositoryExplorerPage /></ProtectedRoute>} />
                    <Route path="/ast-explorer" element={<ProtectedRoute><AstExplorerPage /></ProtectedRoute>} />
                    <Route path="/ast-explorer/graph" element={<ProtectedRoute><AstGraphPage /></ProtectedRoute>} />
                    <Route path="/multi-agent-center" element={<ProtectedRoute><MultiAgentCenterPage /></ProtectedRoute>} />
                    <Route path="/multi-agent-center/:agentId" element={<ProtectedRoute><AgentDetailPage /></ProtectedRoute>} />
                    <Route path="/refactoring-studio" element={<ProtectedRoute><RefactoringStudioPage /></ProtectedRoute>} />
                    <Route path="/refactoring-studio/diff" element={<ProtectedRoute><CodeDiffViewerPage /></ProtectedRoute>} />
                    <Route path="/code-quality" element={<ProtectedRoute><CodeQualityPage /></ProtectedRoute>} />
                    <Route path="/bug-detection" element={<ProtectedRoute><BugDetectionPage /></ProtectedRoute>} />
                    <Route path="/security-analysis" element={<ProtectedRoute><SecurityAnalysisPage /></ProtectedRoute>} />
                    <Route path="/bug-detection-security" element={<ProtectedRoute><BugSecurityPage /></ProtectedRoute>} />
                    <Route path="/testing-center" element={<ProtectedRoute><TestingCenterPage /></ProtectedRoute>} />
                    <Route path="/reports" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
                    <Route path="/reports/:reportId" element={<ProtectedRoute><ReportPreviewPage /></ProtectedRoute>} />
                    <Route path="/history" element={<ProtectedRoute><HistoryPage /></ProtectedRoute>} />
                    <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
                    <Route path="/profile" element={<ProtectedRoute><UserProfilePage /></ProtectedRoute>} />
                    <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

                    {/* Fallback */}
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </BrowserRouter>
            </WorkspaceProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
