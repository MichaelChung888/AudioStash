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

## Write text out when the code already knows the count

Use `plural` only where the count could be 1 or more. In a branch that has already ruled out 1, write the plural word yourself. The same goes for any formatter: if the value is known, write the text. Otherwise the reader has to work out that the helper can only ever give one answer.

Before, in `apps/mobile/src/app/choose-playlist.tsx`. The second branch only runs for 2 or more songs:

```tsx
<Text style={styles.title}>Add {ids.length === 1 ? 'to playlists' : `${plural(ids.length, 'song')} to playlists`}</Text>;
```

After:

```tsx
<Text style={styles.title}>{ids.length === 1 ? 'Add to playlists' : `Add ${ids.length} songs to playlists`}</Text>;
```

## Give different things names that differ

Name each value for what it holds, and each function for what it does. Don't give a list, a flag and a function near-identical words. Don't make a field mean something else when it is null: add a flag that says so. Otherwise the reader has to keep three similar words apart, and learn a hidden rule.

Before, in `apps/mobile/src/app/choose-playlist.tsx`. `named`, `naming` and `name()` are a list, a flag and a function. `songCount: null` means "new playlist", and `made` is only there to spot new playlists:

```tsx
const [named, setNamed] = useState<{ id: string; name: string }[]>([]);
const [naming, setNaming] = useState(false);
const made = new Set((playlists.data ?? []).map(({ playlist }) => playlist.id));
const choices: Choice[] = [...named.map(({ id, name }) => ({ id, name, songCount: null, tiles: [] })) /* ... */];

function name(newName: string) {
  /* ... */
}
```

After:

```tsx
const [newPlaylists, setNewPlaylists] = useState<{ id: string; name: string }[]>([]);
const [typingName, setTypingName] = useState(false);
const rows: Row[] = [...newPlaylists.map((playlist) => ({ ...playlist, isNew: true, songCount: 0, tiles: [] })) /* ... */];

function addNewPlaylist(name: string) {
  /* ... */
}
```

## Keep a helper only if it makes the code easier to read

A helper earns its place when its name says exactly what it does, and the caller reads better with it. Check each one: would a reader understand the caller faster with the helper, or with the steps written out? Don't chain helpers that call helpers to save a few repeated lines. If each step is one obvious call, write the steps out in every function. Otherwise the reader jumps through layers to learn what one edit does, and the next change gets patched in as one more layer.

Before, in `apps/mobile/src/db/mutations.ts`. `commit` calls `commitEach`, which calls `editTransaction` and `queueForServer`. Adding songs did not fit `commit`, so `editTransaction` was added beside it:

```ts
async function commit(type, payload, applyLocally) {
  await commitEach(type, [payload], (tx) => applyLocally(tx));
}

async function commitEach(type, payloads, applyLocally) {
  await editTransaction(async (tx) => {
    for (const payload of payloads) {
      await applyLocally(tx, payload);
      await queueForServer(tx, type, payload);
    }
  });
}

export async function deletePlaylist(playlistId: string) {
  await commit('playlist.delete', { playlistId }, (tx) => rows.deletePlaylist(tx, playlistId));
}
```

After. Each edit shows every step. The one helper left, `addToOutbox`, is named for what it does and saves real repetition:

```ts
export async function deletePlaylist(playlistId: string) {
  await writeTransaction(async (tx) => {
    await rows.deletePlaylist(tx, playlistId);
    await addToOutbox(tx, 'playlist.delete', { playlistId });
  });
  notifyLibraryChanged();
  void requestSync();
}
```

## Comment only what the code cannot say, and say it plainly

Before writing a comment, check that the names don't already say it. If they do, write none. Don't comment styles: comments are for behaviour and logic, and how something looks can be seen on screen. When a comment is needed, write it for someone opening the file for the first time: name the thing it is about, say what happens in plain words, then why. Don't lean on "it", "the field" or "measured first" when the reader can't tell what they point to. Otherwise the reader stops to decode a comment that tells them nothing, and learns to skip comments, including the one that mattered.

Before, in `apps/mobile/src/lib/selection.ts`. Next to `toggled`, the name already says what it does:

```ts
// Ticks a whole group, or unticks it if every one is already ticked.
export function toggledGroup(ids: ReadonlySet<string>, groupIds: readonly string[]): ReadonlySet<string> {
```

After:

```ts
export function toggledGroup(ids: ReadonlySet<string>, groupIds: readonly string[]): ReadonlySet<string> {
```

Before, in `apps/mobile/src/app/choose-playlist.tsx`. A comment on a style:

```ts
// Rows reach the sheet's edges, so they light up edge to edge when pressed.
list: { maxHeight: 420, marginHorizontal: -20 },
```

After:

```ts
list: { maxHeight: 420, marginHorizontal: -20 },
```

Before, in `apps/mobile/src/app/playlist/[id].tsx`. It doesn't say what "it" is, what is measured, or why that matters:

```tsx
<>
  {/* Its height shrinks to nothing while search opens, so the songs rise under the field.
      It is measured first: until then it keeps its own height. */}
  <Animated.View style={collapsing}>{summary}</Animated.View>
</>;
```

After:

```tsx
<>
  {/* Shrinks to 0 high as search opens, so the songs move up under the search field.
      It has no set height until the summary is measured. Otherwise it would start at 0 and hide the summary. */}
  <Animated.View style={collapsing}>{summary}</Animated.View>
</>;
```

## Keep each feature's code in its own block, and pull big ones into a hook

In a component, group the lines for one feature together and put a blank line between features. When a feature brings its own state, handlers and workaround comments, move it into a hook in `apps/mobile/src/hooks/`. The component then reads as a list of features, and the comments sit inside the hook, next to the code they explain. Keep it small: a few lines that share state with the rest of the screen stay in the screen. Otherwise two features run together, and the reader has to sort out which line belongs to which.

Before, in `apps/mobile/src/app/playlist/[id].tsx`. The name in the top bar and the stuck group header, run together:

```ts
// Once the summary has scrolled away, the top bar shows the name and a play button.
const [scrolledPast, setScrolledPast] = useState(false);
const showTitle = scrolledPast && query === null && !reordering;
const titleProgress = useAnimatedSwitch(showTitle);
const scrollOffset = useRef(0);
// The group of the song at the top of the list, once its own header has scrolled away. A copy of
// that header is drawn over the list, so you always see which group you are in. The list's own
// sticky headers would do this, but on Android they crash when grouping changes the rows.
const [stuckKey, setStuckKey] = useState<string | null>(null);
const stuckGroup = groups?.find((each) => each.key === stuckKey) ?? null;
// FlatList refuses a new function after the first render, so this one stays the same.
const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
  // The list's items are ListItems, but the type of its callback does not say so.
  const top = viewableItems[0]?.item as ListItem<Row> | undefined;
  setStuckKey(top?.kind === 'song' ? top.groupKey : null);
}).current;
```

After. The top bar's few lines stay as their own block. The stuck header, with its comments, moves into `hooks/use-stuck-group.ts`:

```ts
// Once the summary has scrolled away, the top bar shows the name and a play button.
const [scrolledPast, setScrolledPast] = useState(false);
const showTitle = scrolledPast && query === null && !reordering;
const titleProgress = useAnimatedSwitch(showTitle);
const scrollOffset = useRef(0);

const stuck = useStuckGroup(groups);
```
