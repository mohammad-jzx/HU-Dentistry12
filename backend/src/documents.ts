import { pdf } from "../../shared/pdf";
import { PDFName, degrees } from "pdf-lib";
import sharp from "sharp";
import QRCode from "qrcode";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import {
  boxes,
  printedLayout,
  nameBox,
  type NamePosition,
  warning,
  type Dimensions,
  type Layout,
} from "../../shared/rules";
import { resolve } from "node:path";
for (const weight of ["Regular", "Bold"])
  GlobalFonts.registerFromPath(
    resolve(
      "node_modules/pdfjs-dist/standard_fonts/LiberationSans-" +
        weight +
        ".ttf",
    ),
    "HU" + weight,
  );
const max = 40000000;
export const qr = (url: string) =>
  QRCode.toBuffer(url, {
    margin: 4,
    errorCorrectionLevel: "Q",
    scale: 20,
    color: { dark: "#000000ff", light: "#ffffff00" },
  });
export async function previewImage(data: Buffer) {
  if (data.subarray(0, 5).toString() !== "%PDF-")
    return sharp(data, { limitInputPixels: max })
      .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    maxImageSize: max,
    standardFontDataUrl:
      resolve("node_modules/pdfjs-dist/standard_fonts") + "/",
  });
  try {
    const doc = await task.promise,
      page = await doc.getPage(1),
      bounds = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: 1800 / Math.max(bounds.width, bounds.height),
    });
    const canvas = createCanvas(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport,
    }).promise;
    return canvas.toBuffer("image/png");
  } finally {
    await task.destroy();
  }
}
export async function inspect(data: Buffer): Promise<Dimensions> {
  const base = { pages: 1, page: 0 } as const;
  if (data.subarray(0, 5).toString() === "%PDF-") {
    const page = (await pdf(data)).getPage(0),
      c = page.getCropBox(),
      m = page.getMediaBox(),
      rotation = ((page.getRotation().angle % 360) + 360) % 360;
    if (
      rotation % 90 ||
      page.node.has(PDFName.of("UserUnit")) ||
      c.x < m.x ||
      c.y < m.y ||
      c.width + c.x > m.width + m.x ||
      c.height + c.y > m.height + m.y ||
      Math.min(c.width, c.height) < 80 ||
      Math.max(c.width, c.height) > 4000
    )
      throw Error("Unsupported page box");
    return {
      ...base,
      format: "pdf",
      rotation,
      w: rotation % 180 ? c.height : c.width,
      h: rotation % 180 ? c.width : c.height,
    };
  }
  if (
    !data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    data.readUInt16BE() !== 0xffd8
  )
    throw Error("Unsupported file");
  const img = sharp(data, { limitInputPixels: max, failOn: "warning" }),
    m = await img.metadata();
  if (
    !["png", "jpeg"].includes(m.format) ||
    (m.pages ?? 1) > 1 ||
    Math.max(m.width, m.height) > 16000 ||
    m.space !== "srgb" ||
    m.depth !== "uchar"
  )
    throw Error("Unsupported image");
  await img.stats();
  return {
    ...base,
    format: m.format as "jpeg" | "png",
    rotation: 0,
    w: m.autoOrient.width,
    h: m.autoOrient.height,
  };
}
export function label(code: string, p: Layout) {
  const canvas = createCanvas(1408, 96),
    ctx = canvas.getContext("2d");
  if (p.white) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1408, 96);
  }
  ctx.font = "64px HU" + (p.family === "Sans" ? "Regular" : "Bold");
  ctx.textAlign = p.align;
  ctx.fillStyle = p.color;
  ctx.fillText(
    code,
    p.align === "left" ? 4 : p.align === "center" ? 704 : 1404,
    70,
    1400,
  );
  return canvas.toBuffer("image/png");
}
for (const script of ["arabic", "latin"]) {
  GlobalFonts.registerFromPath(
    resolve(
      "node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-" +
        script +
        "-600-normal.woff2",
    ),
    "HU" + script,
  );
}
export function renderName(text: string, n: NamePosition) {
  const width = Math.round((96 * n.width) / n.size),
    canvas = createCanvas(width, 173),
    ctx = canvas.getContext("2d");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = n.color;
  ctx.direction = /[\u0600-\u06ff]/.test(text) ? "rtl" : "ltr";
  const font = "px HUarabic, HUlatin";
  ctx.font = "96" + font;
  const px = Math.min(
    96,
    (96 * (width - 12)) / Math.max(1, ctx.measureText(text).width),
  );
  ctx.font = px + font;
  ctx.fillText(text, width / 2, 86, width - 8);
  return canvas.toBuffer("image/png");
}
export async function stamp(
  data: Buffer,
  code: string,
  url: string,
  settings: Layout,
  recipient?: string,
) {
  const d = await inspect(data),
    p = printedLayout.parse(settings),
    error = warning(p, d);
  if (error) throw Error(error);
  const b = boxes(p, d),
    items = [
      { ...b.qr, input: await qr(url) },
      { ...b.id, input: label(code, p) },
    ];
  if (p.recipient) {
    if (!recipient) throw Error("Missing recipient");
    items.push({
      ...nameBox(p.recipient, d),
      input: renderName(recipient, p.recipient),
    });
  }
  if (d.format === "pdf") {
    const doc = await pdf(data),
      page = doc.getPage(0),
      crop = page.getCropBox();
    for (const i of items) {
      const u = i.x * d.w,
        v = (i.y + i.h) * d.h;
      const [x, y] =
        d.rotation === 90
          ? [v, u]
          : d.rotation === 180
            ? [crop.width - u, v]
            : d.rotation === 270
              ? [crop.width - v, crop.height - u]
              : [u, crop.height - v];
      page.drawImage(await doc.embedPng(i.input), {
        x: crop.x + x,
        y: crop.y + y,
        width: i.w * d.w,
        height: i.h * d.h,
        rotate: degrees(d.rotation),
      });
    }
    return Buffer.from(await doc.save());
  }
  const overlays = await Promise.all(
    items.map(async (i, index) => ({
      left: Math.floor(i.x * d.w),
      top: Math.floor(i.y * d.h),
      input: await sharp(i.input)
        .resize(Math.floor(i.w * d.w), Math.floor(i.h * d.h), {
          fit: "fill",
          kernel: index ? "lanczos3" : "nearest",
        })
        .png()
        .toBuffer(),
    })),
  );
  return sharp(data, { limitInputPixels: max })
    .autoOrient()
    .composite(overlays)
    .png()
    .toBuffer();
}
