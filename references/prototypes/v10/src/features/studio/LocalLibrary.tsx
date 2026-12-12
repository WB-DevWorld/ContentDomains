"use client";
import { useState } from "react";
import Link from "next/link";
import { useLocalPosts } from "../local-posts/DevicePosts";
import FileOrganization from "./FileOrganization";
import { libraryFolders, matchesLibraryFile } from "./library-labels";
import { useLibraryItems } from "./LibraryPicker";
import {
  addLibraryItem,
  readLibraryBlob,
  type LibraryItem,
} from "./library-store";
import {
  inspectUses,
  manageLibraryFile,
  type Usage,
} from "./library-management";
import { inspectVisualMedia } from "./inspect-media";
import { measureNarration } from "./narration";
import { getActorId } from "../account/actor";
import { useActor } from "../account/useActor";
import "./writing.css";

export default function LocalLibrary() {
  const actor = useActor();
  return <AccountLibrary key={actor.id} actor={actor} />;
}
function AccountLibrary({ actor }: { actor: ReturnType<typeof useActor> }) {
  const { items, error } = useLibraryItems(true);
  const [folder, setFolder] = useState("");
  const { posts } = useLocalPosts();
  const [type, setType] = useState("all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState<{
    item: LibraryItem;
    uses: Usage[];
    remove: boolean;
    reviewedOlderPhotos?: boolean;
  }>();
  const matches = items?.filter(
    (item) =>
      Boolean(item.archived) === (filter === "archived") &&
      (type === "all" || type === item.kind) &&
      matchesLibraryFile(item, query, folder) &&
      (!date || item.createdAt >= new Date(date + "T00:00:00").getTime()) &&
      (filter !== "used" ||
        posts.some((p) => p.narrationId === item.id || p.mediaId === item.id)),
  );
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : "The file could not be opened. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    await run(async () => {
      const kind = file.type.split("/")[0];
      if (
        !["image", "video", "audio"].includes(kind) ||
        file.type === "image/svg+xml"
      )
        throw new Error("Choose a playable audio recording, photo or video.");
      const max = kind === "audio" ? 24 : 64;
      if (!file.size || file.size > max * 1024 * 1024)
        throw new Error("Choose a nonempty file up to " + max + " MB.");
      if (kind === "audio") await measureNarration(file);
      else await inspectVisualMedia(file);
      if (getActorId() !== actor.id)
        throw new Error("Switch back to the account that selected this file.");
      await addLibraryItem(file, file.name, kind as LibraryItem["kind"]);
      setFilter("active");
      setQuery("");
      setFolder("");
      setDate("");
      setType("all");
      setNotice(file.name + " added to " + actor.name + "’s private library.");
    });
  }
  async function download(item: LibraryItem) {
    const url = URL.createObjectURL(await readLibraryBlob(item));
    const link = document.createElement("a");
    link.href = url;
    link.download = item.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return (
    <section className="mt-file-controls" aria-label="Private media files">
      <label>
        Upload to {actor.name}’s library{" "}
        <input
          type="file"
          accept="image/*,video/*,audio/*"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <div className="mn-inline">
        <label>
          Search name, folder or tag{" "}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {(!!libraryFolders(items).length || !!folder) && (
          <label>
            Private folder{" "}
            <select
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
            >
              <option value="">All folders</option>
              {folder && !libraryFolders(items).includes(folder) && (
                <option>{folder}</option>
              )}
              {libraryFolders(items).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Media type{" "}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">All media</option>
            <option value="image">Photos</option>
            <option value="video">Videos</option>
            <option value="audio">Narration</option>
          </select>
        </label>
        <label>
          Show{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="active">Active files</option>
            <option value="used">Used in posts</option>
            <option value="archived">Archived files</option>
          </select>
        </label>
        <label>
          Uploaded since{" "}
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!matches && !error && <p role="status">Opening your library…</p>}
      {matches?.length === 0 && (
        <p>
          {items?.length
            ? "No files match those filters."
            : "Add a photo, video or recording to start your library."}
        </p>
      )}
      {matches?.map((item) => (
        <div className="mt-file-row" key={item.id}>
          <strong>{item.name}</strong>
          <span>
            {item.kind} · {Math.max(1, Math.round(item.size / 1024))} KB ·{" "}
            {new Date(item.createdAt).toLocaleDateString()}
          </span>
          <FileOrganization item={item} owner={actor.id} />
          <div className="mt-file-buttons">
            <button
              disabled={busy}
              onClick={() =>
                void run(async () =>
                  setSelection({
                    item,
                    uses: await inspectUses(item),
                    remove: false,
                  }),
                )
              }
            >
              Where used
            </button>
            <button
              disabled={busy}
              onClick={() => void run(() => download(item))}
            >
              Download
            </button>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await manageLibraryFile(
                    item,
                    item.archived ? "restore" : "archive",
                  );
                  setSelection(undefined);
                  setNotice(
                    item.archived
                      ? "Restored to your picker."
                      : "Archived. Existing posts and offerings retain their media.",
                  );
                })
              }
            >
              {item.archived ? "Restore" : "Archive"}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () =>
                  setSelection({
                    item,
                    uses: await inspectUses(item),
                    remove: true,
                  }),
                )
              }
            >
              Delete from this device
            </button>
          </div>
          {selection?.item.id === item.id && (
            <div className={selection.remove ? "mt-file-confirm" : ""}>
              {selection.remove && (
                <strong>Delete {item.name} from this account?</strong>
              )}
              <p>
                {selection.uses.length
                  ? "File usage on this device"
                  : "No linked posts, drafts or offerings use this file."}
              </p>
              <ul>
                {selection.uses.map((use) => (
                  <li key={use.id}>
                    {use.listingId ? (
                      <>
                        {use.preview && (
                          <img
                            src={use.preview}
                            width={64}
                            height={64}
                            alt="Earlier listing photo to review"
                          />
                        )}{" "}
                        <Link
                          href={
                            "/listings/?edit=" +
                            encodeURIComponent(use.listingId)
                          }
                        >
                          {use.label} · Edit offering
                        </Link>
                      </>
                    ) : (
                      use.label
                    )}
                  </li>
                ))}
              </ul>
              {selection.uses.some(
                (use) => use.listingId && !use.needsReview,
              ) && (
                <p>
                  To delete this file, first edit each linked offering. Replace
                  or withdraw its photo, or remove its video. Archived offerings
                  retain their media.
                </p>
              )}
              {selection.remove &&
                selection.uses.some((use) => use.needsReview) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={Boolean(selection.reviewedOlderPhotos)}
                      onChange={(e) =>
                        setSelection({
                          ...selection,
                          reviewedOlderPhotos: e.target.checked,
                        })
                      }
                    />
                    I checked the earlier listing photos above. None uses this
                    file. If one does, I will replace or withdraw it first.
                  </label>
                )}
              {selection.remove &&
                selection.uses.some((use) => !use.listingId) && (
                  <p>
                    Deleting unpublishes the listed posts and clears this file
                    from the listed draft.
                  </p>
                )}
              <div className="mt-file-buttons">
                {selection.remove && (
                  <button
                    disabled={
                      busy ||
                      selection.uses.some(
                        (use) =>
                          use.listingId &&
                          (!use.needsReview || !selection.reviewedOlderPhotos),
                      )
                    }
                    onClick={() =>
                      void run(async () => {
                        await manageLibraryFile(
                          item,
                          "delete",
                          selection.uses,
                          selection.reviewedOlderPhotos,
                        );
                        setSelection(undefined);
                        setNotice(
                          "File removed from this account on this device.",
                        );
                      })
                    }
                  >
                    Confirm deletion
                  </button>
                )}
                <button onClick={() => setSelection(undefined)}>
                  {selection.remove ? "Cancel" : "Close"}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      <p role="status">{busy ? "Working…" : notice}</p>
    </section>
  );
}
