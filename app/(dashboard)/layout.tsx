import { DashboardLayoutClient } from '@/components/layout/DashboardLayoutClient';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <DashboardLayoutClient />
      {/* Les pages de route ne sont plus montées (elles tournaient cachées en arrière-plan) :
          une adresse directe ouvre l'onglet correspondant (DashboardLayoutClient). */}
      {process.env.NEXT_PUBLIC_LEGACY_ROUTE_PAGES === '1' && <div className="hidden">{children}</div>}
    </>
  );
}
