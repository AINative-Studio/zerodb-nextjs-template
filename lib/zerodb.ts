/**
 * ZeroDB client for Next.js
 * Wraps the ZeroDB REST API for vectors, memory, and file storage.
 *
 * Provision a free ZeroDB instance:
 *   curl -X POST https://api.ainative.studio/api/v1/public/instant-db -d '{}'
 */

const BASE_URL = process.env.ZERODB_BASE_URL || 'https://api.ainative.studio';
const API_KEY = process.env.ZERODB_API_KEY!;
const PROJECT_ID = process.env.ZERODB_PROJECT_ID!;

function headers() {
  return {
    'Content-Type': 'application/json',
    'X-API-Key': API_KEY,
    'X-Project-ID': PROJECT_ID,
  };
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`ZeroDB ${method} ${path} → ${res.status}: ${err}`);
  }
  return res.json() as Promise<T>;
}

// ─── Vector search ────────────────────────────────────────────────────────────

export interface VectorResult {
  id: string;
  score: number;
  metadata: Record<string, unknown>;
  text?: string;
}

export const vectors = {
  /** Upsert documents — ZeroDB embeds them automatically */
  async upsert(docs: { id: string; text: string; metadata?: Record<string, unknown> }[]) {
    // /api/v1/public/memory/v2/embed-batch returns 404 — it does not exist in
    // the API schema. The real route is /api/v1/public/embeddings/embed-and-store,
    // which takes parallel `texts` and `metadata_list` arrays plus an explicit
    // project_id, rather than a `documents` array of objects. The public
    // signature of this function is unchanged; only the wire payload is
    // translated. Each document's id is carried through in its metadata so it
    // survives the round trip.
    return req('POST', '/api/v1/public/embeddings/embed-and-store', {
      project_id: PROJECT_ID,
      texts: docs.map((d) => d.text),
      metadata_list: docs.map((d) => ({ ...(d.metadata ?? {}), id: d.id })),
    });
  },

  /** Semantic search — returns top-k similar documents */
  async search(query: string, topK = 5): Promise<VectorResult[]> {
    const res = await req<{ results: VectorResult[] }>(
      'POST',
      '/api/v1/public/memory/v2/recall',
      { query, limit: topK }
    );
    return res.results ?? [];
  },
};

// ─── Memory API ───────────────────────────────────────────────────────────────

export interface MemoryResult {
  key: string;
  content: string;
  metadata: Record<string, unknown>;
  score?: number;
}

export const memory = {
  /** Store a memory */
  async remember(key: string, content: string, metadata?: Record<string, unknown>) {
    return req('POST', '/api/v1/public/memory/v2/remember', { key, content, metadata });
  },

  /** Recall memories relevant to a query */
  async recall(query: string, limit = 10): Promise<MemoryResult[]> {
    const res = await req<{ results: MemoryResult[] }>(
      'POST',
      '/api/v1/public/memory/v2/recall',
      { query, limit }
    );
    return res.results ?? [];
  },

  /** Forget a specific key */
  async forget(key: string) {
    return req('DELETE', `/api/v1/public/memory/v2/forget/${encodeURIComponent(key)}`);
  },
};

// ─── File storage (S3-compatible) ─────────────────────────────────────────────

export interface UploadResult {
  url: string;
  key: string;
  bucket: string;
}

export const files = {
  /** Upload a file — returns public URL */
  async upload(file: File, path?: string): Promise<UploadResult> {
    const formData = new FormData();
    formData.append('file', file);
    if (path) formData.append('path', path);

    const res = await fetch(
      `${BASE_URL}/api/v1/projects/${PROJECT_ID}/files/upload`,
      {
        method: 'POST',
        headers: { 'X-API-Key': API_KEY, 'X-Project-ID': PROJECT_ID },
        body: formData,
      }
    );
    if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
    return res.json();
  },
};

export const zerodb = { vectors, memory, files };
export default zerodb;
