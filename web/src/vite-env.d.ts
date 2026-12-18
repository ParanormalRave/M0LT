/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the M0LT API; empty/undefined = same origin. */
  readonly VITE_API_BASE?: string;
}
