import { createBrowserRouter, type RouteObject } from 'react-router';
import { HomePage } from '../pages/HomePage';
import { AppShell } from './AppShell';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      {
        index: true,
        element: <HomePage />,
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
