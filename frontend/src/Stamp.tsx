import { ask, entry, inform } from "./dialogs";
import { QrCode, TextCursorInput, Check, Move } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Stage,
  Layer,
  Image as Picture,
  Text,
  Rect,
  Line,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import regular from "pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url";
import bold from "pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url";
import {
  initial,
  nameBox,
  type NamePosition,
  boxes,
  compatible,
  warning,
  type Dimensions,
  type Layout,
} from "../../shared/rules";
import {
  api,
  base,
  t,
  Button,
  useAction,
  useData,
  Notice,
  message,
} from "./common";
GlobalWorkerOptions.workerSrc = worker;
export type Preset = {
  reference?: string;
  name: string;
  version: number;
  key: string;
  dimensions: Dimensions;
  placement: Layout;
};
export type RecordData = {
  reference?: string;
  stampOnly?: boolean;
  filename?: string;
  code: string;
  dimensions: Dimensions;
  status: string;
  revision: number;
  placement?: Layout;
  preset?: string;
  batch?: string;
  url: string;
  events: { action: string; created: string }[];
} & Record<string, unknown>;
async function background(url: string, d: Dimensions) {
  if (d.format !== "pdf") {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  }
  const task = getDocument({
    url,
    enableXfa: false,
    disableFontFace: false,
    useSystemFonts: true,
    stopAtErrors: true,
  });
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({
      scale: Math.min(3, 2600 / Math.max(d.w, d.h)),
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}
export default function Stamp({
  c,
  edit,
  group,
  roster,
  final = false,
}: {
  c: RecordData;
  edit: boolean;
  roster?: { names: string[]; title: string };
  group?: {
    count: number;
    busy: boolean;
    apply: (placement: Layout) => unknown;
  };
  final?: boolean;
}) {
  const d = c.dimensions,
    path = "/certificates/" + c.code,
    file = c.reference
      ? base + "/references/" + c.reference + "/"
      : base + path + "/file/";
  const [bg, setBg] = useState<HTMLCanvasElement | HTMLImageElement>(),
    [qr, setQr] = useState<HTMLImageElement>(),
    [err, fail] = useState("");
  const [placed, mark] = useState({ qr: !!c.placement, id: !!c.placement });
  const [person, pick] = useState(0),
    [named, setNamed] = useState(false);
  const ready = placed.qr && placed.id && (!roster || named);
  const defaultName: NamePosition = {
    x: 0.2,
    y: 0.39,
    width: 0.6,
    size: 0.034,
    color: "#342334",
  };
  const [p, change] = useState<Layout>({
    ...(roster ? { recipient: defaultName } : {}),
    ...initial,
    ...c.placement,
    size:
      c.placement?.size ??
      Math.min(
        0.6,
        d.h / d.w,
        Math.max(initial.size, ((d.format === "pdf" ? 60 : 180) + 1) / d.w),
      ),
  });
  const [preset, choose] = useState(""),
    [zoom, scale] = useState(1),
    [width, measure] = useState(600),
    [snap, setSnap] = useState(false),
    [selected, select] = useState(roster ? "name" : "qr"),
    [preview, show] = useState(!edit),
    [confirmed, confirmMeta] = useState(false);
  const viewer = useRef<HTMLDivElement>(null),
    tr = useRef<Konva.Transformer>(null),
    node = useRef<Konva.Image>(null);
  const presets = useData<Preset[]>(edit ? "/presets" : ""),
    action = useAction();
  useEffect(() => {
    let active = true;
    const obs = new ResizeObserver(([e]) => measure(e.contentRect.width));
    obs.observe(viewer.current!);
    const image = new Image();
    if (edit) image.src = file + "png";
    Promise.all([
      background(file + (final ? "final" : "original"), d),
      ...(edit
        ? [
            image.decode(),
            ...[
              [regular, "Sans"],
              [bold, "Bold"],
            ].map(async ([url, name]) => {
              const face = await new FontFace(
                "HU" + name,
                "url(" + url + ")",
              ).load();
              document.fonts.add(face);
            }),
          ]
        : []),
    ])
      .then(([b]) => {
        if (active) {
          setBg(b);
          setQr(image);
        }
      })
      .catch((e) => fail(message(e)));
    return () => {
      active = false;
      obs.disconnect();
    };
  }, [file, final, edit, d.format, d.w, d.h]);
  useEffect(() => {
    if (tr.current && node.current) tr.current.nodes([node.current]);
  }, [selected, preview, bg, placed.qr]);
  const name = p.recipient ?? defaultName,
    recipient = roster?.names[person];
  const [ink, draw] = useState<HTMLImageElement>();
  useEffect(() => {
    if (!recipient) return;
    let active = true;
    draw(undefined);
    const timer = setTimeout(async () => {
      try {
        const result = await api.post(
          "/roster/preview",
          {
            name: recipient,
            position: {
              x: 0,
              y: 0,
              width: name.width,
              size: name.size,
              color: name.color,
            },
          },
          { responseType: "blob" },
        );
        const img = new Image(),
          url = URL.createObjectURL(result.data);
        try {
          img.src = url;
          await img.decode();
          if (active) draw(img);
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        if (active) fail(message(e));
      }
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recipient, name.width, name.size, name.color]);
  const nb = nameBox(name, d);
  const w = width * zoom,
    h = (w * d.h) / d.w,
    { id, qr: b } = boxes(p, d),
    error = ready ? warning(p, d) : "";
  function place(x: number, y: number) {
    if (preview || !edit) return;
    const target = selected === "name" ? nb : selected === "qr" ? b : id;
    const coord = (n: number) => (snap ? Math.round(n * 100) / 100 : n);
    const left = coord(x - target.w / 2),
      top = coord(y - target.h / 2);
    if (selected === "name") {
      update({ recipient: { ...name, x: left, y: top } });
      setNamed(true);
      if (!placed.qr) select("qr");
      else if (!placed.id) select("id");
      return;
    }
    update(selected === "qr" ? { qx: left, qy: top } : { x: left, y: top });
    mark({ ...placed, [selected]: true });
    if (selected === "qr" && !placed.id) select("id");
    else if (selected === "id" && !placed.qr) select("qr");
  }
  function placeAtPointer(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    if (e.target !== e.target.getStage()) return;
    const pt = e.target.getStage()?.getPointerPosition();
    if (pt) place(pt.x / w, pt.y / h);
  }
  function update(v: Partial<Layout>) {
    const next = { ...p, ...v },
      box = boxes(next, d);
    if ([box.id, box.qr].some((i) => i.w > 1 || i.h > 1)) return;
    const clamp = (n: number, size: number) =>
      Math.min(1 - size, Math.max(0, n));
    if (next.recipient) {
      const rect = nameBox(next.recipient, d);
      if (rect.h > 1) return;
      next.recipient = {
        ...next.recipient,
        x: clamp(rect.x, rect.w),
        y: clamp(rect.y, rect.h),
      };
    }
    change({
      ...next,
      x: clamp(next.x, box.id.w),
      y: clamp(next.y, box.id.h),
      qx: clamp(next.qx, box.qr.w),
      qy: clamp(next.qy, box.qr.h),
    });
    confirmMeta(false);
  }
  function drag(which: string) {
    const rect = which === "name" ? nb : which === "qr" ? b : id;
    return {
      draggable: !preview,
      onPointerDown: () => select(which),
      onPointerEnter: (e: Konva.KonvaEventObject<PointerEvent>) => {
        if (!preview) e.target.getStage()!.container().style.cursor = "move";
      },
      onPointerLeave: (e: Konva.KonvaEventObject<PointerEvent>) => {
        e.target.getStage()!.container().style.cursor = "";
      },
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
        const coord = (n: number, size: number) =>
          Math.min(1 - size, Math.max(0, snap ? Math.round(n * 100) / 100 : n));
        const x = coord(e.target.x() / w, rect.w),
          y = coord(e.target.y() / h, rect.h);
        e.target.position({ x: x * w, y: y * h });
        update(
          which === "name"
            ? { recipient: { ...name, x, y } }
            : which === "qr"
              ? { qx: x, qy: y }
              : { x, y },
        );
      },
    };
  }
  const controls = {
    qx: "QR X",
    qy: "QR Y",
    size: t("QR size", "حجم الرمز"),
    x: "ID X",
    y: "ID Y",
    font: t("Font size", "حجم الخط"),
  };
  return (
    <div className="panel">
      <h2>
        {roster
          ? t("Position the certificate fields", "تحديد مواضع بيانات الشهادة")
          : edit
            ? t("Certificate Stamping Tool", "أداة ختم الشهادة")
            : final
              ? t("Stamped document", "المستند المختوم")
              : t("Original document", "المستند الأصلي")}
      </h2>
      {roster ? (
        <div className="roster-preview">
          <label>
            {t("Preview recipient", "معاينة اسم المستفيد")}
            <select
              value={person}
              onChange={(e) => pick(Number(e.target.value))}
            >
              {roster.names.map((v, i) => (
                <option key={i} value={i}>
                  {i + 1} · {v}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="outline"
            onClick={() => pick((person + 1) % roster.names.length)}
          >
            {t("Next name", "الاسم التالي")}
          </Button>
          <small>
            {t(
              "Sample ID and QR only. Each copy gets its own pair.",
              "الرقم والرمز للمعاينة فقط. لكل نسخة رقم ورمز خاص بها.",
            )}
          </small>
        </div>
      ) : (
        edit && (
          <div className="stamp-file">
            <strong dir="ltr">{c.code}</strong>
            {c.filename && <span dir="auto">{c.filename}</span>}
          </div>
        )
      )}
      <small dir="ltr">
        {d.format.toUpperCase()} · {d.w.toFixed(1)} × {d.h.toFixed(1)} ·{" "}
        {(d.w / d.h).toFixed(3)} · {d.rotation}° · 1 {t("page", "صفحة")}
      </small>
      {edit && !preview && (
        <div className="placement-tools">
          <div className="row">
            {roster && (
              <Button
                aria-pressed={selected === "name"}
                variant={selected === "name" ? "default" : "outline"}
                onClick={() => select("name")}
              >
                {t("Place name", "تحديد مكان الاسم")}
                {named && <Check size={16} />}
              </Button>
            )}
            <Button
              aria-pressed={selected === "qr"}
              variant={selected === "qr" ? "default" : "outline"}
              onClick={() => select("qr")}
            >
              <QrCode size={18} />
              {t("Place QR", "تحديد مكان الرمز")}
              {placed.qr && <Check size={16} />}
            </Button>
            <Button
              aria-pressed={selected === "id"}
              variant={selected === "id" ? "default" : "outline"}
              onClick={() => select("id")}
            >
              <TextCursorInput size={18} />
              {t("Place ID", "تحديد مكان الرقم")}
              {placed.id && <Check size={16} />}
            </Button>
          </div>
          <p role="status">
            <Move size={16} />
            {roster
              ? t(
                  "Click to place the name, QR and ID, then drag to adjust.",
                  "انقر لوضع الاسم ثم الرمز ثم الرقم. اسحب أي عنصر لتعديل موضعه.",
                )
              : ready
                ? t(
                    "Drag to adjust. Place the transparent QR on a light, plain area.",
                    "اسحب لتعديل المواضع. ضع رمز QR الشفاف على مساحة فاتحة وخالية من الكتابة.",
                  )
                : selected === "qr"
                  ? t(
                      "Click on the certificate where the QR code should go.",
                      "انقر على الشهادة في المكان المطلوب لرمز QR.",
                    )
                  : t(
                      "Click on the certificate where the verification ID should go.",
                      "انقر على الشهادة في المكان المطلوب لرقم التحقق.",
                    )}
          </p>
        </div>
      )}
      <div className="row">
        <Button
          variant="outline"
          onClick={() => scale(Math.max(0.5, zoom - 0.25))}
        >
          −
        </Button>
        {Math.round(zoom * 100)}%
        <Button
          variant="outline"
          onClick={() => scale(Math.min(4, zoom + 0.25))}
        >
          +
        </Button>
        {edit && (
          <>
            <Button
              disabled={!ready || !bg || !!error || (!!roster && !ink)}
              variant={preview ? "outline" : "default"}
              onClick={() => show(!preview)}
            >
              {preview
                ? t("Edit position", "تعديل الموضع")
                : t("Preview", "معاينة")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                choose("");
                mark({ qr: false, id: false });
                setNamed(false);
                select(roster ? "name" : "qr");
                show(false);
                update({
                  ...initial,
                  ...(roster ? { recipient: defaultName } : {}),
                  size: Math.min(
                    0.6,
                    d.h / d.w,
                    Math.max(
                      initial.size,
                      ((d.format === "pdf" ? 60 : 180) + 1) / d.w,
                    ),
                  ),
                });
                scale(1);
              }}
            >
              {t("Reset", "إعادة ضبط")}
            </Button>
            <label>
              <input
                type="checkbox"
                checked={snap}
                onChange={() => setSnap(!snap)}
              />
              {t("Snap to 1%", "محاذاة بنسبة ١٪")}
            </label>
          </>
        )}
      </div>
      {roster && !preview && (
        <div className="name-controls">
          <label>
            {t("Name size", "حجم الاسم")}
            <input
              type="range"
              min=".012"
              max=".07"
              step=".001"
              value={name.size}
              onChange={(e) =>
                update({ recipient: { ...name, size: +e.target.value } })
              }
            />
          </label>
          <label>
            {t("Name area width", "عرض مساحة الاسم")}
            <input
              type="range"
              min=".2"
              max=".96"
              step=".01"
              value={name.width}
              onChange={(e) => {
                const width = +e.target.value;
                update({
                  recipient: {
                    ...name,
                    width,
                    x: name.x + (name.width - width) / 2,
                  },
                });
              }}
            />
          </label>
          <label>
            {t("Name color", "لون الاسم")}
            <input
              type="color"
              value={name.color}
              onChange={(e) =>
                update({ recipient: { ...name, color: e.target.value } })
              }
            />
          </label>
          <Button
            variant="outline"
            onClick={() => {
              update({ recipient: { ...name, x: (1 - name.width) / 2 } });
              setNamed(true);
              if (!placed.qr) select("qr");
            }}
          >
            {t("Center name", "توسيط الاسم")}
          </Button>
        </div>
      )}
      <Notice error={error} />
      <div
        dir="ltr"
        ref={viewer}
        className={edit && !preview ? "viewer placing" : "viewer"}
        tabIndex={0}
      >
        <Notice error={err} busy={!bg} />
        {bg && (
          <Stage
            width={w}
            height={h}
            onClick={placeAtPointer}
            onTap={placeAtPointer}
          >
            <Layer>
              <Picture image={bg} width={w} height={h} listening={false} />
              {edit && (
                <>
                  {!preview &&
                    [0.25, 0.5, 0.75].map((n) => (
                      <Line
                        key={n}
                        points={[w * n, 0, w * n, h]}
                        stroke="#0080a0"
                        opacity={0.5}
                        dash={[4, 5]}
                        listening={false}
                      />
                    ))}
                  {!preview && (
                    <Line
                      points={[0, h / 2, w, h / 2]}
                      stroke="#0080a0"
                      dash={[4, 5]}
                      listening={false}
                    />
                  )}
                  {roster && named && ink && (
                    <Picture
                      image={ink}
                      x={nb.x * w}
                      y={nb.y * h}
                      width={nb.w * w}
                      height={nb.h * h}
                      stroke={
                        !preview && selected === "name" ? "#007aad" : undefined
                      }
                      {...drag("name")}
                    />
                  )}
                  {placed.id && (
                    <>
                      <Rect
                        x={id.x * w}
                        y={id.y * h}
                        width={id.w * w}
                        height={id.h * h}
                        listening={false}
                        fill={p.white ? "white" : undefined}
                        stroke={
                          !preview && selected === "id" ? "#007aad" : undefined
                        }
                      />
                      <Text
                        text={c.code}
                        fontFamily={"HU" + p.family}
                        fill={p.color}
                        fontSize={p.font * w}
                        x={id.x * w}
                        y={id.y * h}
                        width={id.w * w}
                        height={id.h * h}
                        verticalAlign="middle"
                        align={p.align}
                        wrap="none"
                        {...drag("id")}
                      />
                    </>
                  )}
                  {placed.qr && (
                    <Picture
                      ref={node}
                      image={qr}
                      x={b.x * w}
                      y={b.y * h}
                      width={b.w * w}
                      height={b.w * w}
                      {...drag("qr")}
                      onTransformEnd={() => {
                        const n = node.current!;
                        const size = Math.min(
                          0.6,
                          Math.max(0.04, (n.width() * n.scaleX()) / w),
                        );
                        n.scale({ x: 1, y: 1 });
                        update({ size, qx: n.x() / w, qy: n.y() / h });
                      }}
                    />
                  )}
                  {placed.qr && !preview && selected === "qr" && (
                    <Transformer
                      ref={tr}
                      flipEnabled={false}
                      rotateEnabled={false}
                      enabledAnchors={["bottom-right"]}
                      keepRatio
                      boundBoxFunc={(old, next) =>
                        next.width < 0.04 * w ||
                        next.width > 0.6 * w ||
                        next.x + next.width > w ||
                        next.y + next.height > h
                          ? old
                          : next
                      }
                    />
                  )}
                </>
              )}
            </Layer>
          </Stage>
        )}
      </div>
      {edit && (
        <>
          {!preview && (
            <>
              {!roster && (
                <div className="row">
                  <select
                    aria-label="Preset"
                    value={preset}
                    onChange={async (e) => {
                      const v = presets.data?.find(
                        (i) => i.key === e.target.value,
                      );
                      if (!v) return choose("");
                      if (
                        !compatible(d, v.dimensions) ||
                        warning(v.placement, d)
                      )
                        return inform(
                          t("Incompatible preset", "إعداد غير متوافق"),
                        );
                      if (
                        await ask(
                          t(
                            "Does this match the actual layout?",
                            "هل يتطابق مع التخطيط الفعلي؟",
                          ),
                        )
                      ) {
                        mark({ qr: true, id: true });
                        choose(v.key);
                        update(v.placement);
                      }
                    }}
                  >
                    <option value="">
                      {t("Manual placement", "موضع يدوي")}
                    </option>
                    {presets.data?.map((v) => (
                      <option key={v.key} value={v.key}>
                        {v.name} v{v.version}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    disabled={!ready || !!error || action.busy}
                    onClick={async () => {
                      const name = await entry(
                        t("Save placement preset", "حفظ إعداد المواضع"),
                        t(
                          "Enter a name. Using an existing name saves a new version.",
                          "أدخل اسم الإعداد. إذا استخدمت اسماً موجوداً ستُحفظ نسخة جديدة.",
                        ),
                        t("Save preset", "حفظ الإعداد"),
                      );
                      if (name)
                        action.run(async () =>
                          choose(
                            (
                              await api.post("/presets", {
                                name,
                                code: c.reference ? undefined : c.code,
                                reference: c.reference,
                                placement: p,
                              })
                            ).data.key,
                          ),
                        );
                    }}
                  >
                    {t("Save preset", "حفظ الإعداد")}
                  </Button>
                </div>
              )}
              <details className="stamp-settings">
                <summary>
                  {t(
                    "Fine positioning and text style",
                    "ضبط الإحداثيات وشكل الرقم",
                  )}
                </summary>
                <div className="gridFields">
                  {(Object.keys(controls) as (keyof typeof controls)[]).map(
                    (k) => (
                      <label key={k}>
                        {controls[k]} %
                        <input
                          type="number"
                          step=".1"
                          min="0"
                          max="100"
                          value={Number((p[k] * 100).toFixed(3))}
                          onChange={(e) => {
                            update({ [k]: +e.target.value / 100 });
                            if (k === "qx" || k === "qy")
                              mark({ ...placed, qr: true });
                            if (k === "x" || k === "y")
                              mark({ ...placed, id: true });
                          }}
                        />
                      </label>
                    ),
                  )}
                  <label>
                    {t("Typeface", "الخط")}
                    <select
                      value={p.family}
                      onChange={(e) =>
                        update({ family: e.target.value as Layout["family"] })
                      }
                    >
                      <option>Sans</option>
                      <option>Bold</option>
                    </select>
                  </label>
                  <label>
                    {t("Alignment", "المحاذاة")}
                    <select
                      value={p.align}
                      onChange={(e) =>
                        update({ align: e.target.value as Layout["align"] })
                      }
                    >
                      {["left", "center", "right"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Text color", "لون النص")}
                    <input
                      type="color"
                      value={p.color}
                      onChange={(e) => update({ color: e.target.value })}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={p.white}
                      onChange={() => update({ white: !p.white })}
                    />
                    {t("White ID background", "خلفية بيضاء للرقم")}
                  </label>
                </div>
              </details>
            </>
          )}
          {action.notice}
          {preset && (
            <p role="status">
              {t("Selected version", "الإصدار المحدد")} · {preset}
            </p>
          )}
          {(!c.reference || roster) && preview && (
            <div className="row confirm-stamps">
              {roster && (
                <h3>
                  {roster.title} · {roster.names.length}{" "}
                  {t("certificates", "شهادة")}
                </h3>
              )}
              {group && !roster && (
                <h3>
                  {t(
                    "Apply these positions to all certificates?",
                    "هل تريد تطبيق هذين الموضعين على جميع الشهادات؟",
                  )}{" "}
                  ({group.count})
                </h3>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={() => confirmMeta(!confirmed)}
                />
                {roster
                  ? t(
                      "I checked the names and positions. After activation, verification shows the recipient and certificate title.",
                      "راجعت الأسماء والمواضع. بعد التفعيل سيظهر اسم المستفيد وعنوان الشهادة عند التحقق.",
                    )
                  : group
                    ? t(
                        "All certificates share this layout and both positions are clear.",
                        "تأكدت أن جميع الشهادات بنفس التصميم وأن الرمز والرقم لا يحجبان المحتوى.",
                      )
                    : t(
                        "I checked both stamps and confirmed that the certificate is unobstructed.",
                        "راجعت موضع الرمز والرقم وتأكدت أنهما لا يحجبان محتوى الشهادة.",
                      )}
              </label>
              <Button
                disabled={
                  !ready ||
                  !bg ||
                  !!error ||
                  !confirmed ||
                  (!!roster && !ink) ||
                  group?.busy ||
                  action.busy
                }
                onClick={() =>
                  group
                    ? group.apply(p)
                    : action.run(() =>
                        api.post(path + "/stamp", {
                          revision: c.revision,
                          confirmed,
                          placement: p,
                          preset: preset || undefined,
                        }),
                      )
                }
              >
                {roster
                  ? t("Generate certificates", "إنشاء الشهادات") +
                    " (" +
                    roster.names.length +
                    ")"
                  : group
                    ? t("Yes, apply to all", "نعم، تطبيق على الجميع") +
                      " (" +
                      group.count +
                      ")"
                    : t("Done · Submit for activation", "تمّ، إرسال للتفعيل")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
