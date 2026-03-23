import { createBrowserRouter, Outlet } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { DashboardPage } from "../pages/DashboardPage";
import { LogsPage } from "../pages/LogsPage";
import { ProviderInstanceChatPage } from "../pages/ProviderInstanceChatPage";
import { ProviderInstanceHistoryPage } from "../pages/ProviderInstanceHistoryPage";
import { ProviderInstanceLayout } from "../pages/ProviderInstanceLayout";
import { ProviderWorkspacePage } from "../pages/ProviderWorkspacePage";
import { ProvidersPage } from "../pages/ProvidersPage";

function RootLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: <DashboardPage />,
      },
      {
        path: "providers",
        element: <ProvidersPage />,
      },
      {
        path: "providers/:providerId",
        element: <ProviderWorkspacePage />,
      },
      {
        path: "providers/:providerId/:instanceId",
        element: <ProviderInstanceLayout />,
        children: [
          {
            path: "chat",
            element: <ProviderInstanceChatPage />,
          },
          {
            path: "history",
            element: <ProviderInstanceHistoryPage />,
          },
        ],
      },
      {
        path: "logs",
        element: <LogsPage />,
      },
    ],
  },
]);
