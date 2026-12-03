export function setDemoCookie(enabled: boolean) {
  if (typeof document === 'undefined') return;
  if (enabled) {
    document.cookie = 'set_demo_mode=1; path=/; max-age=86400; SameSite=Lax';
  } else {
    document.cookie = 'set_demo_mode=; path=/; max-age=0';
  }
}
