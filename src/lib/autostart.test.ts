import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canAutostart, setAutostart } from "./autostart";

const native = vi.hoisted(() => ({
  tauri: true,
  enable: vi.fn(async () => {}),
  disable: vi.fn(async () => {}),
}));
vi.mock("./audio", () => ({ isTauriRuntime: () => native.tauri }));
vi.mock("@tauri-apps/plugin-autostart", () => native);

beforeEach(() => {
  vi.stubEnv("PROD", true);
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
});
afterEach(() => {
  native.tauri = true;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("autostart", () => {
  it("does what the user wants", async () => {
    expect(canAutostart()).toBe(true);
    await setAutostart(true);
    expect(native.enable).toHaveBeenCalledTimes(1);
    expect(native.disable).not.toHaveBeenCalled();
    await setAutostart(false);
    expect(native.disable).toHaveBeenCalledTimes(1);
  });

  it("does not mind when there was nothing to take off", async () => {
    native.disable.mockRejectedValueOnce(new Error("no such value"));
    await expect(setAutostart(false)).resolves.toBeUndefined();
  });

  it("leaves the system alone in development and in a browser", async () => {
    vi.stubEnv("PROD", false);
    await setAutostart(true);
    vi.stubEnv("PROD", true);
    native.tauri = false;
    await setAutostart(true);
    expect(canAutostart()).toBe(false);
    expect(native.enable).not.toHaveBeenCalled();
  });
});
