import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@x10/shared/runtime';

import { AboutPage } from './pages/AboutPage';
import { BrassTagsPage } from './pages/BrassTagsPage';
import { CoatCheckPage } from './pages/CoatCheckPage';
import { HomePage } from './pages/HomePage';
import { HookPlanPage } from './pages/HookPlanPage';
import { LostPropertyPage } from './pages/LostPropertyPage';
import { StocktakePage } from './pages/StocktakePage';

export function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <AppShell immersive>
            <HomePage />
          </AppShell>
        }
      />
      <Route
        path="/coat-check"
        element={
          <AppShell>
            <CoatCheckPage />
          </AppShell>
        }
      />
      <Route
        path="/brass-tags"
        element={
          <AppShell wide>
            <BrassTagsPage />
          </AppShell>
        }
      />
      <Route
        path="/hook-plan"
        element={
          <AppShell wide>
            <HookPlanPage />
          </AppShell>
        }
      />
      <Route
        path="/lost-property"
        element={
          <AppShell>
            <LostPropertyPage />
          </AppShell>
        }
      />
      <Route
        path="/stocktake"
        element={
          <AppShell>
            <StocktakePage />
          </AppShell>
        }
      />
      <Route
        path="/about"
        element={
          <AppShell>
            <AboutPage />
          </AppShell>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
