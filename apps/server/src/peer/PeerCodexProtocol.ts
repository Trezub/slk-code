import * as Schema from "effect/Schema";
import * as Option from "effect/Option";

const Message = Schema.Struct({
  id: Schema.optionalKey(Schema.Union([Schema.String, Schema.Number])),
  method: Schema.optionalKey(Schema.String),
  // Codex serializes parameterless notifications (including initialized) with null params.
  params: Schema.optionalKey(Schema.NullOr(Schema.Record(Schema.String, Schema.Json))),
  result: Schema.optionalKey(Schema.Json),
  error: Schema.optionalKey(Schema.Json),
});
export const decodeMessage = Schema.decodeUnknownSync(Schema.fromJsonString(Message));
const decodeRecord = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json));
const record = (value: Schema.Json | undefined) => {
  const decoded = decodeRecord(value);
  return Option.isSome(decoded) ? { ...decoded.value } : undefined;
};
export const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

/** Keeps provider configuration on its host and every workspace operation on the selecting machine. */
export function createWorkspaceRouting(environmentId: string, rewriteMcp: (url: string) => string) {
  const cwdByThread = new Map<string, string>();
  const cwdByRequest = new Map<string | number, string>();
  return {
    outgoing(data: string) {
      const message = decodeMessage(data);
      const params = message.params ? { ...message.params } : undefined;
      if (!params) return data;
      const config = record(params.config);
      if (config)
        for (const name of ["mcp_servers.t3-code", "mcp_servers.t3-code-direct"]) {
          const server = record(config[name]);
          if (server && typeof server.url === "string")
            config[name] = { ...server, url: rewriteMcp(server.url) };
        }
      if (config) params.config = config;
      if (
        [
          "thread/start",
          "thread/resume",
          "thread/fork",
          "thread/settings/update",
          "turn/start",
        ].includes(message.method ?? "")
      ) {
        const cwd =
          typeof params.cwd === "string"
            ? params.cwd
            : typeof params.threadId === "string"
              ? cwdByThread.get(params.threadId)
              : undefined;
        if (cwd) {
          params.environments = [{ environmentId, cwd, runtimeWorkspaceRoots: [cwd] }];
          if (message.id !== undefined) cwdByRequest.set(message.id, cwd);
        }
        delete params.cwd;
      } else if (message.method === "config/read") delete params.cwd;
      return encodeJson({ ...message, params });
    },
    incoming(data: string) {
      const message = decodeMessage(data);
      const cwd = message.id === undefined ? undefined : cwdByRequest.get(message.id);
      if (message.id !== undefined) cwdByRequest.delete(message.id);
      const result = record(message.result);
      const thread = record(result?.thread);
      if (cwd && result && thread && typeof thread.id === "string") {
        cwdByThread.set(thread.id, cwd);
        return encodeJson({ ...message, result: { ...result, cwd, thread: { ...thread, cwd } } });
      }
      return data;
    },
  };
}
