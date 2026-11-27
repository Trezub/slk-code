import { describe, expect, it } from "vite-plus/test";
import { createWorkspaceRouting, decodeMessage, encodeJson } from "./PeerCodexProtocol.ts";

describe("linked Codex workspace routing", () => {
  it("passes parameterless notifications with null params through in both directions", () => {
    const routing = createWorkspaceRouting("machine-b", (url) => url);
    const initialized = encodeJson({ method: "initialized", params: null });
    expect(decodeMessage(initialized).params).toBeNull();
    expect(routing.outgoing(initialized)).toBe(initialized);
    expect(routing.incoming(initialized)).toBe(initialized);
  });

  it("uses the workspace machine's path for creation, resumption and subsequent turns", () => {
    const routing = createWorkspaceRouting("machine-b", (url) => url);
    const start = decodeMessage(
      routing.outgoing(
        encodeJson({
          id: 1,
          method: "thread/start",
          params: { cwd: "C:\\projects\\work", approvalPolicy: "on-request" },
        }),
      ),
    );
    expect(start.params?.cwd).toBeUndefined();
    expect(start.params?.approvalPolicy).toBe("on-request");
    expect(start.params?.environments).toEqual([
      {
        environmentId: "machine-b",
        cwd: "C:\\projects\\work",
        runtimeWorkspaceRoots: ["C:\\projects\\work"],
      },
    ]);
    const response = decodeMessage(
      routing.incoming(
        encodeJson({
          id: 1,
          result: { cwd: "/home/provider", thread: { id: "native-thread", cwd: "/home/provider" } },
        }),
      ),
    );
    expect(response.result).toEqual({
      cwd: "C:\\projects\\work",
      thread: { id: "native-thread", cwd: "C:\\projects\\work" },
    });
    const turn = decodeMessage(
      routing.outgoing(
        encodeJson({
          id: 2,
          method: "turn/start",
          params: { threadId: "native-thread", input: [] },
        }),
      ),
    );
    expect(turn.params?.environments).toEqual(start.params?.environments);
  });

  it("keeps authentication/configuration local to the provider and routes only T3's own MCP servers", () => {
    const routing = createWorkspaceRouting("machine-b", () => "http://provider-loopback/mcp/0");
    const request = decodeMessage(
      routing.outgoing(
        encodeJson({
          id: 1,
          method: "thread/start",
          params: {
            cwd: "/workspace",
            config: {
              "mcp_servers.t3-code": {
                url: "http://workspace-loopback/mcp",
                http_headers: { Authorization: "thread-token" },
              },
              "mcp_servers.other": { url: "https://other.example/mcp" },
            },
          },
        }),
      ),
    );
    expect(request.params?.config).toEqual({
      "mcp_servers.t3-code": {
        url: "http://provider-loopback/mcp/0",
        http_headers: { Authorization: "thread-token" },
      },
      "mcp_servers.other": { url: "https://other.example/mcp" },
    });
    const config = decodeMessage(
      routing.outgoing(
        encodeJson({
          id: 2,
          method: "config/read",
          params: { cwd: "/workspace", includeLayers: false },
        }),
      ),
    );
    expect(config.params).toEqual({ includeLayers: false });
  });

  it("passes approval replies and errors through without changing IDs or choices", () => {
    const routing = createWorkspaceRouting("machine-b", (url) => url);
    const response = encodeJson({ id: "approval", result: { decision: "decline" } });
    expect(routing.outgoing(response)).toBe(response);
    const error = encodeJson({ id: 7, error: { code: -1, message: "disconnected" } });
    expect(routing.incoming(error)).toBe(error);
  });
});
