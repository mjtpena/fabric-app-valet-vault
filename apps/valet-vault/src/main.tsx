import {
  AlertTriangle,
  ClipboardCheck,
  Info,
  KeyRound,
  LayoutGrid,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { mountApp } from '@x10/shared/runtime';

import { App } from './App';
import { config } from './app.config';
import './index.css';

const icons: Record<string, React.ReactNode> = {
  '/': <LayoutGrid className="h-4 w-4" />,
  '/coat-check': <KeyRound className="h-4 w-4" />,
  '/brass-tags': <Tag className="h-4 w-4" />,
  '/hook-plan': <SlidersHorizontal className="h-4 w-4" />,
  '/lost-property': <AlertTriangle className="h-4 w-4" />,
  '/stocktake': <ClipboardCheck className="h-4 w-4" />,
  '/about': <Info className="h-4 w-4" />,
};

mountApp(
  {
    ...config,
    nav: config.nav.map((item) => ({ ...item, icon: icons[item.to] })),
  },
  <App />,
);
