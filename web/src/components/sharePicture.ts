/** Draws the picture people post: the night's results as a poster. */
import type { MorningReport } from "../types/report";
import { nightSentence } from "../story/night";
import { shortDate, timeAlone } from "../story/format";
import { calmColours, resultBands } from "../story/verdicts";
import logoUrl from "../assets/m0lt-logo.svg";

const WIDTH = 1080;
const HEIGHT = 1350;
const EDGE = 64;
const BANDS_TOP = 400;
const BANDS_BOTTOM = HEIGHT - 170;

/** Breaks a sentence into lines that fit and writes them downward. */
function writeLines(pen: CanvasRenderingContext2D, sentence: string, top: number, lineHeight: number) {
  let line = "";
  for (const word of sentence.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && pen.measureText(longer).width > WIDTH - EDGE * 2) {
      pen.fillText(line, EDGE, top);
      top += lineHeight;
      line = word;
    } else line = longer;
  }
  pen.fillText(line, EDGE, top);
}

/** Returns the finished picture as an image address. */
export async function makeSharePicture(report: MorningReport): Promise<string> {
  const paper = document.createElement("canvas");
  paper.width = WIDTH;
  paper.height = HEIGHT;
  const pen = paper.getContext("2d");
  if (!pen) throw new Error("This browser cannot draw pictures");
  const colours = calmColours.share;
  pen.fillStyle = colours.paper;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  pen.fillStyle = colours.ink;
  pen.font = "850 88px 'Anybody Variable'";
  writeLines(pen, nightSentence(report), 138, 88);

  const bands = resultBands(report);
  const share = (count: number) => 1 + Math.sqrt(count);
  const total = bands.reduce((sum, { count }) => sum + share(count), 0) || 1;
  let top = BANDS_TOP;
  for (const { count, word, paper: bandPaper, ink } of bands) {
    const height = ((BANDS_BOTTOM - BANDS_TOP) * share(count)) / total;
    pen.fillStyle = bandPaper;
    pen.fillRect(0, top, WIDTH, height + 1);
    pen.fillStyle = ink;
    const size = Math.min(150, height * 0.82);
    pen.font = `900 ${size}px 'Anybody Variable'`;
    pen.fillText(`${count} ${word}`, EDGE, top + height / 2 + size * 0.35);
    top += height;
  }

  pen.fillStyle = colours.ink;
  pen.font = "650 34px 'Hanken Grotesk Variable'";
  pen.fillText(`${report.project}, ${shortDate(report.startedAt)}`, EDGE, HEIGHT - 92, WIDTH - EDGE * 2 - 180);
  const { amount, unit } = timeAlone(report.hoursUnattended, report.startedAt, report.finishedAt);
  pen.fillText(`${amount} ${unit}, untouched`, EDGE, HEIGHT - 48);
  const logo = new Image();
  logo.src = logoUrl;
  await logo.decode();
  pen.drawImage(logo, WIDTH - EDGE - 150, HEIGHT - 160, 150, 150);
  return paper.toDataURL("image/png");
}
