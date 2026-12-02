import { initBotId } from "botid/client/core";

// Vercel BotID: runs an invisible check in the browser and attaches proof to these requests.
// The matching server check is `checkBotId()` inside lib/security.ts (guard).
// Keep this list in sync with the routes that call guard().
initBotId({
  protect: [
    { path: "/api/explain", method: "POST" },
    { path: "/api/ask", method: "POST" },
    { path: "/api/tts", method: "POST" },
    { path: "/api/stt", method: "POST" },
    { path: "/api/polish", method: "POST" },
    { path: "/api/speak", method: "GET" },
  ],
});
