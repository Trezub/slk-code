// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- Exercises real owned subprocesses and WebSocket/HTTP connections at the transport boundary.
import { WebSocket, type RawData } from "ws";
import { describe, expect, it } from "vite-plus/test";
import { openProviderTransport } from "./PeerCodexTransport.ts";

const echo = `const {createInterface}=require('node:readline');createInterface({input:process.stdin}).on('line',line=>process.stdout.write(line+'\\n'));`;
const open = () =>
  openProviderTransport({ command: process.execPath, args: ["-e", echo], env: process.env });

describe("native linked provider transport", () => {
  it("exchanges provider frames and terminates its owned process when closed", async () => {
    const transport = await open();
    try {
      transport.send([{ kind: "provider", data: '{"id":1,"result":{"ok":true}}' }]);
      const batch = await transport.receive();
      expect(batch.frames).toEqual([{ kind: "provider", data: '{"id":1,"result":{"ok":true}}' }]);
    } finally {
      transport.close();
    }
    expect(transport.isClosed()).toBe(true);
    expect(() => transport.send([])).toThrow("Provider session ended");
  });

  it("multiplexes the native executor over the same link", async () => {
    const transport = await open();
    const socket = new WebSocket(transport.descriptor.executorUrl);
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once("open", resolve);
        socket.once("error", reject);
      });
      const connected = await transport.receive();
      const frame = connected.frames[0];
      expect(frame?.kind).toBe("executor-open");
      if (frame?.kind !== "executor-open") throw new Error("Missing executor connection");
      socket.send('{"method":"initialize"}');
      const request = await transport.receive();
      expect(request.frames).toEqual([
        { kind: "executor", id: frame.id, data: '{"method":"initialize"}' },
      ]);
      const received = new Promise<RawData>((resolve) => socket.once("message", resolve));
      transport.send([{ kind: "executor", id: frame.id, data: '{"result":{}}' }]);
      expect((await received).toString()).toBe('{"result":{}}');
    } finally {
      socket.terminate();
      transport.close();
    }
  });

  it("relays authenticated MCP requests back to the workspace and rejects unrelated paths", async () => {
    const transport = await open();
    try {
      const response = fetch(`${transport.descriptor.mcpUrl}0`, {
        method: "POST",
        headers: { Authorization: "thread-token" },
        body: '{"method":"tools/list"}',
      });
      const batch = await transport.receive();
      const frame = batch.frames[0];
      expect(frame?.kind).toBe("mcp-request");
      if (frame?.kind !== "mcp-request") throw new Error("Missing MCP request");
      expect(frame.headers.authorization).toBe("thread-token");
      expect(Buffer.from(frame.body, "base64").toString()).toBe('{"method":"tools/list"}');
      transport.send([
        {
          kind: "mcp-response",
          id: frame.id,
          status: 200,
          headers: { "content-type": "application/json" },
          body: Buffer.from('{"tools":[]}').toString("base64"),
        },
      ]);
      expect(await (await response).json()).toEqual({ tools: [] });
      expect((await fetch(new URL("/unrelated", transport.descriptor.mcpUrl))).status).toBe(404);
    } finally {
      transport.close();
    }
  });
});
