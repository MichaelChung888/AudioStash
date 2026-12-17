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
