import { PDFDocument, PDFDict, PDFName, PDFArray } from "pdf-lib";
export async function pdf(data: Uint8Array, multiple = false) {
  const doc = await PDFDocument.load(data, {
    throwOnInvalidObject: true,
    updateMetadata: false,
  });
  if (
    multiple
      ? doc.getPageCount() < 2 || doc.getPageCount() > 2000
      : doc.getPageCount() !== 1
  )
    throw Error(
      multiple ? "Select a PDF with 2–2,000 pages" : "One page required",
    );
  const seen = new Set();
  function check(v: unknown) {
    if (seen.has(v)) return;
    seen.add(v);
    if (v instanceof PDFName) {
      const n = v.decodeText();
      if (["Sig", "ByteRange", "DocMDP"].includes(n))
        throw Error("Signed PDF — stamping may invalidate the signature");
      if (
        [
          "JavaScript",
          "JS",
          "AA",
          "OpenAction",
          "Launch",
          "EmbeddedFile",
          "EmbeddedFiles",
          "RichMedia",
          "GoToR",
          "SubmitForm",
          "ImportData",
          "URI",
          "XFA",
          "Sound",
          "Movie",
          "GoToE",
          "Rendition",
          "RichMediaContent",
          "Filespec",
        ].includes(n)
      )
        throw Error("Unsafe PDF");
    } else if (v instanceof PDFDict)
      for (const [k, val] of v.entries()) {
        check(k);
        check(val);
      }
    else if (v instanceof PDFArray) v.asArray().forEach(check);
    else if (v && typeof v === "object" && "dict" in v) check(v.dict);
  }
  for (const [, obj] of doc.context.enumerateIndirectObjects()) check(obj);
  if (
    doc.catalog.has(PDFName.of("AcroForm")) ||
    doc.getPages().some((page) => page.node.Annots()?.size())
  )
    throw Error("Forms and annotations unsupported");
  return doc;
}
