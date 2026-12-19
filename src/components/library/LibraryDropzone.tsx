import { memo, useState, type DragEvent } from "react";
import { parseRemoteLink } from "../../lib/audio";
import { Icon } from "../ui/Icon";

interface LibraryDropzoneProps {
  busy: boolean;
  onImport: () => void;
  onAddLink: (url: string) => void;
  onDropFiles: (files: File[]) => void;
}

export const LibraryDropzone = memo(function LibraryDropzone({
  busy,
  onImport,
  onAddLink,
  onDropFiles,
}: LibraryDropzoneProps) {
  const [dragActive, setDragActive] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [linkError, setLinkError] = useState("");

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!busy) setDragActive(true);
  };

  const handleDragLeave = () => setDragActive(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (!busy) {
      const files = Array.from(event.dataTransfer.files);
      if (files.length > 0) onDropFiles(files);
    }
  };

  const submitLink = (value: string) => {
    // A multi-line clipboard payload ("url1\nurl2") must not be submitted as
    // one bogus link — take the first non-empty line.
    const url = value
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0);
    if (!url || busy) return;

    // `type="url"` validation never runs (there is no <form>), so validate
    // explicitly: a bare word like "hello world" is not a link.
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
    let parsed: URL | null = null;
    try {
      parsed = new URL(withScheme);
    } catch {
      parsed = null;
    }
    const isSpotifyUri = url.startsWith("spotify:") && parseRemoteLink(url)?.provider === "spotify";
    if (!isSpotifyUri && (!parsed || !parsed.hostname.includes("."))) {
      setLinkError("To nie jest poprawny adres URL.");
      return;
    }

    setLinkError("");
    onAddLink(url);
    // Only clear once the value is known to be a well-formed link. Clearing on
    // failure (the old behaviour) made a bad link impossible to retry.
    setLinkValue("");
  };

  return (
    <div
      className={dragActive ? "library-dropzone is-dragging" : "library-dropzone"}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <span className="dropzone-icon" aria-hidden="true">
        <Icon name="folder-open" size={25} />
        <Icon name="plus" size={12} />
      </span>
      <strong>{dragActive ? "Release to upload" : "Drop music here"}</strong>
      <input
        className="dropzone-link-input"
        type="url"
        value={linkValue}
        placeholder="Paste a music link"
        aria-label="Paste a YouTube, Spotify, SoundCloud or TikTok link"
        aria-invalid={linkError ? true : undefined}
        aria-describedby={linkError ? "dropzone-link-error" : undefined}
        disabled={busy}
        onChange={(event) => {
          setLinkValue(event.target.value);
          if (linkError) setLinkError("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submitLink(event.currentTarget.value);
          }
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text");
          if (!pasted.trim()) return;
          event.preventDefault();
          submitLink(pasted);
        }}
      />
      {linkError ? (
        <p className="dropzone-link-error" id="dropzone-link-error" role="alert">
          {linkError}
        </p>
      ) : null}
      <button
        type="button"
        className="upload-button"
        disabled={busy}
        onClick={onImport}
      >
        <Icon name="plus" size={16} />
        Upload files
      </button>
    </div>
  );
});
