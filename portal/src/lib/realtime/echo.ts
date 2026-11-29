import Echo from "laravel-echo";
import Pusher from "pusher-js";
import { api } from "@/api/client";

export type ReverbEcho = Echo<"reverb">;

export function createEcho(): ReverbEcho {
  return new Echo<"reverb">({
    broadcaster: "reverb",
    Pusher,
    key: import.meta.env.VITE_REVERB_APP_KEY,
    wsHost: import.meta.env.VITE_REVERB_HOST,
    wsPort: Number(import.meta.env.VITE_REVERB_PORT),
    wssPort: Number(import.meta.env.VITE_REVERB_PORT),
    forceTLS: import.meta.env.VITE_REVERB_SCHEME === "https",
    enabledTransports: ["ws", "wss"],
    channelAuthorization: {
      customHandler: ({ socketId, channelName }, callback) => {
        api
          .post<{ auth: string; channel_data?: string }>("/portal/broadcasting/auth", {
            socket_id: socketId,
            channel_name: channelName,
          })
          .then((response) => callback(null, response.data))
          .catch((error) => callback(error, null));
      },
    },
  });
}
