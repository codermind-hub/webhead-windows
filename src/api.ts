import type { Box } from './gesture';
export type App = { id: string; name: string };
export type AppWithIcon = App & { icon: string | null };
export type Config = {
  apps: App[]; key: string; seconds: number; camera: string; box: Box | null; taught: number[][];
  volume: number; muted: boolean; simple: boolean; flat: boolean; greeted: boolean; listen: boolean;
};
/** Whether it is listening for its name: off, starting, on, or what went wrong. */
export type Hearing = { on: boolean; ready: boolean; problem: string; };
export type State = { config: Config; hearing: Hearing; keyWorks: boolean; login: boolean; packaged: boolean };
export type StageState = { apps: AppWithIcon[]; volume: number; muted: boolean; simple: boolean; flat: boolean };

/** One camera frame's hand, ready for the web page: 21 points in metres as its owner sees them, and how far it is from the camera in cm. */
export type HandMessage = { x: number; y: number; fist: boolean; size: number; joints: number[]; side: 'Left' | 'Right'; far: number } | null;
export type Hint = { kind: 'aim' | 'grab' | 'pull' | 'lost' | 'refused' | 'empty'; name?: string; text?: string };

export type ToLens =
  | { type: 'look'; seconds: number } | { type: 'web' } | { type: 'off' } | { type: 'gone' } | { type: 'train'; kind: 'pose' | 'reach' }
  | { type: 'say'; reason: string; name?: string; icon?: string | null } | ({ type: 'hint' } & Hint);
export type FromLens =
  | { type: 'up' | 'live' | 'cancel' | 'trained' | 'privacy' | 'teach' } | { type: 'hand'; hand: HandMessage } | { type: 'missed'; unclear: boolean }
  | { type: 'shot'; origin: { x: number; y: number } } | { type: 'error' | 'note'; text: string };
export type ToStage =
  | { type: 'go'; origin: { x: number; y: number } } | { type: 'refused' }
  | { type: 'hand'; hand: HandMessage } | { type: 'close'; launched: string | null };
export type FromStage =
  | { type: 'ready' | 'beat' | 'dismiss' | 'closed' } | { type: 'launch'; id: string } | { type: 'slow' | 'note'; text: string } | ({ type: 'hint' } & Hint);

type Bridge = {
  state(): Promise<State>; save(patch: Partial<Config>): Promise<void>; apps(): Promise<App[]>;
  icons(ids: string[], size: number): Promise<(string | null)[]>; browse(): Promise<App | null>;
  key(key: string): Promise<{ ok: boolean; text?: string }>; recording(on: boolean): Promise<boolean>;
  try(): Promise<void>; train(kind: 'pose' | 'reach'): Promise<void>; login(on: boolean): Promise<boolean>; stageState(): Promise<StageState>;
  ear(m: { type: 'up' | 'listening' | 'lost' | 'failed'; text?: string }): void; lens(m: FromLens): void; stage(m: FromStage): void;
  onDo<T>(fn: (m: T) => void): void; onConfig(fn: (c: Config) => void): void; onNews(fn: (n: { phase?: string; hearing?: Hearing }) => void): void;
};
export const api = (window as unknown as { webhead: Bridge }).webhead;
