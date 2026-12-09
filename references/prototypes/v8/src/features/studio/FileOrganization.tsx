"use client";
import { useState } from "react";
import { updateLibraryLabels, type LibraryItem } from "./library-store";

export default function FileOrganization({
  item,
  owner,
}: {
  item: LibraryItem;
  owner: string;
}) {
  const [original, setOriginal] = useState<LibraryItem>();
  const [folder, setFolder] = useState("");
  const [tags, setTags] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-organization">
      {item.folder && <span>Folder · {item.folder} </span>}
      {item.tags?.length ? (
        <span>{item.tags.map((tag) => "#" + tag).join(" · ")} </span>
      ) : null}
      <button
        type="button"
        aria-expanded={!!original}
        disabled={busy}
        onClick={() => {
          setStatus("");
          if (original) setOriginal(undefined);
          else {
            setFolder(item.folder ?? "");
            setTags((item.tags ?? []).join(", "));
            setOriginal(item);
          }
        }}
      >
        {original ? "Close organizer" : "Organize file"}
      </button>
      {original && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              await updateLibraryLabels(
                original,
                folder,
                tags.split(","),
                owner,
              );
              setOriginal(undefined);
              setStatus("Saved to your private library.");
            } catch (error) {
              setStatus(
                error instanceof Error
                  ? error.message
                  : "Could not save this change.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Private folder{" "}
            <input
              value={folder}
              disabled={busy}
              maxLength={80}
              onChange={(e) => setFolder(e.target.value)}
            />
          </label>
          <label>
            Private tags (comma-separated){" "}
            <input
              value={tags}
              disabled={busy}
              onChange={(e) => setTags(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>
            Save folder and tags
          </button>
        </form>
      )}
      {status && <small role="status">{status}</small>}
    </div>
  );
}
