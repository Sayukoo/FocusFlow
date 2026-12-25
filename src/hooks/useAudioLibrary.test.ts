import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useAudioLibrary } from "./useAudioLibrary";

afterEach(() => localStorage.clear());

describe("useAudioLibrary errors", () => {
  it("shows the newest one and lets every one be dismissed", async () => {
    const { result } = renderHook(() => useAudioLibrary());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.error).toBeNull();

    // One source is the player, the other the library.
    act(() => result.current.onRemoteError("Nie da się odtworzyć"));
    expect(result.current.error).toBe("Nie da się odtworzyć");
    act(() => result.current.setError(null));
    expect(result.current.error).toBeNull();

    act(() => result.current.onRemoteError("Nie da się odtworzyć"));
    act(() => result.current.setError("Nie da się dodać"));
    expect(result.current.error).toBe("Nie da się dodać");
    act(() => result.current.setError(null));
    expect(result.current.error).toBeNull();
  });
});
