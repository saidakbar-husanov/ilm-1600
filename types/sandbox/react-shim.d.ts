// Workspace-only shim used because @types/react could not be installed offline.
// The shipped package.json depends on the real @types/react and @types/react-dom.
declare module 'react' {
  export type ReactNode = any;
  type SetState<T> = (v: T | ((p: T) => T)) => void;
  export function useState<T>(init: T | (() => T)): [T, SetState<T>];
  export function useEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useMemo<T>(fn: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...a: any[]) => any>(fn: T, deps: readonly unknown[]): T;
  export function useRef<T>(init: T): { current: T };
  export function useRef<T>(init: T | null): { current: T | null };
  export function useSyncExternalStore<T>(sub: (cb: () => void) => () => void, get: () => T, getServer?: () => T): T;
}
declare namespace React { type ReactNode = any; }
declare module 'react/jsx-runtime' {
  export const jsx: any; export const jsxs: any; export const Fragment: any;
  type H = { [k: string]: any; onChange?: (e: any) => void; onClick?: (e: any) => void; onKeyDown?: (e: any) => void; onToggle?: (e: any) => void; onSubmit?: (e: any) => void; ref?: any };
  export namespace JSX { interface IntrinsicElements { [k: string]: H } interface Element {} interface IntrinsicAttributes { key?: any } }
}
declare module 'react-dom/client' { export function createRoot(el: Element): { render(n: any): void }; }
declare module 'react-dom' { export function createPortal(children: any, container: Element): any; }
declare module '*.css';
