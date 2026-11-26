import { useEffect, useState } from 'react';

export type DeviceMode = 'laptop' | 'tablet' | 'phone';

/** Phone: short side under 600 px. Tablet: touch-first and larger. Laptop: mouse and keyboard. */
export function detectDevice(): DeviceMode {
  if (typeof window === 'undefined') return 'laptop';
  const short = Math.min(window.innerWidth, window.innerHeight);
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (short < 600) return 'phone';
  if (coarse) return 'tablet';
  return 'laptop';
}

export function useDeviceMode(setting: 'auto' | DeviceMode): DeviceMode {
  const [auto, setAuto] = useState(detectDevice);
  useEffect(() => {
    const on = () => setAuto(detectDevice());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('orientationchange', on); };
  }, []);
  return setting === 'auto' ? auto : setting;
}

export const DEVICE_LABEL: Record<DeviceMode, string> = { laptop: 'Laptop / desktop', tablet: 'Tablet', phone: 'Phone' };
