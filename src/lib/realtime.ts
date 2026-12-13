// Instant updates (phone sync, part 3). Each family has a Supabase Realtime broadcast channel
// whose name only its linked devices know (sync_settings hands it out). After a device sends a
// change it posts a "poke" there, and the others sync at once instead of within the minute.
// A poke carries no data: everything still goes through the token-checked database functions.
import { pokeTopic } from "./sync";

export interface Pokes {
  /** Tell the family's other devices to sync now (only while connected; they catch up anyway). */
  poke(): void;
  close(): void;
}

/** Listen for pokes on the family's channel. The Realtime client is only loaded once linked. */
export async function listenForPokes(url: string, key: string, channel: string, onPoke: () => void): Promise<Pokes> {
  const { RealtimeClient } = await import("@supabase/realtime-js");
  const client = new RealtimeClient(`${url.replace(/^http/, "ws")}/realtime/v1`, {
    params: { apikey: key },
    // As supabase-js does without a signed-in user: the project's public key is the token.
    accessToken: async () => key,
  });
  const ch = client.channel(pokeTopic(channel), { config: { broadcast: { self: false, ack: false } } });
  ch.on("broadcast", { event: "poke" }, () => onPoke());
  ch.subscribe();
  return {
    poke() {
      if (ch.state === "joined") void ch.send({ type: "broadcast", event: "poke", payload: {} });
    },
    close() {
      void client.removeChannel(ch);
      void client.disconnect();
    },
  };
}
