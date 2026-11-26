// True inside the Konsol Kurasi (/governance) and Portal Admin (/admin) layouts, which draw
// their own sidebar and header. The router's page skeleton reads it so it does not draw the
// public site Navbar inside the console content area while a child page loads.
import { createContext } from "react";

export const InsideConsoleContext = createContext(false);
