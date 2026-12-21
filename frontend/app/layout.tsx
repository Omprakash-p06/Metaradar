import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './globals.css'
import { ThemeProvider } from '@/components/theme/ThemeProvider'
import { AuthProvider } from '@/context/AuthContext'
import { ScrollReveal } from '@/components/common/ScrollReveal'

export const metadata: Metadata = {
  title: 'MetaRadar | Decision Intelligence',
  description: 'A real-time decision intelligence workspace for the haemophilia landscape.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f7f7' },
    { media: '(prefers-color-scheme: dark)', color: '#081418' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <body className="antialiased bg-background text-foreground min-h-screen font-sans">
        <ThemeProvider>
          <AuthProvider>
            <ScrollReveal />
            {children}
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
