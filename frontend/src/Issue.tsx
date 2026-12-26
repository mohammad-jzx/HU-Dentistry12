import { lazy, Suspense, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileSpreadsheet,
  ImagePlus,
  Download,
  CheckCircle2,
} from "lucide-react";
import { Button, t, api, base, useAction, Notice } from "./common";
import { rosterNames, type Layout } from "../../shared/rules";
import type { RecordData } from "./Stamp";

const Stamp = lazy(() => import("./Stamp"));
type Sheet = {
  headers: string[];
  names: string[];
  column: number;
  header: boolean;
  skipped: number;
};
export function Issue() {
  const [pasted, paste] = useState("");
  const [template, setTemplate] = useState<RecordData>(),
    [sheet, setSheet] = useState<Sheet>(),
    [file, setFile] = useState<File>(),
    [title, setTitle] = useState(""),
    [key, newKey] = useState(() => crypto.randomUUID());
  const action = useAction(),
    nav = useNavigate();
  function upload(f: File) {
    setTemplate(undefined);
    newKey(crypto.randomUUID());
    action.run(async () => {
      const body = new FormData();
      body.append("file", f);
      const { data } = await api.post("/references", body);
      setTemplate({
        reference: data.key,
        dimensions: data.dimensions,
        filename: f.name,
        code: "HU-DENT-2026-0000000000000000",
        status: "Draft",
        revision: 0,
        url: "",
        events: [],
      });
    });
  }
  function load(f: File, column?: number, header?: boolean) {
    setSheet(undefined);
    setFile(f);
    newKey(crypto.randomUUID());
    action.run(async () => {
      const body = new FormData();
      body.append("file", f);
      if (column !== undefined) body.append("column", String(column));
      if (header !== undefined) body.append("header", String(header));
      setSheet((await api.post("/roster", body)).data);
    });
  }
  const valid = sheet && rosterNames.safeParse(sheet.names).success;
  const repeats = sheet ? sheet.names.length - new Set(sheet.names).size : 0;
  const ready = template && sheet && valid;
  function apply(placement: Layout) {
    if (!template || !sheet) return;
    return action.run(async () => {
      const plan = new FormData();
      plan.append(
        "plan",
        JSON.stringify({
          key,
          reference: template.reference,
          title: title.trim() || t("Certificate", "شهادة"),
          names: sheet.names,
          placement,
          confirmed: true,
        }),
      );
      const { data } = await api.post("/batches/issue", plan);
      nav("/admin/bulk/" + data.key, { replace: true });
    });
  }
  return (
    <div className="issue">
      {!ready && (
        <div className="issue-banner">
          <h2>
            {t(
              "One template for the whole class",
              "قالب واحد لجميع المستفيدين",
            )}
          </h2>
          <p>
            {t(
              "Upload a blank certificate and a list of names. Place the fields once to create individually verifiable certificates.",
              "ارفع قالب الشهادة وقائمة الأسماء، ثم حدّد المواضع مرة واحدة لإصدار شهادة قابلة للتحقق لكل مستفيد.",
            )}
          </p>
        </div>
      )}
      <ol className="issue-steps">
        {[
          t("Certificate template", "قالب الشهادة"),
          t("Recipient list", "قائمة الأسماء"),
          t("Preview & issue", "المعاينة والإصدار"),
        ].map((step, i) => (
          <li
            key={step}
            className={[template, valid, ready][i] ? "complete" : ""}
          >
            <b>{i + 1}</b>
            {step}
          </li>
        ))}
      </ol>
      <div className="panel">
        <div className={"issue-pair" + (ready ? " compact" : "")}>
          {[true, false].map((isTemplate) => {
            const selected = isTemplate
              ? template?.filename
              : sheet && (file?.name || t("Pasted names", "الأسماء الملصقة"));
            const Icon = selected
              ? CheckCircle2
              : isTemplate
                ? ImagePlus
                : FileSpreadsheet;
            return (
              <label
                key={String(isTemplate)}
                className={"issue-input" + (selected ? " chosen" : "")}
              >
                <Icon size={29} />
                <span>
                  <strong>
                    {selected ||
                      (isTemplate
                        ? t("Select a blank template", "اختيار قالب فارغ")
                        : t("Select the Excel file", "اختيار ملف الأسماء"))}
                  </strong>
                  <small>
                    {selected
                      ? t("Click to replace", "انقر للاستبدال")
                      : isTemplate
                        ? t(
                            "One page · PDF, PNG or JPG",
                            "صفحة واحدة · PDF أو PNG أو JPG",
                          )
                        : t(
                            "XLSX or CSV · Up to 2,000 names",
                            "XLSX أو CSV · حتى ٢٠٠٠ اسم",
                          )}
                  </small>
                </span>
                <input
                  aria-label={isTemplate ? "Template" : "Excel"}
                  type="file"
                  disabled={action.busy}
                  accept={isTemplate ? ".pdf,.png,.jpg,.jpeg" : ".xlsx,.csv"}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      if (isTemplate) upload(f);
                      else load(f);
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            );
          })}
        </div>
        {!sheet && (
          <a className="example-link" href={base + "/roster/example"}>
            <Download size={16} />
            {t("Download an example Excel list", "تحميل نموذج Excel للأسماء")}
          </a>
        )}
        {!file && (
          <details className="paste-names">
            <summary>
              {t(
                "Or paste names, one per line",
                "أو الصق الأسماء، كل اسم في سطر",
              )}
            </summary>
            <textarea
              rows={6}
              disabled={action.busy}
              aria-label={t("Names", "الأسماء")}
              value={pasted}
              onChange={(e) => {
                paste(e.target.value);
                setSheet(undefined);
              }}
            />
            <Button
              disabled={action.busy || !pasted.trim()}
              onClick={() => {
                const names = pasted
                  .split(/\r?\n/)
                  .map((n) => n.trim())
                  .filter(Boolean);
                setSheet({
                  names,
                  header: false,
                  headers: [],
                  column: 0,
                  skipped: 0,
                });
                newKey(crypto.randomUUID());
              }}
            >
              {t("Use names", "اعتماد القائمة")}
            </Button>
          </details>
        )}
        {file && (
          <Button
            variant="ghost"
            disabled={action.busy}
            onClick={() => {
              setFile(undefined);
              setSheet(undefined);
            }}
          >
            {t("Remove list", "إزالة القائمة")}
          </Button>
        )}
        {sheet && (
          <>
            <div className="roster-preview">
              {file && (
                <>
                  <label>
                    {t("Name column", "عمود الأسماء")}
                    <select
                      disabled={action.busy}
                      value={sheet.column}
                      onChange={(e) =>
                        load(file, +e.target.value, sheet.header)
                      }
                    >
                      {sheet.headers.map((v, i) => (
                        <option key={i} value={i}>
                          {i + 1} · {v.slice(0, 55)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={sheet.header}
                      disabled={action.busy}
                      onChange={(e) =>
                        load(file, sheet.column, e.target.checked)
                      }
                    />
                    {t("First row contains headings", "الصف الأول للعناوين")}
                  </label>
                </>
              )}
              <strong>
                {sheet.names.length} {t("recipients", "مستفيد")}
              </strong>
            </div>
            {!valid && (
              <p role="alert">
                {t(
                  "Choose a column with 1–2,000 names, up to 200 characters each.",
                  "اختر عموداً فيه من اسم واحد إلى ٢٠٠٠ اسم، حتى ٢٠٠ حرف لكل اسم.",
                )}
              </p>
            )}
            {sheet.skipped > 0 && (
              <p>
                {t("Blank rows skipped", "صفوف فارغة تم تجاوزها")} ·{" "}
                {sheet.skipped}
              </p>
            )}
            {repeats > 0 && (
              <p role="alert">
                {t(
                  "Repeated names get separate certificates",
                  "الأسماء المتكررة ستحصل على شهادات منفصلة",
                )}{" "}
                · {repeats}
              </p>
            )}
            {valid && (
              <details>
                <summary>
                  {t("Review all names", "مراجعة جميع الأسماء")}
                </summary>
                <ol className="names-list">
                  {sheet.names.map((v, i) => (
                    <li key={i}>
                      {i + 1} · {v}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
        {template && (
          <label className="issue-title">
            {t(
              "Certificate title shown during verification",
              "عنوان الشهادة الذي يظهر عند التحقق",
            )}
            <input
              maxLength={200}
              placeholder={t("Certificate", "شهادة")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        )}
        {action.notice}
      </div>
      {ready && sheet && template ? (
        <Suspense fallback={<Notice busy />}>
          <Stamp
            key={key}
            c={template}
            edit
            roster={{
              names: sheet.names,
              title: title.trim() || t("Certificate", "شهادة"),
            }}
            group={{ count: sheet.names.length, apply, busy: action.busy }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
