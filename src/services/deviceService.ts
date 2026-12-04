/**
 * Discovered devices, push settings, and the scan/push worker.
 */

import { api } from './api';
import { Device, DeviceStatus, NetworkHost, PushSettings, WorkerStatus } from '../types';

export const DeviceService = {
  list(): Promise<Device[]> {
    return api('/api/devices');
  },

  /** Live hosts on the subnet that aren't SSH-managed (not pushable) — for network visibility only. */
  networkHosts(): Promise<NetworkHost[]> {
    return api('/api/network-hosts');
  },

  async update(id: string, changes: { status?: DeviceStatus; group?: string | null; label?: string | null }): Promise<void> {
    await api(`/api/devices/${encodeURIComponent(id)}`, { json: changes });
  },

  async remove(id: string): Promise<void> {
    await api(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getSettings(): Promise<PushSettings> {
    const settings = await api<PushSettings>('/api/push-settings');
    const url = (path: string) => new URL(path, window.location.origin).href.replaceAll("'", '%27');
    return {
      ...settings,
      setupScripts: {
        windows: url(settings.setupScripts.windows),
        windowsPolicy: url(settings.setupScripts.windowsPolicy),
        macos: url(settings.setupScripts.macos),
        macosProfile: url(settings.setupScripts.macosProfile)
      }
    };
  },

  /** `password` is write-only: leave it empty to keep the saved one. */
  async saveSettings(settings: Pick<PushSettings, 'scanRanges' | 'intervalMinutes'> & { password?: string }): Promise<void> {
    await api('/api/push-settings', { json: settings });
  },

  workerStatus(): Promise<WorkerStatus> {
    return api('/api/worker');
  },

  async scanNow(): Promise<void> {
    await api('/api/scan', { method: 'POST' });
  },

  /** Force-push to the given devices (or every approved device). */
  async pushNow(deviceIds?: string[]): Promise<void> {
    await api('/api/push', { json: deviceIds ? { deviceIds } : {} });
  }
};
