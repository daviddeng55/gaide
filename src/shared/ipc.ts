// The contract between the windows (renderer) and the main process. Windows only get `window.api`.

export type AppStatus = {
  appName: string;
  version: string;
  model: string;
};

export type Api = {
  getStatus: () => Promise<AppStatus>;
  closeWindow: () => Promise<void>;
  quit: () => Promise<void>;
};
