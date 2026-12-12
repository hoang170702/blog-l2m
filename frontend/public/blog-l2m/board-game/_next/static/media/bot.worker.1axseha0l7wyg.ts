/// <reference lib="webworker" />
import { searchBestMove } from "./search";
import type { BotRequest, BotResponse } from "./protocol";

/** Runs the chess search off the main thread so the board stays responsive while the bot thinks. */
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<BotRequest>) => {
  const { id, fen, previousFens, options } = event.data;
  let response: BotResponse;
  try {
    response = { id, ok: true, result: searchBestMove(fen, previousFens, options) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  scope.postMessage(response);
};
