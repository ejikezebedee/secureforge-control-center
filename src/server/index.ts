import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 4317);
createApp().listen(port, "127.0.0.1", () => {
  console.log(`SecureForge API listening on http://127.0.0.1:${port}`);
});
