import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Files, ArrowRight } from "lucide-react";
import { isAxiosError } from "axios";
import { api, Button, Notice, message, t, useAction } from "./common";
import { groupNames, type Layout } from "../../shared/rules";
import type { RecordData } from "./Stamp";
const Stamp = lazy(() => import("./Stamp"));

export type Source = File | { name: string; read: () => Promise<File> };
async function readFile(source: Source) {
  return "read" in source ? source.read() : source;
}
export async function sources(selected: File[]): Promise<Source[]> {
  if (selected.length !== 1 || !selected[0].name.toLowerCase().endsWith(".pdf"))
    return selected;
  const file = selected[0];
  const [{ pdf }, { PDFDocument }] = await Promise.all([
    import("../../shared/pdf"),
    import("pdf-lib"),
  ]);
  const input = await pdf(new Uint8Array(await file.arrayBuffer()), true);
  return input.getPageIndices().map((index) => {
    const name =
      file.name.slice(0, -4).slice(0, 150) +
      "-" +
      String(index + 1).padStart(4, "0") +
      ".pdf";
    return {
      name,
      read: async () => {
        const page = await PDFDocument.create({ updateMetadata: false });
        const [copy] = await page.copyPages(input, [index]);
        page.addPage(copy);
        return new File([new Uint8Array(await page.save())], name, {
          type: "application/pdf",
        });
      },
    };
  });
}
// Only two files are read at a time. Retry throttled and interrupted requests
// with the same batch key and filename so the server can reuse an existing ID.
export async function uploadGroup(
  path: string,
  files: Source[],
  advance: () => void,
) {
  let index = 0;
  const failed: string[] = [];
  async function next() {
    while (index < files.length) {
      const file = files[index++];
      const body = new FormData();
      try {
        body.append("file", await readFile(file));
      } catch (error) {
        failed.push(file.name + " · " + message(error));
        advance();
        continue;
      }
      for (let n = 0; ; n++) {
        try {
          await api.post(path + "/upload", body);
          break;
        } catch (error) {
          const status = isAxiosError(error)
            ? error.response?.status
            : undefined;
          if (status === 401 || status === 403) {
            index = files.length;
            throw error;
          }
          if (n < 3 && (!status || status === 429 || status === 503)) {
            await new Promise((resolve) =>
              setTimeout(resolve, status === 429 ? 61000 : 1500 * (n + 1)),
            );
            continue;
          }
          failed.push(file.name + " · " + message(error));
          break;
        }
      }
      advance();
    }
  }
  await Promise.all([next(), next()]);
  return failed;
}

