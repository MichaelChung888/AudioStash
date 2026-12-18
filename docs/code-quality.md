# Code quality

Rules that came out of code review. Each one has the case that started it. Add a rule when a review finds code that was hard to follow.

## Keep one decision in one place

A function that maps a union handles every case. Don't cut a case out with `Exclude<>` and handle it at the call site. If one case is async or has side effects, make the whole function async and name it for what it does. Otherwise the reader has to notice the `Exclude`, then hunt for the missing case somewhere else.

Before, in `apps/mobile/src/app/add.tsx`:

```ts
let source: DownloadSource;
if (request.kind === 'files') {
  setBusy('Uploading');
  source = { kind: 'upload', files: await uploadFiles(request.files, setUploadProgress) };
} else {
  source = sourceFor(request); // takes Exclude<AddRequest, { kind: 'files' }>
}
```

After:

```ts
const source = await prepareSource(request, (fraction) => {
  setBusy('Uploading');
  setUploadProgress(fraction);
});

async function prepareSource(request: AddRequest, onUploadProgress: (fraction: number) => void): Promise<DownloadSource> {
  switch (request.kind) {
    case 'tracks':
      return { kind: 'catalog', tracks: request.tracks.map((track) => track.hint) };
    case 'video':
      return { kind: 'url', url: request.video.url };
    case 'link':
      return { kind: 'url', url: request.link.url };
    case 'files':
      return { kind: 'upload', files: await uploadFiles(request.files, onUploadProgress) };
  }
}
```

## Put a comment next to the code it explains

One comment makes one point. If a comment explains what happens in another function or file, move that part there. Otherwise the reader meets the explanation before the code it is about, or never sees it at all.

Before, in `apps/mobile/src/downloads/add-request.ts`. The second sentence is about the add screen, not this variable:

```ts
// Handed over in memory because it does not fit in route params. If Android closes
// the app while the add sheet is open, the sheet reopens empty and closes itself.
let pending: AddRequest | null = null;
```

After, each part sits next to its code:

```ts
// add-request.ts
// Passed to the add sheet in memory (this variable), because it is too large for route params.
let pending: AddRequest | null = null;

// add.tsx
// The request is lost if Android closed the app while the sheet was open.
useEffect(() => {
  if (!request) router.back();
}, [request]);
```

## Keep returned objects to a list of names

If a function in an object takes more than one line, declare it as a named function above the object and list it by name. One-line functions can stay inline. Otherwise the object mixes what is exposed with how it works, and the reader has to scroll through bodies to see the shape.

Before, in `apps/api/src/context.ts`:

```ts
return {
  logger,
  services,
  async start() {
    if (env.S3_CREATE_BUCKET) await storage.ensureBucket();
    relay.start();
    eventBridge = startEventBridge(rabbit, { sse, workerStatus, logger: child('events') });
  },
  async close() {
    sse.closeAll();
    // ...
    await closeDb();
  },
};
```

After:

```ts
async function start() {
  if (env.S3_CREATE_BUCKET) await storage.ensureBucket();
  relay.start();
  eventBridge = startEventBridge(rabbit, { sse, workerStatus, logger: child('events') });
}

async function close() {
  sse.closeAll();
  // ...
  await closeDb();
}

return { logger, services, start, close };
```

## Write the plain form, not the clever one

When two ways of writing something do the same, use the one most readers know. Otherwise the reader stops to decode syntax instead of reading what the code does.

Before, in `apps/api/src/services/downloads.ts`. An array destructuring default, to get the first title or a fallback:

```ts
const [first = 'Download'] = titles;
```

After:

```ts
const first = titles[0] ?? 'Download';
```
