import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { Providers } from "./providers";
import { appRoutes } from "./router";

const router = createBrowserRouter(appRoutes);

export function App() {
  return (
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  );
}
