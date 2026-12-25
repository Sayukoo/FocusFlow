import { memo, useState, type FormEvent } from "react";
import type { MusicProfile } from "../../lib/profiles";
import { Icon } from "../ui/Icon";

interface ProfileChipsProps {
  profiles: MusicProfile[];
  activeProfileId: string;
  onSelect: (profileId: string) => void | Promise<void>;
  onCreate?: (name: string) => void | Promise<void>;
  onDelete?: (profileId: string) => void | Promise<void>;
}

/** Profiles created by the user, each with its own music. */
export const ProfileChips = memo(function ProfileChips({
  profiles,
  activeProfileId,
  onSelect,
  onCreate,
  onDelete,
}: ProfileChipsProps) {
  const [name, setName] = useState("");

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    void onCreate?.(trimmed);
    setName("");
  };

  return (
    <div className="profile-chips">
      {profiles.length > 0 ? (
        <div className="profile-list" role="listbox" aria-label="Profiles">
          {profiles.map((profile) => {
            const active = profile.id === activeProfileId;
            return (
              <span
                key={profile.id}
                className={active ? "chip is-active" : "chip"}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => void onSelect(profile.id)}
                >
                  {profile.name}
                </button>
                {onDelete ? (
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Delete ${profile.name}`}
                    data-tip="Usuń profil"
                    onClick={() => void onDelete(profile.id)}
                  >
                    <Icon name="close" size={12} />
                  </button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      {onCreate ? (
        <form className="chip chip--new" onSubmit={handleCreate}>
          <input
            type="text"
            value={name}
            maxLength={40}
            placeholder="Nowy profil"
            aria-label="New profile name"
            onChange={(event) => setName(event.target.value)}
          />
          <button
            type="submit"
            aria-label="Create profile"
            disabled={!name.trim()}
          >
            <Icon name="plus" size={14} />
          </button>
        </form>
      ) : null}
    </div>
  );
});
