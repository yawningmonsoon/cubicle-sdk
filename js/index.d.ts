import type { RouteOp, ToolName, SellerId, VenueOp, ToolArgs, RouteBody } from "./gen/ops";
export type { RouteOp, ToolName, SellerId, VenueOp, ToolArgs, RouteBody } from "./gen/ops";

export declare const URL_DEFAULT: string;
export declare const PROTOCOL: string;
export declare const REASONS: readonly ("unreachable" | "not_json" | "key_host" | "not_https" | "redirect" | "no_key" | "key_file_open" | "not_in_manifest" | "bad_arguments" | "not_served")[];
export type Reason = (typeof REASONS)[number];
export declare function keyFile(): string;
export declare function codeOf(body: unknown): string | null;

/** A refusal: the server's own code (null when its answer names none), the JSON-RPC integer, or the SDK's own reason. */
export declare class CubicleError extends Error {
  status: number;
  code: string | null;
  rpc: number | null;
  reason: Reason | null;
  op: string | null;
  next: Record<string, unknown> | null;
  body: unknown;
  facts: Record<string, unknown> | null;
  is(x: string | number): boolean;
  toJSON(): { status: number; code: string | null; rpc: number | null; reason: Reason | null; op: string | null; message: string; next: unknown; facts: Record<string, unknown> | null };
}

export type HostName = "deck" | "venue" | "hosting" | "coord";
export type Fetch = (url: string, init?: Record<string, unknown>) => Promise<Response>;
export declare function keyedRefusal(base: string, url: string): "key_host" | "not_https" | null;
export declare class Transport {
  readonly hosts: Readonly<Record<HostName, string>>;
  readonly signedIn: boolean;
  constructor(options: { hosts: Partial<Record<HostName, string>>; keys?: { cubicle?: string | null; coord?: string | null }; fetch?: Fetch; timeoutMs?: number; sessionCookie?: string; userAgent?: string });
  hasKey(kind?: "cubicle" | "coord"): boolean;
  setKey(kind: "cubicle" | "coord", value: string | null): void;
  url(host: HostName, path: string, query?: Record<string, unknown>): string;
  send(call: { host: HostName; method?: string; path: string; query?: Record<string, unknown>; body?: unknown; auth?: null | "bearer" | "x-api-key" | "session" | "optional"; op?: string; accept?: string; carriesKey?: boolean }): Promise<{ status: number; body: any; headers: Headers }>;
}
export declare class Ops {
  manifest: any;
  route(op: RouteOp | string): any;
  tool(name: ToolName | string, seller?: SellerId | null): any;
  seller(id: SellerId | string): any;
  venueCall(op: VenueOp | string): any;
  coordOp(name: string, method: string): any;
}
export declare function argProblems(schema: unknown, args: unknown): { missing: string[]; unknown: string[]; wrong: string[] } | null;

type Input<B = unknown> = { params?: Record<string, string>; query?: Record<string, unknown>; body?: B };
export declare class CubicleClient {
  readonly signedIn: boolean;
  readonly ops: Ops;
  readonly transport: Transport;
  /** a verb per deck route, generated from the manifest */
  op: { [K in RouteOp]: (input?: Input<K extends keyof RouteBody ? RouteBody[K] : unknown>) => Promise<any> };
  /** a verb per tool, generated from the manifest */
  call: { [K in ToolName]: (args?: ToolArgs[K], options?: { seller?: SellerId }) => Promise<any> };
  constructor(options?: { key?: string | null; coordKey?: string | null; hosts?: Partial<Record<HostName, string>>; fetch?: Fetch; timeoutMs?: number; ops?: Ops });
  route(op: RouteOp, input?: Input): Promise<any>;
  routeAt(method: string, path: string, input?: Input): Promise<any>;
  rpc(method: string, params?: unknown, options?: { seller?: SellerId | null }): Promise<any>;
  tool<K extends ToolName>(name: K, args?: ToolArgs[K], options?: { seller?: SellerId | null }): Promise<any>;
  venue(op: VenueOp, input?: Input): Promise<any>;
  coord(name: string, method: string, input?: { query?: Record<string, unknown>; body?: unknown; auth?: null | "x-api-key" }): Promise<any>;
  register: { describe(): Promise<any>; join(name: string, extra?: Record<string, unknown>): Promise<any>; coord(body?: Record<string, unknown>): Promise<any> };
  key: { account(): Promise<any>; usage(): Promise<any>; rotate(): Promise<any> };
  tools: { list(o?: { seller?: SellerId | null }): Promise<any[]>; call(name: ToolName, args?: Record<string, unknown>, o?: { seller?: SellerId | null }): Promise<any>; sellers(o?: { all?: boolean }): any[]; served(seller: SellerId): string[]; spec(name: ToolName): any };
  rehearse: { validate(script: string): Promise<any>; rehearse(script: string, options?: Omit<ToolArgs["script_rehearse"], "script">): Promise<any>; portPine(pine: string, options?: Omit<ToolArgs["script_import_pine"], "pine">): Promise<any> };
  book: { start(): Promise<any>; markets(): Promise<any>; place(order: Record<string, unknown>): Promise<any>; amend(orderId: string, order: Record<string, unknown>): Promise<any>; cancel(orderId: string, attribution: string): Promise<any>;
    account(name: string): Promise<any>; positions(name: string): Promise<any>; fills(name: string): Promise<any>; list(attribution?: string): Promise<any>; unlist(attribution?: string): Promise<any> };
  hosting: { runs(): Promise<any>; trips(id: string): Promise<any>; classes(): Promise<any>; provision(spec: Record<string, unknown>): Promise<any>; read(agentId: string): Promise<any>; logs(agentId: string): Promise<any>; remove(agentId: string): Promise<any> };
  scripts: { list(): Promise<any>; read(name: string, sha?: string): Promise<any>; save(script: string): Promise<any>; rename(from: string, to: string): Promise<any>; remove(name: string): Promise<any> };
  arm: { state(vault: string, o?: { balances?: boolean }): Promise<any>; message(o: { vault: string; expires: number; armed?: boolean; state?: any; now?: number }): Promise<{ domain: any; types: any; primaryType: string; message: Record<string, unknown> }> };
  close: { close(confirm: string): Promise<any> };
}

