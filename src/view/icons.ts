// 内置线条图标，离线练习时无需加载字体。
const paths = {
  down: 'm6 9 6 6 6-6',
  focus: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
  keys: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM8.5 13v7m7-7v7M7 4v9h3V4m4 0v9h3V4',
  history: 'M3 11a9 9 0 1 1 2.5 7.2M3 5v6h6m3-4v5l3.5 2',
  section: 'M8 4H5q-2 0-2 2v12q0 2 2 2h3m8-16h3q2 0 2 2v12q0 2-2 2h-3M8 10v4m4-7v10m4-7v4',
  loop: 'm15 2 4 4-4 4M4 13v-2a5 5 0 0 1 5-5h10M9 22l-4-4 4-4m11-3v2a5 5 0 0 1-5 5H5',
  hand: 'M7.5 12V5.6a1.5 1.5 0 0 1 3 0V11m0-5.4V3.8a1.5 1.5 0 0 1 3 0V11m0-5.4a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7c-3.5 0-5-1.7-7-4.8l-2.8-4.5c-1.1-1.8.9-3.4 2.5-1.9l2.3 2.3V12',
  metro: 'M9 3h5l5 18H4L9 3Zm2.5 12 9-10m-3 1 2.5 2M6 16h11',
  count: 'M12 5v2M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0Zm8 0 3-3M3 5l3-3m12 0 3 3M7 19l-2 2m12-2 2 2',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  note: 'M9 17V5l12-2v12M9 9l12-2M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Zm12-2a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z',
  lyrics: 'M4 5h16M4 10h16M4 15h8M4 20h6m8-8v6m0-6 3 1.5m-3 4.7a2.5 2.2 0 1 1-5 0 2.5 2.2 0 1 1 5 0Z',
  bars: 'M2 10v4m5-9v14m5-17v20m5-15v10m5-7v4',
  book: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14',
  upload: 'M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  eye: 'M2 12c5-9 15-9 20 0-5 9-15 9-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  hidden: 'M3 3l18 18M8.5 6C13 4 19 6 22 12q-1 2-3 3.5M5 8.5Q3 10 2 12c3 6 9 8 14 6m-7-8a3.5 3.5 0 0 0 5 5',
};

export function icon(name: keyof typeof paths): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function mountIcons(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    el.prepend(icon(el.dataset.icon as keyof typeof paths));
  }
}
