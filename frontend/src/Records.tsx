import { ask, entry, inform } from "./dialogs";
import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CloudUpload, FileCheck2, ArrowRight } from "lucide-react";
import { useForm } from "react-hook-form";
import { fields, metadata } from "../../shared/rules";
import {
  api,
  base,
  Button,
  label,
  Facts,
  Notice,
  t,
  useAction,
  useData,
  type User,
} from "./common";
import type { RecordData, Preset } from "./Stamp";
const Stamp = lazy(() => import("./Stamp"));
export const keys = Object.keys(fields);
export function Registration() {
  const nav = useNavigate(),
    action = useAction();
  const [file, set] = useState<File>(),
    [progress, report] = useState(0),
    [hover, highlight] = useState(false);
  function selectFile(f?: File) {
    if (f && !action.busy) {
      set(f);
      report(0);
    }
  }
  return (
    <form
      className="panel upload-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file || action.busy) return;
        action.run(async () => {
          const body = new FormData();
          body.append("file", file);
          const result = await api.post("/certificates", body, {
            onUploadProgress: (e) =>
              report(Math.round((e.progress || 0) * 100)),
          });
          nav("/admin/records/" + result.data.code);
        });
      }}
    >
      <h2>{t("Upload a finished certificate", "رفع الشهادة الجاهزة")}</h2>
      <p>
        {t(
          "Your verification ID and QR code will be generated automatically. You choose where each goes.",
          "بنولّد رقم التحقق ورمز QR تلقائياً. أنت بتختار مكان كل واحد على الشهادة.",
        )}
      </p>
      <label
        className={"upload-zone" + (hover ? " hovering" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          highlight(true);
        }}
        onDragLeave={() => highlight(false)}
        onDrop={(e) => {
          e.preventDefault();
          highlight(false);
          selectFile(e.dataTransfer.files[0]);
        }}
      >
        {file ? <FileCheck2 size={38} /> : <CloudUpload size={38} />}
        <strong dir="auto">
          {file
            ? file.name
            : t("Drop a certificate here", "اسحب الشهادة وأفلتها هنا")}
        </strong>
        <small dir="ltr">
          {file
            ? (file.size / 1048576).toFixed(2) + " MB"
            : "PDF · PNG · JPG · JPEG"}
        </small>
        <span>
          {file
            ? t("Change file", "تغيير الملف")
            : t("Choose file", "اختيار ملف")}
        </span>
        <input
          type="file"
          disabled={action.busy}
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(e) => selectFile(e.target.files?.[0])}
        />
      </label>
      {action.busy && <progress max={100} value={progress} />}
      {action.notice}
      <Button disabled={!file || action.busy}>
        {t("Upload & position stamps", "رفع وتحديد المواضع")}
        <ArrowRight className="rtl:rotate-180" size={18} />
      </Button>
    </form>
  );
}
function EditMetadata({ user, c }: { user: User; c: RecordData }) {
  const action = useAction();
  const { register, handleSubmit, watch } = useForm<Record<string, string>>({
    defaultValues: Object.fromEntries(keys.map((k) => [k, String(c[k] || "")])),
  });
  const type = watch("type");
  return (
    <form
      className="panel"
      onSubmit={handleSubmit((values) =>
        action.run(async () => {
          const m = metadata.safeParse(
            Object.fromEntries(
              keys.filter((k) => values[k]).map((k) => [k, values[k]]),
            ),
          );
          if (!m.success)
            throw Error(
              m.error.issues
                .map((i) => label(String(i.path[0])) + " " + i.message)
                .join(" · "),
            );
          return api.patch("/certificates/" + c.code, {
            metadata: m.data,
            revision: c.revision,
          });
        }),
      )}
    >
      <div className="gridFields">
        {keys.map((k) => {
          const required =
            [
              "name",
              "title",
              "type",
              "issued",
              "institution",
              "faculty",
            ].includes(k) ||
            (k === "qualification" &&
              ["Graduation", "Academic Qualification"].includes(type)) ||
            (k === "graduation" && type === "Graduation") ||
            (k === "program" &&
              [
                "Training",
                "Workshop",
                "Attendance",
                "Course Completion",
              ].includes(type)) ||
            (k === "hours" && type === "Training");
          return (
            <label key={k}>
              {label(k)}
              {required ? " *" : ""}
              {["notes", "student", "reference"].includes(k) &&
                t(" · Private", " · خاص")}
              {k === "type" ? (
                <select {...register(k)}>
                  {user.kinds.map((v) => (
                    <option key={v} value={v}>
                      {label(v)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required={required}
                  type={["issued", "expires"].includes(k) ? "date" : "text"}
                  {...register(k)}
                />
              )}
            </label>
          );
        })}
      </div>
      {action.notice}
      <Button disabled={action.busy}>
        {t("Save changes", "حفظ التغييرات")}
      </Button>
    </form>
  );
}
export function Records({
  user,
  state = "",
  recent = false,
}: {
  user: User;
  state?: string;
  recent?: boolean;
}) {
  const [page, set] = useState(1),
    [filters, filter] = useState("");
  const path =
    "/certificates?page=" + page + (state ? "&state=" + state : "") + filters;
  const q = useData<{ items: RecordData[]; count: number }>(path);
  const all = useAction(),
    [progress, update] = useState("");
  function activateAll() {
    all.run(async () => {
      update("");
      const { eligible, skipped } = (
        await api.get("/pending/selection?" + filters.slice(1))
      ).data as {
        eligible: { code: string; revision: number }[];
        skipped: number;
      };
      if (!eligible.length) {
        await inform(
          t(
            "No certificates can be activated by this account. The selection excludes expired certificates and any you prepared if a second approver is required. Excluded count",
            "لا يمكن لهذا الحساب تفعيل أي شهادة من النتائج. تُستثنى الشهادات المنتهية وما أعددته بنفسك عند اشتراط موظف آخر. عدد المستثناة",
          ) +
            " · " +
            skipped,
        );
        return;
      }
      const title =
        t("Activate all", "تفعيل الكل") + " (" + eligible.length + ")";
      if (
        !(await ask(
          t(
            "Activate all eligible certificates across every page of the current results? Their images will be available through public verification. Excluded: ",
            "هل تريد تفعيل جميع الشهادات المؤهلة في كل صفحات نتائج البحث الحالية؟ ستظهر صورها عند التحقق العام. عدد المستثناة ",
          ) + skipped,
          title,
          t("Activate pending certificates", "تفعيل الشهادات المعلّقة"),
        ))
      )
        return;
      let activated = 0,
        failed = 0;
      try {
        for (let start = 0; start < eligible.length; start += 50) {
          update(
            t("Activating", "جارٍ التفعيل") +
              " " +
              start +
              " / " +
              eligible.length,
          );
          const { data } = await api.post("/pending/activate", {
            confirmed: true,
            items: eligible.slice(start, start + 50),
          });
          activated += data.activated;
          failed += data.failed.length;
        }
      } finally {
        update(
          t("Activated", "تم تفعيل") +
            " " +
            activated +
            " / " +
            eligible.length +
            " · " +
            t("Excluded", "مستثناة") +
            " " +
            skipped +
            " · " +
            t("Failed", "تعذّر تفعيلها") +
            " " +
            failed,
        );
        set(1);
        await q.refetch();
      }
    });
  }
  return (
    <>
      {!recent && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            set(1);
            filter(
              "&" +
                new URLSearchParams(
                  Array.from(new FormData(e.currentTarget)).filter(
                    ([, v]) => v,
                  ) as string[][],
                ).toString(),
            );
          }}
        >
          <label>
            {label("q")}
            <input name="q" type="search" />
          </label>
          <details className="stamp-settings">
            <summary>{t("More filters", "خيارات بحث إضافية")}</summary>
            <div className="gridFields">
              {[
                "type",
                "qualification",
                "graduation",
                "issued",
                "batch",
                ...(state ? [] : ["state"]),
              ].map((k) => (
                <label key={k}>
                  {label(k)}
                  {["type", "state"].includes(k) ? (
                    <select name={k}>
                      <option value="">—</option>
                      {(k === "type"
                        ? user.kinds
                        : [
                            "Draft",
                            "Pending",
                            "Active",
                            "Expired",
                            "Revoked",
                            "Replaced",
                          ]
                      ).map((v) => (
                        <option key={v} value={v}>
                          {label(v)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input type={k === "issued" ? "date" : "text"} name={k} />
                  )}
                </label>
              ))}
            </div>
          </details>
          <div className="row">
            <Button>{t("Search", "بحث")}</Button>
            {user.grants.includes("reports") &&
              ["csv", "xlsx"].map((v) => (
                <a key={v} href={base + path + "&format=" + v}>
                  {t("Export page", "تصدير الصفحة")} {v.toUpperCase()}
                </a>
              ))}
          </div>
        </form>
      )}
      {state === "Pending" && user.grants.includes("approve") && (
        <div className="activation-bar panel">
          <Button disabled={!q.data?.count || all.busy} onClick={activateAll}>
            {t("Activate all", "تفعيل الكل")}
          </Button>
          <span role="status">
            {progress ||
              t(
                "Includes all pages matching the current search.",
                "يشمل كل صفحات نتائج البحث الحالية.",
              )}
          </span>
          {all.notice}
        </div>
      )}
      <Notice busy={q.isLoading} error={q.error} />
      {q.data && (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {["code", "name", "title", "issued", "status"].map((k) => (
                    <th key={k}>{label(k)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.items.slice(0, recent ? 5 : 20).map((c) => (
                  <tr key={c.code}>
                    <td>
                      <Link dir="ltr" to={"/admin/records/" + c.code}>
                        {c.code}
                      </Link>
                    </td>
                    <td>{String(c.name || "—")}</td>
                    <td dir="auto">{String(c.title || c.filename || "—")}</td>
                    <td>{String(c.issued || "—")}</td>
                    <td>{label(c.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!q.data.count && (
            <p className="panel">{t("No records found", "لا توجد سجلات")}</p>
          )}
          {!recent && (
            <div className="row">
              <Button disabled={page === 1} onClick={() => set(page - 1)}>
                ‹
              </Button>
              {page} / {Math.max(1, Math.ceil(q.data.count / 20))}
              <Button
                disabled={page * 20 >= q.data.count}
                onClick={() => set(page + 1)}
              >
                ›
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
export function Detail({ user }: { user: User }) {
  const { code } = useParams(),
    path = "/certificates/" + code,
    q = useData<RecordData>(path),
    c = q.data,
    a = useAction();
  const files = user.grants.includes("files"),
    approve = user.grants.includes("approve"),
    edit = user.grants.includes("write") && c?.status === "Draft" && !c.batch;
  if (!c) return <Notice error={q.error} busy />;
  if (edit && files && c.stampOnly)
    return (
      <Suspense fallback={<Notice busy />}>
        <Stamp key={c.code} c={c} edit />
      </Suspense>
    );
  const asset = base + path + "/file/",
    final = c.status !== "Draft" && (c.status !== "Pending" || approve);
  async function operate(op: string) {
    const detail =
      op === "activate"
        ? undefined
        : await entry(
            op === "replace"
              ? t("New active certificate ID", "رقم الشهادة البديلة النشطة")
              : t("Private reason for revocation", "سبب الإلغاء الخاص"),
          );
    if (
      detail === null ||
      !(await ask(
        t(
          "Confirm this action after reviewing the document and stamps?",
          "تأكيد الإجراء بعد مراجعة الشهادة ومواضع الختم؟",
        ),
      ))
    )
      return;
    a.run(() =>
      api.post(path + "/" + op, {
        revision: c!.revision,
        confirmed: true,
        detail,
      }),
    );
  }
  return (
    <>
      <div className="panel">
        <h2 dir="ltr" className="break-all">
          {c.code}
        </h2>
        {files && (
          <img src={asset + "png"} className="float-end w-28" alt="QR" />
        )}
        <Facts
          data={Object.fromEntries(
            [
              "status",
              ...(c.stampOnly ? ["filename"] : keys),
              "preset",
              "batch",
              "successor",
            ].map((k) => [k, c[k]]),
          )}
        />
        <div className="row">
          <Button
            variant="outline"
            onClick={() => navigator.clipboard.writeText(c.code)}
          >
            {t("Copy ID", "نسخ الرقم")}
          </Button>
          <Button
            variant="outline"
            onClick={() => navigator.clipboard.writeText(c.url)}
          >
            {t("Copy link", "نسخ الرابط")}
          </Button>
          {files &&
            [
              "original",
              "png",
              "svg",
              ...(final
                ? ["final", ...(c.dimensions.format === "pdf" ? [] : ["pdf"])]
                : []),
            ].map((k) => (
              <a
                key={k}
                download={
                  c.code +
                  "-" +
                  k +
                  "." +
                  (k === "original"
                    ? c.dimensions.format
                    : k === "final"
                      ? c.dimensions.format === "pdf"
                        ? "pdf"
                        : "png"
                      : k)
                }
                href={asset + k}
              >
                {k === "png" || k === "svg"
                  ? "QR " + k.toUpperCase()
                  : k === "original"
                    ? t("Original", "الأصل")
                    : k === "final"
                      ? t("Stamped", "المختومة")
                      : "PDF"}
              </a>
            ))}
        </div>
        {edit && (
          <details>
            <summary>{t("Edit metadata", "تحرير البيانات")}</summary>
            <EditMetadata c={c} user={user} />
          </details>
        )}
      </div>
      <Suspense fallback={<Notice busy />}>
        {files && <Stamp key={c.code + c.revision} c={c} edit={edit} />}
        {files && final && <Stamp c={c} edit={false} final />}
      </Suspense>
      {approve && (
        <div className="row">
          {c.status === "Pending" && (
            <Button disabled={a.busy} onClick={() => operate("activate")}>
              {t("Activate", "تفعيل")}
            </Button>
          )}
          {["Active", "Expired"].includes(c.status) && (
            <>
              <Button onClick={() => operate("revoke")}>
                {t("Revoke", "إلغاء")}
              </Button>
              <Button variant="outline" onClick={() => operate("replace")}>
                {t("Replace", "استبدال")}
              </Button>
            </>
          )}
        </div>
      )}
      {a.notice}
      <details className="panel">
        <summary>
          {t("History & stamp settings", "السجل وإعدادات الختم")}
        </summary>
        <pre className="scroll">{JSON.stringify(c.placement, null, 2)}</pre>
        {c.events.map((e, i) => (
          <p key={i}>
            {new Date(e.created).toLocaleString(undefined, {
              timeZone: user.settings.zone,
            })}{" "}
            · {e.action}
          </p>
        ))}
      </details>
    </>
  );
}
export function Presets() {
  const q = useData<Preset[]>("/presets"),
    a = useAction(),
    [ref, set] = useState<RecordData>();
  function open(
    reference: string,
    dimensions: RecordData["dimensions"],
    placement?: RecordData["placement"],
  ) {
    set({
      reference,
      dimensions,
      placement,
      status: "Reference",
      revision: 0,
      code: "HU-DENT-2026-0000000000000000",
      url: "",
      events: [],
    });
  }
  return (
    <>
      <p>
        {t(
          "Open a draft to save a placement. Use the same name to version it, or a different name to duplicate it.",
          "افتح مسودة لحفظ المواضع. استخدم الاسم نفسه لإصدار جديد أو اسماً آخر للنسخ.",
        )}
      </p>
      <Notice busy={q.isLoading} error={q.error} />
      {a.notice}
      <div className="panel">
        <label>
          {t(
            "Optional layout reference only · sample ID and QR",
            "مرجع اختياري للتخطيط فقط · رقم ورمز تجريبيان",
          )}
          <input
            type="file"
            accept=".pdf,.jpeg,.jpg,.png"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              a.run(async () => {
                const data = new FormData();
                data.append("file", file);
                const result = await api.post("/references", data);
                open(result.data.key, result.data.dimensions);
              });
            }}
          />
        </label>
      </div>
      {ref && (
        <Suspense fallback={<Notice busy />}>
          <Stamp
            c={ref}
            edit
            key={ref.reference + JSON.stringify(ref.placement)}
          />
        </Suspense>
      )}
      {q.data?.map((p) => (
        <div className="row panel" key={p.key}>
          <b>
            {p.name} v{p.version}
          </b>{" "}
          {p.dimensions.w} × {p.dimensions.h}
          {p.reference && (
            <Button
              onClick={() => open(p.reference!, p.dimensions, p.placement)}
            >
              {t("Open", "فتح")}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={async () =>
              (await ask(t("Archive preset?", "أرشفة الإعداد؟"))) &&
              a.run(() => api.post("/presets/" + p.key + "/archive"))
            }
          >
            {t("Archive", "أرشفة")}
          </Button>
        </div>
      ))}
    </>
  );
}
