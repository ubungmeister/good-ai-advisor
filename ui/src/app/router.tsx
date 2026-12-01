import type { RouteObject } from "react-router-dom";
import { ChatPage, LoginPage, NotFoundPage } from "../pages";

export const appRoutes: RouteObject[] = [
  { path: "/", element: <ChatPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "*", element: <NotFoundPage /> },
];