export function GroupUpload() {
  const [files, set] = useState<Source[]>([]),
    [first, preview] = useState<RecordData>(),
    [error, fail] = useState("");
  const [path, save] = useState(""),
    [done, advance] = useState(0),
    [issues, report] = useState<string[]>([]);
  const nav = useNavigate(),
    action = useAction();
  useEffect(() => {
    if (!action.busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [action.busy]);
  function choose(list: FileList | null) {
    if (!list || action.busy) return;
    const input = Array.from(list);
    fail("");
    set([]);
    action.run(async () => {
      const selected = await sources(input);
      if (!groupNames.safeParse(selected.map((f) => f.name)).success) {
        set([]);
        fail(
          t(
            "Choose 2–2,000 PDFs or images with distinct filenames of up to 180 characters.",
            "اختر من ٢ إلى ٢٠٠٠ ملف PDF أو صورة بأسماء مختلفة لا تتجاوز ١٨٠ حرفاً.",
          ),
        );
        return;
      }
      fail("");
      set(selected);
    });
  }
  function start() {
    if (!files.length) return;
    action.run(async () => {
      const body = new FormData();
      body.append("file", await readFile(files[0]));
      preview((await api.post("/certificates", body)).data);
    });
  }
  function apply(placement: Layout) {
    if (!first) return;
    return action.run(async () => {
      const plan = new FormData();
      plan.append(
        "plan",
        JSON.stringify({
          code: first.code,
          revision: first.revision,
          placement,
          names: files.map((f) => f.name),
          confirmed: true,
        }),
      );
      const key = (await api.post("/batches/direct", plan)).data.key;
      const url = "/batches/" + key;
      save("/admin/bulk/" + key);
      advance(1);
      const errors = await uploadGroup(url, files.slice(1), () =>
        advance((n) => n + 1),
      );
      if (errors.length) {
        report(errors);
        return;
      }
      await api.post(url + "/process", { confirmed: true });
      nav("/admin/bulk/" + key, { replace: true });
    });
  }
  if (path)
    return (
      <section className="panel batch-progress">
        <h2>
          {action.busy
            ? t("Uploading certificates", "رفع الشهادات")
            : t("Review batch", "مراجعة المجموعة")}
        </h2>
        <progress value={done} max={files.length} />
        <p dir="ltr">
          {done} / {files.length}
        </p>
        {action.busy ? (
          <p>
            {t(
              "Keep this page open until the uploads finish. Stamping will continue in the background.",
              "اترك الصفحة مفتوحة حتى يكتمل الرفع. بعدها يستمر الختم في الخلفية.",
            )}
          </p>
        ) : (
          <>
            {issues.length > 0 && (
              <>
                <p role="alert">
                  {issues.length}{" "}
                  {t(
                    "files need attention. Correct and reselect the missing files.",
                    "ملف بحاجة لمراجعة. صحّح الملفات الناقصة وارفعها من صفحة المجموعة.",
                  )}
                </p>
                <ul className="scroll">
                  {issues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </>
            )}
            {action.notice}
            <Button asChild>
              <Link to={path}>{t("Open batch", "فتح المجموعة")}</Link>
            </Button>
          </>
        )}
      </section>
    );
  if (first)
    return (
      <Suspense fallback={<Notice busy />}>
        <div className="panel group-note">
          <strong>
            {t("One placement for", "موضع موحّد لعدد")} {files.length}{" "}
            {t("certificates", "شهادة")}
          </strong>
          <p>
            {t(
              "Place both marks on the first document. Each file will get its own verification ID and QR.",
              "حدّد موضع العنصرين على أول شهادة. كل ملف رح يحصل على رقم تحقق ورمز QR خاص فيه.",
            )}
          </p>
          {action.notice}
        </div>
        <Stamp
          c={first}
          edit
          group={{ count: files.length, apply, busy: action.busy }}
        />
      </Suspense>
    );
  return (
    <section className="panel upload-card">
      <h2>{t("Stamp a group of certificates", "ختم مجموعة شهادات")}</h2>
      <p>
        {t(
          "Choose matching files or one PDF with one certificate per page. Each certificate gets its own QR and ID.",
          "اختر ملفات بنفس التصميم أو ملف PDF واحداً فيه شهادة بكل صفحة. لكل شهادة رقم تحقق ورمز QR مستقلّان.",
        )}
      </p>
      <label
        className="upload-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(e.dataTransfer.files);
        }}
      >
        <Files size={38} />
        <strong>
          {files.length
            ? files.length + " " + t("certificates selected", "شهادة محددة")
            : t("Drop the certificates here", "اسحب الشهادات وأفلتها هنا")}
        </strong>
        <small dir="ltr">2 – 2,000 · PDF / PNG / JPG / JPEG</small>
        <span>{t("Choose files", "اختيار الملفات")}</span>
        <input
          type="file"
          multiple
          disabled={action.busy}
          accept=".pdf,.png,.jpg,.jpeg"
          onChange={(e) => {
            choose(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {files.length > 0 && (
        <p className="group-sample">
          {t("First certificate", "الشهادة الأولى")} ·{" "}
          <bdi>{files[0].name}</bdi>
        </p>
      )}
      <Notice error={error} />
      {action.notice}
      <Button disabled={action.busy || !files.length} onClick={start}>
        {t("Set shared positions", "تحديد المواضع للمجموعة")}
        <ArrowRight size={18} className="rtl:rotate-180" />
      </Button>
    </section>
  );
}
