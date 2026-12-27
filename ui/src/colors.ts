export const presets = [
  ['purple', '紫色', '#6351A3'], ['blue', '蓝色', '#2456A8'], ['teal', '青绿色', '#14665D'],
  ['#397a48', '草木绿'], ['#8c732a', '琥珀色'], ['#b76531', '橙色'], ['#ad4754', '珊瑚红'],
  ['#a24777', '玫瑰色'], ['#69449b', '鸢尾紫'], ['#47697e', '蓝灰色'],
] as const;

export function normalizeHex(value: string) {
  const digits = value.trim().replace(/^#/, '');
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(digits)) return null;
  return '#' + (digits.length === 3 ? [...digits].map(d => d + d).join('') : digits).toLowerCase();
}

export function hsv(hex: string) {
  const [r, g, b] = hex.match(/\w\w/g)!.map(s => parseInt(s, 16) / 255);
  const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const h = !d ? 0 : v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return {h: (h * 60 + 360) % 360, s: v ? d / v : 0, v};
}

export function hexOf({h, s, v}: ReturnType<typeof hsv>) {
  const k = (n: number) => (n + h / 60) % 6;
  return '#' + [5, 3, 1].map(n =>
    Math.round(255 * v * (1 - s * Math.max(0, Math.min(k(n), 4 - k(n), 1))))
      .toString(16).padStart(2, '0')).join('');
}

export function paintInk(hex: string) {
  const channel = (index: number) => {
    const v = parseInt(hex.slice(index, index + 2), 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  };
  return .2126 * channel(1) + .7152 * channel(3) + .0722 * channel(5) > .179 ? '#171717' : 'white';
}
