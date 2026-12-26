import formats from '../../data/report-formats.json';
import type { MatchState } from '../sim/match';
import type { Block, Report } from '../sim/reportStyles';
import { editionName } from '../sim/edition';
import { teamBy } from '../sim/teams';
import { us } from '../state/team';
import { comicPanel } from './art/comic';
import { momentPicture } from './art/momentPicture';
import { isApple } from './phone';
import { text } from './words';

const { width: W, margin: M } = formats.image;
/** The name of the game, and whose edition it is, under everything that gets shared. */
const footer = () => [text.title, editionName(us()) ?? teamBy(us())!.name].join(': ');
/** Where to play it, short enough to read and type. */
const where = text.site.address.replace(/^https:\/\/|\/$/g, '');
/** What to call a saved picture, such as lcsl-27-28-team-photo.png. */
const nameFor = (what: string) => `${text.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${what}.png`;
export const styleOf = (format: string) => formats.formats.find((f) => f.id === format)!.style;
export const faceOf = (format: string) => formats.fonts[styleOf(format).face as 'serif' | 'sans'];
const heading = (px: number) => `${px}px ${formats.fonts.heading}`;

/** Draws a report as one tall picture for the team chat. The same routine measures it first, then paints it. */
export async function reportImage(report: Report, match: MatchState): Promise<Blob> {
  // A picture cannot wait for a font once it is being painted.
  const face = faceOf(report.format);
  await Promise.all([heading(20), ...['', 'bold ', 'italic '].map((style) => `${style}20px ${face}`)].map((font) => document.fonts.load(font)));
  const pictures = new Map(report.blocks.flatMap((b) => (b.kind === 'picture' ? [[b, momentPicture(match, b.shot)] as const] : [])));
  await Promise.all([...pictures.values()].map((p) => p.ready));
  const prints: Prints = new Map([...pictures].filter(([, p]) => !p.canvas.dataset.failed).map(([b, p]) => [b, p.canvas]));
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  canvas.width = W;
  canvas.height = lay(c, report, match, prints, false);
  lay(c, report, match, prints, true);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('Could not make the picture'))), 'image/png'));
}

function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  return text.split('\n').flatMap((para) => {
    const lines: string[] = [];
    let line = '';
    for (const word of para.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (line && c.measureText(longer).width > width) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    return [...lines, line];
  });
}

