import type { Metadata } from 'next';
import { JoinWizard } from '@/presentation/components/JoinWizard';

export const metadata: Metadata = { title: 'Join an escrow' };

export default function Page() {
  return <JoinWizard />;
}
