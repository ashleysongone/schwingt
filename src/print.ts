// 打印页：把曲库里的一首谱子按 A4 分页排出来，给 scripts/make-pdf.mjs 存成 PDF。
// 网址参数：score 是曲库里的 id（不带 builtin: 前缀），labels 是唱名方式（number / fixed / movable / name / none）。
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { interpret } from './io/open';
import { loadScoreFile } from './io/library';
import { withLabels } from './model/labels';
import type { LabelMode } from './model/solfege';
import { drawDotsInSvg } from './view/jianpu';

const params = new URLSearchParams(location.search);
const host = document.getElementById('sheet') as HTMLElement;

async function main(): Promise<void> {
  const file = await loadScoreFile(`builtin:${params.get('score') ?? ''}`);
  const opened = interpret(file.data, file.name);
  const mode = params.get('labels') ?? 'number';
  const doc = mode === 'none' ? opened.doc : withLabels(opened.doc, { mode: mode as LabelMode, tracks: new Set(opened.score.tracks.map((_, i) => i)) });
  const osmd = new OpenSheetMusicDisplay(host, {
    backend: 'svg',
    autoResize: false,
    pageFormat: 'A4_P',
    drawTitle: true,
    drawSubtitle: false,
    drawComposer: true,
    drawPartNames: false,
    drawPartAbbreviations: false,
    drawMeasureNumbers: true,
    drawFingerings: true,
    drawLyrics: true,
    autoBeam: opened.generated,
  });
  osmd.setLogLevel('warn');
  await osmd.load(doc);
  osmd.zoom = Number(params.get('zoom') ?? 0.75);
  osmd.render();
  drawDotsInSvg(host);
  document.title = opened.score.title;
  Object.assign(window, { __printReady: host.querySelectorAll('svg').length });
}

main().catch((err) => {
  console.error(err);
  Object.assign(window, { __printError: String(err) });
});
