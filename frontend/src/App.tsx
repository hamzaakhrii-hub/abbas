import { useEffect, type ReactNode } from 'react';
import { RouterProvider, matchPath, navigate, useLocation } from './lib/router';
import { AuthProvider, homeFor, useAuth } from './lib/auth';
import { ToastProvider, Loader, TopProgress } from './components/ui';
import { PublicLayout, SiteProvider } from './pages/public/PublicLayout';
import { AboutPage, AcademicsPage, ClassDetailPage, ClassesPage, ContactPage, GalleryPage, HomePage, NoticesPage, NotFoundPage, PrivacyPage } from './pages/public/pages';
import { AdmissionsPage } from './pages/public/Admissions';
import { IdCardsPrint, CertificatePrint, ReceiptPrint } from './pages/print/PrintPages';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage } from './pages/public/Login';
import { DashboardApp } from './pages/dashboard/DashboardApp';
import { ChallanPage } from './pages/challan/ChallanPage';

const PUBLIC: [string, (p: Record<string, string>) => ReactNode][] = [
  ['/', () => <HomePage />],
  ['/about', () => <AboutPage />],
  ['/academics', () => <AcademicsPage />],
  ['/classes', () => <ClassesPage />],
  ['/classes/:grade', (p) => <ClassDetailPage grade={Number(p.grade)} />],
  ['/admissions', () => <AdmissionsPage />],
  ['/notices', () => <NoticesPage />],
  ['/gallery', () => <GalleryPage />],
  ['/contact', () => <ContactPage />],
  ['/privacy', () => <PrivacyPage />],
];

const TITLES: Record<string, string> = { '/challan/batch': 'Fee challans', '/about': 'About Us', '/academics': 'Academics', '/classes': 'Classes', '/admissions': 'Admissions', '/notices': 'Notice Board', '/gallery': 'Gallery', '/contact': 'Contact Us', '/privacy': 'Privacy Policy', '/login': 'Sign in', '/receipt': 'Fee receipt', '/forgot-password': 'Forgot password', '/reset-password': 'Choose a new password' };

function Routes() {
  const { path } = useLocation();
  const { user, loading } = useAuth();
  const role = path.split('/')[1];
  const isDashboard = ['admin', 'teacher', 'student', 'parent'].includes(role);

  useEffect(() => {
    document.title = TITLES[path] ? `${TITLES[path]} · Abbas Public School` : isDashboard ? `${role[0].toUpperCase()}${role.slice(1)} Portal · Abbas Public School` : 'Abbas Public School — Learn Today, Lead Tomorrow';
  }, [path, isDashboard, role]);

  useEffect(() => {
    if (loading) return;
    if (isDashboard && !user) navigate(`/login?next=${encodeURIComponent(path)}`, { replace: true });
    else if (isDashboard && user && user.role !== role) navigate(homeFor(user.role), { replace: true });
    else if (path === '/login' && user) navigate(homeFor(user.role), { replace: true });
  }, [loading, user, isDashboard, role, path]);

  if (path === '/login') return <LoginPage />;
  if (path === '/forgot-password') return <ForgotPasswordPage />;
  if (path === '/reset-password') return <ResetPasswordPage />;
  if (path.startsWith('/receipt/')) {
    if (loading) return <Loader full label="Preparing receipt…" />;
    if (!user) { navigate(`/login?next=${encodeURIComponent(path)}`, { replace: true }); return null; }
    return <ReceiptPrint key={path} id={Number(path.split('/')[2])} />;
  }
  if (path.startsWith('/print/')) {
    if (loading) return <Loader full label="Preparing…" />;
    if (!user || user.role !== 'admin') { navigate(user ? homeFor(user.role) : `/login?next=${encodeURIComponent(path)}`, { replace: true }); return null; }
    if (path === '/print/id-cards') return <IdCardsPrint />;
    const m = path.match(/^\/print\/certificate\/(\d+)$/);
    if (m) return <CertificatePrint key={path} id={Number(m[1])} />;
  }
  if (path.startsWith('/challan/')) {
    if (loading) return <Loader full label="Preparing challan…" />;
    if (!user) { navigate(`/login?next=${encodeURIComponent(path)}`, { replace: true }); return null; }
    const id = path.split('/')[2];
    return <ChallanPage key={path} id={id === 'batch' ? undefined : Number(id)} />;
  }
  if (isDashboard) {
    if (loading || !user || user.role !== role) return <Loader full label="Opening your portal…" />;
    return <DashboardApp user={user} />;
  }
  for (const [pattern, render] of PUBLIC) {
    const params = matchPath(pattern, path);
    if (params) return <PublicLayout><div key={path} className="page-enter">{render(params)}</div></PublicLayout>;
  }
  return <PublicLayout><NotFoundPage /></PublicLayout>;
}

export function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <AuthProvider>
          <SiteProvider>
            <TopProgress />
            <Routes />
          </SiteProvider>
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  );
}
