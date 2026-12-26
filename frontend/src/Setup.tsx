import { useState } from "react";
import { Link } from "react-router-dom";
import { api, Button, message, t } from "./common";

export default function Setup() {
  const [uri, setUri] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="staff-background">
      <div className="staff-shell">
        <div className="login panel">
          <h1>{t("Initial administrator setup", "إعداد المدير الأول")}</h1>
          {uri ? (
            <>
              <p>{t("Enroll this secret privately in your authenticator, then sign in.", "أضف هذا المفتاح إلى تطبيق المصادقة بشكل خاص ثم سجّل الدخول.")}</p>
              <p dir="ltr" style={{ overflowWrap: "anywhere" }}>{new URL(uri).searchParams.get("secret")}</p>
              <Link to="/admin">{t("Go to sign in", "الذهاب لتسجيل الدخول")}</Link>
            </>
          ) : (
            <form onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = Object.fromEntries(new FormData(form));
              setBusy(true);
              setError("");
              try {
                const response = await api.post<{ uri: string }>("/auth/bootstrap", data);
                form.reset();
                setUri(response.data.uri);
              } catch (e) { setError(message(e)); }
              finally { setBusy(false); }
            }}>
              {([
                ["token", t("Setup token", "رمز الإعداد")],
                ["login", t("Administrator login", "اسم المدير")],
                ["password", t("Password (14 characters minimum)", "كلمة المرور (14 خانة على الأقل)")],
              ] as const).map(([name, title]) => (
                <div className="login-field" key={name}>
                  <label htmlFor={name}>{title}</label>
                  <input id={name} name={name} required type={name === "login" ? "text" : "password"}
                    autoComplete={name === "password" ? "new-password" : "off"}
                    minLength={name === "password" ? 14 : undefined}
                    maxLength={name === "token" ? 64 : name === "password" ? 128 : 80} />
                </div>
              ))}
              {error && <p role="alert">{error}</p>}
              <Button disabled={busy}>{t("Create administrator", "إنشاء المدير")}</Button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
