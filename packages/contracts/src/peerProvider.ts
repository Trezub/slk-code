import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ProviderInstanceId } from "./providerInstance.ts";

export const PEER_CODEX_ROUTE = "/api/peer/codex";
export const PeerCodexProviders = Schema.Struct({
  providers: Schema.Array(
    Schema.Struct({ instanceId: ProviderInstanceId, displayName: Schema.String }),
  ),
});
export const PeerCodexFrame = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("provider"), data: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("executor-open"), id: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("executor-close"), id: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("executor"), id: Schema.String, data: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("mcp-request"),
    id: Schema.String,
    endpoint: Schema.String,
    method: Schema.String,
    headers: Schema.Record(Schema.String, Schema.String),
    body: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("mcp-response"),
    id: Schema.String,
    status: Schema.Number,
    headers: Schema.Record(Schema.String, Schema.String),
    body: Schema.String,
  }),
]);
export type PeerCodexFrame = typeof PeerCodexFrame.Type;
export const PeerCodexRequest = Schema.Union([
  Schema.Struct({ action: Schema.Literal("open"), instanceId: ProviderInstanceId }),
  Schema.Struct({ action: Schema.Literal("receive"), sessionId: TrimmedNonEmptyString }),
  Schema.Struct({
    action: Schema.Literal("send"),
    sessionId: TrimmedNonEmptyString,
    frames: Schema.Array(PeerCodexFrame),
  }),
  Schema.Struct({ action: Schema.Literal("close"), sessionId: TrimmedNonEmptyString }),
]);
export type PeerCodexRequest = typeof PeerCodexRequest.Type;
export const PeerCodexResponse = Schema.Struct({
  sessionId: Schema.String,
  executorUrl: Schema.String,
  mcpUrl: Schema.String,
  frames: Schema.Array(PeerCodexFrame),
  closed: Schema.Boolean,
});
export type PeerCodexResponse = typeof PeerCodexResponse.Type;
