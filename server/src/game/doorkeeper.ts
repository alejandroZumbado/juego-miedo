/** Close/refusal code for someone the TV put out. Keep equal to KICKED in client/src/shared/net.ts. */
export const KICKED_CODE = 4100;

/** What phones send: random, made by the phone itself (client/src/phone/deviceId.ts). */
const DEVICE_ID = /^[a-z0-9]{32}$/;

/**
 * Who may not come back to this room. There are no accounts, so it remembers the phone, not the person:
 * wiping the browser's data gives a new id. Not by IP: friends at home all share one.
 * Device ids stay here: never in the public state, they'd let someone else pose as that phone.
 */
export class Doorkeeper {
  private readonly devices = new Map<string, string>();
  private readonly banned = new Set<string>();
  private someoneOut = false;

  mayEnter(device: unknown): boolean {
    // Once someone is out, a phone that hides its id could be that same one.
    return isDeviceId(device) ? !this.banned.has(device) : !this.someoneOut;
  }

  entered(sessionId: string, device: unknown): void {
    if (isDeviceId(device)) this.devices.set(sessionId, device);
  }

  left(sessionId: string): void {
    this.devices.delete(sessionId);
  }

  ban(sessionId: string): void {
    this.someoneOut = true;
    const device = this.devices.get(sessionId);
    if (device) this.banned.add(device);
  }
}

function isDeviceId(value: unknown): value is string {
  return typeof value === "string" && DEVICE_ID.test(value);
}