/** The pictures that could be painted, by the block each belongs to. */
type Prints = Map<Block, HTMLCanvasElement>;
/** Works down the page, and returns how tall it is. */
function lay(c: CanvasRenderingContext2D, report: Report, match: MatchState, prints: Prints, paint: boolean): number {
  const { paper, ink, accent } = styleOf(report.format);
  const face = faceOf(report.format);
  let y = M;
  if (paint) {
    c.fillStyle = paper;
    c.fillRect(0, 0, W, c.canvas.height);
    c.fillStyle = accent;
    c.fillRect(0, 0, W, 20);
  }
  c.textBaseline = 'top';
  const write = (text: string, o: { font: string; size: number; colour?: string; x?: number; width?: number; gap?: number; centre?: boolean }) => {
    c.font = o.font;
    const x = o.x ?? M;
    const width = o.width ?? W - M - x;
    c.textAlign = o.centre ? 'center' : 'left';
    for (const line of wrap(c, text, width)) {
      if (paint) {
        c.fillStyle = o.colour ?? ink;
        c.fillText(line, o.centre ? x + width / 2 : x, y);
      }
      y += Math.round(o.size * 1.45);
    }
    y += o.gap ?? 26;
  };
  const body = (text: string, more = {}) => write(text, { font: `34px ${face}`, size: 34, ...more });

  write(report.title, { font: heading(44), size: 44, colour: accent, gap: 36 });
  const draw = (block: Block, i: number) => {
    switch (block.kind) {
      case 'heading': y += 16; return write(block.text, { font: heading(26), size: 28, colour: accent, gap: 14 });
      case 'text': return body(block.text);
      case 'strap': return write(block.text, { font: `bold 40px ${face}`, size: 40, colour: accent });
      case 'small': return write(block.text, { font: `italic 27px ${face}`, size: 27 });
      case 'verse': return write(block.text, { font: `italic 31px ${face}`, size: 34, centre: true, gap: 34 });
      case 'list':
        for (const item of block.items) {
          if (paint) {
            c.fillStyle = accent;
            c.fillRect(M + 4, y + 16, 12, 12);
          }
          body(item, { x: M + 40, gap: 10 });
        }
        y += 16;
        return;
      case 'rows':
        for (const [label, value] of block.rows) {
          write(label, { font: `bold 30px ${face}`, size: 28, gap: 2 });
          body(value, { gap: 16 });
        }
        return;
      case 'talk':
        for (const { who, text } of block.lines) write(text, { font: `${who === 'q' ? 'bold ' : ''}34px ${face}`, size: 34, colour: who === 'q' ? accent : ink, gap: who === 'q' ? 6 : 24 });
        return;
      case 'score': {
        const { teams, line } = block;
        const cell = Math.min(74, (W - M * 2) * 0.55 / (line[0].length + 1.4));
        const rows = [['', ...line[0].map((_, n) => `${n + 1}`), 'R'], ...teams.map((name, t) => [name, ...line[t].map((r) => (r === null ? '-' : `${r}`)), `${line[t].reduce<number>((a, r) => a + (r ?? 0), 0)}`])];
        const first = W - M * 2 - cell * (line[0].length + 1.4);
        const top = y;
        for (const [n, row] of rows.entries()) {
          let px = n ? 32 : 26;
          c.font = `bold ${px}px ${face}`;
          while (n && c.measureText(row[0]).width > first - 24) c.font = `bold ${--px}px ${face}`;
          if (paint) {
            c.fillStyle = n ? ink : accent;
            c.textAlign = 'left';
            c.fillText(row[0], M + 14, y + 12);
            row.slice(1).forEach((v, k, all) => {
              c.font = `${k === all.length - 1 ? 'bold ' : ''}${n ? 32 : 26}px ${face}`;
              c.textAlign = 'center';
              c.fillText(v, M + first + cell * (k + 0.5) + (k === all.length - 1 ? cell * 0.2 : 0), y + 12);
            });
            c.fillRect(M, y + (n ? 58 : 46), W - M * 2, 2);
          }
          y += n ? 60 : 48;
        }
        if (paint) c.fillRect(M, top, W - M * 2, 4);
        y += 34;
        return;
      }
      case 'picture':
      case 'panel': {
        const [gap, half] = [24, (W - M * 2 - 24) / 2];
        const whole = block.kind === 'picture' && report.format !== 'comic';
        const print = block.kind === 'picture' ? prints.get(block) : comicPanel(block.moment, match, block.who);
        if (whole) {
          if (!print) return;
          const tall = Math.round(((W - M * 2) * print.height) / print.width);
          if (paint) {
            c.imageSmoothingEnabled = false;
            c.drawImage(print, M, y, W - M * 2, tall);
          }
          y += tall + 12;
          return write(block.caption, { font: `italic 27px ${face}`, size: 27, gap: 34 });
        }
        // Two to a row
        const wide = half;
        const tall = Math.round(block.kind === 'picture' ? (wide * 9) / 16 : (wide * 2) / 3);
        const column = report.blocks.slice(0, i).filter((b) => b.kind === block.kind).length % 2;
        const [x, top] = [M + column * (wide + gap), y];
        if (paint) {
          c.imageSmoothingEnabled = false;
          // Smaller than it was painted, so it is blended down
          c.imageSmoothingEnabled = !!print && print.width > wide;
          c.imageSmoothingQuality = 'high';
          if (print) c.drawImage(print, x, top, wide, tall);
          c.lineWidth = 6;
          c.strokeStyle = ink;
          c.strokeRect(x, top, wide, tall);
          if (block.kind === 'panel' && block.shout) shout(c, block.shout, x + 18, top + 18, ink);
        }
        y = top + tall + 14;
        write(block.caption, { font: `bold 28px ${face}`, size: 28, x, width: wide, gap: 0 });
        // Room for a caption of up to three lines, so rows stay level.
        y = column ? top + tall + 14 + 3 * 41 + 20 : top;
        return;
      }
      case 'adventure':
        body(block.intro);
        for (const p of block.people) {
          write(p.who, { font: heading(26), size: 28, colour: accent, gap: 14 });
          body(p.scene, { gap: 12 });
          const right = p.choices.find((x) => x.ending === 'true')!;
          write(`> ${right.label}`, { font: `bold 34px ${face}`, size: 34, colour: accent, gap: 8 });
          body(right.text, { gap: 36 });
        }
        return body(block.end);
    }
  };
  report.blocks.forEach(draw);
  y += 10;
  write(footer(), { font: heading(18), size: 18, colour: accent, gap: 8 });
  write(where, { font: heading(22), size: 22, gap: 0 });
  return y + M - 20;
}
function shout(c: CanvasRenderingContext2D, text: string, x: number, y: number, ink: string) {
  c.font = heading(22);
  c.textAlign = 'left';
  const w = c.measureText(text).width + 28;
  c.fillStyle = '#FFFFFF';
  c.fillRect(x, y, w, 48);
  c.lineWidth = 4;
  c.strokeStyle = ink;
  c.strokeRect(x, y, w, 48);
  c.fillStyle = ink;
  c.fillText(text, x + 14, y + 14);
}

