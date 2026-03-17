/**
 * Shared layout for all protected (app) pages.
 * AppShell persists across page navigations — no more re-mount flicker.
 */
import AppShell from '../../components/layout/AppShell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
