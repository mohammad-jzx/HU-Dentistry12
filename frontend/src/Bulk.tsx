import { ask } from "./dialogs";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { GroupUpload, uploadGroup, sources } from "./GroupUpload";
import {
  Button,
  api,
  base,
  t,
  useAction,
  useData,
  label,
  Notice,
  type User,
} from "./common";
import type { Preset } from "./Stamp";
import type { Meta } from "../../shared/rules";
type Batch = {
  records: { title: string }[];
  key: string;
  created: string;
  _count: { records: number };
};
type Item = {
  filename: string;
  metadata?: Meta;
  code?: string;
  state?: string;
  error?: string;
};
export function BatchList() {
  const q = useData<Batch[]>("/batches");
  return (
    <div className="panel">
      <h2>{t("Recent batches", "الدفعات الأخيرة")}</h2>
      <Notice busy={q.isLoading} error={q.error} />
      {!q.data?.length && "—"}
      {q.data?.map((b) => (
        <div className="batch-entry" key={b.key}>
          <Link to={"/admin/bulk/" + b.key}>
            {b.records[0]?.title || t("Completed files", "ملفات جاهزة")} ·{" "}
            {b.key.slice(0, 6)}
          </Link>
          <span>
            {b.created.slice(0, 10)} · {b._count.records}{" "}
            {t("certificates", "شهادة")}
          </span>
        </div>
      ))}
    </div>
  );
}
export function Bulk({ user }: { user: User }) {
  const { id } = useParams(),
    nav = useNavigate(),
    a = useAction(),
    write = user.grants.includes("write"),
    [page, setPage] = useState(0),
    [done, count] = useState(0);
  const presets = useData<Preset[]>("/presets"),
    path = "/batches/" + id,
    q = useData<{
      template: boolean;
      confirmed: boolean;
      items: Item[];
      preset: string;
    }>(id ? path : "", id ? 4000 : undefined);
  if (!id)
    return (
      <>
        {write && (
          <>
            <GroupUpload />
            <details className="panel">
              <summary>
                {t(
                  "Import with spreadsheet (optional)",
                  "استيراد مع جدول بيانات (اختياري)",
                )}
              </summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const body = new FormData(e.currentTarget);
                  const common = Object.fromEntries(
                    ["title", "type", "issued"]
                      .filter((k) => body.get(k))
                      .map((k) => [k, body.get(k)]),
                  );
                  body.set("common", JSON.stringify(common));
                  a.run(async () =>
                    nav(
                      "/admin/bulk/" +
                        (await api.post("/batches", body)).data.key,
                    ),
                  );
                }}
              >
                <a href={base + "/template"}>
                  {t("Download CSV template", "تحميل نموذج CSV")}
                </a>
                <div className="gridFields">
                  <label>
                    CSV / XLSX
                    <input
                      name="file"
                      type="file"
                      accept=".csv,.xlsx"
                      required
                    />
                  </label>
                  <label>
                    {t("Preset", "الإعداد")}
                    <select name="preset" required>
                      <option value="">—</option>
                      {presets.data?.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name} v{p.version}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <details>
                  <summary>
                    {t(
                      "Shared defaults for blank cells",
                      "القيم المشتركة للخلايا الفارغة",
                    )}
                  </summary>
                  <div className="gridFields">
                    {["title", "type", "issued"].map((k) => (
                      <label key={k}>
                        {label(k)}
                        <input
                          name={k}
                          type={k === "issued" ? "date" : "text"}
                        />
                      </label>
                    ))}
                  </div>
                </details>
                {a.notice}
                <Button disabled={a.busy}>
                  {t("Review matches", "مراجعة التطابق")}
                </Button>
              </form>
            </details>
          </>
        )}
        <BatchList />
      </>
    );
  if (!q.data) return <Notice busy error={q.error} />;
  const { items, confirmed } = q.data,
    missing = items.filter((i) => !i.code),
    finished = items.filter((i) => i.state && i.state !== "Draft").length;
  async function submit(action: string) {
    if (
      await ask(
        t(
          "Have you reviewed every document, filename, recipient and preset?",
          "هل راجعت جميع المستندات والأسماء والبيانات والمواضع؟",
        ),
      )
    )
      a.run(() => api.post(path + "/" + action, { confirmed: true }));
  }
  return (
    <div className="panel">
      <p>
        {q.data.template ? (
          <strong>
            {items[0]?.metadata?.title} · {t("From template", "إصدار من قالب")}
          </strong>
        ) : !items[0]?.metadata ? (
          t("Shared positions", "مواضع موحّدة")
        ) : (
          <>
            {t("Preset", "الإعداد")} ·{" "}
            {presets.data?.find((p) => p.key === q.data?.preset)?.name}{" "}
            {q.data.preset}
          </>
        )}
      </p>
      {q.data.template && (
        <p>
          {finished < items.length
            ? t(
                "Generating certificates in the background. You may leave this page.",
                "يجري إنشاء الشهادات في الخلفية. يمكنك مغادرة الصفحة.",
              )
            : items.some((i) => i.state === "Pending")
              ? t(
                  "Review and activate the certificates to enable public verification.",
                  "راجع الشهادات وفعّلها لإتاحة التحقق العام.",
                )
              : null}
        </p>
      )}
      <progress value={finished} max={items.length} />
      <p>
        {finished}/{items.length} {t("processed", "معالجة")} · {missing.length}{" "}
        {t("missing", "مفقود")} · {items.filter((i) => i.error).length}{" "}
        {t("failed", "فشل")}
      </p>
      {write && !confirmed && (
        <label>
          {t("Upload matching files", "رفع الملفات المطابقة")} ({done})
          <input
            disabled={a.busy}
            type="file"
            multiple
            onChange={(e) => {
              const selected = Array.from(e.target.files || []);
              e.target.value = "";
              a.run(async () => {
                const files =
                  selected.length === 1 &&
                  items.some((i) => i.filename === selected[0].name)
                    ? selected
                    : await sources(selected);
                const wanted = new Set(missing.map((i) => i.filename)),
                  known = new Set(items.map((i) => i.filename));
                if (
                  new Set(files.map((f) => f.name)).size !== files.length ||
                  files.some((f) => !known.has(f.name))
                )
                  throw Error(
                    t(
                      "Duplicate or unmatched filename",
                      "اسم مكرر أو غير مطابق",
                    ),
                  );
                count(0);
                const errors = await uploadGroup(
                  path,
                  files.filter((f) => wanted.has(f.name)),
                  () => count((n) => n + 1),
                );
                if (errors.length) throw Error(errors.join(" · "));
              });
            }}
          />
        </label>
      )}
      <div className="scroll">
        <table>
          <tbody>
            {items.slice(page * 50, page * 50 + 50).map((i) => (
              <tr key={i.filename}>
                <td>{i.filename}</td>
                {i.metadata && (
                  <>
                    <td>{i.metadata.name}</td>
                    <td>{i.metadata.title}</td>
                  </>
                )}
                <td>
                  {i.code ? (
                    <Link to={"/admin/records/" + i.code}>{i.code}</Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {i.error ||
                    (i.state ? label(i.state) : t("Missing", "مفقود"))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length > 50 && (
        <div className="row">
          <Button disabled={!page} onClick={() => setPage(page - 1)}>
            {t("Previous", "السابق")}
          </Button>
          <bdi>
            {page + 1} / {Math.ceil(items.length / 50)}
          </bdi>
          <Button
            disabled={(page + 1) * 50 >= items.length}
            onClick={() => setPage(page + 1)}
          >
            {t("Next", "التالي")}
          </Button>
        </div>
      )}
      {a.notice}
      <div className="row">
        {write && finished < items.length && (
          <Button
            disabled={a.busy || !!missing.length}
            onClick={() => submit("process")}
          >
            {confirmed
              ? t("Retry unfinished", "إعادة المحاولة")
              : t("Confirm & process", "تأكيد ومعالجة")}
          </Button>
        )}
        {user.grants.includes("approve") &&
          finished === items.length &&
          items.some((i) => i.state === "Pending") && (
            <Button disabled={a.busy} onClick={() => submit("activate")}>
              {t("Activate batch", "تفعيل الدفعة")}
            </Button>
          )}
        {user.grants.includes("files") &&
          items.every((i) => i.state === "Active") && (
            <>
              <a href={base + path + "/export"}>
                {t("Download certificates", "تحميل الشهادات")} · ZIP
              </a>
              <a href={base + path + "/export?format=csv"}>CSV</a>
            </>
          )}
      </div>
    </div>
  );
}