export async function shareReport(report: Report, match: MatchState) {
  return share(await reportImage(report, match), nameFor(report.format), report.title);
}
/** Shares a print on a plain mount, a whole number of times bigger so its pixels stay square. words go with it, for apps that show them. */
export async function sharePicture(print: HTMLCanvasElement, words: string, what = 'team-photo') {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  const k = Math.max(1, Math.round((W * 1.4) / print.width));
  const mount = Math.round(print.width * k * 0.035);
  [canvas.width, canvas.height] = [print.width * k + mount * 2, print.height * k + mount * 3.6];
  c.fillStyle = '#2B3041';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#1D2030';
  c.fillRect(mount * 1.25, mount * 1.35, print.width * k, print.height * k);
  c.imageSmoothingEnabled = false;
  c.drawImage(print, mount, mount, print.width * k, print.height * k);
  const size = Math.round(mount * 0.55);
  await document.fonts.load(heading(size));
  c.font = heading(size);
  c.fillStyle = '#C5CADB';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(footer(), canvas.width / 2, canvas.height - mount * 1.65);
  const larger = Math.round(mount * 0.65);
  await document.fonts.load(heading(larger));
  c.font = heading(larger);
  c.fillStyle = '#FFD75E';
  c.fillText(where, canvas.width / 2, canvas.height - mount * 0.8);
  const blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('Could not make the picture'))), 'image/png'));
  return share(blob, nameFor(what), words);
}
/**
 * What to hand to the share menu. The words and the link go with the picture where they can. On an iPhone, some apps have been
 * known to send only the words when there are any, so there the picture goes by itself. The address is printed on it either way.
 */
export function toShare(file: File, words: string, apple = isApple()): ShareData | null {
  const alone = { files: [file] };
  const together = { ...alone, title: words, text: `${words}\n${text.site.address}` };
  const can = (data: ShareData) => !!navigator.canShare?.(data);
  return !apple && can(together) ? together : can(alone) ? alone : null;
}
/** Offers the picture to the phone's own share menu, or saves it where there isn't one. */
async function share(picture: Blob, name: string, words: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([picture], name, { type: 'image/png' });
  return handOver(file, toShare(file, words));
}
/** Shares a file if there is a way to, or saves it. data is what goes with it: true for nothing else, and false to save it straight away. */
export async function handOver(file: File, data: ShareData | boolean | null): Promise<'shared' | 'saved' | 'cancelled'> {
  if (data === true) data = navigator.canShare?.({ files: [file] }) ? { files: [file] } : null;
  if (data) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // Some browsers say they can share and then refuse. Save it instead.
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return 'saved';
}
