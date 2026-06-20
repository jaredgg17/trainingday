'use client'

import { useRouter } from 'next/navigation'
import Preloader from '@/components/ui/Preloader'

export default function WelcomePage() {
  const router = useRouter()

  return <Preloader onComplete={() => router.push('/dashboard')} />
}
