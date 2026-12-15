// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers -- Node callback adapter owns the native process, upgraded loopback sockets and their leases.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeHttp from "node:http";
import * as NodeReadline from "node:readline";
import { WebSocket, WebSocketServer } from "ws";
import type { PeerCodexFrame, PeerCodexResponse } from "@t3tools/contracts";

const MAX_BUFFER_BYTES = 32 * 1024 * 1024;
const MAX_BATCH_BYTES = 512 * 1024;
const LEASE_MS = 90_000;

/** Adapts Node process and loopback sockets to the peer link's bounded frame exchange. */
export async function openProviderTransport(input: {
  command: string;
  args: readonly string[];
  env: NodeJS.ProcessEnv;
  shell?: boolean;
}) {
  const sessionId = NodeCrypto.randomUUID();
  const frames: PeerCodexFrame[] = [];
  const sockets = new Map<string, WebSocket>();
  const responses = new Map<string, NodeHttp.ServerResponse>();
  let bytes = 0;
  let closed = false;
  let wake: (() => void) | undefined;
  let receiving = false;
  const provider = NodeChildProcess.spawn(input.command, [...input.args], {
    env: input.env,
    shell: input.shell ?? false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const http = NodeHttp.createServer();
  const websocket = new WebSocketServer({ noServer: true, maxPayload: MAX_BUFFER_BYTES });
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(lease);
    for (const socket of sockets.values()) socket.terminate();
    for (const response of responses.values()) response.destroy();
    sockets.clear();
    responses.clear();
    provider.stdin.destroy();
    provider.kill();
    websocket.close();
    http.closeAllConnections();
    http.close();
    wake?.();
  };
  let lease = setTimeout(close, LEASE_MS);
  lease.unref();
  const touch = () => {
    clearTimeout(lease);
    lease = setTimeout(close, LEASE_MS);
    lease.unref();
  };
  const push = (frame: PeerCodexFrame) => {
    if (closed) return;
    bytes += Buffer.byteLength(JSON.stringify(frame));
    if (bytes > MAX_BUFFER_BYTES) {
      close();
      return;
    }
    frames.push(frame);
    wake?.();
  };
  provider.once("error", close);
  provider.once("exit", close);
  provider.stdin.on("error", close);
  // Protocol logs may contain prompts and credentials. They stay on the provider host.
  provider.stderr.resume();
  const reader = NodeReadline.createInterface({ input: provider.stdout });
  reader.on("line", (data) => push({ kind: "provider", data }));
  http.on("upgrade", (request, socket, head) => {
    if (request.url !== `/executor/${sessionId}`) {
      socket.destroy();
      return;
    }
    websocket.handleUpgrade(request, socket, head, (connection) => {
      const id = NodeCrypto.randomUUID();
      sockets.set(id, connection);
      push({ kind: "executor-open", id });
      connection.on("message", (data) => push({ kind: "executor", id, data: data.toString() }));
      connection.on("error", () => close());
      connection.on("close", () => {
        sockets.delete(id);
        push({ kind: "executor-close", id });
      });
    });
  });
  http.on("request", (request, response) => {
    const prefix = `/mcp/${sessionId}/`;
    if (!request.url?.startsWith(prefix)) {
      response.writeHead(404).end();
      return;
    }
    const endpoint = request.url.slice(prefix.length);
    const chunks: Buffer[] = [];
    let length = 0;
    request.on("data", (chunk: Buffer) => {
      length += chunk.length;
      if (length > MAX_BUFFER_BYTES) request.destroy();
      else chunks.push(chunk);
    });
    request.on("end", () => {
      const id = NodeCrypto.randomUUID();
      responses.set(id, response);
      response.once("close", () => responses.delete(id));
      push({
        kind: "mcp-request",
        id,
        endpoint,
        method: request.method ?? "POST",
        headers: Object.fromEntries(
          Object.entries(request.headers).flatMap(([key, value]) =>
            typeof value === "string" ? [[key, value]] : [],
          ),
        ),
        body: Buffer.concat(chunks).toString("base64"),
      });
    });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      http.once("error", reject);
      http.listen(0, "127.0.0.1", resolve);
    });
    const address = http.address();
    if (address === null || typeof address === "string")
      throw new Error("Loopback listener unavailable.");
    const origin = `127.0.0.1:${address.port}`;
    return {
      close,
      isClosed: () => closed,
      send(incoming: readonly PeerCodexFrame[]) {
        touch();
        if (closed) throw new Error("Provider session ended.");
        for (const frame of incoming) {
          if (frame.kind === "provider") provider.stdin.write(`${frame.data}\n`);
          else if (frame.kind === "executor") sockets.get(frame.id)?.send(frame.data);
          else if (frame.kind === "executor-close") sockets.get(frame.id)?.close();
          else if (frame.kind === "mcp-response") {
            const response = responses.get(frame.id);
            if (!response) continue;
            responses.delete(frame.id);
            response.writeHead(frame.status, frame.headers);
            response.end(Buffer.from(frame.body, "base64"));
          }
        }
      },
      async receive(): Promise<PeerCodexResponse> {
        if (receiving) throw new Error("A receive is already active for this session.");
        receiving = true;
        touch();
        try {
          if (!closed && frames.length === 0) {
            await new Promise<void>((resolve) => {
              const timeout = setTimeout(resolve, 25_000);
              wake = () => {
                clearTimeout(timeout);
                resolve();
              };
            });
            wake = undefined;
          }
          const batch: PeerCodexFrame[] = [];
          let batchBytes = 0;
          while (frames.length > 0 && batchBytes < MAX_BATCH_BYTES) {
            const frame = frames.shift()!;
            const size = Buffer.byteLength(JSON.stringify(frame));
            bytes -= size;
            batchBytes += size;
            batch.push(frame);
          }
          return {
            sessionId,
            executorUrl: `ws://${origin}/executor/${sessionId}`,
            mcpUrl: `http://${origin}/mcp/${sessionId}/`,
            frames: batch,
            closed,
          };
        } finally {
          receiving = false;
        }
      },
      descriptor: {
        sessionId,
        executorUrl: `ws://${origin}/executor/${sessionId}`,
        mcpUrl: `http://${origin}/mcp/${sessionId}/`,
        frames: [],
        closed: false,
      } satisfies PeerCodexResponse,
    };
  } catch (error) {
    close();
    throw error;
  }
}
