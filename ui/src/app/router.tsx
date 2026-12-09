import type { RouteObject } from "react-router-dom";
import {
  ChatPage,
  ChatRootRedirect,
  LoginPage,
  NotFoundPage,
} from "../pages";

export const appRoutes: RouteObject[] = [
  { path: "/", element: <ChatRootRedirect /> },
  { path: "/chat/new", element: <ChatPage /> },
  { path: "/chat/:conversationId", element: <ChatPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "*", element: <NotFoundPage /> },
];
