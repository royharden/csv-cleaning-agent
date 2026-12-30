export interface LiveGate { readonly enabled: boolean; readonly reason: string }
export function liveGate(_flag: unknown, _configured: boolean, _authenticated: boolean): LiveGate {
  return { enabled: false, reason: 'Offline build. No paid calls are allowed.' };
}