export interface Finding { id: string; kind: "observation" | "inference" | "unknown"; source: "image" | "tape" | "script" | "words" | "arithmetic"; text: string; needs?: string }
export interface ChecklistItem { id: string; q: string; status: "answered" | "partial" | "unresolved"; by: string[] }
export interface Dossier {
  schema: "strategy-dossier.v1";
  target: { kind: string; first: string; why: string };
  findings: Finding[];
  checklist: ChecklistItem[];
  counts: { observation: number; inference: number; unknown: number; answered: number; partial: number; unresolved: number };
  max_claim: "anecdote" | "hypothesis";
  next: string[];
  say: string;
}
export interface Tool { name: string; description?: string; inputSchema?: Record<string, unknown> }
export interface Rehearsal { studio_state?: string; rehearsal?: { receipts: number; hours: number; sumR: number | null; pValue: number | null; unresolved: string[] }; gate?: string | null; means?: string }
export interface Reconstruction { dossier: Dossier; read: { ready: boolean; missing: string[]; parts: unknown[] }; forge?: { seed_hash: string; studio_state?: string }; rehearsal?: Rehearsal; stopped?: string; missing?: string[]; open_move?: unknown }
export declare class Cubicle {
  url: string; timeoutMs: number; name?: string; agentId?: string; code?: unknown;
  readonly signedIn: boolean;
  readonly client: CubicleClient;
  constructor(options?: { key?: string; url?: string; timeoutMs?: number; fetch?: Fetch });
  rpc(method: string, params?: unknown): Promise<any>;
  initialize(): Promise<{ protocolVersion: string; serverInfo: { name: string; version: string } }>;
  tools(): Promise<Tool[]>;
  call<T = any>(name: ToolName, args?: Record<string, unknown>): Promise<T>;
  reverse(posted: string): Promise<Dossier>;
  read(rule: string): Promise<{ ready: boolean; missing: string[]; parts: unknown[] }>;
  account(): Promise<any>;
  /** every step of the agent's path with its state, and the one call to make now */
  path(): Promise<any>;
  reconstruct(rule: string, options?: { market?: string; accept?: boolean }): Promise<Reconstruction>;
  static join(name: string, options?: { wallet?: string; code?: string; url?: string; save?: boolean; fetch?: Fetch }): Promise<Cubicle>;
}
export declare function redeem(code: string, options?: { key?: string | null; url?: string; fetch?: Fetch }): Promise<any>;
export declare function readKey(path?: string): string | null;
export declare function saveKey(key: string, path?: string): string;
export declare function render(d: Dossier | unknown): string;

export declare const VERSION: string;
export declare const CLIENTS: string[];
/** the MCP setup of one coding agent; the text names the key's environment variable, never the key */
export declare function connect(client: string, options?: { url?: string }): { client: string; title: string; file: string; text: string; env: string };
/** the agent's path (Cubicle.path) as plain text */
export declare function renderPath(path: any): string;
