import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import LandingClient from '@/components/landing/LandingClient';

export default async function RootPage() {
  const session = await auth();
  if (session?.user?.id) redirect('/dashboard');

  return <LandingClient />;
}
