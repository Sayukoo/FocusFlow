import { memo, useState, type DragEvent } from "react";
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
  const [link, setLink] = useState("");

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (busy) return;
    const files = [...event.dataTransfer.files];
    if (files.length > 0) onDropFiles(files);
  };

  const submitLink = (value: string) => {
    const url = value.trim();
    if (!url || busy) return;
    onAddLink(url);
    setLink("");
  };

  return (
    <div
      className={dragActive ? "library-dropzone is-dragging" : "library-dropzone"}
      onDragOver={(event) => {
        event.preventDefault();
        if (!busy) setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <Icon name={busy ? "refresh" : "link"} size={16} />
      <input
        type="url"
        value={link}
        placeholder={
          dragActive ? "Upuść pliki tutaj" : "Wklej link lub upuść pliki"
        }
        aria-label="Paste a YouTube, Spotify, SoundCloud or TikTok link"
        data-tip="YouTube, Spotify, SoundCloud, TikTok"
        disabled={busy}
        onChange={(event) => setLink(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          submitLink(event.currentTarget.value);
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text");
          if (!pasted.trim()) return;
          event.preventDefault();
          submitLink(pasted);
        }}
      />
      <button
        type="button"
        className="text-btn"
        disabled={busy}
        onClick={onImport}
      >
        Dodaj pliki
      </button>
    </div>
  );
});
