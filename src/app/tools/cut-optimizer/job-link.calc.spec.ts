import type { JobToSave } from './job-document.calc';
import { readJobLink, writeJobLink } from './job-link.calc';
import type { SheetJobSettingsTexts } from './job-settings.calc';

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** `bytes` passed through `transform`, all at once (jsdom's Blob has no stream). */
async function through(
  bytes: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const output = new ReadableStream<BufferSource>({
    start(controller): void {
      controller.enqueue(bytes);
      controller.close();
    },
  }).pipeThrough<Uint8Array>(transform);
  const chunks: number[] = [];
  for await (const chunk of output) {
    chunks.push(...chunk);
  }
  return Uint8Array.from(chunks);
}

async function deflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return through(bytes, new CompressionStream('deflate-raw'));
}

/**
 * The `job` parameter of a Job Link holding `json`, built the way ADR 0011 describes it:
 * compressed with `deflate-raw` and written in base64url (no padding).
 */
async function linkData(json: string): Promise<string> {
  return base64url(await deflated(new TextEncoder().encode(json)));
}

/** What `data` holds once base64url is undone and it is inflated, as text. */
async function inflated(data: string): Promise<string> {
  const binary = atob(data.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(await through(bytes, new DecompressionStream('deflate-raw')));
}

/** The defaults of a woodworker whose Settings are the app's own, in millimetres. */
const defaults: SheetJobSettingsTexts = {
  kerf: '3 mm',
  trim: '0 mm',
  minimumOffcutLength: '300 mm',
  minimumOffcutWidth: '300 mm',
};

/** A Linear Job with only the Kerf changed in the Job. */
const linearJob = {
  unitSystem: 'metric',
  cuttingType: 'linear',
  stock: [
    { length: '2400', quantity: '' },
    { length: 'long', quantity: '0' },
  ],
  cutList: [{ name: 'leg', length: '720 mm', quantity: '4' }],
  jobSettings: { kerf: '2.5 mm' },
  strategy: 'largest-offcut',
  cuttingPlanUpToDate: true,
} as const satisfies JobToSave;

/** A Sheet Job, with a blank Part, in inches, with only the Minimum Offcut Width changed. */
const sheetJob = {
  unitSystem: 'imperial',
  cuttingType: 'sheet',
  stock: [{ length: '96"', width: '48"', quantity: '2' }],
  cutList: [
    { name: 'side', length: '30"', width: '22"', quantity: '2', followsGrain: true },
    { name: '', length: '', width: '', quantity: '', followsGrain: false },
  ],
  jobSettings: { minimumOffcutWidth: '6"' },
  strategy: 'simplest-cutting',
  cuttingPlanUpToDate: false,
} as const satisfies JobToSave;

/** A Linear Job document of version 1, as a Job Link holds it. */
const linearDocument = {
  version: 1,
  unitSystem: 'metric',
  cuttingType: 'linear',
  stock: [{ length: '2400', quantity: '' }],
  cutList: [{ name: 'leg', length: '720', quantity: '6' }],
  jobSettings: { kerf: '3 mm', trim: '0 mm', minimumOffcutLength: '300 mm' },
  strategy: 'fewest-stock',
  cuttingPlanUpToDate: true,
} as const;

describe('writeJobLink', () => {
  it('writes the Job document as JSON, compressed with deflate-raw, in base64url', async () => {
    const data = await writeJobLink(linearJob, defaults);

    expect(data).toMatch(/^[\w-]+$/);
    expect(JSON.parse(await inflated(data))).toEqual({
      version: 1,
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [
        { length: '2400', quantity: '' },
        { length: 'long', quantity: '0' },
      ],
      cutList: [{ name: 'leg', length: '720 mm', quantity: '4' }],
      jobSettings: { kerf: '2.5 mm', trim: '0 mm', minimumOffcutLength: '300 mm' },
      strategy: 'largest-offcut',
      cuttingPlanUpToDate: true,
    });
  });

  it('writes every job setting in effect of a Sheet Job, the ones changed in the Job winning', async () => {
    const data = await writeJobLink(sheetJob, defaults);

    expect(JSON.parse(await inflated(data))).toMatchObject({
      jobSettings: {
        kerf: '3 mm',
        trim: '0 mm',
        minimumOffcutLength: '300 mm',
        minimumOffcutWidth: '6"',
      },
    });
  });

  it('leaves out the ids the page gives its entries', async () => {
    const stock = [{ id: 7, length: '2400', quantity: '1' }];

    const data = await writeJobLink({ ...linearJob, stock }, defaults);

    expect(JSON.parse(await inflated(data))).toMatchObject({
      stock: [{ length: '2400', quantity: '1' }],
    });
  });

  it('keeps a large Job short enough to share: 50 Sheet Parts', async () => {
    const cutList = Array.from({ length: 50 }, (_, index) => ({
      name: `Part ${index + 1}`,
      length: `${300 + index * 7} mm`,
      width: `${200 + index * 3} mm`,
      quantity: `${(index % 4) + 1}`,
      followsGrain: index % 2 === 0,
    }));

    const data = await writeJobLink({ ...sheetJob, unitSystem: 'metric', cutList }, defaults);

    // Measured at 923 characters when written, for a Cut List of about 4,500 characters of JSON:
    // well under the 2,000 or so that every browser and messaging app takes in an address.
    expect(data.length).toBeLessThan(2000);
  });
});

describe('readJobLink', () => {
  it('reads the Job of a Job Link', async () => {
    expect(await readJobLink(await linkData(JSON.stringify(linearDocument)))).toEqual({
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '2400', quantity: '' }],
      cutList: [{ name: 'leg', length: '720', quantity: '6' }],
      jobSettings: { kerf: '3 mm', trim: '0 mm', minimumOffcutLength: '300 mm' },
      strategy: 'fewest-stock',
      cuttingPlanUpToDate: true,
    });
  });

  it.each([
    ['Linear', linearJob, { kerf: '2.5 mm', trim: '0 mm', minimumOffcutLength: '300 mm' }],
    [
      'Sheet',
      sheetJob,
      { kerf: '3 mm', trim: '0 mm', minimumOffcutLength: '300 mm', minimumOffcutWidth: '6"' },
    ],
  ])(
    'reads back the %s Job writeJobLink wrote, with every job setting in effect',
    async (_, job, jobSettings) => {
      const read = await readJobLink(await writeJobLink(job, defaults));

      expect(read).toEqual({ ...job, jobSettings });
    },
  );

  it('reads back texts that are not ASCII as written', async () => {
    const job = {
      ...linearJob,
      cutList: [{ name: 'cajón ½ — 抽屉', length: '1,5', quantity: '1' }],
    };

    expect(await readJobLink(await writeJobLink(job, defaults))).toMatchObject({
      cutList: job.cutList,
    });
  });

  it('reads back a Job too large to inflate in one piece: 1,000 Sheet Parts', async () => {
    const cutList = Array.from({ length: 1000 }, (_, index) => ({
      name: `Part ${index + 1}`,
      length: `${300 + index} mm`,
      width: `${200 + index} mm`,
      quantity: '1',
      followsGrain: false,
    }));
    const job = { ...sheetJob, cutList, jobSettings: defaults };

    expect(await readJobLink(await writeJobLink(job, defaults))).toEqual(job);
  });

  it('reads a Job whose texts are not ASCII', async () => {
    const document = {
      ...linearDocument,
      cutList: [{ name: 'cajón ½', length: '1,5', quantity: '1' }],
    };

    expect(await readJobLink(await linkData(JSON.stringify(document)))).toMatchObject({
      cutList: [{ name: 'cajón ½', length: '1,5', quantity: '1' }],
    });
  });

  it('drops an invalid field or entry on its own, and opens the rest', async () => {
    const document = {
      ...linearDocument,
      strategy: 'fastest',
      stock: [
        { length: 2400, quantity: '' },
        { length: '1200', quantity: '2' },
      ],
      jobSettings: { kerf: 3, trim: '1 mm' },
    };

    expect(await readJobLink(await linkData(JSON.stringify(document)))).toEqual({
      unitSystem: 'metric',
      cuttingType: 'linear',
      stock: [{ length: '1200', quantity: '2' }],
      cutList: [{ name: 'leg', length: '720', quantity: '6' }],
      jobSettings: { trim: '1 mm' },
      cuttingPlanUpToDate: true,
    });
  });

  it.each<[string, (data: string) => string]>([
    ['empty', (): string => ''],
    ['truncated', (data): string => data.slice(0, -12)],
    ['not base64url, with a padding character', (data): string => `${data}=`],
    ['not base64url, with a character of plain base64', (data): string => `+${data.slice(1)}`],
    ['not base64url, of an impossible length', (): string => 'abcde'],
    ['not compressed', (): string => base64url(new TextEncoder().encode('{}'))],
  ])('gives no Job for data that is %s', async (_, spoil) => {
    const data = spoil(await linkData(JSON.stringify(linearDocument)));

    expect(await readJobLink(data)).toBeUndefined();
  });

  it('gives no Job for a Job Link written in plain base64, with padding, not base64url', async () => {
    const bytes = await deflated(new TextEncoder().encode(JSON.stringify(linearDocument)));
    const plain = btoa(String.fromCharCode(...bytes));
    // What only base64url leaves out is there: `+`, `/` or the padding.
    expect(plain).toMatch(/[+/=]/);

    expect(await readJobLink(plain)).toBeUndefined();
  });

  it('gives no Job for a Job Link whose text is not UTF-8', async () => {
    const json = new TextEncoder().encode(JSON.stringify({ ...linearDocument, unitSystem: '#' }));
    // `#` becomes 0xff, a byte UTF-8 never has, inside a JSON string.
    const bytes = json.map((byte) => (byte === '#'.charCodeAt(0) ? 0xff : byte));

    expect(await readJobLink(base64url(await deflated(bytes)))).toBeUndefined();
  });

  it.each<[string, string]>([
    ['not JSON', 'job: shelves'],
    ['not a Job document', JSON.stringify(['shelves'])],
    ['in an unknown version', JSON.stringify({ ...linearDocument, version: 2 })],
    ['of an unknown Cutting Type', JSON.stringify({ ...linearDocument, cuttingType: 'curved' })],
  ])('gives no Job for a Job Link that is %s', async (_, json) => {
    expect(await readJobLink(await linkData(json))).toBeUndefined();
  });
});
