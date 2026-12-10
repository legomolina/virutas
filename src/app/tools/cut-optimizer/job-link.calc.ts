import type { JobToSave, SavedJob } from './job-document.calc';
import { jobDocument, savedJob } from './job-document.calc';
import type { SheetJobSettingsTexts } from './job-settings.calc';

/*
 * A Job Link (ADR 0011) is `/cut-optimizer?job=<data>`: the Job document saved in the browser
 * (ADR 0010), as JSON, compressed with `deflate-raw` and written in base64url.
 */

/** Only the base64url alphabet, without padding: plain base64's `+`, `/` and `=` are not read. */
const BASE64URL = /^[\w-]*$/;

/** `bytes` passed through `transform`, such as a compression. Rejects when it fails. */
async function transformed(
  bytes: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = transform.writable.getWriter();
  // A failure reaches the reader too, which rejects with it.
  writer
    .write(bytes)
    .then(async () => writer.close())
    .catch(() => undefined);
  const reader = transform.readable.getReader();
  const chunks: Uint8Array[] = [];
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
  }
  const output = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function toBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The bytes `text` writes in base64url. Throws when it is not base64url. */
function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  if (!BASE64URL.test(text)) {
    throw new SyntaxError('Not base64url.');
  }
  // Throws on a length no base64 text has.
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/**
 * The data of the Job Link of `job`, for its `job` parameter. Every job setting in effect is written as if
 * changed in the Job, the defaults filling the ones that were not, so whoever opens the link gets
 * the same Cutting Plan whatever their own defaults are.
 */
export async function writeJobLink(
  job: JobToSave,
  jobSettingsDefaults: SheetJobSettingsTexts,
): Promise<string> {
  const document = jobDocument({
    ...job,
    jobSettings: { ...jobSettingsDefaults, ...job.jobSettings },
  });
  const json = new TextEncoder().encode(JSON.stringify(document));
  return toBase64url(await transformed(json, new CompressionStream('deflate-raw')));
}

/**
 * The Job in the `job` parameter of a Job Link, read like a saved Job (`savedJob`): an invalid
 * field or entry is dropped and the rest kept. Data that is not base64url, cannot be inflated, is
 * not JSON, or holds a document in an unknown version or of an unknown Cutting Type gives no Job.
 */
export async function readJobLink(data: string): Promise<SavedJob | undefined> {
  try {
    const json = await transformed(fromBase64url(data), new DecompressionStream('deflate-raw'));
    return savedJob(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json)));
  } catch {
    // Not base64url, truncated or corrupt data, or text that is not JSON.
    return undefined;
  }
}
