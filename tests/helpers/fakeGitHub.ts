const API = 'https://api.github.com/repos/';
const FILE_PATH = 'urlaubsplaner.enc.json';

function toBase64(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): string {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function respond(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  const lower = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => lower.get(name.toLowerCase()) ?? null },
    json: async () => body,
  } as unknown as Response;
}

export function fakeGitHub(opts: { repoExists?: boolean; emptyRepo?: boolean } = {}) {
  const repoExists = opts.repoExists ?? true;
  const emptyRepo = opts.emptyRepo ?? false;
  const remote: { sha: string | null; content: unknown } = { sha: null, content: null };
  let shaCounter = 0;
  let puts = 0;
  let apiCalls = 0;
  let failure: { status: number; headers: Record<string, string> } | null = null;
  let gate: Promise<void> | null = null;

  const newSha = () => `sha-${++shaCounter}`;

  async function handle(url: string, init?: RequestInit): Promise<Response> {
    if (!url.startsWith(API)) return { ok: true, json: async () => ({}) } as unknown as Response;
    apiCalls++;
    if (failure) {
      const { status, headers } = failure;
      failure = null;
      return respond(status, { message: 'forced failure' }, headers);
    }
    const path = url.slice(API.length).split('?')[0];
    const method = init?.method ?? 'GET';
    const isContents = path.endsWith(`/contents/${FILE_PATH}`);
    if (!isContents) {
      return repoExists ? respond(200, {}) : respond(404, { message: 'Not Found' });
    }
    if (!repoExists) return respond(404, { message: 'Not Found' });
    if (method === 'PUT') {
      const body = JSON.parse(String(init?.body));
      if (remote.sha !== null) {
        if (body.sha === undefined) return respond(422, { message: 'sha wasn\'t supplied' });
        if (body.sha !== remote.sha) return respond(409, { message: 'does not match' });
      } else if (body.sha !== undefined) {
        return respond(409, { message: 'does not match' });
      }
      remote.content = JSON.parse(fromBase64(body.content));
      remote.sha = newSha();
      puts++;
      return respond(body.sha === undefined ? 201 : 200, { content: { sha: remote.sha } });
    }
    if (gate) {
      const pending = gate;
      gate = null;
      await pending;
    }
    if (emptyRepo) return respond(404, { message: 'This repository is empty.' });
    if (remote.sha === null) return respond(404, { message: 'Not Found' });
    const encoded = toBase64(JSON.stringify(remote.content)).match(/.{1,60}/g)!.join('\n') + '\n';
    return respond(200, { sha: remote.sha, content: encoded, encoding: 'base64' });
  }

  return {
    fetch: ((input: RequestInfo | URL, init?: RequestInit) => handle(String(input), init)) as typeof fetch,
    get remote() {
      return { sha: remote.sha, content: remote.content };
    },
    get puts() {
      return puts;
    },
    get apiCalls() {
      return apiCalls;
    },
    failNext(status: number, headers: Record<string, string> = {}) {
      failure = { status, headers };
    },
    setRemote(content: unknown) {
      remote.content = content;
      remote.sha = newSha();
    },
    deleteRemote() {
      remote.content = null;
      remote.sha = null;
    },
    holdNextGet(): () => void {
      let release!: () => void;
      gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
  };
}
