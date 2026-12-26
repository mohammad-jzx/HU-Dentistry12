import { lazy, Suspense, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useNavigate,
  useLocation,
  useParams,
  Navigate,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Globe2,
  Camera,
  Search,
  ArrowRight,
  ShieldCheck,
  QrCode,
  ScanLine,
  FileCheck2,
  CircleAlert,
} from "lucide-react";
import { base, t, ar, useData, Facts, label, Button, Notice } from "./common";
import { codeSchema } from "../../shared/rules";
import "./style.css";
const previewOnly = import.meta.env.VITE_PREVIEW_ONLY === "true";
const staff = import.meta.env.DEV
  ? location.hostname === "admin.localhost"
  : import.meta.env.MODE === "staff";
const Admin = lazy(() => import("./Admin"));
const Setup = lazy(() => import("./Setup"));
document.title =
  (staff
    ? t("Staff portal", "بوابة الموظفين")
    : t("Certificate Verification", "التحقق من الشهادات")) + " | HU-Dentistry";
const QRScanner = lazy(() => import("./QRScanner"));
const client = new QueryClient({
  defaultOptions: { queries: { gcTime: 0, retry: false } },
});
function Header() {
  return (
    <header>
      <div className="wrap flex items-center justify-between gap-3">
        <Link to="/" className="brand">
          <img
            className="faculty-logo"
            src="/dentistry.jpg"
            alt=""
            width="72"
            height="72"
          />
          <div>
            {t("The Hashemite University", "الجامعة الهاشمية")}
            <small>{t("Faculty of Dentistry", "كلية طب الأسنان")}</small>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              localStorage.lang = ar ? "en" : "ar";
              location.reload();
            }}
          >
            <Globe2 size={17} />
            {t("العربية", "English")}
          </Button>
        </div>
      </div>
    </header>
  );
}
function Portal() {
  const location = useLocation();
  const nav = useNavigate(),
    { code } = useParams(),
    [error, set] = useState("");
  const [edited, edit] = useState(false);
  const [scanning, scan] = useState(false);
  const verify = (id: string) => {
    scan(false);
    if (previewOnly) {
      const field = document.querySelector<HTMLInputElement>("#code");
      if (field) field.value = id;
      set(
        t(
          "Verification is offline. No result was issued.",
          "التحقق غير متاح حاليًا. لم تصدر نتيجة.",
        ),
      );
      return;
    }
    set("");
    edit(false);
    client.removeQueries({ queryKey: ["/public/verify/" + id] });
    nav("/verify/" + id);
  };
  return (
    <main className="portal">
      <div className="hero">
        <div className="wrap">
          <span className="eyebrow">
            {t("Faculty of Dentistry", "كلية طب الأسنان")}
          </span>
          <h1>{t("Certificate Verification", "التحقق من الشهادات")}</h1>
          <p>
            {t(
              "Check the validity of a certificate issued by the Faculty of Dentistry at The Hashemite University.",
              "تحقق من صلاحية شهادة صادرة عن كلية طب الأسنان في الجامعة الهاشمية.",
            )}
          </p>
        </div>
      </div>
      <div className="wrap content">
        <form
          className="panel verify"
          onSubmit={(e) => {
            e.preventDefault();
            const v = codeSchema.safeParse(
              new FormData(e.currentTarget).get("code"),
            );
            set(
              v.success
                ? ""
                : t(
                    "Enter the complete ID including HU-DENT, the year and the 16-character suffix.",
                    "أدخل رقم الشهادة كاملاً شاملاً السنة والرمز المكون من 16 خانة.",
                  ),
            );
            if (v.success) verify(v.data);
          }}
        >
          {previewOnly && (
            <p role="status" className="mb-4 font-semibold">
              {t(
                "Preview only. The certificate registry is not connected.",
                "نسخة للمعاينة فقط. لم يتم ربط سجل الشهادات بعد.",
              )}
            </p>
          )}
          <label htmlFor="code">{label("code")}</label>
          <div className="entry">
            <div className="search">
              <Search size={21} />
              <input
                id="code"
                name="code"
                dir="ltr"
                key={location.key}
                onChange={(e) =>
                  edit(
                    e.target.value.trim().toUpperCase() !== code?.toUpperCase(),
                  )
                }
                defaultValue={code?.toUpperCase()}
                placeholder="HU-DENT-YYYY-XXXXXXXXXXXXXXXX"
                autoComplete="off"
                required
                maxLength={60}
              />
            </div>
            <Button
              type="button"
              className="scan-button"
              variant="outline"
              onClick={() => scan(true)}
            >
              <Camera size={21} />
              {t("Scan QR", "مسح الرمز")}
            </Button>
            <Button>
              {t("Verify Certificate", "تحقق من الشهادة")}
              <ArrowRight size={19} className="rtl:rotate-180" />
            </Button>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            <small>
              {t(
                "Enter the full ID exactly as printed on the certificate.",
                "أدخل رقم الشهادة كاملاً كما يظهر على الشهادة.",
              )}
            </small>
          )}
        </form>
        {scanning && (
          <Suspense fallback={<Notice busy />}>
            <QRScanner onClose={() => scan(false)} onCode={verify} />
          </Suspense>
        )}
        {code && !previewOnly ? (
          !edited && <Result key={location.key} code={code} />
        ) : (
          <section className="guide">
            <h2>
              {t("How to verify a certificate", "طريقة التحقق من الشهادة")}
            </h2>
            <div className="steps">
              {(
                [
                  [
                    ScanLine,
                    t("Find the ID", "ابحث عن الرقم"),
                    t(
                      "Locate the certificate ID printed near the QR code on your document.",
                      "ابحث عن رقم الشهادة بجوار رمز الاستجابة السريعة.",
                    ),
                  ],
                  [
                    QrCode,
                    t("Enter or scan", "أدخل الرقم أو امسح الرمز"),
                    t(
                      "Type the ID above or scan the QR code with your phone to open the record directly.",
                      "أدخل الرقم أعلاه أو امسح الرمز باستخدام هاتفك لفتح السجل مباشرة.",
                    ),
                  ],
                  [
                    FileCheck2,
                    t("Compare the details", "قارن التفاصيل"),
                    t(
                      "Match the name, certificate title and dates in the result with the document presented.",
                      "طابق الاسم وعنوان الشهادة والتواريخ مع المستند المقدم.",
                    ),
                  ],
                ] as const
              ).map(([Icon, title, text]) => (
                <article key={String(title)}>
                  <div className="tile">
                    <Icon size={24} />
                  </div>
                  <h3>{String(title)}</h3>
                  <p>{String(text)}</p>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
function CertificateImage({ code }: { code: string }) {
  const [state, set] = useState("loading"),
    [attempt, retry] = useState(0);
  return (
    <figure className="verified-image">
      {state === "loading" && <Notice busy />}
      {state === "error" ? (
        <div role="alert">
          {t(
            "Could not display the certificate. Check its status again.",
            "تعذّر عرض الشهادة. أعد التحقق من حالتها.",
          )}{" "}
          <Button
            variant="outline"
            onClick={() => {
              set("loading");
              retry(attempt + 1);
            }}
          >
            {t("Retry", "إعادة المحاولة")}
          </Button>
        </div>
      ) : (
        <img
          key={attempt}
          src={base + "/public/verify/" + code + "/image"}
          alt={t("Verified certificate", "الشهادة الموثّقة") + " " + code}
          onLoad={() => set("ready")}
          onError={() => set("error")}
        />
      )}
    </figure>
  );
}
function Result({ code }: { code: string }) {
  const valid = codeSchema.safeParse(code);
  const q = useData<Record<string, string>>(
    valid.success ? "/public/verify/" + valid.data : "",
  );
  const { status, ...rest } = q.data || { status: "Not Found" };
  const ok = status === "Valid";
  return (
    <section aria-live="polite" className="panel result">
      {q.isLoading || q.error ? (
        <Notice busy={q.isLoading} error={q.error} />
      ) : (
        <>
          <h2 className={ok ? "success" : ""}>
            {ok ? <ShieldCheck /> : <CircleAlert />}
            {ok
              ? t("Valid certificate", "الشهادة سارية وصحيحة")
              : label(status)}
          </h2>
          {ok ? (
            <>
              <CertificateImage code={rest.code} />
              <p>
                {t(
                  "Compare this official copy with the certificate you received.",
                  "طابق هذه النسخة الرسمية مع الشهادة التي بحوزتك.",
                )}
              </p>
              <Facts data={rest} />
            </>
          ) : (
            <p>
              {status === "Not Found"
                ? t(
                    "No matching certificate was found. Please check the Certificate ID or contact the issuing faculty.",
                    "لم يتم العثور على شهادة مطابقة. تحقق من الرقم أو تواصل مع الكلية المصدرة.",
                  )
                : t(
                    "This certificate is not currently valid.",
                    "هذه الشهادة غير صالحة حالياً.",
                  )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function StaffPortal() {
  const location = useLocation();
  if (location.pathname === "/admin/setup" && !previewOnly) return <Setup />;
  return (
                previewOnly ? (
                  <main className="staff-background">
                    <div className="staff-shell">
                      <div className="login panel">
                        <span className="portal-kicker">
                          {t("Faculty of Dentistry", "كلية طب الأسنان")}
                        </span>
                        <h1>{t("Staff portal", "بوابة الموظفين")}</h1>
                        <p>
                          {t(
                            "Preview only. Sign-in and certificate issuance will be available once the registry is connected.",
                            "نسخة للمعاينة فقط. سيُتاح تسجيل الدخول وإصدار الشهادات بعد ربط سجل الشهادات.",
                          )}
                        </p>
                      </div>
                    </div>
                  </main>
                ) : (
                  <Admin />
                )
  );
}
function App() {
  return (
    <>
      <Header />
      <Suspense fallback={<Notice busy />}>
        {staff ? (
          <Routes>
            <Route
              path="/admin/*"
              element={<StaffPortal />}
            />
            <Route path="*" element={<Navigate replace to="/admin" />} />
          </Routes>
        ) : (
          <Routes>
            <Route
              path="/admin/*"
              element={<StaffPortal />}
            />
            <Route path="/" element={<Portal />} />
            <Route path="/verify/:code" element={<Portal />} />
            <Route path="*" element={<Navigate replace to="/" />} />
          </Routes>
        )}
      </Suspense>
      <footer>
        <div className="wrap flex justify-between">
          <span>
            {t(
              "The Hashemite University · Faculty of Dentistry",
              "الجامعة الهاشمية · كلية طب الأسنان",
            )}
          </span>
          <span>HU-Dentistry</span>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
