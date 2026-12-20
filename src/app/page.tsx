'use client';

import dynamic from 'next/dynamic';
import { ErrorBoundary } from '../components/Win95/ErrorBoundary';

// Dynamically import Desktop with ssr: false so CodeMirror & sql.js initialize in browser
const AppShellRouter = dynamic(
  () => import('../components/Studio/AppShellRouter').then((mod) => mod.AppShellRouter),
  { ssr: false }
);

export default function Home() {
  return (
    <ErrorBoundary>
      <AppShellRouter />
    </ErrorBoundary>
  );
}
