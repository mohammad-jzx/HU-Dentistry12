import { createRoot } from "react-dom/client";
import { X, CircleHelp, BookmarkPlus, Info } from "lucide-react";
import { Button, t } from "./common";

function request(
  title: string,
  description: string,
  mode: "confirm" | "entry" | "notice",
  action: string,
) {
  return new Promise<string | null>((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "portal-dialog";
    dialog.dir = document.documentElement.dir;
    dialog.setAttribute("aria-labelledby", "decision-title");
    dialog.setAttribute("aria-describedby", "decision-info");
    document.body.append(dialog);
    const root = createRoot(dialog);
    const Icon =
      mode === "notice" ? Info : mode === "entry" ? BookmarkPlus : CircleHelp;
    let answer: string | null = null;
    dialog.onclose = () => {
      root.unmount();
      dialog.remove();
      resolve(answer);
    };
    root.render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value =
            mode === "entry"
              ? String(new FormData(e.currentTarget).get("value") ?? "").trim()
              : "yes";
          if (!value) return;
          answer = value;
          dialog.close();
        }}
      >
        <div className="dialog-top">
          <span>
            <Icon size={24} />
          </span>
          <button
            type="button"
            aria-label={t("Close", "إغلاق")}
            onClick={() => dialog.close()}
          >
            <X size={20} />
          </button>
        </div>
        <h2 id="decision-title">{title}</h2>
        <p id="decision-info">{description}</p>
        {mode === "entry" && (
          <input
            name="value"
            aria-label={title}
            maxLength={200}
            required
            pattern={".*\\S.*"}
            autoComplete="off"
            ref={(el) => {
              if (el) el.focus();
            }}
          />
        )}
        <div className="dialog-actions">
          {mode !== "notice" && (
            <Button
              type="button"
              variant="outline"
              onClick={() => dialog.close()}
            >
              {t("Cancel", "إلغاء")}
            </Button>
          )}
          <Button type="submit">{action}</Button>
        </div>
      </form>,
    );
    dialog.showModal();
  });
}
export const ask = async (
  description: string,
  action = t("Confirm", "تأكيد"),
  title = t("Confirm action", "تأكيد الإجراء"),
) => Boolean(await request(title, description, "confirm", action));
export const entry = (
  title: string,
  description = "",
  action = t("Continue", "متابعة"),
) => request(title, description, "entry", action);
export const inform = (description: string) =>
  request(
    t("Please review", "يرجى المراجعة"),
    description,
    "notice",
    t("OK", "حسنًا"),
  );
