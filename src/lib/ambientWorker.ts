import type { AmbientSoundId } from "../types";
import { renderAmbientLoop } from "./ambient";

/** The part of the worker scope used here; the project has only DOM types. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<AmbientSoundId>) => void) | null;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
}

const scope = self as unknown as WorkerScope;

/** Renders both channels of a loop without blocking the window. */
scope.onmessage = ({ data: id }) => {
  const channels = [renderAmbientLoop(id), renderAmbientLoop(id)];
  scope.postMessage(
    channels,
    channels.map((channel) => channel.buffer),
  );
};
