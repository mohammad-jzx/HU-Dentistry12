import "./admin.css";
import { ask } from "./dialogs";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  FileCheck2,
  FileSpreadsheet,
  CloudUpload,
  Plus,
  Files,
  Stamp,
  FileStack,
  PanelsTopLeft,
  ListChecks,
  ChartColumn,
  ScrollText,
  Users,
  Settings,
  LogOut,
  Eye,
  EyeOff,
  ArrowRight,
  Menu,
  X,
} from "lucide-react";
import {
  Button,
  t,
  api,
  useData,
  useAction,
  Notice,
  label,
  type User,
} from "./common";
import { Registration, Records, Detail, Presets } from "./Records";
import { Issue } from "./Issue";
import { Bulk, BatchList } from "./Bulk";
import axios from "axios";
function Login() {
  const a = useAction();
  const policy = useData<{ localAdmin: boolean }>("/auth/options");
  const [name, setName] = useState<string>();
  const [visible, reveal] = useState(false);
  if (!policy.data)
    return <Notice busy={policy.isLoading} error={policy.error} />;
  const login = name ?? (policy.data.localAdmin ? "admin" : "");
  return (
    <main className="staff-background">
      <div className="staff-shell">
        <form
          className="login panel"
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            a.run(() => api.post("/auth/login", data));
          }}
        >
          <span className="portal-kicker">
            {t("Faculty of Dentistry", "كلية طب الأسنان")}
          </span>
          <h1>{t("Staff login", "دخول الموظفين")}</h1>
          <p>
            {t(
              "Sign in to stamp and manage certificates.",
              "سجّل الدخول لختم الشهادات وإدارتها.",
            )}
          </p>
          {["login", "password"].map((k) => (
            <div className="login-field" key={k}>
              <label htmlFor={"staff-" + k}>{label(k)}</label>
              <div className="login-input">
                <input
                  required
                  name={k}
                  id={"staff-" + k}
                  {...(k === "login"
                    ? {
                        value: login,
                        onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                          setName(e.target.value),
                      }
                    : {})}
                  autoComplete={k === "login" ? "username" : "current-password"}
                  type={k === "password" && !visible ? "password" : "text"}
                />
                {k === "password" && (
                  <button
                    type="button"
                    className="reveal"
                    aria-label={
                      visible
                        ? t("Hide password", "إخفاء كلمة المرور")
                        : t("Show password", "إظهار كلمة المرور")
                    }
                    onClick={() => reveal(!visible)}
                  >
                    {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                )}
              </div>
            </div>
          ))}
          {a.notice}
          <Button disabled={a.busy}>
            {t("Sign in", "دخول")}
            <ArrowRight size={18} className="rtl:rotate-180" />
          </Button>
        </form>
      </div>
    </main>
  );
}
type AuditEntry = {
  action: string;
  created: string;
  target: string | null;
  detail: string | null;
  request: string | null;
  user: { login: string } | null;
};
function groupFileAccess(entries: AuditEntry[]) {
  const groups: AuditEntry[][] = [];
  const recent = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    if (entry.action === "File access" && entry.target) {
      const key = JSON.stringify([entry.user?.login, entry.target]);
      const group = recent.get(key);
      if (group && Date.parse(group[0].created) - Date.parse(entry.created) <= 60000) {
        group.push(entry);
        continue;
      }
      const next = [entry];
      recent.set(key, next);
      groups.push(next);
    } else groups.push([entry]);
  }
  return groups;
}
function Audit({ user }: { user: User }) {
  const [page, set] = useState(1),
    q = useData<AuditEntry[]>("/audit?page=" + page);
  const time = (date: string) => new Date(date).toLocaleString(undefined, {
    timeZone: user.settings.zone,
  });
  return (
    <div className="panel">
      <h2>{t("Activity", "النشاط")}</h2>
      <Notice busy={q.isLoading} error={q.error} />
      <div className="scroll">
        <table>
          <tbody>
            {groupFileAccess(q.data ?? []).map((group, i) => {
              const v = group[0];
              return (
              <tr key={i}>
                <td>{time(v.created)}</td>
                <td>{v.user?.login}</td>
                <td>
                  {group.length > 1 ? (
                    <details>
                      <summary>{v.action} ×{group.length}</summary>
                      {group.map((item, n) => (
                        <div key={n}>{time(item.created)} · {item.detail}</div>
                      ))}
                    </details>
                  ) : v.action}
                </td>
                <td>
                  {v.target} {group.length === 1 && v.detail}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row">
        <Button disabled={page === 1} onClick={() => set(page - 1)}>
          ‹
        </Button>
        {page}
        <Button disabled={q.data?.length !== 30} onClick={() => set(page + 1)}>
          ›
        </Button>
      </div>
    </div>
  );
}
function StartOptions({ upload = false }: { upload?: boolean }) {
  const choices = upload
    ? [
        {
          url: "/admin/new/single",
          Icon: FileCheck2,
          title: t("One certificate", "شهادة واحدة"),
          text: t(
            "Upload a finished PDF or image and place its QR and verification ID by hand.",
            "ارفع شهادة جاهزة بصيغة PDF أو صورة، وحدّد موضع رمز QR ورقم التحقق على الشهادة.",
          ),
        },
        {
          url: "/admin/bulk",
          Icon: FileStack,
          title: t("Multiple certificates", "مجموعة شهادات"),
          text: t(
            "Select matching files or one PDF with a certificate on each page. Set the positions once.",
            "اختر ملفات بنفس التصميم أو ملف PDF فيه شهادة بكل صفحة. حدّد المواضع مرة واحدة للجميع.",
          ),
        },
      ]
    : [
        {
          url: "/admin/new",
          Icon: CloudUpload,
          title: t("Upload finished certificates", "رفع شهادات جاهزة"),
          text: t(
            "The names are already on the certificates. Add a unique QR and ID to one certificate or a whole group.",
            "الأسماء موجودة على الشهادات. أضف رمز QR ورقم تحقق خاصّين بكل شهادة، منفردة أو ضمن مجموعة.",
          ),
        },
        {
          url: "/admin/issue",
          Icon: FileSpreadsheet,
          title: t("Create from a template", "إنشاء شهادات من قالب"),
          text: t(
            "Upload one blank design and a list of names to generate a personalized certificate for each recipient.",
            "ارفع تصميماً فارغاً وقائمة أسماء لإنشاء شهادة مستقلة لكل مستفيد باسمه ورمز QR ورقم تحقق خاص به.",
          ),
        },
      ];
  return (
    <>
      {upload && (
        <h2>
          {t(
            "How many certificates are you uploading?",
            "كم شهادة تريد رفعها؟",
          )}
        </h2>
      )}
      <div className="workflow-grid">
        {choices.map(({ url, Icon, title, text }) => (
          <Link className="workflow-card" to={url} key={url}>
            <span>
              <Icon size={28} />
            </span>
            <strong>{title}</strong>
            <p>{text}</p>
            <ArrowRight className="rtl:rotate-180" size={22} />
          </Link>
        ))}
      </div>
      {!upload && <BatchList />}
    </>
  );
}
function Dashboard({
  user,
  reports = false,
}: {
  user: User;
  reports?: boolean;
}) {
  const q = useData<{
    counts: Record<string, number>;
    statistics: { day: string; status: string; count: number }[];
  }>("/reports");
  return (
    <>
      <Notice busy={q.isLoading} error={q.error} />
      {!reports && user.grants.includes("write") && (
        <div className="dashboard-start panel">
          <div>
            <h3>{t("Stamp a certificate", "ختم شهادة")}</h3>
            <p>
              {t(
                "Upload the finished document and position the QR code and ID.",
                "ارفع الشهادة الجاهزة وحدّد مكان الرمز ورقم التحقق.",
              )}
            </p>
          </div>
          <Button asChild>
            <Link to="/admin/new">
              <Plus size={18} />
              {t("Upload certificate", "رفع شهادة")}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/admin/bulk">
              <FileStack size={18} />
              {t("Stamp a group", "ختم مجموعة شهادات")}
            </Link>
          </Button>
        </div>
      )}
      <div className="stats">
        {Object.entries(q.data?.counts || {}).map(([k, v]) => (
          <div key={k}>
            {label(k)}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <h2>
        {reports
          ? t("Export records", "تصدير السجلات")
          : t("Recent registrations", "التسجيلات الأخيرة")}
      </h2>
      <Records user={user} recent={!reports} />
      {user.grants.includes("reports") && (
        <div className="panel mt-6">
          <h2>{t("Verification activity", "نشاط التحقق")}</h2>
          {q.data?.statistics.map((v) => (
            <p key={v.day + v.status}>
              {v.day} · {label(v.status)} · {v.count}
            </p>
          ))}
        </div>
      )}
      {!reports && (
        <>
          <BatchList />
          {user.grants.includes("audit") && <Audit user={user} />}
        </>
      )}
    </>
  );
}
function Accounts({ user }: { user: User }) {
  const q = useData<{
      users: { login: string; enabled: boolean; role: string }[];
      roles: { name: string; grants: string[] }[];
    }>("/employees"),
    a = useAction();
  const options = q.data?.roles.map((r) => (
    <option key={r.name} value={r.name}>
      {label(r.name)}
    </option>
  ));
  return (
    <>
      <Notice busy={q.isLoading} error={q.error} />
      {a.notice}
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget,
            data = Object.fromEntries(new FormData(f));
          a.run(async () => {
            await api.post("/employees", data);
            f.reset();
          });
        }}
      >
        <h2>{t("Add employee", "إضافة موظف")}</h2>
        <div className="gridFields">
          <label>
            {label("login")}
            <input name="login" required />
          </label>
          <label>
            {label("password")}
            <input
              name="password"
              minLength={14}
              type="password"
              required
              autoComplete="new-password"
            />
          </label>
          <label>
            {t("Role", "الدور")}
            <select
              name="role"
              key={q.data?.roles.length}
              defaultValue="Auditor"
            >
              {options}
            </select>
          </label>
        </div>
        <Button disabled={a.busy}>{t("Create account", "إنشاء حساب")}</Button>
      </form>
      <div className="panel">
        {q.data?.users.map((u) => (
          <form
            className="row"
            key={u.login}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (await ask(t("Update access?", "تعديل الصلاحيات؟")))
                a.run(() =>
                  api.patch("/employees", {
                    login: u.login,
                    role: f.get("role"),
                    enabled: f.has("enabled"),
                  }),
                );
            }}
          >
            <b>{u.login}</b>
            <select aria-label="Role" defaultValue={u.role} name="role">
              {options}
            </select>
            <label>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={u.enabled}
              />
              {t("Enabled", "مفعل")}
            </label>
            <Button disabled={user.login === u.login || a.busy}>
              {t("Update", "تحديث")}
            </Button>
          </form>
        ))}
      </div>
      {q.data?.roles
        .filter((r) => r.name !== "Super")
        .map((r) => (
          <form
            key={r.name}
            className="row panel"
            onSubmit={async (e) => {
              e.preventDefault();
              const grants = new FormData(e.currentTarget).getAll("grant");
              if (await ask(t("Change role permissions?", "تغيير الصلاحيات؟")))
                a.run(() => api.patch("/roles", { role: r.name, grants }));
            }}
          >
            <b>{label(r.name)}</b>
            {["write", "files", "approve", "audit", "reports"].map((g) => (
              <label key={g}>
                <input
                  type="checkbox"
                  name="grant"
                  value={g}
                  defaultChecked={r.grants.includes(g)}
                />
                {label(g)}
              </label>
            ))}
            <Button>{t("Save", "حفظ")}</Button>
          </form>
        ))}
    </>
  );
}
function Config({ user }: { user: User }) {
  const a = useAction();
  return (
    <>
      {a.notice}
      <form
        className="panel row"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (await ask(t("Save approval policy?", "حفظ سياسة الموافقة؟")))
            a.run(() =>
              api.patch("/settings", {
                separate: f.has("separate"),
                zone: f.get("zone"),
              }),
            );
        }}
      >
        <label>
          <input
            type="checkbox"
            name="separate"
            defaultChecked={user.settings.separate}
          />
          {t("Require a different approver", "اشتراط موظف آخر للتفعيل")}
        </label>
        <label>
          {t("Time zone", "المنطقة الزمنية")}
          <input name="zone" defaultValue={user.settings.zone} />
        </label>
        <Button>{t("Save", "حفظ")}</Button>
      </form>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const name = new FormData(e.currentTarget).get("name");
          a.run(() => api.post("/types", { name }));
        }}
      >
        <p>{user.kinds.map(label).join(" · ")}</p>
        <div className="row">
          <label>
            {t("New type", "نوع جديد")}
            <input name="name" required />
          </label>
          <Button>{t("Add", "إضافة")}</Button>
        </div>
      </form>
    </>
  );
}
export default function Admin() {
  const q = useData<User>("/auth/me"),
    user = q.data,
    nav = useNavigate(),
    client = useQueryClient(),
    a = useAction();
  const [menuOpen, setMenuOpen] = useState(false);
  if (axios.isAxiosError(q.error) && q.error.response?.status === 401)
    return <Login />;
  if (!user) return <Notice busy error={q.error} />;
  const canIssue =
    user.grants.includes("write") && user.grants.includes("files");
  const pages = [
    [
      "",
      canIssue
        ? t("Certificate management", "إدارة الشهادات")
        : t("Dashboard", "لوحة التحكم"),
      LayoutDashboard,
      "",
      canIssue ? <StartOptions /> : <Dashboard user={user} />,
    ],
    [
      "new",
      t("Upload certificates", "رفع شهادات جاهزة"),
      Plus,
      "write",
      <StartOptions upload />,
    ],
    [
      "issue",
      t("Create from template", "إنشاء من قالب"),
      FileSpreadsheet,
      "write",
      <Issue />,
    ],
    [
      "stamp",
      t("Drafts", "المسودات"),
      Stamp,
      "write",
      <Records state="Draft" user={user} />,
    ],
    ["bulk", t("Batches", "الدفعات"), FileStack, "", <Bulk user={user} />],
    [
      "records",
      t("All Certificates", "جميع الشهادات"),
      Files,
      "",
      <Records user={user} />,
    ],
    [
      "presets",
      t("Placement Presets", "إعدادات المواضع"),
      PanelsTopLeft,
      "write",
      <Presets />,
    ],
    [
      "pending",
      t("Pending Activations", "بانتظار التفعيل"),
      ListChecks,
      "approve",
      <Records state="Pending" user={user} />,
    ],
    [
      "reports",
      t("Reports", "التقارير"),
      ChartColumn,
      "reports",
      <Dashboard user={user} reports />,
    ],
    [
      "audit",
      t("Audit Logs", "سجل التدقيق"),
      ScrollText,
      "audit",
      <Audit user={user} />,
    ],
    [
      "accounts",
      t("Users & Permissions", "المستخدمون والصلاحيات"),
      Users,
      "manage",
      <Accounts user={user} />,
    ],
    [
      "settings",
      t("Settings", "الإعدادات"),
      Settings,
      "manage",
      <Config user={user} />,
    ],
  ] as const;
  const visible = pages.filter((p) =>
    p[0] === "issue" ? canIssue : !p[3] || user.grants.includes(p[3]),
  );
  return (
    <main className="admin">
      <aside>
        <button
          type="button"
          className="admin-menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="staff-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
          {t("Staff menu", "قائمة الموظفين")}
        </button>
        <nav id="staff-navigation" className={menuOpen ? "open" : ""}>
          {visible.map(([path, title, Icon], i) => (
            <div key={path}>
              {(i === 0 ||
                path === "records" ||
                path === "reports" ||
                path === "accounts") && (
                <span className="nav-heading">
                  {path === "records"
                    ? t("Registry", "السجل")
                    : path === "reports"
                      ? t("Oversight", "المتابعة")
                      : path === "accounts"
                        ? t("Administration", "الإدارة")
                        : t("Certificates", "الشهادات")}
                </span>
              )}
              <NavLink
                end
                key={path}
                to={"/admin" + (path ? "/" + path : "")}
                onClick={() => setMenuOpen(false)}
              >
                <Icon />
                {title}
              </NavLink>
            </div>
          ))}
          <Button
            variant="ghost"
            onClick={() =>
              a.run(async () => {
                await api.post("/auth/logout");
                client.clear();
                nav("/");
              })
            }
          >
            <LogOut />
            {user.login}
          </Button>
        </nav>
      </aside>
      <section>
        {a.notice}
        <Routes>
          {visible.map(([path, title, , , element]) => (
            <Route
              key={path}
              path={path || "/"}
              element={
                <>
                  <h1>{title}</h1>
                  {element}
                </>
              }
            />
          ))}
          {user.grants.includes("write") && (
            <Route
              path="new/single"
              element={
                <>
                  <h1>{t("One certificate", "شهادة واحدة")}</h1>
                  <Registration />
                </>
              }
            />
          )}
          <Route path="records/:code" element={<Detail user={user} />} />
          <Route path="bulk/:id" element={<Bulk user={user} />} />
          <Route
            path="*"
            element={<Link to="/admin">{t("Dashboard", "لوحة التحكم")}</Link>}
          />
        </Routes>
      </section>
    </main>
  );
}
