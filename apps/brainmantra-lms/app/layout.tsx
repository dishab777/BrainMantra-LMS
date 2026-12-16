import './globals.css'
import type { Metadata } from 'next'
export const metadata: Metadata = { title: 'BrainMantra LMS', description: 'BrainMantra Academy learning platform' }
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html> }
