import type { Metadata } from 'next';
import { PublicShell } from '@/components/common/PublicShell';
import { SupplierRegisterForm } from '@/components/supplier/SupplierRegisterForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Supplier onboarding',
};

export default function SupplierRegisterPage() {
  return (
    <PublicShell desktop sidebar>
      <SupplierRegisterForm />
    </PublicShell>
  );
}
